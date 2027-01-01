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
    by_key = {p["key"]: p for p in params}
    assert set(by_key) == {"images", "images_2", "audio"}
    assert by_key["images"]["target"] == "node:10:image"
    assert by_key["images_2"]["target"] == "node:20:image"
    assert by_key["audio"]["target"] == "node:30:audio"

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
        "99": {"class_type": "SaveImage", "inputs": {"images": ["10", 0]}},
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
    # Node 10 had empty slot -> pruned from graph so template default is not used
    assert "10" not in graph_out
    # Node 20 receives core/ASSET
    assert graph_out["20"]["inputs"]["image"]["__type"] == "core/ASSET"
    assert graph_out["20"]["inputs"]["image"]["info"]["file_path"] == "only_second_img.bin"
    # Node 30 receives core/ASSET (not raw string "voice_clip")
    assert graph_out["30"]["inputs"]["audio"]["__type"] == "core/ASSET"
    assert graph_out["30"]["inputs"]["audio"]["info"]["file_path"] == "voice_clip.bin"


@pytest.mark.asyncio
async def test_submit_comfy_cloud_prunes_empty_second_image_and_preserves_on_next_run(tmp_path: Path, monkeypatch):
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
            return {"id": f"cc_job_{len(submitted_graphs)}"}

    monkeypatch.setattr(backend, "_comfy_client_for", lambda base_url: _FakeCC())
    monkeypatch.setattr(backend, "_start_monitor", lambda job_id, initial_delay=0.0: None)

    wf = {
        "470": {"class_type": "LoadImage", "inputs": {"image": "portrait_model_denim.png"}},
        "475": {"class_type": "LoadImage", "inputs": {"image": "clothing_light_blue_denim_shirt.png"}},
        "476": {"class_type": "PixaromaImageInfo", "inputs": {"image_info": ["475", 1]}},
        "459:474": {
            "class_type": "TextEncodeQwenImage21",
            "inputs": {
                "clip": ["459:453", 0],
                "prompt": "test",
                "images.image_1": ["470", 0],
                "images.image_2": ["475", 0],
                "vae": ["459:454", 0],
            },
        },
        "459:485": {
            "class_type": "BatchImagesNode",
            "inputs": {
                "images.image0": ["470", 0],
                "images.image1": ["475", 0],
            },
        },
    }
    meta = WorkflowMeta(
        id="qweb-edit",
        name="Qweb Edit",
        provider="comfy_cloud",
        schema_version=2,
        parameters=[
            {"key": "images", "type": "images", "target": "node:470:image", "role": "media_image"},
            {"key": "images_2", "type": "images", "target": "node:475:image", "role": "media_image"},
        ],
    )

    # Run 1: only first image submitted -> node 475 & its downstream links + emptied 476 are pruned
    req_one = ExecuteRequest(
        workflow_id="qweb-edit",
        media_slots={"images": ["person_a"]},
    )
    await _submit_single_job(backend, wf, meta, req_one, "")
    g1 = submitted_graphs[-1]
    assert g1["470"]["inputs"]["image"]["__type"] == "core/ASSET"
    assert g1["470"]["inputs"]["image"]["info"]["file_path"] == "person_a.bin"
    assert "475" not in g1
    assert "476" not in g1
    assert "images.image_1" in g1["459:474"]["inputs"]
    assert "images.image_2" not in g1["459:474"]["inputs"]
    assert "images.image0" in g1["459:485"]["inputs"]
    assert "images.image1" not in g1["459:485"]["inputs"]

    # Run 2: both images submitted -> original template intact, both loaders patched
    req_two = ExecuteRequest(
        workflow_id="qweb-edit",
        media_slots={"images": ["person_a"], "images_2": ["shirt_b"]},
    )
    await _submit_single_job(backend, wf, meta, req_two, "")
    g2 = submitted_graphs[-1]
    assert "475" in g2
    assert "476" in g2
    assert g2["470"]["inputs"]["image"]["info"]["file_path"] == "person_a.bin"
    assert g2["475"]["inputs"]["image"]["info"]["file_path"] == "shirt_b.bin"
    assert g2["459:474"]["inputs"]["images.image_2"] == ["475", 0]
    assert g2["459:485"]["inputs"]["images.image1"] == ["475", 0]


@pytest.mark.asyncio
async def test_comfy_cloud_client_delete_asset(monkeypatch):
    from forgehub_backend.comfy_cloud_client import ComfyCloudClient

    client = ComfyCloudClient(api_key="cc_key", base_url="https://cloud.comfy.org")
    calls: list[tuple[str, str]] = []

    class _FakeResp:
        def __init__(self, status: int, ok: bool, body: str = ""):
            self.status = status
            self.ok = ok
            self._body = body

        async def text(self) -> str:
            return self._body

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

    statuses = [(204, True, ""), (404, False, "not found"), (500, False, "boom")]

    class _FakeSession:
        def request(self, method: str, url: str):
            calls.append((method, url))
            st, ok, body = statuses.pop(0)
            return _FakeResp(st, ok, body)

    async def _fake_session():
        return _FakeSession()

    monkeypatch.setattr(client, "_session_or_new", _fake_session)

    assert await client.delete_asset("") is False
    assert await client.delete_asset("asset-1") is True
    assert await client.delete_asset("asset-1") is True
    with pytest.raises(RuntimeError, match="500"):
        await client.delete_asset("asset-err")
    assert calls == [
        ("DELETE", "https://cloud.comfy.org/api/v2/assets/asset-1"),
        ("DELETE", "https://cloud.comfy.org/api/v2/assets/asset-1"),
        ("DELETE", "https://cloud.comfy.org/api/v2/assets/asset-err"),
    ]


@pytest.mark.asyncio
async def test_remote_media_cleanup_outputs_all_resume_and_error_guards(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "comfy_cloud_api_key", "cc_key")
    monkeypatch.setattr(SETTINGS, "comfy_cloud_remote_cleanup", "off")
    monkeypatch.setattr(
        "forgehub_backend.executor._resolve_media_bytes",
        lambda item, default_name: (b"inbytes", f"{item}.png", "image/png"),
    )

    def _fake_save_output_url(filename, url, **kwargs):
        if "fail_dl" in url:
            raise RuntimeError("network error")
        out_file = tmp_path / filename
        out_file.write_bytes(b"PNG_OUT_BYTES")
        return out_file

    monkeypatch.setattr("forgehub_backend.executor.save_output_url", _fake_save_output_url)
    monkeypatch.setattr("forgehub_backend.executor.thumb_url", lambda name, **_: f"/thumbs/{name}")

    deleted_assets: list[str] = []
    fail_delete_for: set[str] = set()

    class _FakeCC:
        api_key = "cc_key"
        base_url = "https://cloud.comfy.org"

        def auth_headers(self):
            return {"Authorization": "Bearer cc_key"}

        def asset_content_url(self, aid: str) -> str:
            return f"{self.base_url}/api/v2/assets/{aid}/content"

        async def upload_asset(self, data: bytes, filename: str, content_type: str = "application/octet-stream"):
            return {"id": f"in_{filename}", "file_path": filename}

        async def submit_job(self, prompt_graph, idempotency_key=None, extra_data=None):
            return {"id": f"cc_job_{len(submitted_jobs) + 1}"}

        async def get_job_status(self, job_id: str):
            return status_by_job[job_id]

        async def delete_asset(self, asset_id: str) -> bool:
            if asset_id in fail_delete_for:
                raise RuntimeError("delete failed")
            deleted_assets.append(asset_id)
            return True

    submitted_jobs: list[str] = []
    status_by_job: dict[str, dict] = {}
    db_path = tmp_path / "jobs.db"
    store = JobStore(db_path)
    backend = RunPodServerlessBackend(store=store, auto_monitor=False)
    monkeypatch.setattr(backend, "_comfy_client_for", lambda base_url: _FakeCC())

    wf = {"10": {"class_type": "LoadImage", "inputs": {"image": "orig.png"}}}
    meta_outputs = WorkflowMeta(
        id="wf-out",
        name="WF Out",
        provider="comfy_cloud",
        schema_version=2,
        remote_media_cleanup="outputs",
        parameters=[{"key": "images", "type": "images", "target": "node:10:image", "role": "media_image"}],
    )

    # 1) outputs-only: deletes output asset, keeps input asset, clears remote_url, sets remote_deleted=True
    req1 = ExecuteRequest(workflow_id="wf-out", media_slots={"images": ["img1"]})
    jid1 = await _submit_single_job(backend, wf, meta_outputs, req1, "")
    submitted_jobs.append(jid1)
    status_by_job[jid1] = {
        "id": jid1,
        "status": "completed",
        "outputs": [{"asset_id": "out_1", "filename": "out1.png", "kind": "image"}],
    }
    res1 = await backend._poll_once(jid1)
    assert res1.status == "success"
    assert res1.outputs[0].remote_url is None
    assert deleted_assets == ["out_1"]
    rec1 = store.get_job(jid1, check_files=False)
    assert rec1 is not None and rec1.outputs[0].remote_deleted is True

    # 2) all + restart persistence: new backend resumes job from SQLite and deletes both output & input
    deleted_assets.clear()
    meta_all = meta_outputs.model_copy(update={"id": "wf-all", "remote_media_cleanup": "all"})
    jid2 = await _submit_single_job(backend, wf, meta_all, req1, "")
    submitted_jobs.append(jid2)
    status_by_job[jid2] = {
        "id": jid2,
        "status": "completed",
        "outputs": [{"asset_id": "out_2", "filename": "out2.png", "kind": "image"}],
    }
    backend_restarted = RunPodServerlessBackend(store=JobStore(db_path), auto_monitor=False)
    monkeypatch.setattr(backend_restarted, "_comfy_client_for", lambda base_url: _FakeCC())
    resumed = await backend_restarted.resume_active_jobs()
    assert resumed >= 1
    res2 = await backend_restarted._poll_once(jid2)
    assert res2.status == "success"
    assert deleted_assets == ["out_2", "in_img1.png"]

    # 3) download failure: nothing deleted remotely
    deleted_assets.clear()
    jid3 = await _submit_single_job(backend, wf, meta_all, req1, "")
    submitted_jobs.append(jid3)
    status_by_job[jid3] = {
        "id": jid3,
        "status": "completed",
        "outputs": [{"asset_id": "out_3", "filename": "out3.png", "download_url": "https://cloud.comfy.org/fail_dl"}],
    }
    res3 = await backend._poll_once(jid3)
    assert res3.status == "error"
    assert deleted_assets == []

    # 4) best-effort delete failure: job still succeeds
    deleted_assets.clear()
    fail_delete_for.add("out_4")
    jid4 = await _submit_single_job(backend, wf, meta_outputs, req1, "")
    submitted_jobs.append(jid4)
    status_by_job[jid4] = {
        "id": jid4,
        "status": "completed",
        "outputs": [{"asset_id": "out_4", "filename": "out4.png", "kind": "image"}],
    }
    res4 = await backend._poll_once(jid4)
    assert res4.status == "success"
    assert res4.outputs[0].remote_url is not None

    # 5) Settings inheritance: None inherits SETTINGS.comfy_cloud_remote_cleanup
    deleted_assets.clear()
    fail_delete_for.clear()
    monkeypatch.setattr(SETTINGS, "comfy_cloud_remote_cleanup", "outputs")
    meta_inherit = meta_outputs.model_copy(update={"id": "wf-inh", "remote_media_cleanup": None})
    jid5 = await _submit_single_job(backend, wf, meta_inherit, req1, "")
    submitted_jobs.append(jid5)
    status_by_job[jid5] = {
        "id": jid5,
        "status": "completed",
        "outputs": [{"asset_id": "out_5", "filename": "out5.png", "kind": "image"}],
    }
    res5 = await backend._poll_once(jid5)
    assert res5.status == "success"
    assert deleted_assets == ["out_5"]
