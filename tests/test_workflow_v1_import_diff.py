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
    old_storage_dir = SETTINGS.storage_dir
    old_no_sync = os.environ.get("FORGEHUB_NO_WORKFLOW_SYNC")
    SETTINGS.workflow_dir = wf_dir
    SETTINGS.data_dir = tmp_path
    SETTINGS.storage_dir = tmp_path
    os.environ["FORGEHUB_NO_WORKFLOW_SYNC"] = "1"
    try:
        yield wf_dir, custom_dir
    finally:
        SETTINGS.workflow_dir = old_wf_dir
        SETTINGS.data_dir = old_data_dir
        SETTINGS.storage_dir = old_storage_dir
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


def test_import_v1_public_endpoint_preview_and_replace(temp_import_env):
    wf_dir, _ = temp_import_env
    pub_meta = {
        "id": "flux-dev-t2i",
        "name": "Flux Dev T2I",
        "category": "RunPod Cloud",
        "endpoint_id": "black-forest-labs-flux-1-dev",
        "public_endpoint": True,
        "outputs": ["image"],
        "parameters": [
            {"key": "prompt", "label": "Prompt", "type": "text", "target": "job"},
            {"key": "guidance", "label": "Guidance", "type": "float", "target": "job", "default": 3.5},
        ],
    }

    with TestClient(main.app) as client:
        SETTINGS.workflow_dir = wf_dir
        SETTINGS.data_dir = wf_dir.parent

        prev = client.post(
            "/workflows/import-v1/preview",
            json={"source": "upload", "filename": "FluxDev-T2I.json", "workflow": {}, "meta": pub_meta},
        )
        assert prev.status_code == 200, prev.text
        pdata = prev.json()
        assert pdata["local_exists"] is False
        assert pdata["transpile_preview"]["public_endpoint"] is True

        # V2 transpilation modes must be rejected for public endpoints
        for bad_mode in ("save_v2_only", "save_v1_and_v2"):
            bad = client.post(
                "/workflows/import-v1/apply",
                json={
                    "workflow": {},
                    "meta": pub_meta,
                    "filename_stem": "FluxDev-T2I",
                    "mode": bad_mode,
                },
            )
            assert bad.status_code == 400

        # save_v1 imports/replaces the public endpoint
        ok = client.post(
            "/workflows/import-v1/apply",
            json={
                "workflow": {},
                "meta": pub_meta,
                "filename_stem": "FluxDev-T2I",
                "mode": "save_v1",
            },
        )
        assert ok.status_code == 200, ok.text
        assert json.loads((wf_dir / "FluxDev-T2I.json").read_text(encoding="utf-8")) == {}
        saved_meta = json.loads((wf_dir / "FluxDev-T2I.meta.json").read_text(encoding="utf-8"))
        assert saved_meta["public_endpoint"] is True

        # Re-previewing with a changed parameter detects local_exists and meta_diff
        updated_meta = {
            **pub_meta,
            "parameters": [
                {"key": "prompt", "label": "Prompt", "type": "text", "target": "job"},
                {"key": "guidance", "label": "Guidance", "type": "float", "target": "job", "default": 4.0},
            ],
        }
        prev2 = client.post(
            "/workflows/import-v1/preview",
            json={"source": "upload", "filename": "FluxDev-T2I.json", "workflow": {}, "meta": updated_meta},
        )
        assert prev2.status_code == 200, prev2.text
        pdata2 = prev2.json()
        assert pdata2["local_exists"] is True
        assert [c["key"] for c in pdata2["diff"]["meta_diff"]["changed_params"]] == ["guidance"]


def test_upstream_list_matches_stem_when_meta_id_differs(temp_import_env, monkeypatch):
    wf_dir, _ = temp_import_env
    wf_graph = {
        "1": {"class_type": "CLIPTextEncode", "inputs": {"text": "hello"}},
        "2": {"class_type": "SaveImage", "inputs": {"images": ["1", 0]}},
    }
    official_meta = {
        "id": "mmh3-i2va",
        "name": "MiniMax H3 I2VA",
        "category": "MiniMax H3",
        "schema_version": 1,
        "outputs": ["video"],
    }
    (wf_dir / "MiniMaxH3-Turbo-I2VA.json").write_text(json.dumps(wf_graph), encoding="utf-8")
    (wf_dir / "MiniMaxH3-Turbo-I2VA.meta.json").write_text(json.dumps(official_meta), encoding="utf-8")

    custom_dir = SETTINGS.custom_workflows_dir / "runpod"
    custom_dir.mkdir(parents=True, exist_ok=True)
    v2_meta = {
        "id": "mmh3-i2va-v2",
        "name": "MiniMax H3 I2VA (V2)",
        "category": "MiniMax H3",
        "schema_version": 2,
        "is_custom": True,
        "base_workflow_id": "mmh3-i2va",
        "outputs": ["video"],
    }
    (custom_dir / "mmh3-i2va-v2.json").write_text(json.dumps(wf_graph), encoding="utf-8")
    (custom_dir / "mmh3-i2va-v2.meta.json").write_text(json.dumps(v2_meta), encoding="utf-8")

    monkeypatch.setattr(
        "forgehub_backend.workflow_diff.list_upstream_workflows",
        lambda repo="huchukato/ForgeHub", branch="main": [
            {
                "id": "minimaxh3-turbo-i2va",
                "name": "MiniMaxH3-Turbo-I2VA",
                "path": "workflows/MiniMaxH3-Turbo-I2VA.json",
                "meta_path": "workflows/MiniMaxH3-Turbo-I2VA.meta.json",
                "has_meta": True,
            }
        ],
    )

    with TestClient(main.app) as client:
        SETTINGS.workflow_dir = wf_dir
        SETTINGS.data_dir = wf_dir.parent
        res = client.get("/workflows/upstream/list")
        assert res.status_code == 200, res.text
        items = res.json()["workflows"]
        assert len(items) == 1
        assert items[0]["local_exists"] is True
        assert items[0]["v2_derivatives"] == [{"id": "mmh3-i2va-v2", "name": "MiniMax H3 I2VA (V2)"}]


def test_import_v1_graphless_serverless_endpoint_preview_and_replace(temp_import_env):
    wf_dir, _ = temp_import_env
    audio_meta = {
        "id": "audiobook-tts",
        "name": "Audiobook TTS",
        "category": "TTS",
        "endpoint_name": "Audiobook TTS",
        "outputs": ["audio"],
        "parameters": [
            {"key": "text", "label": "Segment text", "type": "text", "target": "job"},
            {"key": "speed", "label": "Speed", "type": "float", "target": "job", "default": 0.9},
        ],
    }

    with TestClient(main.app) as client:
        SETTINGS.workflow_dir = wf_dir
        SETTINGS.data_dir = wf_dir.parent

        prev = client.post(
            "/workflows/import-v1/preview",
            json={"source": "upload", "filename": "Audiobook-TTS.json", "workflow": {}, "meta": audio_meta},
        )
        assert prev.status_code == 200, prev.text
        pdata = prev.json()
        assert pdata["transpile_preview"]["graphless"] is True
        assert pdata["transpile_preview"]["public_endpoint"] is False

        for bad_mode in ("save_v2_only", "save_v1_and_v2"):
            bad = client.post(
                "/workflows/import-v1/apply",
                json={"workflow": {}, "meta": audio_meta, "filename_stem": "Audiobook-TTS", "mode": bad_mode},
            )
            assert bad.status_code == 400

        ok = client.post(
            "/workflows/import-v1/apply",
            json={"workflow": {}, "meta": audio_meta, "filename_stem": "Audiobook-TTS", "mode": "save_v1"},
        )
        assert ok.status_code == 200, ok.text
        assert json.loads((wf_dir / "Audiobook-TTS.json").read_text(encoding="utf-8")) == {}
        assert (wf_dir / "Audiobook-TTS.meta.json").exists()

        # UI-canvas JSON must still be rejected with 422
        ui_prev = client.post(
            "/workflows/import-v1/preview",
            json={
                "source": "upload",
                "filename": "Canvas.json",
                "workflow": {"nodes": [], "links": []},
                "meta": audio_meta,
            },
        )
        assert ui_prev.status_code == 422
