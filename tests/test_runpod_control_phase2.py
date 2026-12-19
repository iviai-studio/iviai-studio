import json
import pytest

from forgehub_backend.config import SETTINGS
from forgehub_backend.executor import RunPodServerlessBackend


class DummyClient:
    async def run(self, payload):
        return "job-p2"

    async def status(self, job_id):
        return {
            "id": job_id,
            "status": "IN_PROGRESS",
            "output": json.dumps({
                "stage": "sampling",
                "node_id": "14",
                "node_type": "KSampler",
                "step": 7,
                "total_steps": 20,
                "progress_pct": 35,
                "message": "KSampler · 7/20",
                "early_texts": {"Final prompt": "hello world"},
            }),
        }


@pytest.mark.asyncio
async def test_extract_progress_and_no_sqlite_writes(tmp_path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    backend = RunPodServerlessBackend(client=DummyClient(), auto_monitor=False)
    await backend.queue({}, {}, {"workflow": "wf.json"})

    st = await backend._poll_once("job-p2")
    assert st.status == "running"
    assert st.progress is not None
    assert st.progress.stage == "sampling"
    assert st.progress.step == 7
    assert st.progress.progress_pct == 35
    assert st.progress.early_texts == {"Final prompt": "hello world"}

    # SQLite record does not store progress
    rec = backend.store.get_job("job-p2", check_files=False)
    assert rec is not None
    assert rec.progress is None
