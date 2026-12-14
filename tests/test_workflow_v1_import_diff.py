"""Tests for V1/upstream workflow import, structured diffing, and V2 customization merge."""

from __future__ import annotations

import json
import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from forgehub_backend import main
from forgehub_backend.config import SETTINGS
from forgehub_backend.workflow_diff import diff_workflows, merge_v2_customizations


def test_diff_workflows_detects_nodes_models_and_params():
    existing_graph = {
        "1": {"class_type": "UNETLoader", "inputs": {"unet_name": "old_model.safetensors"}, "_meta": {"title": "UNet"}},
        "2": {"class_type": "KSampler", "inputs": {"steps": 8, "cfg": 1.0}},
        "3": {"class_type": "OldNode", "inputs": {"x": 1}},
    }
    incoming_graph = {
        "1": {"class_type": "UNETLoader", "inputs": {"unet_name": "new_model.safetensors"}, "_meta": {"title": "UNet"}},
        "2": {"class_type": "KSampler", "inputs": {"steps": 12, "cfg": 1.0}},
        "4": {"class_type": "NewNode", "inputs": {"y": 2}, "_meta": {"title": "New"}},
    }
    existing_meta = {
        "name": "Test WF",
        "parameters": [
            {"key": "steps", "type": "int", "default": 8},
            {"key": "old_param", "type": "text", "default": "a"},
        ],
    }
    incoming_meta = {
        "name": "Test WF",
        "parameters": [
            {"key": "steps", "type": "int", "default": 12},
            {"key": "new_param", "type": "text", "default": "b"},
        ],
    }

    res = diff_workflows(incoming_graph, incoming_meta, existing_graph, existing_meta)
    gd = res["graph_diff"]
    assert gd["summary"] == {"added": 1, "removed": 1, "changed": 2, "unchanged": 0}
    assert gd["added_nodes"][0]["node_id"] == "4"
    assert gd["removed_nodes"][0]["node_id"] == "3"
    node1 = next(n for n in gd["changed_nodes"] if n["node_id"] == "1")
    assert node1["changed_inputs"][0]["is_model_like"] is True

    md = res["meta_diff"]
    assert md["summary"] == {"added": 1, "removed": 1, "changed": 1}
    assert md["added_params"][0]["key"] == "new_param"
    assert md["removed_params"][0]["key"] == "old_param"
    assert md["changed_params"][0]["key"] == "steps"


def test_merge_v2_customizations_preserves_ui_fields():
    new_v2 = {
        "id": "demo",
        "name": "Upstream Name",
        "category": "image",
        "parameters": [
            {"key": "prompt", "label": "Prompt", "section": "Prompt", "target": "node:1:text"},
            {"key": "steps", "label": "Steps", "section": "Generation", "target": "node:2:steps"},
        ],
    }
    existing_v2 = {
        "id": "demo-v2",
        "name": "My Custom Name",
        "category": "video",
        "parameters": [
            {"key": "prompt", "label": "My Prompt Label", "section": "Prompt", "widget": "wildcard_textarea"},
        ],
    }
    merged = merge_v2_customizations(new_v2, existing_v2)
    assert merged["name"] == "My Custom Name"
    assert merged["category"] == "video"
    prompt_p = next(p for p in merged["parameters"] if p["key"] == "prompt")
    assert prompt_p["label"] == "My Prompt Label"
    assert prompt_p["widget"] == "wildcard_textarea"
    assert prompt_p["target"] == "node:1:text"


@pytest.fixture()
def temp_import_env(tmp_path: Path):
    wf_dir = tmp_path / "workflows"
    custom_dir = tmp_path / "custom_workflows"
    wf_dir.mkdir(parents=True, exist_ok=True)
    custom_dir.mkdir(parents=True, exist_ok=True)

    old_wf_dir = SETTINGS.workflow_dir
    old_data_dir = SETTINGS.data_dir
    old_no_sync = os.environ.get("FORGEHUB_NO_WORKFLOW_SYNC")
    SETTINGS.workflow_dir = wf_dir
    SETTINGS.data_dir = tmp_path
    os.environ["FORGEHUB_NO_WORKFLOW_SYNC"] = "1"
    try:
        yield wf_dir, custom_dir
    finally:
        SETTINGS.workflow_dir = old_wf_dir
        SETTINGS.data_dir = old_data_dir
        if old_no_sync is None:
            os.environ.pop("FORGEHUB_NO_WORKFLOW_SYNC", None)
        else:
            os.environ["FORGEHUB_NO_WORKFLOW_SYNC"] = old_no_sync


def test_import_v1_preview_and_apply_modes(temp_import_env):
    wf_dir, custom_dir = temp_import_env
    wf_graph = {
        "1": {"class_type": "CLIPTextEncode", "inputs": {"text": "hello"}},
        "2": {"class_type": "KSampler", "inputs": {"seed": 1, "steps": 10}},
        "3": {"class_type": "SaveImage", "inputs": {"images": ["2", 0]}},
    }
    wf_meta = {
        "id": "demo-v1",
        "name": "Demo V1",
        "category": "image",
        "schema_version": 1,
        "parameters": [{"key": "steps", "type": "int", "target": "node:2:steps", "default": 10}],
        "outputs": ["image"],
    }

    with TestClient(main.app) as client:
        SETTINGS.workflow_dir = wf_dir
        SETTINGS.data_dir = wf_dir.parent
        prev = client.post(
            "/workflows/import-v1/preview",
            json={"source": "upload", "filename": "DemoV1.json", "workflow": wf_graph, "meta": wf_meta},
        )
        assert prev.status_code == 200, prev.text
        pdata = prev.json()
        assert pdata["workflow_id"] == "demo-v1"
        assert pdata["local_exists"] is False
        assert pdata["transpile_preview"]["ready_for_v2_worker"] is True

        # 1. save_v1
        r1 = client.post(
            "/workflows/import-v1/apply",
            json={"workflow": wf_graph, "meta": wf_meta, "filename_stem": "DemoV1", "mode": "save_v1"},
        )
        assert r1.status_code == 200, r1.text
        assert (wf_dir / "DemoV1.json").exists()
        assert (wf_dir / "DemoV1.meta.json").exists()

        # 2. save_v2_only
        r2 = client.post(
            "/workflows/import-v1/apply",
            json={"workflow": wf_graph, "meta": wf_meta, "workflow_id": "demo-v1", "mode": "save_v2_only"},
        )
        assert r2.status_code == 200, r2.text
        v2_id = r2.json()["v2_meta"]["id"]
        assert (SETTINGS.custom_workflows_dir / "runpod" / f"{v2_id}.json").exists()

        # 3. save_v1_and_v2 updating existing derivative
        r3 = client.post(
            "/workflows/import-v1/apply",
            json={
                "workflow": wf_graph,
                "meta": wf_meta,
                "workflow_id": "demo-v1",
                "filename_stem": "DemoV1",
                "mode": "save_v1_and_v2",
                "v2_target_id": v2_id,
            },
        )
        assert r3.status_code == 200, r3.text
        assert r3.json()["v2_meta"]["id"] == v2_id
