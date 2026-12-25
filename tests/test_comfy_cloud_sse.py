import base64

from forgehub_backend.comfy_cloud_client import ComfyCloudClient


def test_map_comfy_cloud_sse_event_to_progress():
    mapped = ComfyCloudClient.map_sse_event_to_progress(
        "progress",
        {"node": "14", "node_type": "KSampler", "value": 15, "max": 30},
    )
    assert mapped is not None
    assert mapped["stage"] == "sampling"
    assert mapped["node_id"] == "14"
    assert mapped["step"] == 15
    assert mapped["total_steps"] == 30
    assert mapped["progress_pct"] == 50

    assert ComfyCloudClient.map_sse_event_to_progress("unknown", {}) is None


def test_map_comfy_cloud_sse_v2_progress_and_preview():
    v2_prog = ComfyCloudClient.map_sse_event_to_progress(
        "progress",
        {
            "value": 0.5,
            "nodes_done": 2,
            "nodes_total": 8,
            "current_node": "36",
            "step": 4,
            "steps": 8,
        },
    )
    assert v2_prog is not None
    assert v2_prog["stage"] == "sampling"
    assert v2_prog["node_id"] == "36"
    assert v2_prog["step"] == 4
    assert v2_prog["total_steps"] == 8
    assert v2_prog["progress_pct"] == 50
    assert v2_prog["nodes_done"] == 2
    assert v2_prog["nodes_total"] == 8

    png_b64 = base64.b64encode(b"\x89PNG\r\n\x1a\nfake").decode()
    prev = ComfyCloudClient.map_sse_event_to_progress(
        "preview",
        {"node_id": "36", "content_type": "image/png", "data_base64": png_b64},
        preview_seq=3,
    )
    assert prev is not None
    assert prev["_preserve_progress"] is True
    assert prev["node_id"] == "36"
    assert prev["preview"]["seq"] == 3
    assert prev["preview"]["media_type"] == "image"
    assert prev["preview"]["mime_type"] == "image/png"
    assert prev["preview"]["b64"] == png_b64


def test_map_comfy_cloud_v2_current_node_class_and_output_events():
    v2_prog = ComfyCloudClient.map_sse_event_to_progress(
        "progress",
        {
            "value": 0.25,
            "nodes_done": 1,
            "nodes_total": 4,
            "current_node": "14",
            "current_node_class": "KSampler",
            "step": 2,
            "steps": 8,
        },
    )
    assert v2_prog is not None
    assert v2_prog["node_type"] == "KSampler"
    assert v2_prog["stage"] == "sampling"

    out_img = ComfyCloudClient.map_sse_event_to_progress(
        "output",
        {
            "node_id": "9",
            "name": "pass1.png",
            "type": "image",
            "content_type": "image/png",
            "id": "asset-123",
            "url": "/api/v2/assets/asset-123/content",
        },
        preview_seq=5,
    )
    assert out_img is not None
    assert out_img["preview"]["seq"] == 5
    assert out_img["preview"]["media_type"] == "image"
    assert out_img["preview"]["asset_id"] == "asset-123"
    assert out_img["preview"]["url"] == "/api/v2/assets/asset-123/content"

    assert ComfyCloudClient.map_sse_event_to_progress(
        "output",
        {"node_id": "10", "type": "text", "text": "hello"},
    ) is None


def test_normalize_comfy_cloud_status_preserves_polling_progress():
    from forgehub_backend.executor import _normalize_comfy_cloud_status

    cc = ComfyCloudClient(api_key="k", base_url="https://cloud.comfy.org")
    norm = _normalize_comfy_cloud_status(
        {
            "id": "job-1",
            "status": "running",
            "progress": {
                "value": 0.5,
                "nodes_done": 2,
                "nodes_total": 4,
                "current_node": "14",
                "current_node_class": "KSampler",
                "step": 5,
                "steps": 10,
            },
        },
        cc,
    )
    assert norm["status"] == "IN_PROGRESS"
    assert norm["progress"]["step"] == 5
    assert norm["progress"]["total_steps"] == 10
    assert norm["progress"]["node_type"] == "KSampler"


def test_stream_job_events_handles_large_preview_and_listen_reconnects(tmp_path, monkeypatch):
    import asyncio
    from aiohttp import web
    from forgehub_backend.executor import RunPodServerlessBackend
    from forgehub_backend.job_store import JobRecord, JobStore

    async def _run():
        # 1. Verify stream_job_events handles >512 KB base64 SSE frame without LineTooLong
        big_b64 = base64.b64encode(b"\xff\xd8\xff\xe0" + b"A" * 600_000).decode()

        async def sse_handler(req):
            resp = web.StreamResponse(headers={"Content-Type": "text/event-stream"})
            await resp.prepare(req)
            await resp.write(
                f'event: preview\ndata: {{"node_id":"14","content_type":"image/jpeg","data_base64":"{big_b64}"}}\n\n'.encode()
            )
            await resp.write(b'event: status\ndata: {"status":"succeeded"}\n\n')
            return resp

        app = web.Application()
        app.router.add_get("/api/v2/jobs/j1/events", sse_handler)
        runner = web.AppRunner(app)
        await runner.setup()
        site = web.TCPSite(runner, "127.0.0.1", 0)
        await site.start()
        port = site._server.sockets[0].getsockname()[1]
        try:
            cc = ComfyCloudClient(api_key="k", base_url=f"http://127.0.0.1:{port}")
            events = [ev async for ev in cc.stream_job_events("j1")]
            await cc.close()
            assert len(events) == 2
            assert events[0][0] == "preview"
            assert len(events[0][1]["data_base64"]) == len(big_b64)
            assert events[1] == ("status", {"status": "succeeded"})
        finally:
            await runner.cleanup()

        # 2. Verify _listen_comfy_cloud_sse reconnects after a drop while job is in_progress
        store = JobStore(tmp_path / "jobs.db")
        store.create_job(JobRecord(
            job_id="cc-reconn",
            workflow_id="wf",
            workflow_name="WF",
            endpoint_id="https://cloud.comfy.org",
            provider="comfy_cloud",
            status="in_progress",
            created_at=1.0,
        ))
        backend = RunPodServerlessBackend(store=store, auto_monitor=True)
        attempts = 0

        class ReconnCC(ComfyCloudClient):
            async def stream_job_events(self, job_id: str, events_url: str | None = None):
                nonlocal attempts
                attempts += 1
                if attempts == 1:
                    raise TimeoutError("sock_read timeout")
                yield ("status", {"status": "succeeded"})

        monkeypatch.setattr(backend, "_comfy_client_for", lambda ep: ReconnCC(api_key="k"))
        await backend._listen_comfy_cloud_sse("cc-reconn", "https://cloud.comfy.org")
        assert attempts == 2

    asyncio.run(_run())
