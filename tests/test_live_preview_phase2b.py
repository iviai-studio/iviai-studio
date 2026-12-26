import base64
import pytest
from fastapi.testclient import TestClient

from forgehub_backend.config import SETTINGS
from forgehub_backend.executor import RunPodServerlessBackend
from forgehub_backend.files import get_storage_cleanup_summary
from forgehub_backend.main import app
from forgehub_backend.workflow_inspector import detect_live_preview_candidates, validate_workflow_meta


def test_detect_live_preview_candidates_and_orphan_warning():
    graph = {
        "10": {"class_type": "UNETLoader", "inputs": {"unet_name": "m.safetensors"}},
        "14": {"class_type": "KSampler", "inputs": {"model": ["10", 0], "steps": 20}},
        "20": {"class_type": "VHS_VideoCombine", "inputs": {"images": ["14", 0]}},
    }
    cands = detect_live_preview_candidates(graph)
    assert len(cands["samplers"]) == 1
    assert cands["samplers"][0]["node_id"] == "14"
    assert cands["samplers"][0]["model_input"] == "model"
    assert len(cands["intermediate_nodes"]) == 1
    assert cands["intermediate_nodes"][0]["node_id"] == "20"

    res = validate_workflow_meta(
        graph,
        {
            "id": "wf",
            "name": "WF",
            "schema_version": 2,
            "parameters": [],
            "live_preview": {
                "enabled": True,
                "mode": "video_kj",
                "target_node_id": "999",
            },
        },
    )
    codes = [i["code"] for i in res["issues"]]
    assert "live_preview_orphan_target" in codes


@pytest.mark.asyncio
async def test_preview_ingestion_serving_cleanup_and_storage_summary(tmp_path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    fake_jpeg = b"\xff\xd8\xff\xe0FAKEJPEG"
    b64_img = base64.b64encode(fake_jpeg).decode()

    class PreviewClient:
        async def run(self, payload):
            return "job-pv"

        async def status(self, job_id):
            return {
                "id": job_id,
                "status": "IN_PROGRESS",
                "progress": {
                    "stage": "sampling",
                    "step": 3,
                    "total_steps": 10,
                    "progress_pct": 30,
                    "preview": {
                        "seq": 2,
                        "media_type": "image",
                        "mime_type": "image/jpeg",
                        "b64": b64_img,
                    },
                },
            }

    backend = RunPodServerlessBackend(client=PreviewClient(), auto_monitor=False)
    await backend.queue({}, {}, {"workflow": "wf.json"})
    st = await backend._poll_once("job-pv")
    assert st.progress is not None
    assert st.progress.preview is not None
    assert st.progress.preview.seq == 2
    assert st.progress.preview.url == "/jobs/job-pv/preview?seq=2"

    # Storage cleanup summary accounts for previews
    summary = get_storage_cleanup_summary(backend.store, tmp_path / "settings.json")
    assert summary["categories"]["previews"]["files"] == 1
    assert summary["categories"]["previews"]["bytes"] == len(fake_jpeg)

    with TestClient(app) as client:
        r = client.get("/jobs/job-pv/preview?download=1")
        assert r.status_code == 200
        assert r.content == fake_jpeg
        assert "attachment" in r.headers.get("content-disposition", "")

    # Cleanup removes preview directory
    backend._cleanup_job_runtime("job-pv")
    assert not (tmp_path / "previews" / "job-pv").exists()


@pytest.mark.asyncio
async def test_live_preview_disabled_propagates_and_suppresses_ingestion(tmp_path, monkeypatch):
    from forgehub_backend.main import _submit_single_job
    from forgehub_backend.models import ExecuteRequest, WorkflowMeta
    from forgehub_backend.job_store import JobStore

    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    store = JobStore(tmp_path / "jobs.db")
    captured_payloads = []

    class FakeRunPodClient:
        async def run(self, payload):
            captured_payloads.append(dict(payload))
            return "job-lp-off"

    backend = RunPodServerlessBackend(client=FakeRunPodClient(), store=store, auto_monitor=False)
    monkeypatch.setattr(backend, "_client_for", lambda ep: FakeRunPodClient())
    meta = WorkflowMeta(id="wf-auto", name="WF Auto", schema_version=2, parameters=[])
    wf = {"1": {"class_type": "KSampler", "inputs": {}}}

    jid = await _submit_single_job(
        backend,
        wf,
        meta,
        ExecuteRequest(workflow_id="wf-auto", live_preview=False),
        "ep-1",
    )
    assert jid == "job-lp-off"
    assert captured_payloads[0]["live_preview"] == {"enabled": False}

    # Ingesting progress with preview bytes must keep step/pct but drop preview
    fake_jpeg = b"\xff\xd8\xff\xe0FAKEJPEG"
    await backend._ingest_progress(
        jid,
        {
            "stage": "sampling",
            "step": 4,
            "total_steps": 10,
            "progress_pct": 40,
            "preview": {
                "seq": 1,
                "media_type": "image",
                "mime_type": "image/jpeg",
                "b64": base64.b64encode(fake_jpeg).decode(),
            },
        },
    )
    prog = backend.get_progress(jid)
    assert prog is not None
    assert prog.progress_pct == 40
    assert prog.preview is None

    # Public endpoint must never receive live_preview in payload
    captured_payloads.clear()
    meta_pub = WorkflowMeta(id="wf-pub", name="WF Pub", schema_version=2, public_endpoint=True, parameters=[])
    await _submit_single_job(
        backend,
        {},
        meta_pub,
        ExecuteRequest(workflow_id="wf-pub", live_preview=False),
        "ep-pub",
    )
    assert "live_preview" not in captured_payloads[0]


@pytest.mark.asyncio
async def test_comfy_cloud_live_preview_disabled_sends_preview_method_none(tmp_path, monkeypatch):
    from forgehub_backend.main import _submit_single_job
    from forgehub_backend.models import ExecuteRequest, WorkflowMeta
    from forgehub_backend.job_store import JobStore

    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    monkeypatch.setattr(SETTINGS, "comfy_cloud_api_key", "comfyui_key")
    monkeypatch.setattr(SETTINGS, "comfy_cloud_base_url", "https://cloud.comfy.org")
    store = JobStore(tmp_path / "jobs.db")
    backend = RunPodServerlessBackend(store=store, auto_monitor=False)
    submitted = []

    class FakeCC:
        api_key = "comfyui_key"
        base_url = "https://cloud.comfy.org"

        async def submit_job(self, prompt_graph, idempotency_key=None, extra_data=None):
            submitted.append(extra_data)
            return {"id": "cc-lp-off"}

    monkeypatch.setattr(backend, "_comfy_client_for", lambda base_url: FakeCC())
    meta = WorkflowMeta(id="cc-wf", name="CC WF", provider="comfy_cloud", parameters=[])
    jid = await _submit_single_job(
        backend,
        {"1": {"class_type": "KSampler", "inputs": {}}},
        meta,
        ExecuteRequest(workflow_id="cc-wf", live_preview=False),
        "",
    )
    assert jid == "cc-lp-off"
    assert submitted[0] == {"preview_method": "none"}
    assert backend._is_preview_disabled(jid) is True


@pytest.mark.asyncio
async def test_pod_sse_done_wakes_monitor_without_race_cancellation(tmp_path, monkeypatch):
    import asyncio
    import json
    from aiohttp import web
    from forgehub_backend.job_store import JobRecord, JobStore
    from forgehub_backend.runpod_client import RunPodClient

    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    monkeypatch.setattr(SETTINGS, "runpod_api_key", "")
    monkeypatch.setattr(SETTINGS, "runpod_poll_interval", 60.0)
    fake_png = b"\x89PNG\r\n\x1a\nFAKEPNG"
    status_hits = 0

    done_payload = {
        "id": "pod-done-1",
        "status": "COMPLETED",
        "delayTime": 0,
        "executionTime": 12345,
        "output": {
            "outputs": [
                {"filename": "out.png", "b64": base64.b64encode(fake_png).decode()},
            ],
            "texts": {},
        },
    }

    async def events_handler(req):
        resp = web.StreamResponse(headers={"Content-Type": "text/event-stream"})
        await resp.prepare(req)
        await asyncio.sleep(0.05)
        await resp.write(f"event: done\ndata: {json.dumps(done_payload)}\n\n".encode())
        return resp

    async def status_handler(req):
        nonlocal status_hits
        status_hits += 1
        return web.json_response({"id": "pod-done-1", "status": "IN_PROGRESS", "delayTime": 0, "executionTime": 100})

    app_pod = web.Application()
    app_pod.router.add_get("/events/pod-done-1", events_handler)
    app_pod.router.add_get("/status/pod-done-1", status_handler)
    runner = web.AppRunner(app_pod)
    await runner.setup()
    site = web.TCPSite(runner, "127.0.0.1", 0)
    await site.start()
    port = site._server.sockets[0].getsockname()[1]

    try:
        store = JobStore(tmp_path / "jobs.db")
        ep = f"http://127.0.0.1:{port}"
        store.create_job(JobRecord(
            job_id="pod-done-1",
            workflow_id="wf",
            workflow_name="WF",
            endpoint_id=ep,
            provider="runpod",
            status="in_progress",
            created_at=1.0,
            started_at=1.0,
        ))
        backend = RunPodServerlessBackend(store=store, auto_monitor=True)
        backend._job_endpoints["pod-done-1"] = ep
        backend._job_providers["pod-done-1"] = "runpod"

        backend._start_monitor("pod-done-1", initial_delay=30.0)
        mon_task = backend._tasks["pod-done-1"]
        await asyncio.wait_for(mon_task, timeout=3.0)

        rec = store.get_job("pod-done-1", check_files=False)
        assert rec is not None
        assert rec.status == "success"
        assert rec.execution_ms == 12345
        # Cached full SSE done_payload skips redundant /status round-trip
        assert status_hits == 0

        # Race check: SSE done arriving while _monitor_job is already inside _ensure_finalize
        # must NEVER cancel the in-flight finalization task.
        store.create_job(JobRecord(
            job_id="pod-race-2",
            workflow_id="wf",
            workflow_name="WF",
            endpoint_id=ep,
            provider="runpod",
            status="in_progress",
            created_at=1.0,
            started_at=1.0,
        ))
        backend._job_endpoints["pod-race-2"] = ep
        backend._job_providers["pod-race-2"] = "runpod"

        orig_finalize = backend._finalize_job

        async def slow_finalize(jid, res):
            await asyncio.sleep(0.08)
            return await orig_finalize(jid, res)

        monkeypatch.setattr(backend, "_finalize_job", slow_finalize)
        fin_task = asyncio.create_task(backend._ensure_finalize("pod-race-2", done_payload))
        await asyncio.sleep(0.02)
        backend._sse_terminal_payloads["pod-race-2"] = done_payload
        backend._wake_monitor("pod-race-2")
        st2 = await asyncio.wait_for(fin_task, timeout=3.0)
        assert st2.status == "success"
        rec2 = store.get_job("pod-race-2", check_files=False)
        assert rec2 is not None and rec2.status == "success"

        # Verify RunPodClient.status() uses (total=45, sock_connect=10, sock_read=15) and ?lite=1 only for Pod URLs
        captured_calls = []

        async def fake_req(method, path, **kwargs):
            captured_calls.append((method, path, kwargs.get("timeout")))
            return {"status": "IN_PROGRESS"}

        pod_cli = RunPodClient(api_key="k", base_url="https://abc-8000.proxy.runpod.net")
        monkeypatch.setattr(pod_cli, "_request", fake_req)
        await pod_cli.status("j1", lite=True)
        assert captured_calls[-1][1] == "/status/j1?lite=1"
        assert captured_calls[-1][2].total == 45
        assert captured_calls[-1][2].sock_connect == 10
        assert captured_calls[-1][2].sock_read == 15

        sv_cli = RunPodClient(api_key="k", endpoint_id="ep123")
        monkeypatch.setattr(sv_cli, "_request", fake_req)
        await sv_cli.status("j2", lite=True)
        assert captured_calls[-1][1] == "/status/j2"
    finally:
        await runner.cleanup()
