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


def test_docker_tags_and_hardware_catalog_routes(monkeypatch):
    async def fake_tags(repository="marcoscmonteiro/runpod-forgehub", prefix="runpod-forgehub-v", force=False):
        return {
            "repository": repository,
            "prefix": prefix,
            "tags": [
                {
                    "tag": "runpod-forgehub-v1.8.1",
                    "image": f"{repository}:runpod-forgehub-v1.8.1",
                    "lastUpdated": "2026-12-21T18:31:16Z",
                    "sizeBytes": 8928430311,
                }
            ],
        }

    async def fake_hw(product="pod", datacenter_id="", api_key=None, force=False):
        return {
            "product": product,
            "datacenterId": datacenter_id.upper(),
            "gpus": [
                {
                    "id": "NVIDIA RTX A6000",
                    "displayName": "RTX A6000",
                    "memoryInGb": 48,
                    "pricePerHr": 0.49,
                    "stockStatus": "High",
                    "available": True,
                    "poolId": None,
                }
            ],
            "cpus": [
                {
                    "id": "cpu3c-2-4",
                    "displayName": "CPU3 Compute 2 vCPU · 4 GB RAM",
                    "vcpuCount": 2,
                    "memoryInGb": 4,
                    "pricePerHr": None,
                    "stockStatus": "High",
                    "available": True,
                }
            ],
            "serverlessPools": [],
            "warnings": [],
        }

    monkeypatch.setattr(runpod_client, "list_forgehub_docker_tags", fake_tags)
    monkeypatch.setattr(runpod_client, "list_runpod_hardware", fake_hw)

    with TestClient(app) as client:
        r_tags = client.get("/runpod/docker-tags")
        assert r_tags.status_code == 200
        assert r_tags.json()["tags"][0]["tag"] == "runpod-forgehub-v1.8.1"

        r_hw = client.get("/runpod/catalog/hardware?product=pod&datacenter_id=EU-RO-1")
        assert r_hw.status_code == 200
        data = r_hw.json()
        assert data["datacenterId"] == "EU-RO-1"
        assert data["gpus"][0]["available"] is True
        assert data["cpus"][0]["id"] == "cpu3c-2-4"


def test_datacenters_volume_min_10gb_and_populate_routes(monkeypatch):
    async def fake_dcs(api_key=None, force=False):
        return [
            {
                "id": "EU-RO-1",
                "name": "EU-RO-1",
                "region": "EUROPE",
                "globalNetwork": True,
                "s3Supported": True,
                "networkVolumeTypes": ["STANDARD"],
                "networkVolumePrice": {"standardPerGbMonth": 0.09},
                "gpuAvailability": [],
            }
        ]

    async def fake_start_pop(spec, api_key=None, auto_terminate=True):
        return {
            "podId": "pop_1",
            "podName": spec.get("name") or "pop_1",
            "networkVolumeId": spec.get("networkVolumeId") or "",
            "profiles": (spec.get("env") or {}).get("MODEL_PROFILES", ""),
            "autoTerminate": auto_terminate,
            "phase": "booting",
            "terminated": False,
            "prep": None,
            "logs": [],
            "error": None,
            "startedAt": "2026-12-21T00:00:00Z",
            "updatedAt": "2026-12-21T00:00:00Z",
        }

    monkeypatch.setattr(runpod_client, "list_runpod_datacenters", fake_dcs)
    monkeypatch.setattr(runpod_client, "start_storage_populate", fake_start_pop)

    # Verify REST v2 GPU parser & serverless pool grouping
    sample_raw = [
        {
            "id": "NVIDIA GeForce RTX 5090",
            "name": "RTX 5090",
            "memory": 32,
            "pool": "ADA_32_PRO",
            "availability": "MEDIUM",
            "price": {"secure": 0.89, "serverless": 1.89},
            "dataCenters": [{"id": "EU-RO-1", "availability": "LOW"}],
        }
    ]
    parsed = runpod_client._parse_catalog_gpus(sample_raw, "serverless", "EU-RO-1")
    assert parsed[0]["memoryInGb"] == 32
    assert parsed[0]["stockStatus"] == "Low"
    assert parsed[0]["pricePerHr"] == 1.89
    pools = runpod_client._build_serverless_pools(parsed)
    assert pools[0]["id"] == "ADA_32_PRO"
    assert pools[0]["generation"] == "latest"

    with TestClient(app) as client:
        r_dcs = client.get("/runpod/catalog/datacenters")
        assert r_dcs.status_code == 200
        assert r_dcs.json()["dataCenters"][0]["id"] == "EU-RO-1"

        r_bad_vol = client.post("/runpod/volumes", json={"name": "too-small", "size_gb": 5, "datacenter_id": "EU-RO-1"})
        assert r_bad_vol.status_code in (400, 422)

        r_pop = client.post(
            "/runpod/storage/populate",
            json={"spec": {"name": "pop", "networkVolumeId": "vol1", "env": {"MODEL_PROFILES": "core"}}},
        )
        assert r_pop.status_code == 200
        assert r_pop.json()["podId"] == "pop_1"


def test_serverless_workers_and_logs_routes(monkeypatch):
    async def fake_workers(endpoint_id, *, api_key=None):
        return [{"id": "w_1", "status": "RUNNING", "gpuType": "RTX 4090", "startedAt": "2026-12-21T00:00:00Z"}]

    async def fake_worker_logs(endpoint_id, worker_id, *, tail=200, api_key=None):
        return {"lines": ["INFO worker started", "ERROR oom"], "workerId": worker_id, "endpointId": endpoint_id}

    monkeypatch.setattr(runpod_client, "list_serverless_workers", fake_workers)
    monkeypatch.setattr(runpod_client, "get_serverless_worker_logs", fake_worker_logs)

    with TestClient(app) as client:
        r_w = client.get("/runpod/serverless/ep_1/workers")
        assert r_w.status_code == 200
        assert r_w.json()["workers"][0]["id"] == "w_1"

        r_l = client.get("/runpod/serverless/ep_1/workers/w_1/logs")
        assert r_l.status_code == 200
        assert len(r_l.json()["lines"]) == 2


def test_volume_extend_delete_and_global_volumes_routes(monkeypatch):
    async def fake_update_vol(vid, *, name=None, size_gb=None, api_key=None):
        return {"id": vid, "name": name, "size": size_gb}

    async def fake_delete_vol(vid, api_key=None):
        return {"id": vid, "deleted": True}

    async def fake_list_gv(api_key=None):
        return [{"id": "gv_1", "name": "shared-models", "sizeBytes": None, "createdAt": ""}]

    async def fake_create_gv(name, api_key=None):
        return {"id": "gv_new", "name": name}

    async def fake_update_gv(vid, name, api_key=None):
        return {"id": vid, "name": name}

    async def fake_delete_gv(vid, api_key=None):
        return {"id": vid, "deleted": True}

    monkeypatch.setattr(runpod_client, "update_network_volume", fake_update_vol)
    monkeypatch.setattr(runpod_client, "delete_network_volume", fake_delete_vol)
    monkeypatch.setattr(runpod_client, "list_global_volumes", fake_list_gv)
    monkeypatch.setattr(runpod_client, "create_global_volume", fake_create_gv)
    monkeypatch.setattr(runpod_client, "update_global_volume", fake_update_gv)
    monkeypatch.setattr(runpod_client, "delete_global_volume", fake_delete_gv)

    with TestClient(app) as client:
        r_ext = client.patch("/runpod/volumes/vol1", json={"size_gb": 200, "name": "vol1-big"})
        assert r_ext.status_code == 200
        assert r_ext.json()["size"] == 200

        r_del_fail = client.request("DELETE", "/runpod/volumes/vol1", json={"confirm_name": ""})
        assert r_del_fail.status_code == 400

        r_del = client.request("DELETE", "/runpod/volumes/vol1", json={"confirm_name": "vol1-big"})
        assert r_del.status_code == 200
        assert r_del.json()["deleted"] is True

        r_gv_list = client.get("/runpod/global-volumes")
        assert r_gv_list.status_code == 200
        assert r_gv_list.json()["volumes"][0]["id"] == "gv_1"

        r_gv_new = client.post("/runpod/global-volumes", json={"name": "global-data"})
        assert r_gv_new.status_code == 200
        assert r_gv_new.json()["id"] == "gv_new"

        r_gv_ren = client.patch("/runpod/global-volumes/gv_new", json={"name": "global-data-2"})
        assert r_gv_ren.status_code == 200
        assert r_gv_ren.json()["name"] == "global-data-2"

        r_gv_del = client.request("DELETE", "/runpod/global-volumes/gv_new", json={"confirm_name": "global-data-2"})
        assert r_gv_del.status_code == 200
        assert r_gv_del.json()["deleted"] is True


def test_serverless_rename_and_delete_routes(monkeypatch):
    async def fake_ren(ep_id, name, api_key=None):
        return {"id": ep_id, "name": name}

    async def fake_del(ep_id, api_key=None):
        return {"id": ep_id, "deleted": True}

    monkeypatch.setattr(runpod_client, "rename_serverless_endpoint", fake_ren)
    monkeypatch.setattr(runpod_client, "delete_serverless_endpoint", fake_del)

    with TestClient(app) as client:
        r_ren = client.patch("/runpod/serverless/ep_1", json={"name": "ep-renamed"})
        assert r_ren.status_code == 200
        assert r_ren.json()["name"] == "ep-renamed"

        r_del_fail = client.request("DELETE", "/runpod/serverless/ep_1", json={"confirm_name": ""})
        assert r_del_fail.status_code == 400

        r_del = client.request("DELETE", "/runpod/serverless/ep_1", json={"confirm_name": "ep-renamed"})
        assert r_del.status_code == 200
        assert r_del.json()["deleted"] is True
