"""Tests for Director Timeline Compiler (MiniMaxH3DirectorCS & LTXDirector)."""

import asyncio
import json
from pathlib import Path

from forgehub_backend.director_compiler import compile_director_params
from forgehub_backend.main import _submit_single_job
from forgehub_backend.models import ExecuteRequest, WorkflowMeta
from forgehub_backend.param_roles import runpod_media_only_plan
from forgehub_backend.workflow_v1_transpiler import transpile_v1_to_v2

WORKFLOWS_DIR = Path(__file__).resolve().parents[1] / "workflows"


def test_compile_minimax_director_timeline_and_submit():
    graph = json.loads((WORKFLOWS_DIR / "MiniMaxH3-Director-Legacy.json").read_text(encoding="utf-8"))
    raw_meta = json.loads((WORKFLOWS_DIR / "MiniMaxH3-Director-Legacy.meta.json").read_text(encoding="utf-8"))
    v2_meta_dict, _ = transpile_v1_to_v2(graph, raw_meta)
    meta = WorkflowMeta(**{**v2_meta_dict, "is_custom": True})

    assert runpod_media_only_plan(meta)[0] is True

    captured = {}

    class FakeBackend:
        async def queue(self, workflow, node_params, job_input, **kwargs):
            captured["node_params"] = node_params
            captured["job_input"] = job_input
            return "job-mmh3-dir"

    req = ExecuteRequest(
        workflow_id=meta.id,
        parameters={
            "prompt": "Scene one\nScene two",
            "global_prompt": "Warm lighting",
            "style": "[CINEMATIC] - cinematic look",
            "seconds": "10",
            "image_size": "1344x768 (16:9)",
            "enhance": False,
        },
        images=["AAAA" * 80],
    )
    job_id = asyncio.run(_submit_single_job(FakeBackend(), graph, meta, req, "ep-1"))
    assert job_id == "job-mmh3-dir"
    assert captured["job_input"]["patch_mode"] == "media_only"
    assert "images" not in captured["job_input"]  # embedded as b64 in timeline_data
    np = captured["node_params"]
    assert np["5:local_prompts"] == "Scene one | Scene two"
    assert np["5:segment_lengths"] == "120,120"
    assert np["5:custom_width"] == 1344
    assert np["5:custom_height"] == 768
    tdata = json.loads(np["5:timeline_data"])
    assert len(tdata["segments"]) == 2
    assert tdata["subjects"][0]["images"][0]["b64"] == "AAAA" * 80
    assert "cinematic look" in tdata["global_prompt"]


def test_compile_ltx_director_timeline_with_placeholders():
    graph = json.loads((WORKFLOWS_DIR / "LTX25-Director.json").read_text(encoding="utf-8"))
    raw_meta = json.loads((WORKFLOWS_DIR / "LTX25-Director.meta.json").read_text(encoding="utf-8"))
    v2_meta_dict, _ = transpile_v1_to_v2(graph, raw_meta)
    meta = WorkflowMeta(**{**v2_meta_dict, "is_custom": True})

    job_params = {
        "segments": "First shot | Second shot",
        "segment_seconds": "4, 6",
        "seconds": 10,
        "fps": "25",
        "enhance": "on",
        "vl_preset": "LTX › Director",
        "image_size": "1376x768 (16:9)",
    }
    node_params = {"724:local_prompts": "Global hero"}
    pre_texts = {}
    worker_imgs = asyncio.run(
        compile_director_params(graph, meta, job_params, node_params, ["img0", "img1"], pre_texts)
    )

    assert worker_imgs == ["img0", "img1"]
    assert node_params["724:frame_rate"] == 25
    assert node_params["724:segment_lengths"] == "100,150"
    assert node_params["724:duration_frames"] == 250
    assert node_params["724:custom_width"] == 1376
    assert node_params["724:custom_height"] == 768
    assert node_params["724:enhance"] is True
    tdata = json.loads(node_params["724:timeline_data"])
    assert tdata["segments"][0]["imageFile"] == "{{media:images[0]}}"
    assert tdata["segments"][1]["imageFile"] == "{{media:images[1]}}"
