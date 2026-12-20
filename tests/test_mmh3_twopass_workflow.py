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


def test_mmh3_twopass_v2_validates_and_is_v2_ready():
    wf = json.loads((WORKFLOWS_DIR / "MiniMaxH3-TwoPass-V2.json").read_text(encoding="utf-8"))
    meta_raw = json.loads((WORKFLOWS_DIR / "MiniMaxH3-TwoPass-V2.meta.json").read_text(encoding="utf-8"))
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
        "images": ["20:image", "21:image", "22:image", "25:image", "26:image"],
        "video": ["23:video"],
        "audio": ["24:audio"],
    }


@pytest.mark.asyncio
async def test_mmh3_twopass_v2_fl2va_only_and_hybrid_modes():
    wf = json.loads((WORKFLOWS_DIR / "MiniMaxH3-TwoPass-V2.json").read_text(encoding="utf-8"))
    meta = WorkflowMeta(
        **json.loads((WORKFLOWS_DIR / "MiniMaxH3-TwoPass-V2.meta.json").read_text(encoding="utf-8"))
    )

    class _FakeBackend:
        def __init__(self, captured: dict[str, Any]):
            self._captured = captured

        async def queue(self, workflow, node_params, job_input, **kwargs):
            self._captured["node_params"] = dict(node_params)
            self._captured["job_input"] = dict(job_input)
            return "job-v2"

    # 1. FL2VA-only (start_image + end_image, no R2VA)
    cap_fl2v: dict[str, Any] = {}
    req_fl2v = ExecuteRequest(
        workflow_id=meta.id,
        parameters={
            "prompt": "Camera pushes in smoothly from start to end.",
            "enable_start_frame": True,
            "enable_end_frame": True,
        },
        images=["first.png", "last.png"],
        media_slots={
            "start_image": ["first.png"],
            "end_image": ["last.png"],
        },
    )
    await _submit_single_job(_FakeBackend(cap_fl2v), wf, meta, req_fl2v, "ep-test")
    ji_fl2v = cap_fl2v["job_input"]
    assert ji_fl2v["patch_mode"] == "media_only"
    assert ji_fl2v["images"] == ["first.png", "last.png"]
    assert ji_fl2v["media_targets"]["images"] == ["25:image", "26:image"]
    assert not ({"32", "40", "42", "47"} & set(ji_fl2v.get("bypass_nodes", [])))

    # 2. R2VA-only (refs only, start/end toggles off)
    cap_r2v: dict[str, Any] = {}
    req_r2v = ExecuteRequest(
        workflow_id=meta.id,
        parameters={
            "prompt": "<Picture 1> and <Picture 2> walking.",
            "enable_start_frame": False,
            "enable_end_frame": False,
        },
        images=["ref1.png", "ref2.png"],
        media_slots={
            "images": ["ref1.png", "ref2.png"],
        },
    )
    await _submit_single_job(_FakeBackend(cap_r2v), wf, meta, req_r2v, "ep-test")
    ji_r2v = cap_r2v["job_input"]
    assert ji_r2v["media_targets"]["images"] == ["20:image", "21:image"]
    assert {"32", "40", "42", "47"}.issubset(set(ji_r2v["bypass_nodes"]))

    # 3. Hybrid R2VA + FL2VA
    cap_hyb: dict[str, Any] = {}
    req_hyb = ExecuteRequest(
        workflow_id=meta.id,
        parameters={
            "prompt": "<Picture 1> moves from start frame to end frame.",
            "enable_start_frame": True,
            "enable_end_frame": True,
        },
        images=["ref1.png", "first.png", "last.png"],
        media_slots={
            "images": ["ref1.png"],
            "start_image": ["first.png"],
            "end_image": ["last.png"],
        },
    )
    await _submit_single_job(_FakeBackend(cap_hyb), wf, meta, req_hyb, "ep-test")
    ji_hyb = cap_hyb["job_input"]
    assert ji_hyb["media_targets"]["images"] == ["20:image", "25:image", "26:image"]
    assert not ({"32", "40", "42", "47"} & set(ji_hyb.get("bypass_nodes", [])))


def test_mmh3_twopass_v2_bypass_rewiring_all_combinations():
    from forgehub_backend.executor import _bypass_nodes

    wf = json.loads((WORKFLOWS_DIR / "MiniMaxH3-TwoPass-V2.json").read_text(encoding="utf-8"))

    # Both bypassed -> 33 and 43 point directly to 30
    g_none = _bypass_nodes(wf, ["32", "42", "40", "47"])
    assert g_none["33"]["inputs"]["conditioning"] == ["30", 0]
    assert g_none["43"]["inputs"]["conditioning"] == ["30", 0]

    # Only end_frame bypassed -> 33 points to 32, 43 points to 42
    g_start = _bypass_nodes(wf, ["40", "47"])
    assert g_start["33"]["inputs"]["conditioning"] == ["32", 0]
    assert g_start["43"]["inputs"]["conditioning"] == ["42", 0]

    # Only start_frame bypassed -> 40 and 47 point to 30, 33->40, 43->47
    g_end = _bypass_nodes(wf, ["32", "42"])
    assert g_end["40"]["inputs"]["positive"] == ["30", 0]
    assert g_end["33"]["inputs"]["conditioning"] == ["40", 0]
    assert g_end["47"]["inputs"]["positive"] == ["30", 0]
    assert g_end["43"]["inputs"]["conditioning"] == ["47", 0]

    # Neither bypassed -> full chain 30 -> 32 -> 40 -> 33 and 30 -> 42 -> 47 -> 43
    g_both = _bypass_nodes(wf, [])
    assert g_both["32"]["inputs"]["positive"] == ["30", 0]
    assert g_both["40"]["inputs"]["positive"] == ["32", 0]
    assert g_both["33"]["inputs"]["conditioning"] == ["40", 0]
    assert g_both["42"]["inputs"]["positive"] == ["30", 0]
    assert g_both["47"]["inputs"]["positive"] == ["42", 0]
    assert g_both["43"]["inputs"]["conditioning"] == ["47", 0]



@pytest.mark.asyncio
async def test_submit_single_job_persists_media_slots_when_not_media_only():
    wf = {"1": {"class_type": "CLIPTextEncode", "inputs": {"text": ""}}}
    meta = WorkflowMeta(
        id="runpod-multi-img-non-media-only",
        name="RunPod Multi Image",
        category="Test",
        description="",
        provider="runpod",
        schema_version=1,
        parameters=[
            {"key": "prompt", "type": "text", "target": "node:1:text"},
            {"key": "images", "type": "images", "target": "job"},
            {"key": "start_image", "type": "images", "target": "job"},
        ],
        outputs=["images"],
    )
    captured: dict[str, Any] = {}

    class _FakeStore:
        def create_job(self, rec):
            captured["record"] = rec

    class _FakeBackend:
        def __init__(self):
            self.store = _FakeStore()

        async def queue(self, workflow, node_params, job_input, **kwargs):
            captured["queue_kwargs"] = dict(kwargs)
            return "job-non-media-only-1"

    req = ExecuteRequest(
        workflow_id=meta.id,
        parameters={"prompt": "hello"},
        images=["a.png", "b.png"],
        media_slots={"images": ["a.png"], "start_image": ["b.png"]},
    )

    job_id = await _submit_single_job(
        _FakeBackend(),
        wf,
        meta,
        req,
        "ep-test",
    )
    assert job_id == "job-non-media-only-1"
    assert captured["queue_kwargs"]["job_meta"]["inputs"]["media_slots"] == {
        "images": ["a.png"],
        "start_image": ["b.png"],
    }
