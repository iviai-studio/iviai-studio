"""Regression tests for V1 -> V2 transpiler across all 17 official ComfyUI RunPod workflows."""

import json
from pathlib import Path

import pytest

from forgehub_backend.models import WorkflowMeta
from forgehub_backend.param_roles import (
    ROLE_PRIMARY_PROMPT,
    ROLE_RANDOM_SEED,
    first_with_role,
    node_addresses,
    runpod_media_only_plan,
)
from forgehub_backend.workflow_catalog import WorkflowCatalog
from forgehub_backend.workflow_inspector import validate_workflow_meta
from forgehub_backend.workflow_v1_transpiler import transpile_v1_to_v2

WORKFLOWS_DIR = Path(__file__).resolve().parents[1] / "workflows"


def _official_comfy_workflows():
    items = []
    for mp in sorted(WORKFLOWS_DIR.glob("*.meta.json")):
        raw_meta = json.loads(mp.read_text(encoding="utf-8"))
        if raw_meta.get("public_endpoint"):
            continue
        wp = mp.with_name(mp.name.replace(".meta.json", ".json"))
        graph = json.loads(wp.read_text(encoding="utf-8"))
        if not graph:
            continue
        items.append((wp.stem, graph, raw_meta))
    return items


@pytest.mark.parametrize(
    "name,graph,raw_meta",
    _official_comfy_workflows(),
    ids=[item[0] for item in _official_comfy_workflows()],
)
def test_transpile_all_official_comfy_workflows(name, graph, raw_meta):
    v2_meta, report = transpile_v1_to_v2(graph, raw_meta)

    assert report["requires_phase_b"] is False
    assert report["ready_for_v2_worker"] is True
    assert report["unmapped"] == []
    assert v2_meta["schema_version"] == 2
    if "Director" in name:
        assert v2_meta.get("director_config", {}).get("node_id")

    meta_obj = WorkflowMeta(**{**v2_meta, "is_custom": True})
    eligible, _ = runpod_media_only_plan(meta_obj)
    assert eligible is True

    validation = validate_workflow_meta(graph, meta_obj)
    assert validation["has_errors"] is False, validation["issues"]
    assert validation["has_warnings"] is False, validation["issues"]

    primary = first_with_role(
        v2_meta["parameters"],
        ROLE_PRIMARY_PROMPT,
        (v2_meta.get("bypass_groups") or {}).keys(),
    )
    if primary is not None:
        assert node_addresses(primary), f"{name}: primary_prompt must be bound to physical node(s)"


def test_clone_workflow_transpiles_v1_to_v2_pure(tmp_path):
    catalog = WorkflowCatalog(directory=WORKFLOWS_DIR, custom_directory=tmp_path)
    for wf_id in ("mmh3-t2va", "mmh3-i2va"):
        _, saved_meta, report = catalog.clone_workflow_with_report(wf_id)
        assert saved_meta.schema_version == 2
        assert report["ready_for_v2_worker"] is True
        eligible, _ = runpod_media_only_plan(saved_meta)
        assert eligible is True
        primary = first_with_role(saved_meta.parameters, ROLE_PRIMARY_PROMPT, saved_meta.bypass_groups.keys())
        assert primary is not None
        assert node_addresses(primary)


def test_transpile_v1_job_seed_maps_without_duplicate():
    graph = {
        "105:15": {
            "class_type": "RandomNoise",
            "inputs": {"noise_seed": 42},
        }
    }
    raw_meta = {
        "id": "test-seed",
        "name": "Test Seed",
        "category": "Test",
        "parameters": [
            {
                "key": "seed",
                "label": "Seed",
                "type": "int",
                "target": "job",
                "default": -1,
            }
        ],
    }

    v2_meta, report = transpile_v1_to_v2(graph, raw_meta)

    seed_params = [p for p in v2_meta["parameters"] if p.get("key") == "seed"]
    assert len(seed_params) == 1
    assert seed_params[0]["target"] == "node:105:15:noise_seed"
    assert seed_params[0]["role"] == ROLE_RANDOM_SEED
    assert report["unmapped"] == []
    assert report["ready_for_v2_worker"] is True

    validation = validate_workflow_meta(graph, WorkflowMeta(**{**v2_meta, "is_custom": True}))
    assert validation["has_errors"] is False


def test_transpile_dot_json_field_and_krea2_edit_runtime():
    from forgehub_backend.main import _apply_declarative_v2_params, _split_parameters
    from forgehub_backend.models import ExecuteRequest

    graph = {
        "10": {
            "class_type": "PixaromaLoraLoader",
            "inputs": {
                "LoraLoaderState": json.dumps({"version": 1, "loras": [{"name": "edit.safetensors", "on": True, "sm": 1.0}]})
            },
        },
        "20": {"class_type": "Krea2EditGroundedEncode", "inputs": {"grounding_px": 1024}},
        "21": {"class_type": "Krea2EditGroundedEncode", "inputs": {"grounding_px": 1024}},
        "30": {"class_type": "PixaromaSizes", "inputs": {"SizesState": json.dumps({"w": 1024, "h": 1024})}},
        "199": {
            "class_type": "PixaromaSaveImage",
            "inputs": {"SaveImageState": json.dumps({"version": 1, "format": "jpg"})},
        },
        "200": {"class_type": "RandomNoise", "inputs": {"noise_seed": 1}},
    }
    raw_meta = {
        "id": "krea2-edit-test",
        "name": "Krea2 Edit Test",
        "category": "Krea 2",
        "outputs": ["image"],
        "parameters": [
            {"key": "image_size", "type": "select", "target": "job", "default": "1344x768 (16:9)", "options": ["1344x768 (16:9)"]},
            {"key": "grounding_px", "type": "select", "target": "job", "default": "0.5MP", "options": ["0.5MP"]},
            {"key": "edit_lora", "type": "bool", "target": "job", "default": True},
            {"key": "edit_lora_strength", "type": "float", "target": "job", "default": 1.0},
            {"key": "199:SaveImageState.format", "type": "select", "target": "node", "default": "jpg", "options": ["jpg", "png"]},
        ],
    }

    v2_meta, report = transpile_v1_to_v2(graph, raw_meta)
    assert report["unmapped"] == []
    assert report["ready_for_v2_worker"] is True

    meta_obj = WorkflowMeta(**{**v2_meta, "is_custom": True})
    validation = validate_workflow_meta(graph, meta_obj)
    assert validation["has_errors"] is False, validation["issues"]
    assert validation["has_warnings"] is False, validation["issues"]

    req = ExecuteRequest(
        workflow_id="krea2-edit-test",
        parameters={
            "image_size": "1344x768 (16:9)",
            "grounding_px": "0.5MP",
            "edit_lora": False,
            "edit_lora_strength": 0.6,
            "199:SaveImageState.format": "png",
        },
    )
    job_params, node_params = _split_parameters(req, meta_obj)
    _apply_declarative_v2_params(graph, meta_obj, job_params, node_params)

    save_state = json.loads(node_params["199:SaveImageState"])
    assert save_state["format"] == "png"

    lora_state = json.loads(node_params["10:LoraLoaderState"])
    assert lora_state["loras"][0]["on"] is False
    assert lora_state["loras"][0]["sm"] == 0.6

    assert node_params["20:grounding_px"] == 935
    assert node_params["21:grounding_px"] == 935


def test_target_ui_is_valid_v2_and_excluded_from_payload():
    from forgehub_backend.main import _split_parameters
    from forgehub_backend.models import ExecuteRequest

    graph = {
        "1": {"class_type": "CLIPTextEncode", "inputs": {"text": "hi"}},
        "2": {"class_type": "RandomNoise", "inputs": {"noise_seed": 1}},
        "3": {"class_type": "SaveImage", "inputs": {"images": ["1", 0]}},
    }
    raw_meta = {
        "id": "ui-target-test",
        "name": "UI Target Test",
        "category": "Test",
        "outputs": ["image"],
        "parameters": [
            {"key": "prompt", "type": "text", "target": "job"},
            {"key": "size_tier", "type": "select", "target": "ui", "default": "2MP", "options": ["1MP", "2MP"]},
        ],
    }

    v2_meta, report = transpile_v1_to_v2(graph, raw_meta)
    assert report["unmapped"] == []
    assert report["ready_for_v2_worker"] is True

    meta_obj = WorkflowMeta(**{**v2_meta, "is_custom": True})
    validation = validate_workflow_meta(graph, meta_obj)
    assert validation["has_errors"] is False, validation["issues"]
    assert validation["has_warnings"] is False, validation["issues"]

    req = ExecuteRequest(
        workflow_id="ui-target-test",
        parameters={"prompt": "cat", "size_tier": "2MP"},
    )
    job_params, node_params = _split_parameters(req, meta_obj)
    assert "size_tier" not in job_params
    assert "size_tier" not in node_params
