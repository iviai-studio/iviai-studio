"""Tests for declarative V2 parameter primitives and RunPod object_info introspection."""

import asyncio
import json
from unittest.mock import AsyncMock, patch

from forgehub_backend.main import _apply_declarative_v2_params, _split_parameters, _submit_single_job
from forgehub_backend.models import ExecuteRequest, WorkflowMeta
from forgehub_backend.param_roles import runpod_media_only_plan
from forgehub_backend.runpod_client import RunPodClient


def _v2_meta(params, **kw):
    return WorkflowMeta(id="v2", name="V2", is_custom=True, schema_version=2, parameters=params, **kw)


def test_multi_target_text_and_prompt_modifier_merge():
    meta = _v2_meta([
        {
            "key": "prompt",
            "role": "primary_prompt",
            "type": "text",
            "target": "node:512:text",
            "targets": ["node:512:text", "node:512:populated_text"],
        },
        {"key": "style", "role": "prompt_modifier", "target": "prompt", "prepend": True},
    ])
    req = ExecuteRequest(workflow_id="v2", parameters={"prompt": "a fox", "style": "[ANIME] - anime style"})
    job_params, node_params = _split_parameters(req, meta)
    assert job_params == {}
    assert node_params == {
        "512:text": "anime style\n\na fox",
        "512:populated_text": "anime style\n\na fox",
    }
    assert runpod_media_only_plan(meta) == (True, {})


def test_invert_format_scale_and_json_field():
    wf = {
        "10": {"class_type": "QwenVL", "inputs": {"passthrough": False}},
        "20": {"class_type": "Gen", "inputs": {"duration": "5s", "length": 120}},
        "30": {"class_type": "PixaromaSeed", "inputs": {"SeedState": json.dumps({"runSeed": 1, "mode": "fixed"})}},
    }
    meta = _v2_meta([
        {"key": "enhance", "role": "enhancer_toggle", "type": "bool", "target": "node:10:passthrough", "invert": True},
        {"key": "dur", "type": "int", "target": "node:20:duration", "format": "{v}s"},
        {"key": "len", "type": "int", "target": "node:20:length", "scale": 24, "cast": "int"},
        {"key": "seed_state", "type": "int", "target": "node:30:SeedState", "json_field": "runSeed"},
    ])
    req = ExecuteRequest(workflow_id="v2", parameters={"enhance": False, "dur": 10, "len": 10, "seed_state": 42})
    job_params, node_params = _split_parameters(req, meta)
    _apply_declarative_v2_params(wf, meta, job_params, node_params)
    assert node_params["10:passthrough"] is True
    assert node_params["20:duration"] == "10s"
    assert node_params["20:length"] == 240
    assert json.loads(node_params["30:SeedState"]) == {"runSeed": 42, "mode": "fixed"}


def test_json_splits_updates_sizes_and_dropdown_and_direct_node():
    wf = {
        "10": {"class_type": "PixaromaSizes", "inputs": {"SizesState": json.dumps({"w": 1024, "h": 1024, "keep": True})}},
        "12": {"class_type": "PixaromaDropdown", "inputs": {"DropdownState": json.dumps({"type": "int", "value": "1024"})}},
        "544": {"class_type": "TextEncodeQwenImage21", "inputs": {"resolution": 1024}},
    }
    meta = _v2_meta([
        {
            "key": "image_size",
            "role": "resolution_split",
            "type": "select",
            "target": "job",
            "json_splits": [
                "node:10:SizesState#w",
                "node:10:SizesState#h",
                "node:12:DropdownState#value:max",
                "node:544:resolution:max",
            ],
        }
    ])
    assert runpod_media_only_plan(meta) == (True, {})
    req = ExecuteRequest(workflow_id="v2", parameters={"image_size": "1344x768 (16:9)"})
    job_params, node_params = _split_parameters(req, meta)
    _apply_declarative_v2_params(wf, meta, job_params, node_params)
    assert job_params == {}
    assert json.loads(node_params["10:SizesState"]) == {"w": 1344, "h": 768, "keep": True}
    assert json.loads(node_params["12:DropdownState"]) == {"type": "int", "value": "1344"}
    assert node_params["544:resolution"] == 1344


def test_option_patches_and_bypass_group_overrides_via_submit():
    wf = {
        "1": {"class_type": "Unet", "inputs": {"unet_name": "old.safetensors", "steps": 20}},
        "2": {"class_type": "SigmaShift", "inputs": {"model": ["1", 0]}},
        "3": {"class_type": "RIFE", "inputs": {"frames": ["2", 0], "multiplier": 2}},
        "4": {"class_type": "VHS_VideoCombine", "inputs": {"images": ["3", 0], "frame_rate": 48}},
    }
    meta = _v2_meta(
        [
            {
                "key": "config",
                "type": "select",
                "target": "job",
                "option_patches": {
                    "prism_dmad_fl2va_r2va": {
                        "nodes": {"node:1:unet_name": "PRISM_DMAD_PDMD_int8.safetensors", "node:1:steps": 8},
                        "bypass_groups": {"sigma": False},
                    }
                },
            },
            {"key": "enable_rife", "role": "bypass_toggle", "type": "bool", "target": "bypass_group:rife"},
        ],
        bypass_groups={"sigma": ["2"], "rife": ["3"]},
        bypass_group_overrides={"rife": {"node:4:frame_rate": {"divide": 2}}},
    )
    assert runpod_media_only_plan(meta)[0] is True

    captured = {}

    class FakeBackend:
        async def queue(self, workflow, node_params, job_input, **kwargs):
            captured["node_params"] = node_params
            captured["job_input"] = job_input
            return "job-1"

    req = ExecuteRequest(
        workflow_id="v2",
        parameters={
            "config": "[PRISM DMAD] - prism_dmad_fl2va_r2va",
            "enable_rife": False,
        },
    )
    job_id = asyncio.run(_submit_single_job(FakeBackend(), wf, meta, req, "ep-1"))
    assert job_id == "job-1"
    assert captured["node_params"]["1:unet_name"] == "PRISM_DMAD_PDMD_int8.safetensors"
    assert captured["node_params"]["1:steps"] == 8
    assert captured["node_params"]["4:frame_rate"] == 24
    assert set(captured["job_input"]["bypass_nodes"]) == {"2", "3"}
    assert captured["job_input"]["patch_mode"] == "media_only"


def test_runpod_client_get_object_info_pod_and_serverless():
    pod = RunPodClient(endpoint_id="https://abc-8000.proxy.runpod.net", api_key="k")
    with patch.object(pod, "_request", new=AsyncMock(return_value={"KSampler": {}})) as mock_req:
        res = asyncio.run(pod.get_object_info("KSampler"))
        assert res == {"KSampler": {}}
        mock_req.assert_awaited_once_with("GET", "/object_info/KSampler")

    sl = RunPodClient(endpoint_id="ep123", api_key="k")
    with patch.object(
        sl,
        "_request",
        new=AsyncMock(return_value={"status": "COMPLETED", "output": {"object_info": {"LoadImage": {}}}}),
    ) as mock_req:
        res = asyncio.run(sl.get_object_info())
        assert res == {"LoadImage": {}}
        mock_req.assert_awaited_once_with("POST", "/runsync", json={"input": {"action": "object_info"}})
