"""Tests for separated queue, execution, batch wait, and historical timing migration."""

import sqlite3
import time
from pathlib import Path

import pytest

from forgehub_backend.comfy_cloud_client import ComfyCloudClient
from forgehub_backend.executor import (
    RunPodServerlessBackend,
    _extract_timing_ms,
    _normalize_comfy_cloud_status,
)
from forgehub_backend.job_store import JobStore
from forgehub_backend.models import BatchRecord, JobRecord


def test_extract_timing_ms_preserves_zero():
    assert _extract_timing_ms({"delayTime": 0, "executionTime": 6033}) == (0, 6033, 6033)
    assert _extract_timing_ms({"delayTime": 1200, "executionTime": 0}) == (1200, 0, 1200)
    assert _extract_timing_ms({"delayTime": 1200}) == (1200, None, 1200)
    assert _extract_timing_ms({}) == (None, None, None)


def test_normalize_comfy_cloud_status_extracts_timestamps():
    client = ComfyCloudClient(api_key="test-key", base_url="https://cloud.comfy.org")
    # Epoch ms timestamps
    res = _normalize_comfy_cloud_status(
        {
            "id": "cc-1",
            "status": "completed",
            "create_time": 1_717_000_000_000,
            "execution_start_time": 1_717_000_004_500,
            "execution_end_time": 1_717_000_019_500,
            "outputs": [],
        },
        client,
    )
    assert res["status"] == "COMPLETED"
    assert res["delayTime"] == 4500
    assert res["executionTime"] == 15000

    # ISO-8601 fallback
    res_iso = _normalize_comfy_cloud_status(
        {
            "id": "cc-2",
            "status": "completed",
            "created_at": "2026-12-14T10:00:00Z",
            "started_at": "2026-12-14T10:00:03Z",
            "completed_at": "2026-12-14T10:00:13Z",
            "outputs": [],
        },
        client,
    )
    assert res_iso["delayTime"] == 3000
    assert res_iso["executionTime"] == 10000


def test_job_store_historical_timing_migration(tmp_path: Path):
    db_path = tmp_path / "jobs.db"
    # Simulate a pre-migration database without batch_wait_ms column.
    conn = sqlite3.connect(str(db_path))
    conn.executescript(
        """
        CREATE TABLE store_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE batches (
            batch_id TEXT PRIMARY KEY,
            workflow_id TEXT NOT NULL,
            workflow_name TEXT NOT NULL DEFAULT '',
            endpoint_id TEXT NOT NULL DEFAULT '',
            provider TEXT NOT NULL DEFAULT 'runpod',
            status TEXT NOT NULL,
            total_count INTEGER NOT NULL,
            submitted_count INTEGER NOT NULL DEFAULT 0,
            completed_count INTEGER NOT NULL DEFAULT 0,
            failed_count INTEGER NOT NULL DEFAULT 0,
            cancelled_count INTEGER NOT NULL DEFAULT 0,
            active_count INTEGER NOT NULL DEFAULT 0,
            max_in_flight INTEGER NOT NULL DEFAULT 1,
            created_at REAL NOT NULL,
            finished_at REAL,
            error TEXT,
            request_json TEXT NOT NULL DEFAULT '{}'
        );
        CREATE TABLE jobs (
            job_id TEXT PRIMARY KEY,
            workflow_id TEXT NOT NULL,
            workflow_name TEXT NOT NULL DEFAULT '',
            endpoint_id TEXT NOT NULL DEFAULT '',
            provider TEXT NOT NULL DEFAULT 'runpod',
            status TEXT NOT NULL,
            remote_status TEXT,
            created_at REAL NOT NULL,
            started_at REAL,
            finished_at REAL,
            elapsed_ms INTEGER,
            delay_ms INTEGER,
            execution_ms INTEGER,
            download_ms INTEGER,
            cost_usd REAL,
            error TEXT,
            parameters_json TEXT NOT NULL DEFAULT '{}',
            parameters_expanded_json TEXT NOT NULL DEFAULT '{}',
            inputs_json TEXT NOT NULL DEFAULT '{}',
            texts_json TEXT NOT NULL DEFAULT '{}',
            total_download_bytes INTEGER NOT NULL DEFAULT 0,
            bytes_downloaded INTEGER NOT NULL DEFAULT 0,
            bytes_total INTEGER,
            files_done INTEGER NOT NULL DEFAULT 0,
            files_total INTEGER NOT NULL DEFAULT 0,
            outputs_json TEXT NOT NULL DEFAULT '[]',
            batch_id TEXT,
            batch_index INTEGER,
            batch_total INTEGER
        );
        """
    )
    t0 = 1_700_000_000.0
    conn.execute(
        "INSERT INTO batches (batch_id, workflow_id, status, total_count, max_in_flight, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        ("b1", "wf1", "completed", 2, 1, t0),
    )
    # 1) Pod job with delay_ms=NULL because 0 or None, batch_index=1 (no batch wait)
    conn.execute(
        """
        INSERT INTO jobs (
            job_id, workflow_id, endpoint_id, status, created_at, started_at, finished_at,
            elapsed_ms, delay_ms, execution_ms, download_ms, batch_id, batch_index, batch_total
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        ("pod-1", "wf1", "https://pod-8000.proxy.runpod.net", "success", t0 + 0.5, t0 + 0.5, t0 + 7.0, 6000, None, 6000, 100, "b1", 1, 2),
    )
    # 2) Pod job in same batch, batch_index=2 (waited 12.5s in batch queue)
    conn.execute(
        """
        INSERT INTO jobs (
            job_id, workflow_id, endpoint_id, status, created_at, started_at, finished_at,
            elapsed_ms, delay_ms, execution_ms, download_ms, batch_id, batch_index, batch_total
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        ("pod-2", "wf1", "https://pod-8000.proxy.runpod.net", "success", t0 + 12.5, t0 + 12.5, t0 + 20.0, 7000, None, 7000, 120, "b1", 2, 2),
    )
    # 3) Cancelled in queue (delay_ms set, execution_ms NULL)
    conn.execute(
        """
        INSERT INTO jobs (
            job_id, workflow_id, endpoint_id, status, created_at, started_at, finished_at,
            elapsed_ms, delay_ms, execution_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        ("cancel-1", "wf1", "https://pod-8000.proxy.runpod.net", "cancelled", t0, t0, t0 + 5.0, 5000, 5000, None),
    )
    # 4) Comfy Cloud historical job (elapsed_ms only; must stay NULL for delay_ms/execution_ms)
    conn.execute(
        """
        INSERT INTO jobs (
            job_id, workflow_id, endpoint_id, provider, status, created_at, started_at, finished_at,
            elapsed_ms, delay_ms, execution_ms, download_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        ("cc-old", "wf2", "https://cloud.comfy.org", "comfy_cloud", "success", t0, t0, t0 + 22.0, 19000, None, None, 2500),
    )
    conn.commit()
    conn.close()

    store = JobStore(db_path=db_path)
    j1 = store.get_job("pod-1", check_files=False)
    j2 = store.get_job("pod-2", check_files=False)
    jc = store.get_job("cancel-1", check_files=False)
    jcc = store.get_job("cc-old", check_files=False)

    assert j1 is not None and j1.delay_ms == 0 and j1.execution_ms == 6000 and j1.batch_wait_ms == 0
    assert j2 is not None and j2.delay_ms == 0 and j2.execution_ms == 7000 and j2.batch_wait_ms == 12500
    assert jc is not None and jc.delay_ms == 5000 and jc.execution_ms == 0
    assert jcc is not None and jcc.delay_ms is None and jcc.execution_ms is None and jcc.elapsed_ms == 19000


@pytest.mark.asyncio
async def test_executor_records_batch_wait_and_preserves_zero_delay(tmp_path: Path):
    class _FakeRunPodClient:
        base_url = "https://pod-8000.proxy.runpod.net"
        api_key = "k"

        def __init__(self):
            self.n = 0

        async def run(self, payload):
            self.n += 1
            return f"job-{self.n}"

        async def status(self, job_id):
            return {
                "id": job_id,
                "status": "COMPLETED",
                "delayTime": 0,
                "executionTime": 4200,
                "output": {"outputs": []},
            }

        async def close(self):
            pass

    store = JobStore(db_path=tmp_path / "jobs.db")
    batch_created = time.time() - 5.0
    store.create_batch(
        BatchRecord(
            batch_id="batch-x",
            workflow_id="wf1",
            status="running",
            total_count=2,
            max_in_flight=1,
            created_at=batch_created,
        )
    )
    backend = RunPodServerlessBackend(client=_FakeRunPodClient(), store=store, auto_monitor=False)

    jid1 = await backend.queue(
        {},
        {},
        job_meta={"workflow": "wf1", "batch_id": "batch-x", "batch_index": 1, "batch_total": 2},
    )
    jid2 = await backend.queue(
        {},
        {},
        job_meta={"workflow": "wf1", "batch_id": "batch-x", "batch_index": 2, "batch_total": 2},
    )

    await backend.status(jid1)
    await backend.status(jid2)

    rec1 = store.get_job(jid1, check_files=False)
    rec2 = store.get_job(jid2, check_files=False)
    assert rec1 is not None and rec1.batch_wait_ms == 0 and rec1.delay_ms == 0 and rec1.execution_ms == 4200
    assert rec2 is not None and rec2.batch_wait_ms is not None and rec2.batch_wait_ms >= 4500
    assert rec2.delay_ms == 0 and rec2.execution_ms == 4200
