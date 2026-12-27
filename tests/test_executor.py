import pytest

from forgehub_backend.config import SETTINGS, apply_overrides
from forgehub_backend.executor import RunPodServerlessBackend, _apply_parameters


def test_apply_parameters_by_colon():
    workflow = {
        "1": {"class_type": "KSampler", "inputs": {"steps": 20, "cfg": 7.0}},
        "2": {"class_type": "CLIPTextEncode", "inputs": {"text": ""}},
    }
    patched = _apply_parameters(workflow, {"1:steps": 25, "2:text": "a cat"})
    assert patched["1"]["inputs"]["steps"] == 25
    assert patched["2"]["inputs"]["text"] == "a cat"


def test_apply_parameters_dot_separator():
    workflow = {
        "1": {"class_type": "KSampler", "inputs": {"steps": 20}},
    }
    patched = _apply_parameters(workflow, {"1.steps": 30})
    assert patched["1"]["inputs"]["steps"] == 30


def test_apply_parameters_ignores_invalid_keys():
    workflow = {"1": {"class_type": "KSampler", "inputs": {"steps": 20}}}
    patched = _apply_parameters(workflow, {"invalid": 10, "99:steps": 30})
    assert patched["1"]["inputs"]["steps"] == 20


@pytest.mark.asyncio
async def test_rate_for_non_runpod_direct_url_returns_none_without_listing_endpoints(monkeypatch):
    async def fail_list(*args, **kwargs):
        raise AssertionError("list_endpoints should not be called for non-RunPod direct URLs")

    monkeypatch.setattr("forgehub_backend.runpod_client.list_endpoints", fail_list)

    backend = RunPodServerlessBackend()
    assert await backend._rate_for("http://localhost:8000") is None


@pytest.mark.asyncio
async def test_rate_for_runpod_pod_url_uses_cost_per_hr(monkeypatch):
    async def fake_list(*args, **kwargs):
        return [
            {
                "id": "https://abc123-8000.proxy.runpod.net",
                "kind": "pod",
                "costPerHr": 0.89,
                "gpus": "NVIDIA GeForce RTX 4090",
            }
        ]

    monkeypatch.setattr("forgehub_backend.runpod_client.list_endpoints", fake_list)

    backend = RunPodServerlessBackend()
    rate = await backend._rate_for("https://abc123-8000.proxy.runpod.net")
    assert rate == 0.89
    backend._job_gpu_rate["job-pod-1"] = rate
    assert backend._cost("job-pod-1", 71082) == 0.0176


def test_client_for_reflects_runtime_settings_overrides(monkeypatch):
    monkeypatch.setattr(SETTINGS, "runpod_endpoint_id", "initial-ep")
    monkeypatch.setattr(SETTINGS, "runpod_base_url", "https://api.runpod.ai/v2/initial-ep")
    monkeypatch.setattr(SETTINGS, "runpod_api_key", "key-1")

    backend = RunPodServerlessBackend()
    assert backend._client_for("").base_url == "https://api.runpod.ai/v2/initial-ep"

    apply_overrides({"runpod_endpoint_id": "https://abc123-8000.proxy.runpod.net", "runpod_api_key": "key-2"})
    client = backend._client_for("")
    assert client.base_url == "https://abc123-8000.proxy.runpod.net"
    assert client.api_key == "key-2"


def test_apply_parameters_syncs_pixaroma_seed_state():
    import json

    workflow = {
        "548": {
            "class_type": "PixaromaSeed",
            "inputs": {
                "SeedState": json.dumps({"runSeed": 7460733854779319, "mode": "random"}),
                "seed": 7460733854779319,
            },
        },
        "549": {
            "class_type": "PixaromaSeed",
            "inputs": {
                "SeedState": "{invalid-json",
                "seed": 1,
            },
        },
    }
    patched = _apply_parameters(workflow, {"548:seed": 123456789, "549:seed": 987654321})
    assert patched["548"]["inputs"]["seed"] == 123456789
    state_548 = json.loads(patched["548"]["inputs"]["SeedState"])
    assert state_548 == {"runSeed": 123456789, "mode": "random"}

    assert patched["549"]["inputs"]["seed"] == 987654321
    state_549 = json.loads(patched["549"]["inputs"]["SeedState"])
    assert state_549 == {"runSeed": 987654321}
