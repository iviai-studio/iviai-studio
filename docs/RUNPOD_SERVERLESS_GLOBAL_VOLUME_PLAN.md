# Implementation Plan: RunPod Serverless with Global Volumes, Option-A Worker Shutdown, and Cloudflare R2 Offload

- **Status:** Planned (Ready for clean-prompt implementation)
- **Date:** 2026-12-17
- **Scope:** Multi-repo (`runpod-forgehub` + `ForgeHub`)
- **Goal:** Enable cost-effective, high-availability **RunPod Serverless** execution using **Global Volumes** (region-independent GPU availability + 100 GB free tier), **2-minute `idleTimeout`** with an on-demand **Shut Down Worker** button in ForgeHub, and **Cloudflare R2** (\$0/month free tier, zero egress) for large (>10 MB) output files — while preserving full backward compatibility with classic **RunPod Network Volumes (RunPod S3)** and **RunPod Pods**.

---

## 1. Architectural Decisions (Locked)

1. **Unified Application-Level Read-Only Volume Mode (`runpod-forgehub`):**
   - RunPod containers do not grant `CAP_SYS_ADMIN` (so `mount -o remount,ro` fails with `EPERM`) and RunPod UI/API has no `:ro` mount toggle for Global/Network Volumes.
   - Instead, `runpod-forgehub` enforces **strict application-level read-only** by default (`VOLUME_READ_ONLY=true`, `VOLUME_AUTOPOPULATE=false`) for **both Serverless and GPU Pods**, eliminating every write path to `/runpod-volume` and `/workspace`:
     - Run ComfyUI directly from `/opt/comfyui-baked` in all modes (faster cold starts, zero volume writes for `output/`, `input/`, `temp/`, `user/`).
     - Move `comfy.log` to `/tmp/comfy.log` (previously `/workspace/comfy.log`).
     - Move `pod_server.py` `POD_FILES_DIR` to `/tmp/pod_outputs` (previously `${VOL_ROOT}/pod_outputs`).
     - Skip copying `update-models.sh`/`manifests/`, skip `populate-volume.sh`, skip `models/tensorrt` & `models/onnx` symlinks into `${VOL_ROOT}`, and skip `_prune_volume_outputs()` when `VOLUME_READ_ONLY=true`.
   - Model population and updates are performed via a low-cost **RunPod CPU Pod** with the Global/Network Volume attached, running `/opt/serverless/update-models.sh --profiles ...`.
   - Escape hatch: operators who still want legacy writable volume behavior on a Pod can explicitly set `VOLUME_READ_ONLY=false` (and optionally `VOLUME_AUTOPOPULATE=true`).

2. **Coexistence of Classic RunPod S3 and External S3 / Cloudflare R2 (`ForgeHub`):**
   - **Never discard classic RunPod Network Volume S3.** Keep two independent credential groups in ForgeHub settings:
     - **Classic RunPod S3 (`runpod_s3_*`):** auto-populated by `EndpointSwitcher` for endpoints backed by a regional Network Volume.
     - **External S3 / Cloudflare R2 (`external_s3_*`):** optional for classic Network Volumes, **required for Global Volume Serverless endpoints** (since Global Volumes have no native S3 API).
   - **Block with Override Option:** When submitting to a detected Global Volume Serverless endpoint without Cloudflare R2 configured in ForgeHub, **block submission by default** and display a modal offering:
     1. Open RunPod Settings to configure Cloudflare R2 (recommended), **or**
     2. **Override and proceed**, displaying an explicit warning that the RunPod Serverless Endpoint must have `S3_ENDPOINT_URL`, `S3_BUCKET_NAME`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and `S3_REGION=auto` configured in its environment variables for Cloudflare R2 large-file offload to work.
   - **Cloudflare R2 `boto3` compatibility:** Update `_s3_client()` in `runpod-forgehub/handler.py` to support `signature_version="s3v4"`, `region_name="auto"`, and `request_checksum_calculation="when_required"` / `response_checksum_validation="when_required"` (required by `boto3 >= 1.36` with Cloudflare R2), while remaining 100% compatible with `s3api-<dc>.runpod.io`.

3. **Serverless-Only Option-A Worker Shutdown & Auto-Wake (`ForgeHub`):**
   - Configure Serverless endpoints with a higher `idleTimeout` (recommended default: **`120` seconds**) to avoid cold starts during brief pauses between jobs.
   - Provide a **Shut Down Worker (Sleep)** action strictly for **`kind === "serverless"`** endpoints (completely hidden in UI and rejected with HTTP `400` in backend for `kind === "pod"`).
   - **Option-A safe shutdown sequence:**
     1. Query `GET https://api.runpod.ai/v2/{endpoint_id}/health` (platform-level health; does not wake workers).
     2. If **idle / no active jobs** (`workers.running == 0 && jobs.inProgress == 0 && jobs.inQueue == 0`): persist previous `workers.max` and `idleTimeout` in `settings.json` (`serverless_sleep_state[endpoint_id]`) and send `PATCH https://api.runpod.io/v2/serverless/{endpoint_id}` with `{"workers": {"min": 0, "max": 0}}` for **immediate teardown**.
     3. If **job is running or queued** (`workers.running > 0 || jobs.inProgress > 0 || jobs.inQueue > 0`): do **not** kill the active job; persist previous `idleTimeout` and send `PATCH` with `{"workers": {"min": 0, "idleTimeout": 1}}` so the worker drains immediately after completing the current job.
   - **Persisted Auto-Wake on Next Run:** Before `POST /run` on any Serverless endpoint, `ForgeHub` checks `serverless_sleep_state[endpoint_id]` and automatically restores `workers.max` and/or `idleTimeout` (e.g., back to `120s`). Persisting this state in `settings.json` ensures the endpoint is never left stuck at `workers.max = 0` even if ForgeHub restarts.

---

## 2. Phase 1 — `runpod-forgehub` Changes

Repository: `c:\Users\marco\source\ForgeHub-Companion\runpod-forgehub`

### 1.1 `Dockerfile`
- Update runtime defaults around lines 77–82:
  ```dockerfile
  ENV COMFYUI_DIR="/opt/comfyui-baked" \
      COMFY_LOG_PATH="/tmp/comfy.log" \
      VOLUME_READ_ONLY="true" \
      VOLUME_AUTOPOPULATE="false" \
      JOB_TIMEOUT_S="1800" \
      VENV_SUFFIX="cu130" \
      RUN_MODE="auto" \
      POD_API_PORT="8000" \
      MODEL_PROFILES="${MODEL_PROFILES}"
  ```

### 1.2 `serverless-entrypoint.sh`
- **Unified `COMFYUI_DIR`:** Default `COMFYUI_DIR="${COMFYUI_DIR:-/opt/comfyui-baked}"` for **both** `serverless` and `pod` modes (remove the `if [ "$MODE" = "pod" ] ...` branch that forced Serverless to copy `/opt/comfyui-baked` into `/workspace/runpod-slim/ComfyUI`). Keep the `if [ ! -f "$COMFYUI_DIR/main.py" ]` materialization fallback only when a user explicitly overrides `COMFYUI_DIR` to another path.
- **Add `VOLUME_READ_ONLY` flag:**
  ```bash
  VOLUME_READ_ONLY="${VOLUME_READ_ONLY:-true}"
  export VOLUME_READ_ONLY
  ```
  Normalize via helper check (`true`, `1`, `yes` case-insensitive).
- **Skip all writes to `${VOL_ROOT}` when `VOLUME_READ_ONLY=true`:**
  - Keep generating `$COMFYUI_DIR/extra_model_paths.yaml` (writes to local container disk `/opt/comfyui-baked/extra_model_paths.yaml`, reading models from `${VOL_ROOT}/models`).
  - Only copy `update-models.sh`, `models-deprecated.txt`, and `manifests/` to `${VOL_ROOT}` when `VOLUME_READ_ONLY != true`.
  - Only execute `/opt/serverless/populate-volume.sh` when `VOLUME_READ_ONLY != true` AND `${VOLUME_AUTOPOPULATE:-false} = true`; otherwise write:
    ```json
    {"status":"readonly","vol_root":"<VOL_ROOT>","error":null}
    ```
    (or `"disabled"` when `VOLUME_READ_ONLY=false` and `VOLUME_AUTOPOPULATE=false`) into `$PREP_STATUS`.
  - Only create `${VOL_ROOT}/models/{tensorrt,onnx}` and symlinks when `VOLUME_READ_ONLY != true`. When `VOLUME_READ_ONLY=true`, ensure local `$COMFYUI_DIR/models/tensorrt` and `$COMFYUI_DIR/models/onnx` exist as regular local directories on container disk.
- Log `volume_read_only=${VOLUME_READ_ONLY}` in the startup banner.

### 1.3 `handler.py`
- Add module-level env constants:
  ```python
  COMFY_LOG_PATH = os.environ.get("COMFY_LOG_PATH", "/tmp/comfy.log")
  VOLUME_READ_ONLY = os.environ.get("VOLUME_READ_ONLY", "true").strip().lower() in ("1", "true", "yes")
  ```
- Update `_boot_comfy()` (line 101) and `_ensure_comfy()` (line 151) to use `COMFY_LOG_PATH` instead of hardcoded `/workspace/comfy.log`.
- Update `_s3_client(cfg)` (lines 464–476) for **Cloudflare R2 + RunPod S3** dual compatibility:
  - Parse `host = urllib.parse.urlparse(cfg["endpointUrl"]).netloc.lower()`.
  - Region resolution:
    - Explicit `cfg.get("region")` wins.
    - If `host.endswith(".r2.cloudflarestorage.com")` → default to `"auto"`.
    - Else if `host.startswith("s3api-")` → extract datacenter prefix (existing behavior).
    - Else → `"us-east-1"`.
  - Build `botocore.config.Config`:
    ```python
    cfg_kwargs: dict[str, Any] = {
        "signature_version": "s3v4",
        "s3": {"addressing_style": "path"},
    }
    try:
        botocore_cfg = Config(
            **cfg_kwargs,
            request_checksum_calculation="when_required",
            response_checksum_validation="when_required",
        )
    except TypeError:
        botocore_cfg = Config(**cfg_kwargs)
    ```
    *(The `TypeError` fallback keeps unit tests and older `botocore` builds green while fixing `boto3 >= 1.36` checksum mismatches on Cloudflare R2.)*
- Update `_prune_volume_outputs()` (line 521) and its call site in `handler()` (line 802):
  - Skip immediately if `VOLUME_READ_ONLY` is `True`.
  - Also pass active `s3_cfg` (or check host) and skip if S3 endpoint is external (not `*.runpod.io`), since external S3 (Cloudflare R2) never writes into `${VOL_ROOT}/outputs`.
- Update `health_payload()` (lines 576–588) to include:
  - `"volume_read_only": VOLUME_READ_ONLY`
  - `"comfy_log_path": COMFY_LOG_PATH`

### 1.4 `pod_server.py`
- Update line 30:
  ```python
  POD_FILES_DIR = Path(os.environ.get("POD_FILES_DIR") or "/tmp/pod_outputs")
  ```
  This keeps temporary HTTP download artifacts on local container disk in Pod mode, making Pods 100% compatible with Global Volumes too.

### 1.5 `runpod-forgehub` Tests & Docs
- **`tests/test_handler_v2.py`:**
  - Test `_s3_client()` with Cloudflare R2 URL (`https://abc123.r2.cloudflarestorage.com`) → verifies `region_name="auto"`, `signature_version="s3v4"`, `addressing_style="path"`, and `when_required` checksum settings.
  - Test `_s3_client()` with classic RunPod S3 URL (`https://s3api-us-ne-1.runpod.io/`) → verifies `region_name="us-ne-1"`.
  - Test `_prune_volume_outputs()` is a no-op when `VOLUME_READ_ONLY=True` or external S3 is configured, and still prunes stale dirs when `VOLUME_READ_ONLY=False` with RunPod S3.
  - Test `health_payload()` exposes `volume_read_only`.
- **`README.md` & `docs/DECISIONS.md`:**
  - Document unified `VOLUME_READ_ONLY=true` / `/opt/comfyui-baked` defaults, CPU Pod maintenance via `bash /opt/serverless/update-models.sh --profiles ...`, and Cloudflare R2 environment variables for Serverless.

---

## 3. Phase 2 — `ForgeHub` Backend Changes

Repository: `c:\Users\marco\source\ForgeHub-Companion\ForgeHub`

### 2.1 `forgehub_backend/config.py`
- Add new persisted setting keys to the settings persistence list (alongside lines 144–147):
  - `"external_s3_endpoint"`
  - `"external_s3_bucket"`
  - `"external_s3_access_id"`
  - `"external_s3_access_secret"`
  - `"external_s3_region"`
  - `"external_s3_prefer_always"`
  - `"global_volume_allow_env_s3_override"`
  - `"serverless_default_idle_timeout"`
  - `"serverless_sleep_state"` *(dict[str, dict], persisted in `settings.json` only — not editable directly as a raw text input)*
- Load `.env` defaults:
  - `EXTERNAL_S3_ENDPOINT_URL` (default `""`)
  - `EXTERNAL_S3_BUCKET` (default `""`)
  - `EXTERNAL_S3_ACCESS_ID` (default `""`)
  - `EXTERNAL_S3_ACCESS_SECRET` (default `""`)
  - `EXTERNAL_S3_REGION` (default `"auto"`)
  - `EXTERNAL_S3_PREFER_ALWAYS` (default `False`)
  - `GLOBAL_VOLUME_ALLOW_ENV_S3_OVERRIDE` (default `False`)
  - `SERVERLESS_DEFAULT_IDLE_TIMEOUT` (default `120`)
- Keep classic `runpod_s3_datacenter` → `runpod_s3_endpoint = f"https://s3api-{dc}.runpod.io/"` derivation strictly isolated to `runpod_s3_*` so it **never** affects `external_s3_endpoint`.
- Add helper properties/functions on `SETTINGS`:
  - `has_classic_runpod_s3() -> bool`
  - `has_external_s3() -> bool`
  - `get_external_s3_config() -> dict[str, str] | None`
  - `get_classic_runpod_s3_config() -> dict[str, str] | None`

### 2.2 `forgehub_backend/runpod_client.py`
- **Global Volume & Idle Timeout Extraction:**
  - Add `_extract_global_volume_id(obj: dict[str, Any]) -> str`:
    - Check `obj.get("globalVolumeId")`, `obj.get("globalVolumes")` (string or dict list), and `obj.get("mounts", {}).get("global")` (list/dict with `id`/`volumeId`).
  - Add `_resolve_storage_type(net_vol_id: str, global_vol_id: str) -> Literal["network_volume", "global_volume", "none"]`:
    - If `global_vol_id`: `"global_volume"`
    - Else if `net_vol_id`: `"network_volume"`
    - Else: `"none"`
  - Update `_fetch_serverless()` (lines 112–141) to also extract:
    - `"globalVolumeId": global_vol_id`
    - `"storageType": _resolve_storage_type(net_vol_id, global_vol_id)`
    - `"idleTimeout": (ep.get("workers") or {}).get("idleTimeout") or ep.get("idleTimeout")`
  - Update `_fetch_pods()` (lines 144–181) similarly (`globalVolumeId`, `storageType`).
  - Update `detect_endpoint_storage()` (lines 236–279) to include `"globalVolumeId"`, `"storageType"`, and `"idleTimeout"`.
- **Single Endpoint Metadata Fetch:**
  - Add `get_serverless_endpoint(endpoint_id: str, api_key: str | None = None) -> dict[str, Any]` (`GET https://api.runpod.io/v2/serverless/{endpoint_id}`) with graceful fallback to scanning `list_endpoints_with_warnings()`.
- **Platform-Level Serverless Health (`GET https://api.runpod.ai/v2/{endpoint_id}/health`):**
  - Add `get_serverless_endpoint_health(endpoint_id: str, api_key: str | None = None) -> dict[str, Any]`:
    - Reject Pod URLs (`is_direct_url(endpoint_id)` → `ValueError`).
    - Return normalized:
      ```python
      {
          "endpointId": target,
          "workers": {"idle": int, "ready": int, "running": int, "initializing": int, "throttled": int},
          "jobs": {"inQueue": int, "inProgress": int, "completed": int, "failed": int},
          "sleepState": SETTINGS.serverless_sleep_state.get(target),
      }
      ```
- **Option-A Serverless Shutdown & Auto-Wake:**
  - Add `patch_serverless_endpoint_workers(endpoint_id: str, workers_patch: dict[str, Any], api_key: str | None = None) -> dict[str, Any]` wrapping `PATCH https://api.runpod.io/v2/serverless/{target}` with `{"workers": workers_patch}`.
  - Add `sleep_serverless_workers(endpoint_id: str, api_key: str | None = None) -> dict[str, Any]`:
    1. Reject Pod URLs (`is_direct_url` → `ValueError`).
    2. Fetch endpoint config (`workers.max`, `workers.idleTimeout`) and live `/health`.
    3. Compute `active_jobs = workers.running + jobs.inProgress + jobs.inQueue`.
    4. **If `active_jobs == 0` (Idle):**
       - Determine `restore_max`: if existing sleep state already saved `restore_workers_max`, preserve it; else `max(1, int(current_max or 1))`.
       - Determine `restore_idle`: if existing sleep state saved `restore_idle_timeout`, preserve it; else `int(current_idle or SETTINGS.serverless_default_idle_timeout or 120)`.
       - Persist `SETTINGS.serverless_sleep_state[target] = {"mode": "max_zero", "restore_workers_max": restore_max, "restore_idle_timeout": restore_idle, "slept_at": utc_iso()}` to `settings.json`.
       - PATCH `{"min": 0, "max": 0}`.
       - Return `{"endpointId": target, "action": "scaled_to_zero", "restoreWorkersMax": restore_max, "restoreIdleTimeout": restore_idle, "health": health}`.
    5. **If `active_jobs > 0` (Busy — safe drain):**
       - Determine `restore_idle`: preserve existing saved value or `int(current_idle or SETTINGS.serverless_default_idle_timeout or 120)`.
       - Persist `SETTINGS.serverless_sleep_state[target] = {"mode": "idle_drain", "restore_workers_max": max(1, int(current_max or 1)), "restore_idle_timeout": restore_idle, "slept_at": utc_iso()}` to `settings.json`.
       - PATCH `{"min": 0, "idleTimeout": 1}`.
       - Return `{"endpointId": target, "action": "drain_after_job", "restoreIdleTimeout": restore_idle, "health": health}`.
  - Add `ensure_serverless_awake(endpoint_id: str, api_key: str | None = None) -> dict[str, Any] | None`:
    - Skip if `is_direct_url(endpoint_id)`.
    - Look up `state = SETTINGS.serverless_sleep_state.get(target)`.
    - If `state` is present:
      - Build patch:
        - If `state["mode"] == "max_zero"`: `{"max": max(1, int(state.get("restore_workers_max", 1))), "idleTimeout": int(state.get("restore_idle_timeout", SETTINGS.serverless_default_idle_timeout))}`
        - If `state["mode"] == "idle_drain"`: `{"idleTimeout": int(state.get("restore_idle_timeout", SETTINGS.serverless_default_idle_timeout))}`
      - Send `PATCH`, remove `target` from `SETTINGS.serverless_sleep_state`, persist `settings.json`, and return wake metadata.
    - Return `None` if endpoint was not put to sleep by ForgeHub.
- **Dual S3 Selection & Global Volume Gate:**
  - Define custom exception:
    ```python
    class GlobalVolumeS3RequiredError(RuntimeError):
        def __init__(self, endpoint_id: str, message: str):
            super().__init__(message)
            self.endpoint_id = endpoint_id
    ```
  - Add `resolve_s3_config_for_endpoint(endpoint_id: str, storage_type: str | None, *, allow_env_s3_override: bool = False) -> tuple[dict[str, str] | None, str]`:
    - Returns `(s3_config_or_none, source_label)` where `source_label` is `"pod" | "external_r2" | "runpod_s3" | "env_override" | "none"`.
    - Logic:
      - `is_direct_url(endpoint_id)` → `(None, "pod")`
      - `storage_type == "global_volume"`:
        - If `SETTINGS.has_external_s3()` → `(SETTINGS.get_external_s3_config(), "external_r2")`
        - Else if `allow_env_s3_override or SETTINGS.global_volume_allow_env_s3_override` → `(None, "env_override")`
        - Else → raise `GlobalVolumeS3RequiredError(endpoint_id, ...)`
      - `storage_type == "network_volume"`:
        - If `SETTINGS.external_s3_prefer_always and SETTINGS.has_external_s3()` → `(SETTINGS.get_external_s3_config(), "external_r2")`
        - Else if `SETTINGS.has_classic_runpod_s3()` → `(SETTINGS.get_classic_runpod_s3_config(), "runpod_s3")`
        - Else if `SETTINGS.has_external_s3()` → `(SETTINGS.get_external_s3_config(), "external_r2")`
        - Else → `(None, "none")`
      - `storage_type in ("none", "", None)`:
        - Prefer `external_s3` if `external_s3_prefer_always` and configured; else classic `runpod_s3` if configured; else `external_s3` if configured; else `(None, "none")`.
  - Update `RunPodClient.run(self, job_input: dict[str, Any], *, s3_config: dict[str, str] | None = _UNSET)` so callers pass the resolved `s3_config` cleanly (defaulting to legacy behavior only when `_UNSET`).
- **External S3 / R2 Connectivity Test:**
  - Add `test_external_s3_connection(cfg: dict[str, str]) -> dict[str, Any]` using `boto3` (`head_bucket` or `list_objects_v2(MaxKeys=1)`) with the exact same `s3v4` + `auto` + `when_required` Config as `runpod-forgehub/handler.py`, so a green test guarantees the worker will succeed too. *(Verify `boto3` is in `ForgeHub/pyproject.toml` dependencies; add if absent.)*

### 2.3 `forgehub_backend/models.py`, `main.py`, and `executor.py`
- **`models.py`:**
  - Add fields to `SettingsUpdate`: `external_s3_endpoint`, `external_s3_bucket`, `external_s3_access_id`, `external_s3_access_secret`, `external_s3_region`, `external_s3_prefer_always`, `global_volume_allow_env_s3_override`, `serverless_default_idle_timeout`.
  - Add `allow_env_s3_override: bool = False` to `ExecuteRequest`.
  - Add `EndpointActionRequest` (`endpoint_id: str | None = None`, `api_key: str | None = None`) and `ExternalS3TestRequest`.
- **`main.py`:**
  - Expose new fields in `GET /settings` and `PUT /settings` (secrets exposed only as `external_s3_access_id_set` / `external_s3_access_secret_set`).
  - Add Serverless lifecycle endpoints (all rejecting Pod URLs with HTTP `400`):
    - `GET /runpod/endpoint-health` (`endpoint_id: str = ""`)
    - `POST /runpod/endpoint-sleep` (`EndpointActionRequest`)
    - `POST /runpod/endpoint-wake` (`EndpointActionRequest`)
  - Add `POST /runpod/external-s3/test` (`ExternalS3TestRequest`).
  - Maintain a lightweight in-memory endpoint storage-type cache (TTL ~5 min, invalidated on `PUT /settings` or `GET /runpod/endpoints`) so `_submit_single_job()` knows `storageType` without adding extra latency to every job.
  - In `POST /execute` / `_submit_single_job()`:
    - Catch `GlobalVolumeS3RequiredError` and return HTTP `422` with structured JSON payload:
      ```json
      {
        "detail": {
          "code": "GLOBAL_VOLUME_R2_REQUIRED",
          "endpoint_id": "<id>",
          "message": "This Serverless endpoint uses a Global Volume, which does not support RunPod's S3 API for large files (>10 MB). Configure Cloudflare R2 in Settings → RunPod, or override if you configured S3_* environment variables directly on the RunPod endpoint.",
          "required_env_vars": [
            "S3_ENDPOINT_URL",
            "S3_BUCKET_NAME",
            "S3_ACCESS_KEY_ID",
            "S3_SECRET_ACCESS_KEY",
            "S3_REGION"
          ],
          "can_override": true
        }
      }
      ```
- **`executor.py`:**
  - Before `self._client_for(endpoint_id).run(payload, ...)` on a RunPod Serverless endpoint:
    1. Resolve `s3_config` via `resolve_s3_config_for_endpoint(...)` (passing `allow_env_s3_override`).
    2. Call `await ensure_serverless_awake(endpoint_id)` so any endpoint previously put to sleep via Option A wakes automatically (`workers.max` and/or `idleTimeout` restored).
    3. Submit `await client.run(payload, s3_config=s3_config)`.

---

## 4. Phase 3 — `ForgeHub` Frontend Changes

Repository: `c:\Users\marco\source\ForgeHub-Companion\ForgeHub\forgehub-app`

### 3.1 `src/api.ts`
- Extend `ForgeHubSettings`:
  - `external_s3_endpoint: string`
  - `external_s3_bucket: string`
  - `external_s3_access_id_set: boolean`
  - `external_s3_access_secret_set: boolean`
  - `external_s3_region: string`
  - `external_s3_prefer_always: boolean`
  - `global_volume_allow_env_s3_override: boolean`
  - `serverless_default_idle_timeout: number`
- Extend `RunpodEndpoint`:
  - `storageType?: "network_volume" | "global_volume" | "none"`
  - `globalVolumeId?: string`
  - `idleTimeout?: number | null`
- Add `ServerlessEndpointHealth`, `SleepWorkersResult`, and client methods:
  - `getEndpointHealth(endpointId?: string)`
  - `sleepEndpointWorkers(endpointId?: string)`
  - `wakeEndpointWorkers(endpointId?: string)`
  - `testExternalS3(payload?: ...)`
- Allow passing `allow_env_s3_override?: boolean` in `execute()`.

### 3.2 `src/components/SettingsDialog.tsx`
- Keep the existing **RunPod Network Volume S3** block intact (only auto-filled when `storageType === "network_volume"`).
- Add an **External S3 / Cloudflare R2** card directly below it:
  - Description explaining that it is optional for classic Network Volumes and required for **Global Volume** Serverless endpoints (free tier: 10 GB storage, unlimited free egress; recommend 1-day bucket Lifecycle Rule).
  - Inputs: `Endpoint URL` (`https://<ACCOUNT_ID>.r2.cloudflarestorage.com`), `Bucket`, `Access Key ID`, `Secret Access Key`, `Region` (default `auto`).
  - Action button: **Test Connection** (`POST /runpod/external-s3/test`) with inline success/error feedback.
  - Checkbox 1: *"Prefer External S3 / R2 even on classic Network Volume endpoints"* (`external_s3_prefer_always`).
  - Checkbox 2: *"Allow Global Volume endpoints without ForgeHub R2 credentials (Endpoint env vars override)"* (`global_volume_allow_env_s3_override`), displaying an explicit amber note listing `S3_ENDPOINT_URL`, `S3_BUCKET_NAME`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_REGION=auto`.
- Add **Serverless Idle Timeout (seconds)** numeric input (default `120`, range `1–3600`) paired with a button/apply action to update the current Serverless endpoint's `idleTimeout` as well as saving the default restore value.

### 3.3 `src/components/EndpointSwitcher.tsx`
- **Storage-aware endpoint selection:**
  - In `handleSelect(ep)` (lines 187–215): only patch `runpod_s3_bucket` / `runpod_s3_datacenter` when `ep.storageType === "network_volume"` (do **not** clobber classic S3 fields when switching to a Global Volume endpoint or Pod).
  - Show a compact storage badge (`Global Vol` / `Net Vol`) on Serverless items in the dropdown.
  - Cache `storageType` alongside `name` and `kind` in `CachedEndpointMeta`.
- **Serverless-Only Worker Status + Option-A Shutdown Button:**
  - **Strictly render ONLY when `currentKind === "serverless"`** (never render for Pods).
  - Show compact inline status + action next to the switcher button (or inside its footer strip):
    - Fetch `getEndpointHealth()` when the switcher mounts/changes to a Serverless endpoint, when a job finishes, and on a lightweight poll (e.g. every 15s) **only while** `idle > 0 || running > 0 || initializing > 0` (stops polling automatically when all counts reach `0`).
    - **Idle (`idle > 0 && running === 0`):** badge `1 idle` + button **Sleep / Shut down** (`Power` icon) → calls `sleepEndpointWorkers()` → immediately scales `workers.max = 0` and shows `Sleeping` (auto-wakes on next job).
    - **Running (`running > 0`):** badge `1 running` + button **Stop after job** (`Moon` icon) → calls `sleepEndpointWorkers()` → sets `idleTimeout = 1` without killing the active job and shows `Draining`.
    - **Sleeping (`sleepState?.mode === "max_zero"`):** badge `Sleeping` (tooltip: *"Workers shut down to save cost; will auto-wake on next run"* + optional manual **Wake** click).
    - **Zero active workers (`idle === 0 && running === 0 && !sleepState`):** subtle `0w` indicator (no shutdown needed).
- **Global Volume Missing-R2 Warning Indicator:**
  - When `currentKind === "serverless"` and `storageType === "global_volume"` and neither `external_s3` nor `global_volume_allow_env_s3_override` is enabled, show an amber warning icon with tooltip *"Global Volume requires Cloudflare R2 — click to configure"*.

### 3.4 Execution Gate & Override Modal (`src/App.tsx` / submission handler)
- When `execute()` fails with HTTP `422` and `detail.code === "GLOBAL_VOLUME_R2_REQUIRED"`:
  - Open a clean modal displaying:
    - Why R2 is needed (Global Volume has no RunPod S3 API; videos >10 MB fail without external S3).
    - **Explicit override warning box:** *"If you proceed without configuring Cloudflare R2 in ForgeHub, your RunPod Serverless Endpoint MUST define the following environment variables for Cloudflare R2 to work: `S3_ENDPOINT_URL`, `S3_BUCKET_NAME`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_REGION=auto`."*
    - Optional checkbox: *"Don't ask again (save override in Settings)"*.
    - Buttons:
      - **Configure Cloudflare R2** (opens Settings → RunPod directly)
      - **Proceed Anyway (Override)** (saves checkbox if ticked and retries `execute(..., { allow_env_s3_override: true })`)
      - **Cancel**

### 3.5 `src/i18n.ts`
- Add all new translation keys in **all 4 locales**: `en`, `pt`, `es`, `it`.

---

## 5. Phase 4 — Verification & Live E2E Runbook

### 4.1 Automated Tests
1. **`runpod-forgehub`:**
   ```powershell
   cd c:\Users\marco\source\ForgeHub-Companion\runpod-forgehub
   pytest -v
   ```
   Verify all existing tests + new R2 `_s3_client`, `VOLUME_READ_ONLY`, `_prune_volume_outputs`, and `COMFY_LOG_PATH` tests pass.
2. **`ForgeHub` Backend:**
   ```powershell
   cd c:\Users\marco\source\ForgeHub-Companion\ForgeHub
   pytest -v
   ```
   Add/update `tests/test_serverless.py` covering:
   - Global Volume vs Network Volume detection in `_fetch_serverless()` and `detect_endpoint_storage()`.
   - Dual S3 resolution: Network Volume → RunPod S3; Global Volume + R2 → R2; Global Volume without R2 → `GlobalVolumeS3RequiredError` (`422` with `GLOBAL_VOLUME_R2_REQUIRED`); Global Volume + override → proceeds with `s3Config` omitted.
   - Option-A shutdown: idle endpoint → `PATCH workers.max = 0` + persisted `serverless_sleep_state`; busy endpoint → `PATCH workers.idleTimeout = 1` (does not kill job); Pod URL → `400`.
   - Auto-wake: next `POST /run` restores `workers.max` and `idleTimeout` (including across simulated backend restart by reloading `settings.json`).
3. **`ForgeHub` Frontend:**
   ```powershell
   cd c:\Users\marco\source\ForgeHub-Companion\ForgeHub\forgehub-app
   npm.cmd run build
   ```
   Verify `tsc --noEmit` (with `noUnusedLocals`) and Vite build pass with zero errors.

### 4.2 Operational Setup & Live Smoke Test Checklist
1. **Cloudflare R2 Setup (one-time, \$0/month):**
   - Enable R2 in Cloudflare Dashboard (requires payment method on file; Free Tier = 10 GB storage, 1M Class A ops, 10M Class B ops, unlimited free egress).
   - Create private bucket (e.g. `forgehub-temp`) and add an **Object Lifecycle Rule**: delete objects after **1 day**.
   - Create an **R2 API Token** scoped to **Object Read & Write** on `forgehub-temp` only; record `Access Key ID`, `Secret Access Key`, and `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`.
2. **Global Volume Population (via CPU Pod):**
   - Create a Global Volume in RunPod Console (first 100 GB free).
   - Deploy a temporary CPU Pod attaching the Global Volume at `/workspace` and run `/opt/serverless/update-models.sh --profiles <profiles>` (or pull `update-models.sh` from GitHub).
   - Terminate the CPU Pod.
3. **Serverless Endpoint Configuration:**
   - Image: `marcoscmonteiro/runpod-forgehub:latest` (rebuilt after Phase 1).
   - Attach Global Volume (`/runpod-volume`), set `Idle Timeout = 120s`, `Active Workers = 0`, `Max Workers = 1+`, `FlashBoot = enabled`, `MODEL_PROFILES = <profiles>`, `VOLUME_READ_ONLY = true`.
4. **Live E2E Scenarios:**
   - [ ] Classic Network Volume Serverless endpoint still offloads >10 MB outputs via RunPod S3.
   - [ ] GPU Pod endpoint with Global Volume boots cleanly with zero writes to `/workspace`, serves outputs from `/tmp/pod_outputs`, and shows **no** Serverless Sleep button in ForgeHub.
   - [ ] Global Volume Serverless endpoint **without** R2 configured triggers the warning + override dialog in ForgeHub.
   - [ ] Global Volume Serverless endpoint **with** R2 configured in ForgeHub (tested via *Test Connection*) generates a >10 MB video, uploads to R2, and ForgeHub downloads it cleanly.
   - [ ] Clicking **Shut Down Worker** while idle immediately scales `workers.max` to `0`; submitting the next job automatically restores `workers.max` + `idleTimeout=120` and succeeds.
   - [ ] Clicking **Stop after job** while a job is running sets `idleTimeout=1` without interrupting the active job, drains the worker upon completion, and restores `idleTimeout=120` on the next submission.
