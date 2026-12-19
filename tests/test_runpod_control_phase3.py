import json
from fastapi.testclient import TestClient

from forgehub_backend import config as cfg, runpod_client
from forgehub_backend.config import SETTINGS
from forgehub_backend.main import app


def test_phase3_routes_free_logs_volumes_pods_serverless_preflight(tmp_path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    wf_dir = SETTINGS.custom_workflows_dir
    wf_dir.mkdir(parents=True, exist_ok=True)
    (wf_dir / "wf1.json").write_text(json.dumps({"1": {"class_type": "KSampler", "inputs": {}}}), encoding="utf-8")

    async def fake_free(ep, *, unload_models=True, free_memory=True, api_key=None):
        return {"freed": True, "system": {"vram_free_mb": 48000}}

    async def fake_logs(ep, *, tail=200, api_key=None):
        return {"lines": ["Ready"], "prep": None}

    async def fake_vols(api_key=None):
        return [{"id": "vol1", "name": "Main Vol", "size": 200, "datacenter": "eu-ro-1"}]

    async def fake_create_vol(name, size_gb, dc, tier="STANDARD", api_key=None):
        return {"id": "vol_new", "name": name, "size": size_gb, "dataCenterId": dc}

    async def fake_create_pod(spec, api_key=None):
        return {"id": "pod_new", "name": spec.get("name")}

    async def fake_term_pod(pod_id, api_key=None):
        return {"podId": pod_id, "action": "terminate"}

    async def fake_create_sv(spec, api_key=None):
        return {"id": "sv_new", "name": spec.get("name")}

    monkeypatch.setattr(runpod_client, "free_pod_vram", fake_free)
    monkeypatch.setattr(runpod_client, "get_pod_logs", fake_logs)
    monkeypatch.setattr(runpod_client, "list_network_volumes", fake_vols)
    monkeypatch.setattr(runpod_client, "create_network_volume", fake_create_vol)
    monkeypatch.setattr(runpod_client, "create_pod", fake_create_pod)
    monkeypatch.setattr(runpod_client, "terminate_pod", fake_term_pod)
    monkeypatch.setattr(runpod_client, "create_serverless_endpoint", fake_create_sv)

    with TestClient(app) as client:
        r_free = client.post("/runpod/pod/free", json={"endpoint_id": "https://p1-8000.proxy.runpod.net"})
        assert r_free.status_code == 200
        assert r_free.json()["freed"] is True

        r_logs = client.get("/runpod/pod/logs?endpoint_id=https://p1-8000.proxy.runpod.net")
        assert r_logs.status_code == 200
        assert r_logs.json()["lines"] == ["Ready"]

        r_vols = client.get("/runpod/volumes")
        assert r_vols.status_code == 200
        assert len(r_vols.json()["volumes"]) == 1

        r_cvol = client.post("/runpod/volumes", json={"name": "v2", "size_gb": 100, "datacenter_id": "EU-RO-1"})
        assert r_cvol.status_code == 200
        assert r_cvol.json()["id"] == "vol_new"

        r_cpod = client.post("/runpod/pods", json={"spec": {"name": "cpu-maint"}})
        assert r_cpod.status_code == 200
        assert r_cpod.json()["id"] == "pod_new"

        r_term = client.request("DELETE", "/runpod/pods/pod_new", json={"confirm_name": "cpu-maint"})
        assert r_term.status_code == 200
        assert r_term.json()["action"] == "terminate"

        r_csv = client.post("/runpod/serverless", json={"spec": {"name": "sv-1"}})
        assert r_csv.status_code == 200
        assert r_csv.json()["id"] == "sv_new"

        r_pre = client.post("/workflows/wf1/preflight?endpoint_id=ep_sv")
        assert r_pre.status_code == 200
        assert r_pre.json()["ready"] is True
        assert r_pre.json()["node_count"] == 1

        r_man = client.get("/runpod/manifests")
        assert r_man.status_code == 200
        assert len(r_man.json()["profiles"]) >= 1
