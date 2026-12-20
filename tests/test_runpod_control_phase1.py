import json

import pytest
from fastapi.testclient import TestClient

from forgehub_backend import runpod_client
from forgehub_backend.config import SETTINGS
from forgehub_backend.main import _endpoint_health_cache, app


@pytest.mark.asyncio
async def test_fetch_pods_include_stopped_flag():
    sample_v2 = {
        "pods": [
            {
                "id": "pod_run",
                "name": "Running Pod",
                "status": "RUNNING",
                "ports": ["8000/http"],
                "costPerHr": 1.25,
                "stopAt": "2026-12-20T00:00:00Z",
            },
            {
                "id": "pod_stop",
                "name": "Stopped Pod",
                "status": "EXITED",
                "ports": ["8000/http"],
                "costPerHr": 0.99,
            },
        ]
    }

    class FakeResp:
        ok = True
        status = 200

        async def text(self):
            return json.dumps(sample_v2)

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

    class FakeSession:
        def get(self, url):
            return FakeResp()

    active_only = await runpod_client._fetch_pods(FakeSession(), include_stopped=False)
    assert len(active_only) == 1
    assert active_only[0]["podId"] == "pod_run"
    assert active_only[0]["costPerHr"] == 1.25
    assert active_only[0]["stopAt"] == "2026-12-20T00:00:00Z"

    all_pods = await runpod_client._fetch_pods(FakeSession(), include_stopped=True)
    assert len(all_pods) == 2
    assert {p["podId"] for p in all_pods} == {"pod_run", "pod_stop"}
    assert all_pods[1]["status"] == "EXITED"


@pytest.mark.asyncio
async def test_get_serverless_platform_health_normalizes_and_rejects_pod(monkeypatch):
    class FakeResp:
        ok = True
        status = 200

        async def text(self):
            return json.dumps({
                "workers": {"idle": 1, "initializing": 2, "ready": 1, "running": 0, "throttled": 0},
                "jobs": {"inQueue": 3, "inProgress": 1, "completed": 10, "failed": 0, "retried": 0},
            })

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

    class FakeSession:
        def __init__(self, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        def get(self, url):
            assert url == "https://api.runpod.ai/v2/ep123/health"
            return FakeResp()

    monkeypatch.setattr(runpod_client.aiohttp, "ClientSession", FakeSession)
    res = await runpod_client.get_serverless_platform_health("ep123", api_key="rpa_test")
    assert res["reachable"] is True
    assert res["workers"]["initializing"] == 2
    assert res["jobs"]["inQueue"] == 3

    with pytest.raises(ValueError, match="Serverless"):
        await runpod_client.get_serverless_platform_health("https://abc-8000.proxy.runpod.net", api_key="rpa_test")


@pytest.mark.asyncio
async def test_update_serverless_config_validation_and_patch(monkeypatch):
    captured = {}

    class FakeResp:
        ok = True
        status = 200

        def __init__(self, payload):
            self._payload = payload

        async def text(self):
            return json.dumps(self._payload)

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

    class FakeSession:
        def __init__(self, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        def patch(self, url, **kwargs):
            captured["url"] = url
            captured["json"] = kwargs.get("json")
            return FakeResp(kwargs.get("json"))

    monkeypatch.setattr(runpod_client.aiohttp, "ClientSession", FakeSession)

    res = await runpod_client.update_serverless_config(
        "ep123",
        workers_min=1,
        workers_max=4,
        idle_timeout=120,
        execution_timeout=600000,
        scaler_type="REQUEST_COUNT",
        scaler_value=2,
        api_key="rpa_test",
    )
    assert captured["url"] == "https://api.runpod.io/v2/serverless/ep123"
    assert captured["json"] == {
        "workers": {"min": 1, "max": 4, "idleTimeout": 120},
        "timeout": 600000,
        "scaling": {"type": "REQUEST_COUNT", "requestCount": 2},
    }
    assert res["workersMin"] == 1
    assert res["workersMax"] == 4
    assert res["idleTimeout"] == 120
    assert res["executionTimeout"] == 600000
    assert res["scalerType"] == "REQUEST_COUNT"
    assert res["scalerValue"] == 2

    res_qd = await runpod_client.update_serverless_config(
        "ep123",
        scaler_type="QUEUE_DELAY",
        scaler_value=4,
        api_key="rpa_test",
    )
    assert captured["json"] == {
        "scaling": {"type": "QUEUE_DELAY", "queueDelay": 4},
    }
    assert res_qd["scalerType"] == "QUEUE_DELAY"
    assert res_qd["scalerValue"] == 4

    with pytest.raises(ValueError, match="workers_min cannot be greater"):
        await runpod_client.update_serverless_config("ep123", workers_min=3, workers_max=1, api_key="rpa_test")

    with pytest.raises(ValueError, match="idle_timeout"):
        await runpod_client.update_serverless_config("ep123", idle_timeout=0, api_key="rpa_test")

    with pytest.raises(ValueError, match="execution_timeout"):
        await runpod_client.update_serverless_config("ep123", execution_timeout=5000, api_key="rpa_test")

    with pytest.raises(ValueError, match="scaler_type"):
        await runpod_client.update_serverless_config("ep123", scaler_type="BAD", scaler_value=2, api_key="rpa_test")

    with pytest.raises(ValueError, match="provided together"):
        await runpod_client.update_serverless_config("ep123", scaler_type="QUEUE_DELAY", api_key="rpa_test")

    with pytest.raises(ValueError, match="provided together"):
        await runpod_client.update_serverless_config("ep123", scaler_value=4, api_key="rpa_test")


def test_phase1_http_routes(tmp_path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    monkeypatch.setattr(SETTINGS, "runpod_endpoint_id", "ep_sv")
    _endpoint_health_cache.clear()

    async def fake_health(ep, api_key=None):
        if ep == "fail_ep":
            raise RuntimeError("network timeout")
        return {
            "kind": "serverless",
            "endpointId": ep,
            "reachable": True,
            "workers": {"idle": 0, "initializing": 0, "ready": 1, "running": 0, "throttled": 0},
            "jobs": {"inQueue": 2, "inProgress": 0, "completed": 5, "failed": 0, "retried": 0},
        }

    async def fake_purge(ep, api_key=None):
        return {"endpointId": ep, "removed": 2, "status": "completed"}

    async def fake_pod_action(pod_id, action, api_key=None):
        return {"podId": pod_id, "action": action, "status": "RUNNING"}

    async def fake_pod_update(pod_id, *, name=None, stop_at=None, api_key=None):
        return {"podId": pod_id, "name": name, "stopAt": stop_at}

    monkeypatch.setattr(runpod_client, "get_serverless_platform_health", fake_health)
    monkeypatch.setattr(runpod_client, "purge_serverless_queue", fake_purge)
    monkeypatch.setattr(runpod_client, "pod_lifecycle_action", fake_pod_action)
    monkeypatch.setattr(runpod_client, "update_pod_config", fake_pod_update)

    with TestClient(app) as client:
        r_h = client.get("/runpod/endpoint-health?endpoint_id=ep_sv")
        assert r_h.status_code == 200
        assert r_h.json()["reachable"] is True
        assert r_h.json()["jobs"]["inQueue"] == 2

        r_fail = client.get("/runpod/endpoint-health?endpoint_id=fail_ep&force=true")
        assert r_fail.status_code == 200
        assert r_fail.json()["reachable"] is False

        r_purge = client.post("/runpod/serverless/purge-queue", json={"endpoint_id": "ep_sv"})
        assert r_purge.status_code == 200
        assert r_purge.json()["removed"] == 2

        r_purge_pod = client.post(
            "/runpod/serverless/purge-queue",
            json={"endpoint_id": "https://abc-8000.proxy.runpod.net"},
        )
        assert r_purge_pod.status_code == 400

        r_act = client.post("/runpod/pods/pod123/action", json={"action": "restart"})
        assert r_act.status_code == 200
        assert r_act.json()["action"] == "restart"

        r_patch = client.patch("/runpod/pods/pod123", json={"stop_at": None})
        assert r_patch.status_code == 200
        assert r_patch.json()["stopAt"] is None
