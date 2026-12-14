"""Tests for ephemeral V1 -> V2 execution on v2_only RunPod workers."""

from __future__ import annotations

import os
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from forgehub_backend import main
from forgehub_backend.config import SETTINGS


@pytest.fixture()
def temp_workflow_env(tmp_path: Path):
    wf_dir = tmp_path / "workflows"
    custom_dir = tmp_path / "custom_workflows"
    wf_dir.mkdir(parents=True, exist_ok=True)
    custom_dir.mkdir(parents=True, exist_ok=True)

    # Minimal V1 workflow + meta
    wf_json = {
        "1": {
            "class_type": "CLIPTextEncode",
            "inputs": {"text": "a cat"},
        },
        "2": {
            "class_type": "KSampler",
            "inputs": {"seed": 42, "steps": 20, "cfg": 7.0},
        },
        "3": {
            "class_type": "SaveImage",
            "inputs": {"images": ["2", 0]},
        },
    }
    meta_json = {
        "id": "simple-v1-t2i",
        "name": "Simple V1 T2I",
        "category": "image",
        "schema_version": 1,
        "provider": "runpod",
        "parameters": [
            {"key": "prompt", "label": "Prompt", "type": "text", "default": "a cat"},
            {"key": "steps", "label": "Steps", "type": "int", "target": "node:2:steps", "default": 20},
        ],
        "outputs": ["image"],
    }
    import json

    (wf_dir / "SimpleV1-T2I.json").write_text(json.dumps(wf_json), encoding="utf-8")
    (wf_dir / "SimpleV1-T2I.meta.json").write_text(json.dumps(meta_json), encoding="utf-8")

    # Unmappable V1 workflow (has a job-level param that transpiler cannot map)
    unmappable_meta = {
        "id": "unmappable-v1",
        "name": "Unmappable V1",
        "category": "image",
        "schema_version": 1,
        "provider": "runpod",
        "parameters": [
            {"key": "mystery_job_param", "label": "Mystery", "type": "text", "target": "job", "default": "x"},
        ],
        "outputs": ["image"],
    }
    (wf_dir / "UnmappableV1.json").write_text(json.dumps(wf_json), encoding="utf-8")
    (wf_dir / "UnmappableV1.meta.json").write_text(json.dumps(unmappable_meta), encoding="utf-8")

    old_wf_dir = SETTINGS.workflow_dir
    old_data_dir = SETTINGS.data_dir
    old_ep = SETTINGS.runpod_endpoint_id
    old_no_sync = os.environ.get("FORGEHUB_NO_WORKFLOW_SYNC")
    SETTINGS.workflow_dir = wf_dir
    SETTINGS.data_dir = tmp_path
    SETTINGS.runpod_endpoint_id = "ep-test-123"
    os.environ["FORGEHUB_NO_WORKFLOW_SYNC"] = "1"
    main._endpoint_caps_cache.clear()
    try:
        yield wf_dir, custom_dir
    finally:
        SETTINGS.workflow_dir = old_wf_dir
        SETTINGS.data_dir = old_data_dir
        SETTINGS.runpod_endpoint_id = old_ep
        main._endpoint_caps_cache.clear()
        if old_no_sync is None:
            os.environ.pop("FORGEHUB_NO_WORKFLOW_SYNC", None)
        else:
            os.environ["FORGEHUB_NO_WORKFLOW_SYNC"] = old_no_sync


def test_ephemeral_v1_on_v2_only_worker(temp_workflow_env):
    _, custom_dir = temp_workflow_env
    captured_payloads: list[dict] = []

    async def fake_run(payload):
        captured_payloads.append(dict(payload))
        return "job-ephemeral-1"

    mock_client = MagicMock()
    mock_client.health = AsyncMock(return_value={"api_version": 2, "capabilities": ["v2_only", "media_targets"]})
    mock_client.run = AsyncMock(side_effect=fake_run)

    with TestClient(main.app) as client:
        SETTINGS.workflow_dir = temp_workflow_env[0]
        SETTINGS.data_dir = temp_workflow_env[1].parent
        main.app.state.backend._client_for = MagicMock(return_value=mock_client)
        resp = client.post(
            "/execute",
            json={
                "workflow_id": "simple-v1-t2i",
                "parameters": {"prompt": "a dog", "steps": 12},
            },
        )
    assert resp.status_code == 200, resp.text
    assert resp.json()["prompt_id"] == "job-ephemeral-1"
    assert len(captured_payloads) == 1
    assert captured_payloads[0].get("patch_mode") == "media_only"
    # Must NOT persist any clone to custom_workflows_dir
    assert list(custom_dir.rglob("*.json")) == []


def test_legacy_v1_worker_skips_ephemeral_transpilation(temp_workflow_env):
    _, custom_dir = temp_workflow_env
    captured_payloads: list[dict] = []

    async def fake_run(payload):
        captured_payloads.append(dict(payload))
        return "job-legacy-1"

    mock_client = MagicMock()
    mock_client.health = AsyncMock(return_value={"api_version": 1, "capabilities": []})
    mock_client.run = AsyncMock(side_effect=fake_run)

    with TestClient(main.app) as client:
        SETTINGS.workflow_dir = temp_workflow_env[0]
        SETTINGS.data_dir = temp_workflow_env[1].parent
        main.app.state.backend._client_for = MagicMock(return_value=mock_client)
        resp = client.post(
            "/execute",
            json={
                "workflow_id": "simple-v1-t2i",
                "parameters": {"prompt": "a dog", "steps": 12},
            },
        )
    assert resp.status_code == 200, resp.text
    assert len(captured_payloads) == 1
    assert "patch_mode" not in captured_payloads[0]
    assert list(custom_dir.rglob("*.json")) == []


def test_unmappable_v1_on_v2_only_returns_422(temp_workflow_env):
    mock_client = MagicMock()
    mock_client.health = AsyncMock(return_value={"api_version": 2, "capabilities": ["v2_only"]})

    with TestClient(main.app) as client:
        SETTINGS.workflow_dir = temp_workflow_env[0]
        SETTINGS.data_dir = temp_workflow_env[1].parent
        main.app.state.backend._client_for = MagicMock(return_value=mock_client)
        resp = client.post(
            "/execute",
            json={
                "workflow_id": "unmappable-v1",
                "parameters": {"mystery_job_param": "abc"},
            },
        )
    assert resp.status_code == 422
    assert "mystery_job_param" in resp.json()["detail"]
