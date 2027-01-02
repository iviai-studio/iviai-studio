"""Tests for explicit SeedControl mode persistence and batch auto-rotation."""

from __future__ import annotations

import pytest

from forgehub_backend.main import _submit_single_job
from forgehub_backend.models import ExecuteRequest, WorkflowMeta


class _DummyStore:
    def create_job(self, rec):
        self.last_rec = rec


class _DummyBackend:
    def __init__(self):
        self.store = _DummyStore()
        self.queued: list[dict] = []

    async def queue(self, workflow, parameters, job_input, **kwargs):
        self.queued.append(
            {
                "node_params": dict(parameters),
                "job_input": dict(job_input),
                "job_meta": kwargs.get("job_meta") or {},
            }
        )
        return f"job-{len(self.queued)}"


def _seed_meta() -> WorkflowMeta:
    return WorkflowMeta(
        id="seed-test",
        name="Seed Test",
        schema_version=2,
        parameters=[
            {"key": "prompt", "type": "text", "role": "primary_prompt", "target": "node:1:text", "default": "hi"},
            {"key": "seed", "type": "int", "role": "random_seed", "target": "node:2:noise_seed", "default": -1},
        ],
        outputs=["image"],
    )


def _seed_wf() -> dict:
    return {
        "1": {"class_type": "CLIPTextEncode", "inputs": {"text": ""}},
        "2": {"class_type": "RandomNoise", "inputs": {"noise_seed": 0}},
    }


@pytest.mark.asyncio
async def test_single_job_uses_prerolled_seed_and_records_seed_mode():
    backend = _DummyBackend()
    req = ExecuteRequest(
        workflow_id="seed-test",
        parameters={"prompt": "sunset", "seed": 847291043},
        extra_data={"_seed_modes": {"seed": "auto"}},
    )
    await _submit_single_job(backend, _seed_wf(), _seed_meta(), req, "ep-1")
    q = backend.queued[0]
    assert q["node_params"]["2:noise_seed"] == 847291043
    assert "_seed_modes" not in q["job_input"]
    assert q["job_meta"]["inputs"]["seed_modes"] == {"seed": "auto"}
    assert q["job_meta"]["parameters"]["seed"] == 847291043
    assert q["job_meta"]["parameters_expanded"]["seed"] == 847291043


@pytest.mark.asyncio
async def test_batch_auto_mode_keeps_first_seed_and_rolls_subsequent_items():
    backend = _DummyBackend()
    base_req = ExecuteRequest(
        workflow_id="seed-test",
        parameters={"prompt": "sunset", "seed": 123456789},
        extra_data={"_seed_modes": {"seed": "auto"}},
    )
    for idx in range(3):
        await _submit_single_job(
            backend,
            _seed_wf(),
            _seed_meta(),
            base_req,
            "ep-1",
            batch_id="batch-1",
            batch_index=idx,
            batch_total=3,
        )

    s0 = backend.queued[0]["node_params"]["2:noise_seed"]
    s1 = backend.queued[1]["node_params"]["2:noise_seed"]
    s2 = backend.queued[2]["node_params"]["2:noise_seed"]
    assert s0 == 123456789
    assert s1 != 123456789 and s1 > 0
    assert s2 != 123456789 and s2 > 0
    assert backend.queued[1]["job_meta"]["parameters"]["seed"] == s1
    assert backend.queued[1]["job_meta"]["parameters_expanded"]["seed"] == s1
    assert backend.queued[1]["job_meta"]["inputs"]["seed_modes"] == {"seed": "auto"}


@pytest.mark.asyncio
async def test_batch_fixed_mode_preserves_seed_across_all_items():
    backend = _DummyBackend()
    base_req = ExecuteRequest(
        workflow_id="seed-test",
        parameters={"prompt": "sunset", "seed": 424242},
        extra_data={"_seed_modes": {"seed": "fixed"}},
    )
    for idx in range(3):
        await _submit_single_job(
            backend,
            _seed_wf(),
            _seed_meta(),
            base_req,
            "ep-1",
            batch_id="batch-2",
            batch_index=idx,
            batch_total=3,
        )

    assert [q["node_params"]["2:noise_seed"] for q in backend.queued] == [424242, 424242, 424242]
    assert all(q["job_meta"]["inputs"]["seed_modes"] == {"seed": "fixed"} for q in backend.queued)
