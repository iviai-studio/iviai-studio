"""Async client for the RunPod serverless HTTP API (/run + /status)."""

import asyncio
import datetime as dt
import json
import re
import urllib.parse
from typing import Any

import aiohttp

from forgehub_backend.config import SETTINGS, is_direct_url, runpod_base_url_for


TERMINAL_STATES = {"COMPLETED", "FAILED", "CANCELLED", "TIMED_OUT"}
_UNSET = object()
_VALID_SCALER_TYPES = {"QUEUE_DELAY", "REQUEST_COUNT"}
_VALID_POD_ACTIONS = {"start", "stop", "restart"}
RUNPOD_S3_DATACENTERS = frozenset({
    "eu-cz-1", "eu-ro-1", "eur-is-1", "eur-no-1",
    "us-ca-2", "us-ga-2", "us-il-1", "us-ks-2", "us-md-1",
    "us-mo-1", "us-mo-2", "us-nc-1", "us-nc-2", "us-ne-1", "us-wa-1",
})


def is_runpod_s3_datacenter(dc: str | None) -> bool:
    return bool(dc and dc.strip().lower() in RUNPOD_S3_DATACENTERS)


def runpod_s3_endpoint_for(dc: str | None) -> str:
    cleaned = (dc or "").strip().lower()
    return f"https://s3api-{cleaned}.runpod.io/" if is_runpod_s3_datacenter(cleaned) else ""


def _pod_has_port_8000(pod: dict[str, Any]) -> bool:
    ports = pod.get("ports")
    if isinstance(ports, str):
        return any(p.strip().startswith("8000") for p in ports.split(","))
    if isinstance(ports, list):
        return any(
            (isinstance(p, str) and p.strip().startswith("8000"))
            or (isinstance(p, dict) and str(p.get("privatePort") or p.get("port") or "") == "8000")
            for p in ports
        )
    return False


def _pod_gpu_label(pod: dict[str, Any]) -> str:
    machine = pod.get("machine")
    if isinstance(machine, dict) and machine.get("gpuDisplayName"):
        return str(machine["gpuDisplayName"])
    gpu = pod.get("gpu")
    if isinstance(gpu, dict):
        if gpu.get("displayName"):
            return str(gpu["displayName"])
        if gpu.get("id"):
            return str(gpu["id"])
    if isinstance(pod.get("gpuDisplayName"), str):
        return pod["gpuDisplayName"]
    return ""


_POD_URL_RE = re.compile(r"^https?://([a-zA-Z0-9]+)-\d+\.proxy\.runpod\.net$", re.IGNORECASE)


def _extract_network_volume_id(obj: dict[str, Any]) -> str:
    mounts = obj.get("mounts")
    if isinstance(mounts, dict):
        network = mounts.get("network")
        if isinstance(network, list):
            fallback_id = ""
            for entry in network:
                if not isinstance(entry, dict):
                    continue
                vid = str(entry.get("volumeId") or entry.get("id") or "").strip()
                if not vid:
                    continue
                if entry.get("path") == "/workspace":
                    return vid
                if not fallback_id:
                    fallback_id = vid
            if fallback_id:
                return fallback_id

    net_vols = obj.get("networkVolumes")
    if isinstance(net_vols, list):
        for entry in net_vols:
            if isinstance(entry, str) and entry.strip():
                return entry.strip()
            if isinstance(entry, dict):
                vid = str(entry.get("id") or entry.get("volumeId") or "").strip()
                if vid:
                    return vid

    direct = obj.get("networkVolumeId")
    if isinstance(direct, str) and direct.strip():
        return direct.strip()
    return ""


async def _fetch_network_volumes(session: aiohttp.ClientSession) -> dict[str, dict[str, str]]:
    async with session.get("https://api.runpod.io/v2/network-volumes") as resp:
        body = await resp.text()
        if not resp.ok:
            raise RuntimeError(f"NetworkVolumes HTTP {resp.status}: {body[:200]}")
        data = json.loads(body)

    items = data if isinstance(data, list) else (
        data.get("networkVolumes")
        if isinstance(data, dict) and isinstance(data.get("networkVolumes"), list)
        else next((v for v in data.values() if isinstance(v, list)), [])
        if isinstance(data, dict) else []
    )
    volumes: dict[str, dict[str, str]] = {}
    for vol in items:
        if not isinstance(vol, dict):
            continue
        vol_id = str(vol.get("id") or "").strip()
        if not vol_id:
            continue
        dc = str(vol.get("dataCenter") or vol.get("dataCenterId") or "").strip().lower()
        volumes[vol_id] = {
            "id": vol_id,
            "name": str(vol.get("name") or "").strip(),
            "datacenter": dc,
            "dataCenterId": str(vol.get("dataCenterId") or vol.get("dataCenter") or "").strip(),
            "size": vol.get("size"),
            "storageTier": vol.get("storageTier"),
            "createdAt": vol.get("createdAt"),
            "s3Supported": is_runpod_s3_datacenter(dc),
            "s3Endpoint": runpod_s3_endpoint_for(dc),
        }
    return volumes


def _extract_scaler_value(
    scaling_obj: dict[str, Any],
    scaler_type: str | None,
    fallback: Any = None,
) -> Any:
    st = str(scaler_type or "").strip().upper()
    if st == "QUEUE_DELAY" and scaling_obj.get("queueDelay") is not None:
        return scaling_obj["queueDelay"]
    if st == "REQUEST_COUNT" and scaling_obj.get("requestCount") is not None:
        return scaling_obj["requestCount"]
    for key in ("queueDelay", "requestCount", "value"):
        if scaling_obj.get(key) is not None:
            return scaling_obj[key]
    return fallback


async def _fetch_serverless(session: aiohttp.ClientSession) -> list[dict[str, Any]]:
    async with session.get("https://api.runpod.io/v2/serverless") as resp:
        body = await resp.text()
        if not resp.ok:
            raise RuntimeError(f"Serverless HTTP {resp.status}: {body[:200]}")
        data = json.loads(body)
    items = data if isinstance(data, list) else next(
        (v for v in data.values() if isinstance(v, list)), [])
    endpoints: list[dict[str, Any]] = []
    for ep in items:
        if not isinstance(ep, dict) or not ep.get("id"):
            continue
        dc_ids = ep.get("dataCenterIds")
        dc = (
            str(dc_ids[0]).strip().lower()
            if isinstance(dc_ids, list) and dc_ids and isinstance(dc_ids[0], str)
            else ""
        )
        workers_obj = ep.get("workers") if isinstance(ep.get("workers"), dict) else {}
        scaling_obj = ep.get("scaling") if isinstance(ep.get("scaling"), dict) else {}
        idle_timeout = workers_obj.get("idleTimeout") if "idleTimeout" in workers_obj else ep.get("idleTimeout")
        exec_timeout = ep.get("timeout") if ep.get("timeout") is not None else ep.get("executionTimeout")
        scaler_type = scaling_obj.get("type") if "type" in scaling_obj else ep.get("scalerType")
        scaler_value = _extract_scaler_value(scaling_obj, scaler_type, ep.get("scalerValue"))
        endpoints.append({
            "id": ep.get("id", ""),
            "name": ep.get("name", ""),
            "gpus": ",".join(ep.get("gpu", {}).get("pools") or []),
            "workers": workers_obj.get("max"),
            "workersMin": workers_obj.get("min"),
            "idleTimeout": idle_timeout,
            "executionTimeout": exec_timeout,
            "scalerType": scaler_type,
            "scalerValue": scaler_value,
            "flashboot": ep.get("flashboot"),
            "createdAt": ep.get("createdAt", ""),
            "kind": "serverless",
            "networkVolumeId": _extract_network_volume_id(ep),
            "datacenter": dc,
        })
    return endpoints


async def _fetch_pods(session: aiohttp.ClientSession, include_stopped: bool = False) -> list[dict[str, Any]]:
    async with session.get("https://api.runpod.io/v2/pods") as pods_resp:
        body = await pods_resp.text()
        if not pods_resp.ok:
            raise RuntimeError(f"Pods HTTP {pods_resp.status}: {body[:200]}")
        pods_data = json.loads(body)

    pod_items = pods_data if isinstance(pods_data, list) else (
        pods_data.get("pods")
        if isinstance(pods_data, dict) and isinstance(pods_data.get("pods"), list)
        else next((v for v in pods_data.values() if isinstance(v, list)), [])
        if isinstance(pods_data, dict) else []
    )
    pods: list[dict[str, Any]] = []
    for pod in pod_items:
        if not isinstance(pod, dict):
            continue
        pod_id = pod.get("id")
        if not pod_id:
            continue
        status = pod.get("status") or pod.get("desiredStatus")
        has_port_8000 = _pod_has_port_8000(pod)
        if not include_stopped and status != "RUNNING" and not (status is None and has_port_8000):
            continue
        gpu_info = pod.get("gpu") if isinstance(pod.get("gpu"), dict) else {}
        gpu_count = pod.get("gpuCount") or gpu_info.get("count") or 1
        pods.append({
            "id": f"https://{pod_id}-8000.proxy.runpod.net",
            "podId": str(pod_id),
            "name": pod.get("name") or pod_id,
            "gpus": _pod_gpu_label(pod),
            "workers": gpu_count,
            "gpuCount": gpu_count,
            "costPerHr": pod.get("costPerHr"),
            "stopAt": pod.get("stopAt"),
            "lastStartedAt": pod.get("lastStartedAt") or pod.get("startedAt"),
            "uptimeSeconds": pod.get("uptimeSeconds"),
            "createdAt": pod.get("createdAt") or pod.get("startedAt") or pod.get("lastStartedAt") or "",
            "kind": "pod",
            "status": status or "RUNNING",
            "port8000": has_port_8000,
            "networkVolumeId": _extract_network_volume_id(pod),
            "datacenter": str(pod.get("dataCenterId") or "").strip().lower(),
        })
    return pods


async def list_endpoints_with_warnings(
    api_key: str | None = None,
    *,
    include_stopped: bool = False,
) -> tuple[list[dict[str, Any]], list[str]]:
    """List serverless endpoints and Pods independently, returning (endpoints, warnings)."""
    key = api_key or SETTINGS.runpod_api_key
    if not key:
        raise RuntimeError("RunPod API key not set")
    async with aiohttp.ClientSession(
        timeout=aiohttp.ClientTimeout(total=20),
        headers={"Authorization": f"Bearer {key}"},
    ) as session:
        pod_coro = _fetch_pods(session, include_stopped=True) if include_stopped else _fetch_pods(session)
        sv_res, pod_res, vol_res = await asyncio.gather(
            _fetch_serverless(session),
            pod_coro,
            _fetch_network_volumes(session),
            return_exceptions=True,
        )

    endpoints: list[dict[str, Any]] = []
    warnings: list[str] = []

    if isinstance(sv_res, BaseException):
        warnings.append(str(sv_res))
    else:
        endpoints.extend(sv_res)

    if isinstance(pod_res, BaseException):
        warnings.append(str(pod_res))
    else:
        endpoints.extend(pod_res)

    if isinstance(sv_res, BaseException) and isinstance(pod_res, BaseException):
        raise RuntimeError(f"RunPod lookup failed ({sv_res}; {pod_res})")

    if isinstance(vol_res, dict):
        for ep in endpoints:
            vol_id = ep.get("networkVolumeId") or ""
            vol = vol_res.get(vol_id)
            if vol:
                if vol.get("datacenter"):
                    ep["datacenter"] = vol["datacenter"]
                if vol.get("name"):
                    ep["networkVolumeName"] = vol["name"]

    return endpoints, warnings


def _extract_pod_id(value: str) -> str:
    m = _POD_URL_RE.match(value.strip().rstrip("/"))
    return m.group(1).lower() if m else ""


async def detect_endpoint_storage(
    endpoint_id: str,
    api_key: str | None = None,
) -> dict[str, Any]:
    """Resolve network volume ID and datacenter for the given Endpoint ID or Pod URL."""
    target = endpoint_id.strip().rstrip("/")
    endpoints, warnings = await list_endpoints_with_warnings(api_key)
    target_pod_id = _extract_pod_id(target) or target.lower()

    matched: dict[str, Any] | None = None
    for ep in endpoints:
        ep_id = str(ep.get("id") or "").strip().rstrip("/")
        if ep_id == target:
            matched = ep
            break
        ep_pod_id = _extract_pod_id(ep_id)
        if ep_pod_id and ep_pod_id == target_pod_id:
            matched = ep
            break

    if matched is None:
        return {
            "found": False,
            "endpointId": target,
            "networkVolumeId": "",
            "networkVolumeName": "",
            "datacenter": "",
            "workers": None,
            "workersMin": None,
            "warnings": warnings,
        }

    return {
        "found": True,
        "endpointId": matched["id"],
        "endpointName": matched.get("name", ""),
        "kind": matched.get("kind", ""),
        "networkVolumeId": matched.get("networkVolumeId", ""),
        "networkVolumeName": matched.get("networkVolumeName", ""),
        "datacenter": matched.get("datacenter", ""),
        "s3Supported": is_runpod_s3_datacenter(matched.get("datacenter")),
        "s3Endpoint": runpod_s3_endpoint_for(matched.get("datacenter")),
        "workers": matched.get("workers"),
        "workersMin": matched.get("workersMin"),
        "idleTimeout": matched.get("idleTimeout"),
        "executionTimeout": matched.get("executionTimeout"),
        "scalerType": matched.get("scalerType"),
        "scalerValue": matched.get("scalerValue"),
        "flashboot": matched.get("flashboot"),
        "podId": matched.get("podId"),
        "status": matched.get("status"),
        "costPerHr": matched.get("costPerHr"),
        "stopAt": matched.get("stopAt"),
        "warnings": warnings,
    }


async def get_serverless_platform_health(
    endpoint_id: str,
    api_key: str | None = None,
) -> dict[str, Any]:
    """Query free RunPod platform health (GET /v2/{id}/health) without waking cold workers."""
    target = (endpoint_id or "").strip().rstrip("/")
    if not target:
        raise ValueError("Endpoint ID not set")
    if is_direct_url(target):
        raise ValueError("Platform health is only supported for RunPod Serverless endpoints, not Pod URLs.")

    key = (api_key or SETTINGS.runpod_api_key or "").strip()
    if not key:
        raise RuntimeError("RunPod API key not set")

    async with aiohttp.ClientSession(
        timeout=aiohttp.ClientTimeout(total=10),
        headers={"Authorization": f"Bearer {key}"},
    ) as session:
        async with session.get(f"https://api.runpod.ai/v2/{target}/health") as resp:
            body = await resp.text()
            if not resp.ok:
                raise RuntimeError(f"RunPod platform health HTTP {resp.status}: {body[:240]}")
            data = json.loads(body) if body else {}

    workers_raw = data.get("workers") if isinstance(data.get("workers"), dict) else {}
    jobs_raw = data.get("jobs") if isinstance(data.get("jobs"), dict) else {}
    return {
        "kind": "serverless",
        "endpointId": target,
        "reachable": True,
        "workers": {
            "idle": int(workers_raw.get("idle") or 0),
            "initializing": int(workers_raw.get("initializing") or 0),
            "ready": int(workers_raw.get("ready") or 0),
            "running": int(workers_raw.get("running") or 0),
            "throttled": int(workers_raw.get("throttled") or 0),
        },
        "jobs": {
            "inQueue": int(jobs_raw.get("inQueue") or 0),
            "inProgress": int(jobs_raw.get("inProgress") or 0),
            "completed": int(jobs_raw.get("completed") or 0),
            "failed": int(jobs_raw.get("failed") or 0),
            "retried": int(jobs_raw.get("retried") or 0),
        },
    }


async def update_serverless_config(
    endpoint_id: str,
    *,
    workers_min: int | None = None,
    workers_max: int | None = None,
    idle_timeout: int | None = None,
    execution_timeout: int | None = None,
    scaler_type: str | None = None,
    scaler_value: int | None = None,
    api_key: str | None = None,
) -> dict[str, Any]:
    """Update scaling/timeout config on a RunPod Serverless endpoint via REST API v2."""
    target = (endpoint_id or "").strip().rstrip("/")
    if not target:
        raise ValueError("Endpoint ID not set")
    if is_direct_url(target):
        raise ValueError("Remote worker scaling is only supported for RunPod Serverless endpoints, not Pod URLs.")

    workers_patch: dict[str, Any] = {}
    scaling_patch: dict[str, Any] = {}
    payload: dict[str, Any] = {}

    if workers_min is not None:
        wmin = int(workers_min)
        if wmin < 0 or wmin > 50:
            raise ValueError("workers_min must be between 0 and 50")
        workers_patch["min"] = wmin
    if workers_max is not None:
        wmax = int(workers_max)
        if wmax < 0 or wmax > 50:
            raise ValueError("workers_max must be between 0 and 50")
        workers_patch["max"] = wmax
    if workers_min is not None and workers_max is not None and int(workers_min) > int(workers_max):
        raise ValueError("workers_min cannot be greater than workers_max")
    if idle_timeout is not None:
        it_val = int(idle_timeout)
        if it_val < 1 or it_val > 3600:
            raise ValueError("idle_timeout must be between 1 and 3600 seconds")
        workers_patch["idleTimeout"] = it_val
    if execution_timeout is not None:
        et_val = int(execution_timeout)
        if et_val < 10000 or et_val > 86400000:
            raise ValueError("execution_timeout must be between 10000 and 86400000 ms")
        payload["timeout"] = et_val
    if (scaler_type is None) != (scaler_value is None):
        raise ValueError("scaler_type and scaler_value must be provided together")
    if scaler_type is not None and scaler_value is not None:
        st_val = str(scaler_type).strip().upper()
        if st_val not in _VALID_SCALER_TYPES:
            raise ValueError("scaler_type must be QUEUE_DELAY or REQUEST_COUNT")
        sv_val = int(scaler_value)
        if sv_val < 1:
            raise ValueError("scaler_value must be >= 1")
        scaling_patch["type"] = st_val
        if st_val == "QUEUE_DELAY":
            scaling_patch["queueDelay"] = sv_val
        else:
            scaling_patch["requestCount"] = sv_val

    if workers_patch:
        payload["workers"] = workers_patch
    if scaling_patch:
        payload["scaling"] = scaling_patch
    if not payload:
        raise ValueError("At least one configuration field must be provided")

    key = (api_key or SETTINGS.runpod_api_key or "").strip()
    if not key:
        raise RuntimeError("RunPod API key not set")

    async with aiohttp.ClientSession(
        timeout=aiohttp.ClientTimeout(total=20),
        headers={
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
        },
    ) as session:
        async with session.patch(
            f"https://api.runpod.io/v2/serverless/{target}",
            json=payload,
        ) as resp:
            body = await resp.text()
            if not resp.ok:
                raise RuntimeError(f"RunPod serverless config update HTTP {resp.status}: {body[:240]}")

    parsed: dict[str, Any] = {}
    if body:
        try:
            raw = json.loads(body)
            if isinstance(raw, dict):
                parsed = raw
        except json.JSONDecodeError:
            parsed = {}

    w_res = parsed.get("workers") if isinstance(parsed.get("workers"), dict) else {}
    s_res = parsed.get("scaling") if isinstance(parsed.get("scaling"), dict) else {}
    actual_max = w_res.get("max") if "max" in w_res else parsed.get("workersMax", workers_max)
    actual_min = w_res.get("min") if "min" in w_res else parsed.get("workersMin", workers_min)
    actual_idle = w_res.get("idleTimeout") if "idleTimeout" in w_res else parsed.get("idleTimeout", idle_timeout)
    actual_exec = parsed.get("timeout") if parsed.get("timeout") is not None else parsed.get("executionTimeout", execution_timeout)
    actual_st = s_res.get("type") if "type" in s_res else parsed.get("scalerType", scaler_type)
    actual_sv = _extract_scaler_value(s_res, actual_st, parsed.get("scalerValue", scaler_value))

    return {
        "endpointId": target,
        "workersMax": int(actual_max) if actual_max is not None else None,
        "workersMin": int(actual_min) if actual_min is not None else None,
        "idleTimeout": int(actual_idle) if actual_idle is not None else None,
        "executionTimeout": int(actual_exec) if actual_exec is not None else None,
        "scalerType": actual_st,
        "scalerValue": int(actual_sv) if actual_sv is not None else None,
    }


async def update_serverless_workers(
    endpoint_id: str,
    workers_max: int,
    api_key: str | None = None,
) -> dict[str, Any]:
    """Update workers.max on a RunPod Serverless endpoint via REST API v2."""
    workers_int = int(workers_max)
    if workers_int < 1 or workers_int > 50:
        raise ValueError("workers_max must be between 1 and 50")
    res = await update_serverless_config(endpoint_id, workers_max=workers_int, api_key=api_key)
    return {
        "endpointId": res["endpointId"],
        "workersMax": int(res["workersMax"]),
        "workersMin": res["workersMin"],
    }


async def purge_serverless_queue(
    endpoint_id: str,
    api_key: str | None = None,
) -> dict[str, Any]:
    """Purge all queued jobs on a RunPod Serverless endpoint."""
    target = (endpoint_id or "").strip().rstrip("/")
    if not target:
        raise ValueError("Endpoint ID not set")
    if is_direct_url(target):
        raise ValueError("Queue purge is only supported for RunPod Serverless endpoints, not Pod URLs.")

    key = (api_key or SETTINGS.runpod_api_key or "").strip()
    if not key:
        raise RuntimeError("RunPod API key not set")

    async with aiohttp.ClientSession(
        timeout=aiohttp.ClientTimeout(total=15),
        headers={"Authorization": f"Bearer {key}"},
    ) as session:
        async with session.post(f"https://api.runpod.ai/v2/{target}/purge-queue") as resp:
            body = await resp.text()
            if not resp.ok:
                raise RuntimeError(f"RunPod purge-queue HTTP {resp.status}: {body[:240]}")
            data = json.loads(body) if body else {}

    return {
        "endpointId": target,
        "removed": int(data.get("removed") or 0) if isinstance(data, dict) else 0,
        "status": str(data.get("status") or "completed") if isinstance(data, dict) else "completed",
    }


def _resolve_pod_id(pod_id_or_url: str) -> str:
    raw = (pod_id_or_url or "").strip().rstrip("/")
    if not raw:
        raise ValueError("Pod ID not set")
    extracted = _extract_pod_id(raw)
    if extracted:
        return extracted
    if is_direct_url(raw):
        raise ValueError("Could not extract Pod ID from URL")
    return raw


async def pod_lifecycle_action(
    pod_id_or_url: str,
    action: str,
    api_key: str | None = None,
) -> dict[str, Any]:
    """Execute a lifecycle action (start, stop, restart) on a RunPod Pod."""
    act = (action or "").strip().lower()
    if act not in _VALID_POD_ACTIONS:
        raise ValueError("action must be one of: start, stop, restart")
    pod_id = _resolve_pod_id(pod_id_or_url)

    key = (api_key or SETTINGS.runpod_api_key or "").strip()
    if not key:
        raise RuntimeError("RunPod API key not set")

    async with aiohttp.ClientSession(
        timeout=aiohttp.ClientTimeout(total=20),
        headers={
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
        },
    ) as session:
        async with session.post(
            f"https://api.runpod.io/v2/pods/{pod_id}/action",
            json={"action": act},
        ) as resp:
            body = await resp.text()
            if not resp.ok:
                raise RuntimeError(f"RunPod pod {act} HTTP {resp.status}: {body[:240]}")
            data = json.loads(body) if body else {}

    return {
        "podId": pod_id,
        "action": act,
        "status": data.get("status") or data.get("desiredStatus") or "",
    }


async def update_pod_config(
    pod_id_or_url: str,
    *,
    name: str | None = None,
    stop_at: Any = _UNSET,
    api_key: str | None = None,
) -> dict[str, Any]:
    """Update mutable Pod configuration (name, stopAt) via REST API v2."""
    pod_id = _resolve_pod_id(pod_id_or_url)
    payload: dict[str, Any] = {}
    if name is not None:
        trimmed = name.strip()
        if not trimmed:
            raise ValueError("name cannot be empty")
        payload["name"] = trimmed
    if stop_at is not _UNSET:
        if stop_at is None or stop_at == "":
            payload["stopAt"] = None
        else:
            raw_dt = str(stop_at).strip()
            try:
                dt.datetime.fromisoformat(raw_dt.replace("Z", "+00:00"))
            except ValueError as exc:
                raise ValueError("stop_at must be a valid RFC 3339 timestamp") from exc
            payload["stopAt"] = raw_dt
    if not payload:
        raise ValueError("At least one Pod field (name or stop_at) must be provided")

    key = (api_key or SETTINGS.runpod_api_key or "").strip()
    if not key:
        raise RuntimeError("RunPod API key not set")

    async with aiohttp.ClientSession(
        timeout=aiohttp.ClientTimeout(total=20),
        headers={
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
        },
    ) as session:
        async with session.patch(
            f"https://api.runpod.io/v2/pods/{pod_id}",
            json=payload,
        ) as resp:
            body = await resp.text()
            if not resp.ok:
                raise RuntimeError(f"RunPod pod update HTTP {resp.status}: {body[:240]}")
            data = json.loads(body) if body else {}

    return {
        "podId": pod_id,
        "name": data.get("name") if isinstance(data, dict) else name,
        "stopAt": data.get("stopAt") if isinstance(data, dict) and "stopAt" in data else payload.get("stopAt"),
    }


async def list_endpoints(
    api_key: str | None = None,
    *,
    include_stopped: bool = False,
) -> list[dict[str, Any]]:
    """List the account's serverless endpoints and Pods. Lets the UI
    fill in endpoint ids or Pod URLs instead of asking the user to copy them."""
    endpoints, _ = await list_endpoints_with_warnings(api_key, include_stopped=include_stopped)
    return endpoints


async def free_pod_vram(
    endpoint_id: str,
    *,
    unload_models: bool = True,
    free_memory: bool = True,
    api_key: str | None = None,
) -> dict[str, Any]:
    """Send POST /free to a Pod worker to release VRAM."""
    target = (endpoint_id or "").strip().rstrip("/")
    if not target or not is_direct_url(target):
        raise ValueError("free_pod_vram is only supported for Pod URLs.")
    key = (api_key or SETTINGS.runpod_api_key or "").strip()
    headers = {"Authorization": f"Bearer {key}"} if key else {}
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=15), headers=headers) as session:
        async with session.post(
            f"{target}/free",
            json={"unload_models": unload_models, "free_memory": free_memory},
        ) as resp:
            body = await resp.text()
            if not resp.ok:
                raise RuntimeError(f"Pod /free HTTP {resp.status}: {body[:240]}")
            return json.loads(body) if body else {"freed": True}


async def get_pod_logs(
    endpoint_id: str,
    *,
    tail: int = 200,
    api_key: str | None = None,
) -> dict[str, Any]:
    """Fetch sanitized log tail and prep status from a Pod worker."""
    target = (endpoint_id or "").strip().rstrip("/")
    if not target or not is_direct_url(target):
        raise ValueError("get_pod_logs is only supported for Pod URLs.")
    key = (api_key or SETTINGS.runpod_api_key or "").strip()
    headers = {"Authorization": f"Bearer {key}"} if key else {}
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=15), headers=headers) as session:
        async with session.get(f"{target}/logs?tail={int(tail)}") as resp:
            body = await resp.text()
            if not resp.ok:
                raise RuntimeError(f"Pod /logs HTTP {resp.status}: {body[:240]}")
            return json.loads(body) if body else {"lines": []}


async def trigger_pod_model_update(
    endpoint_id: str,
    options: dict[str, Any],
    *,
    api_key: str | None = None,
) -> dict[str, Any]:
    """Trigger update-models.sh on a writable Pod worker."""
    target = (endpoint_id or "").strip().rstrip("/")
    if not target or not is_direct_url(target):
        raise ValueError("trigger_pod_model_update is only supported for Pod URLs.")
    key = (api_key or SETTINGS.runpod_api_key or "").strip()
    headers = {"Authorization": f"Bearer {key}"} if key else {}
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=20), headers=headers) as session:
        async with session.post(f"{target}/maintenance/update-models", json=options) as resp:
            body = await resp.text()
            if resp.status == 409:
                raise ValueError(body[:240] or "Volume is read-only")
            if not resp.ok:
                raise RuntimeError(f"Pod maintenance HTTP {resp.status}: {body[:240]}")
            return json.loads(body) if body else {"started": True}


async def get_pod_maintenance_status(
    endpoint_id: str,
    *,
    api_key: str | None = None,
) -> dict[str, Any]:
    target = (endpoint_id or "").strip().rstrip("/")
    if not target or not is_direct_url(target):
        raise ValueError("get_pod_maintenance_status is only supported for Pod URLs.")
    key = (api_key or SETTINGS.runpod_api_key or "").strip()
    headers = {"Authorization": f"Bearer {key}"} if key else {}
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=10), headers=headers) as session:
        async with session.get(f"{target}/maintenance/status") as resp:
            body = await resp.text()
            if not resp.ok:
                raise RuntimeError(f"Pod maintenance status HTTP {resp.status}: {body[:240]}")
            return json.loads(body) if body else {}


async def list_network_volumes(api_key: str | None = None) -> list[dict[str, Any]]:
    key = (api_key or SETTINGS.runpod_api_key or "").strip()
    if not key:
        raise RuntimeError("RunPod API key not set")
    async with aiohttp.ClientSession(
        timeout=aiohttp.ClientTimeout(total=20),
        headers={"Authorization": f"Bearer {key}"},
    ) as session:
        vols = await _fetch_network_volumes(session)
        return list(vols.values())


async def create_network_volume(
    name: str,
    size_gb: int,
    datacenter_id: str,
    storage_tier: str = "STANDARD",
    api_key: str | None = None,
) -> dict[str, Any]:
    key = (api_key or SETTINGS.runpod_api_key or "").strip()
    if not key:
        raise RuntimeError("RunPod API key not set")
    payload = {
        "name": name.strip(),
        "size": int(size_gb),
        "dataCenterId": datacenter_id.strip(),
        "storageTier": storage_tier,
    }
    async with aiohttp.ClientSession(
        timeout=aiohttp.ClientTimeout(total=20),
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
    ) as session:
        async with session.post("https://api.runpod.io/v2/network-volumes", json=payload) as resp:
            body = await resp.text()
            if not resp.ok:
                raise RuntimeError(f"Create volume HTTP {resp.status}: {body[:240]}")
            return json.loads(body) if body else payload


async def create_pod(spec: dict[str, Any], api_key: str | None = None) -> dict[str, Any]:
    key = (api_key or SETTINGS.runpod_api_key or "").strip()
    if not key:
        raise RuntimeError("RunPod API key not set")
    async with aiohttp.ClientSession(
        timeout=aiohttp.ClientTimeout(total=25),
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
    ) as session:
        async with session.post("https://api.runpod.io/v2/pods", json=spec) as resp:
            body = await resp.text()
            if not resp.ok:
                raise RuntimeError(f"Create pod HTTP {resp.status}: {body[:240]}")
            return json.loads(body) if body else {}


async def terminate_pod(pod_id_or_url: str, api_key: str | None = None) -> dict[str, Any]:
    pod_id = _resolve_pod_id(pod_id_or_url)
    key = (api_key or SETTINGS.runpod_api_key or "").strip()
    if not key:
        raise RuntimeError("RunPod API key not set")
    async with aiohttp.ClientSession(
        timeout=aiohttp.ClientTimeout(total=20),
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
    ) as session:
        async with session.post(
            f"https://api.runpod.io/v2/pods/{pod_id}/action",
            json={"action": "terminate"},
        ) as resp:
            body = await resp.text()
            if not resp.ok:
                raise RuntimeError(f"Terminate pod HTTP {resp.status}: {body[:240]}")
            return json.loads(body) if body else {"podId": pod_id, "action": "terminate"}


async def create_serverless_endpoint(spec: dict[str, Any], api_key: str | None = None) -> dict[str, Any]:
    key = (api_key or SETTINGS.runpod_api_key or "").strip()
    if not key:
        raise RuntimeError("RunPod API key not set")
    async with aiohttp.ClientSession(
        timeout=aiohttp.ClientTimeout(total=25),
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
    ) as session:
        async with session.post("https://api.runpod.io/v2/serverless", json=spec) as resp:
            body = await resp.text()
            if not resp.ok:
                raise RuntimeError(f"Create serverless HTTP {resp.status}: {body[:240]}")
            return json.loads(body) if body else {}


class RunPodClient:
    def __init__(
        self,
        endpoint_id: str | None = None,
        api_key: str | None = None,
        base_url: str | None = None,
    ):
        self.api_key = api_key or SETTINGS.runpod_api_key
        if base_url:
            self.base_url = base_url.rstrip("/")
        else:
            endpoint_id = endpoint_id or SETTINGS.runpod_endpoint_id
            self.base_url = runpod_base_url_for(endpoint_id)
        self._session: aiohttp.ClientSession | None = None

    async def _session_or_new(self) -> aiohttp.ClientSession:
        if self._session is None or self._session.closed:
            self._session = aiohttp.ClientSession(
                timeout=aiohttp.ClientTimeout(total=120),
                headers={"Authorization": f"Bearer {self.api_key}"},
            )
        return self._session

    async def close(self):
        if self._session and not self._session.closed:
            await self._session.close()
            self._session = None

    async def _request(self, method: str, path: str, **kwargs) -> dict[str, Any]:
        session = await self._session_or_new()
        async with session.request(method, f"{self.base_url}{path}", **kwargs) as response:
            body = await response.text()
            if not response.ok:
                raise RuntimeError(f"RunPod {response.status}: {body[:500]}")
            try:
                return json.loads(body)
            except json.JSONDecodeError:
                raise RuntimeError(f"RunPod returned non-JSON response: {body[:500]}")

    async def run(self, job_input: dict[str, Any]) -> str:
        """Queue a job; returns the RunPod job id."""
        body: dict[str, Any] = {"input": job_input}
        s3 = SETTINGS.resolved_s3_config()
        if s3:
            body["s3Config"] = s3
        result = await self._request("POST", "/run", json=body)
        job_id = result.get("id")
        if not job_id:
            raise RuntimeError(f"RunPod /run did not return a job id: {result}")
        return job_id

    async def status(self, job_id: str) -> dict[str, Any]:
        return await self._request("GET", f"/status/{job_id}")

    async def cancel(self, job_id: str) -> dict[str, Any]:
        return await self._request("POST", f"/cancel/{job_id}")

    def _is_serverless(self) -> bool:
        return self.base_url.startswith("https://api.runpod.ai/")

    async def health(self) -> dict[str, Any]:
        """Query worker health (GET /health on Pod, POST /runsync action=health on Serverless)."""
        if not self._is_serverless():
            return await self._request("GET", "/health")
        res = await self._request("POST", "/runsync", json={"input": {"action": "health"}})
        out = res.get("output")
        return out if isinstance(out, dict) else res

    async def get_object_info(self, node_class: str | None = None) -> dict[str, Any]:
        """Query ComfyUI /object_info via Pod HTTP or Serverless runsync action."""
        if not self._is_serverless():
            path = f"/object_info/{urllib.parse.quote(node_class, safe='')}" if node_class else "/object_info"
            return await self._request("GET", path)
        inp: dict[str, Any] = {"action": "object_info"}
        if node_class:
            inp["node_class"] = node_class
        res = await self._request("POST", "/runsync", json={"input": inp})
        if res.get("status") == "FAILED" or res.get("error"):
            raise RuntimeError(f"RunPod object_info failed: {res.get('error') or res}")
        out = res.get("output")
        if isinstance(out, dict) and isinstance(out.get("object_info"), dict):
            return out["object_info"]
        if isinstance(out, dict):
            return out
        raise RuntimeError(f"RunPod object_info returned unexpected payload: {res}")

    async def wait_for_completion(
        self,
        job_id: str,
        timeout: float | None = None,
        poll_interval: float | None = None,
    ) -> dict[str, Any]:
        """Poll /status until a terminal state; returns the full status payload."""
        timeout = timeout or SETTINGS.runpod_job_timeout
        poll_interval = poll_interval or SETTINGS.runpod_poll_interval
        loop = asyncio.get_event_loop()
        deadline = loop.time() + timeout
        while loop.time() < deadline:
            result = await self.status(job_id)
            state = result.get("status", "")
            if state in TERMINAL_STATES:
                return result
            await asyncio.sleep(poll_interval)
        return {"id": job_id, "status": "TIMED_OUT", "error": f"job exceeded {timeout}s"}


async def get_account_balance(api_key: str | None = None) -> dict[str, Any]:
    """Fetch RunPod account balance via REST v2 (/v2/billing/balance) with GraphQL fallback."""
    key = (api_key or SETTINGS.runpod_api_key or "").strip()
    if not key:
        raise RuntimeError("RunPod API key not set")

    headers = {"Authorization": f"Bearer {key}"}
    timeout = aiohttp.ClientTimeout(total=15)
    async with aiohttp.ClientSession(timeout=timeout, headers=headers) as session:
        rest_error: str | None = None
        try:
            async with session.get("https://api.runpod.io/v2/billing/balance") as resp:
                body = await resp.text()
                if resp.ok:
                    data = json.loads(body) if body else {}
                    if isinstance(data, dict) and data.get("balanceAmount") is not None:
                        return {
                            "balance_usd": float(data["balanceAmount"]),
                            "billing_mode": str(data.get("billingMode") or "") or None,
                            "spend_per_hr": None,
                            "source": "rest_v2",
                        }
                    rest_error = f"RunPod REST v2 missing balanceAmount: {body[:200]}"
                else:
                    rest_error = f"RunPod REST v2 HTTP {resp.status}: {body[:200]}"
        except Exception as exc:
            rest_error = str(exc)

        # Fallback to GraphQL myself query
        gql_payload = {"query": "query { myself { clientBalance currentSpendPerHr } }"}
        async with session.post("https://api.runpod.io/graphql", json=gql_payload) as resp:
            body = await resp.text()
            if not resp.ok:
                raise RuntimeError(f"{rest_error or 'RunPod REST v2 failed'}; GraphQL HTTP {resp.status}: {body[:200]}")
            data = json.loads(body) if body else {}
            myself = data.get("data", {}).get("myself") if isinstance(data, dict) else None
            if not isinstance(myself, dict) or myself.get("clientBalance") is None:
                raise RuntimeError(rest_error or f"RunPod GraphQL missing clientBalance: {body[:200]}")
            spend = myself.get("currentSpendPerHr")
            return {
                "balance_usd": float(myself["clientBalance"]),
                "billing_mode": None,
                "spend_per_hr": float(spend) if spend is not None else None,
                "source": "graphql",
            }
