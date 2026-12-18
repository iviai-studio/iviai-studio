"""Tests for MiniMaxH3-TwoPass-R2VA workflow integration and UI-to-API bypass handling."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from forgehub_backend.main import _submit_single_job
from forgehub_backend.models import ExecuteRequest, WorkflowMeta
from forgehub_backend.param_roles import runpod_media_only_plan
from forgehub_backend.workflow_inspector import ui_to_api, validate_workflow_meta

WORKFLOWS_DIR = Path(__file__).resolve().parents[1] / "workflows"


def test_mmh3_twopass_workflow_validates_and_is_v2_ready():
    wf = json.loads((WORKFLOWS_DIR / "MiniMaxH3-TwoPass-R2VA.json").read_text(encoding="utf-8"))
    meta_raw = json.loads((WORKFLOWS_DIR / "MiniMaxH3-TwoPass-R2VA.meta.json").read_text(encoding="utf-8"))
    meta = WorkflowMeta(**meta_raw)

    assert meta.schema_version == 2
    assert meta.is_custom is False

    val = validate_workflow_meta(wf, meta)
    assert val["valid"] is True, val["issues"]
    assert val["has_errors"] is False, val["issues"]
    assert val["has_warnings"] is False, val["issues"]

    eligible, media_targets = runpod_media_only_plan(meta)
    assert eligible is True
    assert media_targets == {
        "images": ["20:image", "21:image", "22:image", "25:image"],
        "video": ["23:video"],
        "audio": ["24:audio"],
    }


@pytest.mark.asyncio
async def test_mmh3_twopass_aligns_sparse_media_slots_and_bypass_overrides():
    wf = json.loads((WORKFLOWS_DIR / "MiniMaxH3-TwoPass-R2VA.json").read_text(encoding="utf-8"))
    meta = WorkflowMeta(
        **json.loads((WORKFLOWS_DIR / "MiniMaxH3-TwoPass-R2VA.meta.json").read_text(encoding="utf-8"))
    )
    captured: dict[str, Any] = {}

    class _FakeBackend:
        async def queue(self, workflow, node_params, job_input, **kwargs):
            captured["node_params"] = dict(node_params)
            captured["job_input"] = dict(job_input)
            return "job-twopass-1"

    class _FakeStore:
        def create_job(self, rec):
            captured["record"] = rec

    req = ExecuteRequest(
        workflow_id=meta.id,
        parameters={
            "prompt": "A cinematic shot of <Picture 1> walking in the rain.",
            "enable_i2v_guide": True,
            "enable_rife": False,
            "enable_film_grain": False,
            "enable_lora": False,
            "enable_sigma_shift": False,
        },
        images=["ref1.png", "frame0.png"],
        media_slots={
            "images": ["ref1.png"],
            "start_image": ["frame0.png"],
        },
    )

    job_id = await _submit_single_job(
        _FakeBackend(),
        wf,
        meta,
        req,
        "ep-test",
    )
    assert job_id == "job-twopass-1"

    ji = captured["job_input"]
    np = captured["node_params"]
    assert ji["patch_mode"] == "media_only"
    assert ji["images"] == ["ref1.png", "frame0.png"]
    assert ji["media_targets"]["images"] == ["20:image", "25:image"]
    # i2v_guide enabled => 32, 42 NOT bypassed; rife + film_grain + lora + sigma_shift bypassed
    assert "32" not in ji["bypass_nodes"]
    assert "42" not in ji["bypass_nodes"]
    assert set(["5", "8", "52", "53", "54"]).issubset(set(ji["bypass_nodes"]))
    # RIFE disabled => 48 / 2 = 24 fps
    assert np["60:frame_rate"] == 24


def test_ui_to_api_skips_rgthree_and_yaw_nodes_and_bypasses_mode_4():
    ui_graph = {
        "nodes": [
            {
                "id": 1,
                "type": "LoadImage",
                "mode": 0,
                "inputs": [],
                "outputs": [{"name": "IMAGE", "type": "IMAGE", "links": [10]}],
                "widgets_values": ["a.png", "image"],
            },
            {
                "id": 2,
                "type": "ColorCorrectGPU",
                "mode": 4,  # bypassed -> must pass through IMAGE
                "inputs": [{"name": "image", "type": "IMAGE", "link": 10}],
                "outputs": [{"name": "image", "type": "IMAGE", "links": [11]}],
                "widgets_values": [0, 0, 5, 5, 0, 1.1],
            },
            {
                "id": 3,
                "type": "ImageSharpen",
                "mode": 4,  # chained bypass -> must pass through transitively
                "inputs": [{"name": "image", "type": "IMAGE", "link": 11}],
                "outputs": [{"name": "IMAGE", "type": "IMAGE", "links": [12]}],
                "widgets_values": [1, 0.4, 0.3],
            },
            {
                "id": 4,
                "type": "SaveImage",
                "mode": 0,
                "inputs": [{"name": "images", "type": "IMAGE", "link": 12}],
                "outputs": [],
                "widgets_values": ["out"],
            },
            {
                "id": 5,
                "type": "Fast Groups Muter (rgthree)",
                "mode": 0,
                "inputs": [],
                "outputs": [],
            },
            {
                "id": 6,
                "type": "YAWSettingsImporter",
                "mode": 0,
                "inputs": [],
                "outputs": [],
            },
            {
                "id": 7,
                "type": "Label (rgthree)",
                "mode": 0,
                "inputs": [],
                "outputs": [],
            },
        ],
        "links": [
            [10, 1, 0, 2, 0, "IMAGE"],
            [11, 2, 0, 3, 0, "IMAGE"],
            [12, 3, 0, 4, 0, "IMAGE"],
        ],
    }

    object_info = {
        "LoadImage": {"input": {"required": {"image": [["a.png"]]}}},
        "SaveImage": {"input": {"required": {"images": ["IMAGE"], "filename_prefix": ["STRING"]}}},
    }
    api_graph, warnings = ui_to_api(ui_graph, object_info=object_info)
    assert warnings == []
    assert set(api_graph.keys()) == {"1", "4"}
    assert api_graph["4"]["inputs"]["images"] == ["1", 0]
