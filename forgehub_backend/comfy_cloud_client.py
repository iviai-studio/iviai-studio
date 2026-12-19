"""Async HTTP client for Comfy Cloud (https://cloud.comfy.org) & Comfy API Deployments."""

import json
import time
import urllib.parse
from pathlib import Path
from typing import Any

import aiohttp

from forgehub_backend.config import SETTINGS

COMFY_CLOUD_DEFAULT_URL = "https://cloud.comfy.org"
TERMINAL_JOB_STATES = {"completed", "succeeded", "error", "failed", "cancelled", "canceled", "expired"}


class ComfyCloudClient:
    """Async client wrapping Comfy API v2 (jobs/assets) and v1 Cloud API (user/userdata/object_info)."""

    def __init__(
        self,
        api_key: str | None = None,
        base_url: str | None = None,
        timeout_s: float = 120.0,
    ):
        self.api_key = (api_key if api_key is not None else SETTINGS.comfy_cloud_api_key).strip()
        raw_url = (base_url if base_url is not None else SETTINGS.comfy_cloud_base_url).strip()
        self.base_url = (raw_url or COMFY_CLOUD_DEFAULT_URL).rstrip("/")
        self._timeout_s = timeout_s
        self._session: aiohttp.ClientSession | None = None
        self._object_info_cache: dict[str, Any] | None = None
        self._object_info_ts: float = 0.0

    def auth_headers(self) -> dict[str, str]:
        """Return authentication headers for Comfy Cloud requests."""
        if not self.api_key:
            raise RuntimeError("Comfy Cloud API key is not set")
        return {
            "X-API-Key": self.api_key,
            "Authorization": f"Bearer {self.api_key}",
        }

    def asset_content_url(self, asset_id: str) -> str:
        """Build the authenticated asset content download URL."""
        encoded = urllib.parse.quote(asset_id, safe="")
        return f"{self.base_url}/api/v2/assets/{encoded}/content"

    async def _session_or_new(self) -> aiohttp.ClientSession:
        headers = self.auth_headers()
        if self._session is None or self._session.closed:
            self._session = aiohttp.ClientSession(
                timeout=aiohttp.ClientTimeout(total=self._timeout_s),
                headers=headers,
            )
        return self._session

    async def close(self) -> None:
        """Close the underlying aiohttp session if open."""
        if self._session and not self._session.closed:
            await self._session.close()
            self._session = None

    async def _request(self, method: str, path: str, **kwargs: Any) -> Any:
        session = await self._session_or_new()
        url = f"{self.base_url}{path}"
        async with session.request(method, url, **kwargs) as response:
            body = await response.text()
            if not response.ok:
                raise RuntimeError(f"Comfy Cloud {response.status}: {body[:500]}")
            if not body:
                return {}
            try:
                return json.loads(body)
            except json.JSONDecodeError as exc:
                raise RuntimeError(f"Comfy Cloud returned non-JSON response: {body[:500]}") from exc

    async def get_user(self) -> dict[str, Any]:
        """Fetch authenticated user & subscription info (GET /api/user)."""
        data = await self._request("GET", "/api/user")
        return data if isinstance(data, dict) else {"raw": data}

    async def get_balance(self) -> dict[str, Any]:
        """Best-effort Comfy.org credit balance lookup; falls back gracefully to portal_url."""
        portal_url = "https://platform.comfy.org"
        headers = self.auth_headers()
        timeout = aiohttp.ClientTimeout(total=10)
        comfy_credits_per_usd = 211.0

        def _extract_balance(payload: Any) -> dict[str, Any] | None:
            if not isinstance(payload, dict):
                return None

            for key in (
                "effective_balance_cents",
                "effective_balance_micros",
                "amount_cents",
                "amount_micros",
            ):
                val = payload.get(key)
                if isinstance(val, (int, float)) and not isinstance(val, bool):
                    usd = round(float(val) / 100.0, 2)
                    credits = int(round((float(val) / 100.0) * comfy_credits_per_usd))
                    pending_raw = payload.get("pending_charges_cents")
                    pending_credits = (
                        int(round((float(pending_raw) / 100.0) * comfy_credits_per_usd))
                        if isinstance(pending_raw, (int, float)) and not isinstance(pending_raw, bool)
                        else None
                    )
                    return {
                        "available": True,
                        "credits": credits,
                        "usd": usd,
                        "pending_credits": pending_credits,
                        "portal_url": portal_url,
                    }

            for key in ("credits", "credit_balance", "balance", "amount"):
                val = payload.get(key)
                if isinstance(val, (int, float)) and not isinstance(val, bool):
                    return {
                        "available": True,
                        "credits": int(round(float(val))),
                        "usd": None,
                        "pending_credits": None,
                        "portal_url": portal_url,
                    }
            return None

        async with aiohttp.ClientSession(timeout=timeout, headers=headers) as session:
            try:
                async with session.get("https://api.comfy.org/customers/balance") as resp:
                    if resp.ok:
                        data = await resp.json(content_type=None)
                        extracted = _extract_balance(data)
                        if extracted is not None:
                            return extracted
            except Exception:
                pass

        try:
            user_data = await self.get_user()
            extracted = _extract_balance(user_data)
            if extracted is not None:
                return extracted
        except Exception:
            pass

        return {
            "available": False,
            "credits": None,
            "usd": None,
            "pending_credits": None,
            "portal_url": portal_url,
            "reason": "api_unavailable",
        }

    async def get_object_info(
        self,
        force_refresh: bool = False,
        cache_ttl_s: float = 3600.0,
    ) -> dict[str, Any]:
        """Fetch ComfyUI node definitions (GET /api/object_info) with memory + disk cache."""
        now = time.time()
        if (
            not force_refresh
            and self._object_info_cache is not None
            and (now - self._object_info_ts) < cache_ttl_s
        ):
            return self._object_info_cache

        cache_path = SETTINGS.storage_dir / "cache" / "comfy_object_info.json"
        if not force_refresh and cache_path.is_file():
            try:
                age = now - cache_path.stat().st_mtime
                if age < cache_ttl_s:
                    cached = json.loads(cache_path.read_text(encoding="utf-8"))
                    if isinstance(cached, dict):
                        self._object_info_cache = cached
                        self._object_info_ts = now
                        return cached
            except Exception:
                pass

        data = await self._request("GET", "/api/object_info")
        if not isinstance(data, dict):
            raise RuntimeError("Comfy Cloud /api/object_info did not return a JSON object")
        self._object_info_cache = data
        self._object_info_ts = now
        try:
            cache_path.parent.mkdir(parents=True, exist_ok=True)
            cache_path.write_text(json.dumps(data), encoding="utf-8")
        except Exception:
            pass
        return data

    async def list_workflows(
        self,
        directory: str = "workflows/",
        recurse: bool = True,
        full_info: bool = True,
    ) -> list[Any]:
        """List user workflow files from Comfy Cloud (GET /api/userdata)."""
        params = {
            "dir": directory,
            "recurse": "true" if recurse else "false",
            "full_info": "true" if full_info else "false",
        }
        qs = urllib.parse.urlencode(params)
        data = await self._request("GET", f"/api/userdata?{qs}")
        return data if isinstance(data, list) else []

    async def download_workflow(self, file_path: str) -> dict[str, Any]:
        """Download a workflow JSON file from user data (GET /api/userdata/{file})."""
        encoded = urllib.parse.quote(file_path, safe="")
        data = await self._request("GET", f"/api/userdata/{encoded}")
        if not isinstance(data, dict):
            raise RuntimeError(f"Workflow {file_path} did not return a JSON object")
        return data

    async def upload_workflow(
        self,
        file_path: str,
        workflow: dict[str, Any],
        overwrite: bool = True,
    ) -> dict[str, Any]:
        """Upload or update a workflow JSON file in user data (POST /api/userdata/{file})."""
        encoded = urllib.parse.quote(file_path, safe="")
        qs = urllib.parse.urlencode({"overwrite": "true" if overwrite else "false"})
        data = await self._request(
            "POST",
            f"/api/userdata/{encoded}?{qs}",
            json=workflow,
        )
        return data if isinstance(data, dict) else {"result": data}

    async def delete_workflow(self, file_path: str) -> None:
        """Delete a workflow file from user data (DELETE /api/userdata/{file})."""
        encoded = urllib.parse.quote(file_path, safe="")
        await self._request("DELETE", f"/api/userdata/{encoded}")

    async def upload_asset(
        self,
        data: bytes,
        filename: str,
        content_type: str = "application/octet-stream",
    ) -> dict[str, Any]:
        """Upload an input media asset (POST /api/v2/assets).

        Comfy API v2 streams multipart uploads and requires `content_type` and
        `file_path` to be sent *before* `file` (which must be the last part).
        """
        safe_path = Path(filename).name.lstrip(".") or "upload.bin"
        clean_ct = (content_type or "application/octet-stream").strip() or "application/octet-stream"
        form = aiohttp.FormData()
        form.add_field("content_type", clean_ct)
        form.add_field("file_path", safe_path)
        form.add_field("file", data, filename=safe_path, content_type=clean_ct)
        resp = await self._request("POST", "/api/v2/assets", data=form)
        return resp if isinstance(resp, dict) else {"result": resp}

    async def delete_asset(self, asset_id: str) -> bool:
        """Delete a remote asset record (DELETE /api/v2/assets/{id}).

        Returns True when deleted or already absent (404), False if asset_id is empty.
        """
        aid = (asset_id or "").strip()
        if not aid:
            return False
        session = await self._session_or_new()
        encoded = urllib.parse.quote(aid, safe="")
        url = f"{self.base_url}/api/v2/assets/{encoded}"
        async with session.request("DELETE", url) as response:
            if response.ok or response.status == 404:
                return True
            body = await response.text()
            raise RuntimeError(f"Comfy Cloud DELETE asset {response.status}: {body[:500]}")

    async def submit_job(
        self,
        prompt_graph: dict[str, Any],
        idempotency_key: str | None = None,
        extra_data: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Submit an API-format workflow graph for execution (POST /api/v2/jobs)."""
        headers: dict[str, str] = {}
        if idempotency_key:
            headers["Idempotency-Key"] = idempotency_key
        body: dict[str, Any] = {"workflow": prompt_graph}
        if extra_data:
            body["extra_data"] = extra_data
        resp = await self._request(
            "POST",
            "/api/v2/jobs",
            json=body,
            headers=headers or None,
        )
        if not isinstance(resp, dict):
            raise RuntimeError("Comfy Cloud /api/v2/jobs did not return a JSON object")
        return resp

    async def get_job_status(self, job_id: str) -> dict[str, Any]:
        """Fetch job execution status and outputs (GET /api/v2/jobs/{id})."""
        encoded = urllib.parse.quote(job_id, safe="")
        resp = await self._request("GET", f"/api/v2/jobs/{encoded}")
        if not isinstance(resp, dict):
            raise RuntimeError(f"Comfy Cloud /api/v2/jobs/{job_id} did not return a JSON object")
        return resp

    async def cancel_job(self, job_id: str) -> dict[str, Any]:
        """Cancel a queued or running job (POST /api/v2/jobs/{id}/cancel)."""
        encoded = urllib.parse.quote(job_id, safe="")
        resp = await self._request("POST", f"/api/v2/jobs/{encoded}/cancel")
        return resp if isinstance(resp, dict) else {"result": resp}

    async def stream_job_events(self, job_id: str):
        """Yield (event_type, data_dict) from GET /api/v2/jobs/{id}/events (SSE)."""
        encoded = urllib.parse.quote(job_id, safe="")
        headers = {**self.auth_headers(), "Accept": "text/event-stream"}
        async with aiohttp.ClientSession(
            timeout=aiohttp.ClientTimeout(total=None, sock_read=60),
            headers=headers,
        ) as sess:
            async with sess.get(f"{self.base_url}/api/v2/jobs/{encoded}/events") as resp:
                if not resp.ok:
                    return
                ev_type = ""
                while not resp.content.at_eof():
                    raw_line = await resp.content.readline()
                    if not raw_line:
                        break
                    line = raw_line.decode("utf-8", errors="replace").rstrip("\r\n")
                    if line.startswith("event:"):
                        ev_type = line[6:].strip()
                    elif line.startswith("data:"):
                        try:
                            data = json.loads(line[5:].strip())
                            if isinstance(data, dict):
                                yield (ev_type or str(data.get("type") or ""), data)
                        except Exception:
                            pass

    @staticmethod
    def map_sse_event_to_progress(event_type: str, data: dict[str, Any]) -> dict[str, Any] | None:
        """Map a Comfy Cloud SSE event to the unified JobProgress contract."""
        if not isinstance(data, dict):
            return None
        if event_type in ("progress", "executing", "execution_start"):
            val = data.get("value")
            max_v = data.get("max")
            pct = None
            if isinstance(val, (int, float)) and isinstance(max_v, (int, float)) and max_v > 0:
                pct = min(100, max(0, round((val / max_v) * 100)))
            return {
                "stage": "sampling" if event_type == "progress" else "executing",
                "node_id": str(data.get("node")) if data.get("node") is not None else None,
                "node_type": data.get("node_type"),
                "step": int(val) if isinstance(val, (int, float)) else None,
                "total_steps": int(max_v) if isinstance(max_v, (int, float)) else None,
                "progress_pct": pct,
                "message": data.get("message") or (f"{val}/{max_v}" if val is not None and max_v is not None else None),
            }
        return None
