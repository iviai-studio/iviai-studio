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
