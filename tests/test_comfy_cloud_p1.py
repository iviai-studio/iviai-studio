"""Tests for Comfy Cloud P1 backlog items:
1. extra_data / Partner Nodes (api_key_comfy_org)
2. Target-directed media patching (LoadImage / LoadVideo / LoadAudio)
"""

import json
from pathlib import Path
from unittest.mock import AsyncMock

import pytest

from forgehub_backend.comfy_cloud_client import ComfyCloudClient
from forgehub_backend.config import SETTINGS
from forgehub_backend.executor import RunPodServerlessBackend, _upload_and_patch_comfy_cloud_media
from forgehub_backend.job_store import JobStore
from forgehub_backend.main import _submit_single_job
from forgehub_backend.models import ExecuteRequest, WorkflowMeta
from forgehub_backend.workflow_inspector import inspect_workflow, validate_workflow_meta


@pytest.mark.asyncio
async def test_submit_job_extra_data_omitted_by_default_and_sent_when_provided():
    client = ComfyCloudClient(api_key="comfyui_secret_123", base_url="https://cloud.comfy.org")
    captured: list[dict] = []

    async def _fake_request(method, path, **kwargs):
        captured.append({"method": method, "path": path, "json": kwargs.get("json")})
        return {"id": "job_1"}

    client._request = _fake_request  # type: ignore[method-assign]

    await client.submit_job({"1": {"class_type": "KSampler", "inputs": {}}})
    assert captured[-1]["json"] == {"workflow": {"1": {"class_type": "KSampler", "inputs": {}}}}
    assert "extra_data" not in captured[-1]["json"]

    await client.submit_job(
        {"1": {"class_type": "GeminiNode", "inputs": {}}},
        extra_data={"api_key_comfy_org": "comfyui_secret_123"},
    )
    assert captured[-1]["json"]["extra_data"] == {"api_key_comfy_org": "comfyui_secret_123"}


@pytest.mark.asyncio
async def test_partner_key_precedence_and_no_secret_persisted(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "comfy_cloud_api_key", "comfyui_super_secret_key")
    monkeypatch.setattr(SETTINGS, "comfy_cloud_base_url", "https://cloud.comfy.org")

    store = JobStore(tmp_path / "jobs.db")
    backend = RunPodServerlessBackend(store=store)
    submitted_extra: list[dict | None] = []

    class _FakeCC:
        api_key = "comfyui_super_secret_key"
        base_url = "https://cloud.comfy.org"

        async def submit_job(self, prompt_graph, idempotency_key=None, extra_data=None):
            submitted_extra.append(extra_data)
            return {"id": f"cc_job_{len(submitted_extra)}"}

    fake_cc = _FakeCC()
    monkeypatch.setattr(backend, "_comfy_client_for", lambda base_url: fake_cc)
    monkeypatch.setattr(backend, "_start_monitor", lambda job_id, initial_delay=0.0: None)

    wf = {"1": {"class_type": "CLIPTextEncode", "inputs": {"text": "hi"}}}

    # 1. Global False + meta None -> no extra_data
    monkeypatch.setattr(SETTINGS, "comfy_cloud_send_partner_key", False)
    meta_inherit = WorkflowMeta(id="w1", name="W1", provider="comfy_cloud", send_comfy_org_key=None)
    jid1 = await _submit_single_job(backend, wf, meta_inherit, ExecuteRequest(workflow_id="w1"), "")
    assert submitted_extra[-1] is None

    # 2. Global False + meta True -> extra_data sent
    meta_true = WorkflowMeta(id="w2", name="W2", provider="comfy_cloud", send_comfy_org_key=True)
    jid2 = await _submit_single_job(backend, wf, meta_true, ExecuteRequest(workflow_id="w2"), "")
    assert submitted_extra[-1] == {"api_key_comfy_org": "comfyui_super_secret_key"}

    # 3. Global True + meta False -> no extra_data
    monkeypatch.setattr(SETTINGS, "comfy_cloud_send_partner_key", True)
    meta_false = WorkflowMeta(id="w3", name="W3", provider="comfy_cloud", send_comfy_org_key=False)
    await _submit_single_job(backend, wf, meta_false, ExecuteRequest(workflow_id="w3"), "")
    assert submitted_extra[-1] is None

    # 4. Global True + meta None -> extra_data sent
    await _submit_single_job(backend, wf, meta_inherit, ExecuteRequest(workflow_id="w1"), "")
    assert submitted_extra[-1] == {"api_key_comfy_org": "comfyui_super_secret_key"}

    # Secret must never be persisted in JobRecord or _job_meta
    for jid in (jid1, jid2):
        rec = store.get_job(jid)
        assert rec is not None
        dumped = json.dumps(rec.model_dump())
        assert "comfyui_super_secret_key" not in dumped
        assert "api_key_comfy_org" not in dumped
        assert "comfyui_super_secret_key" not in json.dumps(backend._job_meta.get(jid, {}))


def test_inspector_and_validator_detect_partner_nodes():
    graph = {
        "1": {"class_type": "GeminiImageNode", "inputs": {"prompt": "hello"}},
        "2": {"class_type": "SaveImage", "inputs": {"images": ["1", 0]}},
    }
    object_info = {
        "GeminiImageNode": {"api_node": True, "input": {"required": {"prompt": ["STRING", {}]}}},
        "SaveImage": {"api_node": False, "input": {"required": {}}},
    }

    insp = inspect_workflow(graph, object_info=object_info, provider="comfy_cloud", name="Gemini Test")
    assert any("GeminiImageNode" in w for w in insp["warnings"])

    val = validate_workflow_meta(graph, insp["draft_meta"], object_info=object_info)
    codes = {iss["code"]: iss for iss in val["issues"]}
    assert "partner_node_detected" in codes
    assert codes["partner_node_detected"]["fixable"] is True
    assert codes["partner_node_detected"]["fix"] == {"action": "enable_partner_key"}

    meta_enabled = {**insp["draft_meta"], "send_comfy_org_key": True}
    val2 = validate_workflow_meta(graph, meta_enabled, object_info=object_info)
    assert all(iss["code"] != "partner_node_detected" for iss in val2["issues"])


def test_inspect_multiple_loaders_assigns_unique_keys_and_validate_warns_ambiguous():
    graph = {
        "10": {"class_type": "LoadImage", "inputs": {"image": "a.png"}},
        "20": {"class_type": "LoadImage", "inputs": {"image": "b.png"}},
        "30": {"class_type": "LoadAudio", "inputs": {"audio": "c.wav"}},
    }
    insp = inspect_workflow(graph, provider="comfy_cloud", name="Multi Loader")
    params = insp["draft_meta"]["parameters"]
    keys = [p["key"] for p in params]
    assert keys == ["images", "images_2", "audio"]
    assert params[0]["target"] == "node:10:image"
    assert params[1]["target"] == "node:20:image"
    assert params[2]["target"] == "node:30:audio"

    val = validate_workflow_meta(graph, insp["draft_meta"])
    assert not any(iss["code"] == "duplicate_key" for iss in val["issues"])

    ambiguous_meta = {
        "id": "amb",
        "name": "Amb",
        "provider": "comfy_cloud",
        "schema_version": 2,
        "parameters": [{"key": "images", "type": "images", "target": "job", "role": "media_image"}],
    }
    val_amb = validate_workflow_meta(graph, ambiguous_meta)
    assert any(iss["code"] == "ambiguous_media_target" for iss in val_amb["issues"])


@pytest.mark.asyncio
async def test_targeted_media_patching_second_loader_subgraph_video_audio_and_dedup(monkeypatch):
    # Tiny 1x1 PNG data URL & raw bytes mocks
    monkeypatch.setattr(
        "forgehub_backend.executor._resolve_media_bytes",
        lambda item, default_name: (b"bytes-" + item.encode("utf-8"), f"{item}.bin", "application/octet-stream"),
    )

    uploaded_items: list[str] = []

    class _MockClient:
        async def upload_asset(self, data: bytes, filename: str, content_type: str = "application/octet-stream"):
            uploaded_items.append(filename)
            return {"id": f"asset_{len(uploaded_items)}", "file_path": filename}

    client = _MockClient()

    graph = {
        "10": {"class_type": "LoadImage", "inputs": {"image": "original_10.png"}},
        "20": {"class_type": "LoadImage", "inputs": {"image": "original_20.png"}},
        "129:97": {"class_type": "LoadImage", "inputs": {"image": "subgraph_orig.png"}},
        "40": {"class_type": "LoadVideo", "inputs": {"file": "orig.mp4"}},
        "41": {"class_type": "VHS_LoadVideo", "inputs": {"video": "orig_vhs.mp4"}},
        "50": {"class_type": "LoadAudio", "inputs": {"audio": "orig.wav"}},
    }

    payload = {
        "media_bindings": [
            {"kind": "images", "target": "20:image", "value": "img_for_20"},
            {"kind": "images", "target": "129:97:image", "value": "img_for_20"},  # duplicate value -> dedup upload
            {"kind": "video", "target": "41:video", "value": "vid_for_vhs"},
            {"kind": "audio", "target": "50:audio", "value": "aud_for_50"},
            {"kind": "images", "target": None, "value": "img_fallback_10"},  # should fill 10, skipping 20 & 129:97
        ]
    }

    patched = await _upload_and_patch_comfy_cloud_media(client, graph, payload)  # type: ignore[arg-type]

    assert patched["20"]["inputs"]["image"]["__type"] == "core/ASSET"
    assert patched["20"]["inputs"]["image"]["info"]["id"] == "asset_1"
    # Deduplicated upload: 129:97 reuses asset_1
    assert patched["129:97"]["inputs"]["image"]["info"]["id"] == "asset_1"
    assert len(uploaded_items) == 4  # img_for_20, vid_for_vhs, aud_for_50, img_fallback_10

    assert patched["41"]["inputs"]["video"]["__type"] == "core/ASSET"
    assert patched["40"]["inputs"]["file"] == "orig.mp4"  # untouched
    assert patched["50"]["inputs"]["audio"]["__type"] == "core/ASSET"
    assert patched["10"]["inputs"]["image"]["__type"] == "core/ASSET"
    assert patched["10"]["inputs"]["image"]["info"]["id"] == "asset_4"


@pytest.mark.asyncio
async def test_submit_single_job_media_slots_empty_first_slot_and_audio_target(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "comfy_cloud_api_key", "cc_key")
    monkeypatch.setattr(
        "forgehub_backend.executor._resolve_media_bytes",
        lambda item, default_name: (b"data", f"{item}.bin", "application/octet-stream"),
    )

    store = JobStore(tmp_path / "jobs.db")
    backend = RunPodServerlessBackend(store=store)
    submitted_graphs: list[dict] = []

    class _FakeCC:
        api_key = "cc_key"
        base_url = "https://cloud.comfy.org"

        async def upload_asset(self, data: bytes, filename: str, content_type: str = "application/octet-stream"):
            return {"id": f"aid_{filename}", "file_path": filename}

        async def submit_job(self, prompt_graph, idempotency_key=None, extra_data=None):
            submitted_graphs.append(prompt_graph)
            return {"id": "cc_targeted_1"}

    monkeypatch.setattr(backend, "_comfy_client_for", lambda base_url: _FakeCC())
    monkeypatch.setattr(backend, "_start_monitor", lambda job_id, initial_delay=0.0: None)

    wf = {
        "10": {"class_type": "LoadImage", "inputs": {"image": "keep_10.png"}},
        "20": {"class_type": "LoadImage", "inputs": {"image": "replace_20.png"}},
        "30": {"class_type": "LoadAudio", "inputs": {"audio": "replace_30.wav"}},
    }
    meta = WorkflowMeta(
        id="multi-media",
        name="Multi Media",
        provider="comfy_cloud",
        schema_version=2,
        parameters=[
            {"key": "images", "type": "images", "target": "node:10:image", "role": "media_image"},
            {"key": "images_2", "type": "images", "target": "node:20:image", "role": "media_image"},
            {"key": "audio", "type": "audio", "target": "node:30:audio", "role": "media_audio"},
        ],
    )

    req = ExecuteRequest(
        workflow_id="multi-media",
        parameters={"audio": "voice_clip"},
        images=["only_second_img"],
        media_slots={"images_2": ["only_second_img"], "audio": ["voice_clip"]},
        audio="voice_clip",
    )
    await _submit_single_job(backend, wf, meta, req, "")

    graph_out = submitted_graphs[-1]
    # Node 10 had empty slot -> stays untouched
    assert graph_out["10"]["inputs"]["image"] == "keep_10.png"
    # Node 20 receives core/ASSET
    assert graph_out["20"]["inputs"]["image"]["__type"] == "core/ASSET"
    assert graph_out["20"]["inputs"]["image"]["info"]["file_path"] == "only_second_img.bin"
    # Node 30 receives core/ASSET (not raw string "voice_clip")
    assert graph_out["30"]["inputs"]["audio"]["__type"] == "core/ASSET"
    assert graph_out["30"]["inputs"]["audio"]["info"]["file_path"] == "voice_clip.bin"
