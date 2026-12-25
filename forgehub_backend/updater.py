"""Resilient update checker and Windows self-updater for IVIai Studio."""

from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import ssl
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Callable

from forgehub_backend._version import APP_VERSION
from forgehub_backend.config import SETTINGS

logger = logging.getLogger("forgehub.updater")

_RELEASES_API_URL = "https://api.github.com/repos/iviai-studio/iviai-studio/releases/latest"
_RELEASES_WEB_URL = "https://github.com/iviai-studio/iviai-studio/releases/latest"
_RELEASES_DOWNLOAD_BASE = "https://github.com/iviai-studio/iviai-studio/releases/download"
_RAW_CHANGELOG_BASE = "https://raw.githubusercontent.com/iviai-studio/iviai-studio"
_CACHE_TTL_S = 6 * 3600

_DOWNLOAD_LOCK = threading.Lock()
_DOWNLOAD_STATE: dict[str, Any] = {
    "state": "idle",
    "version": None,
    "downloaded_bytes": 0,
    "total_bytes": 0,
    "progress": 0.0,
    "staged_path": None,
    "error": None,
}
_LAST_CHECK_INFO: dict[str, Any] | None = None
_SHUTDOWN_CALLBACK: Callable[[], None] | None = None


def register_shutdown_callback(cb: Callable[[], None]) -> None:
    """Register a callback invoked to gracefully stop the server/tray before self-update."""
    global _SHUTDOWN_CALLBACK
    _SHUTDOWN_CALLBACK = cb


def _ssl_context() -> ssl.SSLContext | None:
    try:
        import certifi

        return ssl.create_default_context(cafile=certifi.where())
    except Exception:
        return None


def _urlopen(req: urllib.request.Request, *, timeout: float, context: ssl.SSLContext | None):
    return urllib.request.urlopen(req, timeout=timeout, context=context)


def _is_newer_version(latest: str, current: str) -> bool:
    def _parts(raw: str) -> list[int]:
        base = raw.lstrip("v").split("-", 1)[0]
        out: list[int] = []
        for piece in base.split(".")[:3]:
            try:
                out.append(int(piece))
            except ValueError:
                out.append(0)
        while len(out) < 3:
            out.append(0)
        return out

    return _parts(latest) > _parts(current)


def _parse_sha256sums(text: str) -> dict[str, str]:
    mapping: dict[str, str] = {}
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        m = re.match(r"^([0-9a-fA-F]{64})\s+\*?(.+)$", line)
        if m:
            digest = m.group(1).lower()
            fname = m.group(2).strip()
            mapping[fname] = digest
            mapping[fname.lower()] = digest
    return mapping


def _can_self_update(download_url: str | None, checksum_url: str | None) -> tuple[bool, str | None]:
    if not sys.platform.startswith("win"):
        return False, "not_windows"
    if not getattr(sys, "frozen", False):
        return False, "dev_mode"
    if not download_url or not checksum_url:
        return False, "no_asset"

    target_dir = Path(sys.executable).resolve().parent
    probe = target_dir / f".iviai-write-probe-{os.getpid()}.tmp"
    try:
        probe.write_bytes(b"")
        probe.unlink(missing_ok=True)
    except OSError:
        return False, "read_only_dir"
    return True, None


def _cache_path() -> Path:
    return SETTINGS.default_data_dir / "update_check_cache.json"


def _read_cache() -> dict[str, Any]:
    path = _cache_path()
    if not path.is_file():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _write_cache(data: dict[str, Any]) -> None:
    path = _cache_path()
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(data, indent=2), encoding="utf-8")
    except Exception as exc:
        logger.debug("Failed to write update cache: %s", exc)


def _pick_assets(assets: list[dict[str, Any]]) -> tuple[str | None, str | None, int | None, str | None]:
    checksum_url: str | None = None
    for asset in assets:
        name = str(asset.get("name") or "")
        if name.lower() == "sha256sums.txt":
            url = asset.get("browser_download_url")
            if isinstance(url, str) and url:
                checksum_url = url
                break

    def _find(suffixes: tuple[str, ...]) -> tuple[str | None, str | None, int | None]:
        for sfx in suffixes:
            for asset in assets:
                name = str(asset.get("name") or "")
                if name.lower().endswith(sfx):
                    url = asset.get("browser_download_url")
                    if isinstance(url, str) and url:
                        size = asset.get("size")
                        return url, name, int(size) if isinstance(size, int) else None
        return None, None, None

    if sys.platform.startswith("win"):
        url, name, size = _find(("iviai-studio.exe", ".exe", ".zip"))
    elif sys.platform == "darwin":
        url, name, size = _find((".dmg", ".zip"))
    else:
        url, name, size = _find((".appimage", ".deb", ".tar.gz"))

    return url, name, size, checksum_url


def _fetch_release_notes_from_changelog(tag: str) -> str:
    """Fetch release notes for `tag` from raw CHANGELOG.md (no GitHub API rate limit)."""
    ver = tag.lstrip("v").strip()
    if not tag or not ver:
        return ""
    url = f"{_RAW_CHANGELOG_BASE}/{tag}/CHANGELOG.md"
    req = urllib.request.Request(url, headers={"User-Agent": "IVIAI-Studio"})
    try:
        with _urlopen(req, timeout=10, context=_ssl_context()) as resp:
            text = resp.read().decode("utf-8", errors="replace")
        m = re.search(rf"^## \[{re.escape(ver)}\][^\n]*\n(.*?)(?=^## \[|\Z)", text, re.M | re.S)
        return m.group(1).strip() if m else ""
    except Exception:
        return ""


def _fetch_latest_via_web_redirect() -> dict[str, Any]:
    req = urllib.request.Request(
        _RELEASES_WEB_URL,
        headers={"User-Agent": "IVIAI-Studio"},
    )
    with _urlopen(req, timeout=10, context=_ssl_context()) as resp:
        final_url = str(getattr(resp, "url", "") or _RELEASES_WEB_URL)
    m = re.search(r"/releases/tag/([^/?#]+)", final_url)
    if not m:
        raise RuntimeError(f"Could not parse release tag from {final_url}")
    tag = m.group(1).strip()
    assets: list[dict[str, Any]] = []
    if sys.platform.startswith("win"):
        assets.append(
            {
                "name": "IVIai-Studio.exe",
                "browser_download_url": f"{_RELEASES_DOWNLOAD_BASE}/{tag}/IVIai-Studio.exe",
            }
        )
        assets.append(
            {
                "name": "SHA256SUMS.txt",
                "browser_download_url": f"{_RELEASES_DOWNLOAD_BASE}/{tag}/SHA256SUMS.txt",
            }
        )
    return {
        "tag_name": tag,
        "html_url": final_url,
        "body": _fetch_release_notes_from_changelog(tag),
        "assets": assets,
    }


def _build_response(rel: dict[str, Any], current_version: str) -> dict[str, Any]:
    global _LAST_CHECK_INFO
    latest = str(rel.get("tag_name") or "").lstrip("v").strip()
    if not latest or not _is_newer_version(latest, current_version):
        info = {"upToDate": True, "current": current_version, "latest": latest or current_version}
        _LAST_CHECK_INFO = info
        return info

    assets = rel.get("assets") or []
    download_url, asset_name, asset_size, checksum_url = _pick_assets(assets)
    can_self, reason = _can_self_update(download_url, checksum_url)

    info = {
        "upToDate": False,
        "current": current_version,
        "latest": latest,
        "releaseUrl": rel.get("html_url"),
        "downloadUrl": download_url,
        "checksumUrl": checksum_url,
        "assetName": asset_name,
        "assetSize": asset_size,
        "notes": str(rel.get("body") or "")[:8000],
        "canSelfUpdate": can_self,
        "selfUpdateReason": reason,
    }
    _LAST_CHECK_INFO = info
    return info


def _ensure_release_notes(rel: dict[str, Any]) -> bool:
    """Backfill empty release notes from raw CHANGELOG.md; returns True if updated."""
    if str(rel.get("body") or "").strip():
        return False
    tag = str(rel.get("tag_name") or "").strip()
    if not tag:
        return False
    notes = _fetch_release_notes_from_changelog(tag)
    if notes:
        rel["body"] = notes
        return True
    return False


def check_for_updates(current_version: str = APP_VERSION, *, force: bool = False) -> dict[str, Any]:
    """Check GitHub releases for a newer version of IVIai Studio."""
    if not force and not getattr(sys, "frozen", False):
        return {"upToDate": True, "skippedDev": True, "current": current_version}

    cache = _read_cache()
    now = time.time()
    cached_rel = cache.get("release")
    checked_at = float(cache.get("checked_at") or 0.0)

    if not force and isinstance(cached_rel, dict) and (now - checked_at) < _CACHE_TTL_S:
        if _ensure_release_notes(cached_rel):
            _write_cache({"etag": str(cache.get("etag") or ""), "checked_at": checked_at, "release": cached_rel})
        return _build_response(cached_rel, current_version)

    headers = {
        "User-Agent": "IVIAI-Studio",
        "Accept": "application/vnd.github+json",
    }
    token = (getattr(SETTINGS, "github_token", "") or "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    etag = str(cache.get("etag") or "").strip()
    if etag and isinstance(cached_rel, dict):
        headers["If-None-Match"] = etag

    req = urllib.request.Request(_RELEASES_API_URL, headers=headers)
    try:
        with _urlopen(req, timeout=10, context=_ssl_context()) as resp:
            rel = json.loads(resp.read().decode("utf-8", errors="replace"))
            _ensure_release_notes(rel)
            new_etag = resp.headers.get("ETag") or etag
            _write_cache({"etag": new_etag, "checked_at": now, "release": rel})
            return _build_response(rel, current_version)
    except urllib.error.HTTPError as exc:
        if exc.code == 304 and isinstance(cached_rel, dict):
            _ensure_release_notes(cached_rel)
            _write_cache({"etag": etag, "checked_at": now, "release": cached_rel})
            return _build_response(cached_rel, current_version)
        if exc.code == 404:
            return {"upToDate": True, "noReleases": True, "current": current_version}
        if exc.code == 403:
            try:
                rel = _fetch_latest_via_web_redirect()
                _write_cache({"etag": etag, "checked_at": now, "release": rel})
                return _build_response(rel, current_version)
            except Exception as web_exc:
                return {"error": f"HTTP 403 ({web_exc})", "current": current_version}
        return {"error": f"HTTP {exc.code}", "current": current_version}
    except Exception as exc:
        return {"error": str(exc), "current": current_version}


def get_update_status() -> dict[str, Any]:
    with _DOWNLOAD_LOCK:
        return dict(_DOWNLOAD_STATE)


def _set_download_state(**kwargs: Any) -> None:
    with _DOWNLOAD_LOCK:
        _DOWNLOAD_STATE.update(kwargs)


def _download_worker(latest: str, asset_name: str, download_url: str, checksum_url: str) -> None:
    updates_dir = SETTINGS.default_data_dir / "updates"
    updates_dir.mkdir(parents=True, exist_ok=True)
    part_path = updates_dir / f"IVIai-Studio-{latest}.exe.part"
    final_path = updates_dir / f"IVIai-Studio-{latest}.exe"
    part_path.unlink(missing_ok=True)

    try:
        ctx = _ssl_context()
        chk_req = urllib.request.Request(checksum_url, headers={"User-Agent": "IVIAI-Studio"})
        with _urlopen(chk_req, timeout=15, context=ctx) as resp:
            chk_text = resp.read().decode("utf-8", errors="replace")
        sums = _parse_sha256sums(chk_text)
        expected_hash = sums.get(asset_name) or sums.get(asset_name.lower())
        if not expected_hash:
            raise RuntimeError(f"Checksum for {asset_name} not found in SHA256SUMS.txt")

        dl_req = urllib.request.Request(download_url, headers={"User-Agent": "IVIAI-Studio"})
        hasher = hashlib.sha256()
        downloaded = 0
        with _urlopen(dl_req, timeout=120, context=ctx) as resp:
            total = int(resp.headers.get("Content-Length") or 0)
            _set_download_state(total_bytes=total)
            with part_path.open("wb") as fh:
                while True:
                    chunk = resp.read(256 * 1024)
                    if not chunk:
                        break
                    fh.write(chunk)
                    hasher.update(chunk)
                    downloaded += len(chunk)
                    progress = (downloaded / total) if total > 0 else 0.0
                    _set_download_state(downloaded_bytes=downloaded, progress=min(progress, 0.99))

        _set_download_state(state="verifying", progress=1.0)
        actual_hash = hasher.hexdigest().lower()
        if actual_hash != expected_hash.lower():
            part_path.unlink(missing_ok=True)
            raise RuntimeError("SHA-256 checksum mismatch")

        os.replace(part_path, final_path)
        _set_download_state(
            state="ready",
            progress=1.0,
            staged_path=str(final_path),
            error=None,
        )
    except Exception as exc:
        part_path.unlink(missing_ok=True)
        logger.warning("Update download failed: %s", exc)
        _set_download_state(state="error", error=str(exc))


def start_update_download() -> dict[str, Any]:
    info = _LAST_CHECK_INFO or check_for_updates(force=False)
    if info.get("upToDate") or info.get("error"):
        return {"ok": False, "error": info.get("error") or "Already up to date"}
    if not info.get("canSelfUpdate"):
        return {"ok": False, "error": f"Self-update unavailable ({info.get('selfUpdateReason')})"}

    with _DOWNLOAD_LOCK:
        if _DOWNLOAD_STATE["state"] in ("downloading", "verifying", "applying"):
            return {"ok": True, "status": dict(_DOWNLOAD_STATE)}
        _DOWNLOAD_STATE.update(
            {
                "state": "downloading",
                "version": info.get("latest"),
                "downloaded_bytes": 0,
                "total_bytes": int(info.get("assetSize") or 0),
                "progress": 0.0,
                "staged_path": None,
                "error": None,
            }
        )

    thread = threading.Thread(
        target=_download_worker,
        args=(
            str(info["latest"]),
            str(info["assetName"]),
            str(info["downloadUrl"]),
            str(info["checksumUrl"]),
        ),
        daemon=True,
        name="iviai-update-download",
    )
    thread.start()
    return {"ok": True, "status": get_update_status()}


def render_windows_apply_script(
    pid: int,
    ppid: int,
    target_exe: Path,
    staged_exe: Path,
    log_path: Path | None = None,
) -> str:
    target_str = str(target_exe).replace("'", "''")
    bak_str = f"{str(target_exe)}.bak".replace("'", "''")
    staged_str = str(staged_exe).replace("'", "''")
    log_str = str(log_path or (staged_exe.parent / "apply_update.log")).replace("'", "''")
    return f"""$ErrorActionPreference = 'Stop'
$TargetExe = '{target_str}'
$BakExe    = '{bak_str}'
$StagedExe = '{staged_str}'
$LogPath   = '{log_str}'
$TargetPid = {pid}
$ParentPid = {ppid}

function Write-UpdateLog([string]$msg) {{
    $ts = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
    Add-Content -LiteralPath $LogPath -Value "[$ts] $msg" -ErrorAction SilentlyContinue
}}

Write-UpdateLog "Starting self-update (pid=$TargetPid, ppid=$ParentPid)"

$pidsToWait = @($TargetPid)
if ($ParentPid -gt 0 -and $ParentPid -ne $TargetPid) {{
    $p = Get-Process -Id $ParentPid -ErrorAction SilentlyContinue
    if ($p -and $p.ProcessName -like 'IVIai-Studio*') {{
        $pidsToWait += $ParentPid
    }}
}}

for ($i = 0; $i -lt 75; $i++) {{
    $alive = $false
    foreach ($wpid in $pidsToWait) {{
        if (Get-Process -Id $wpid -ErrorAction SilentlyContinue) {{
            $alive = $true
            break
        }}
    }}
    if (-not $alive) {{ break }}
    Start-Sleep -Milliseconds 400
}}

$swapped = $false
for ($attempt = 1; $attempt -le 20; $attempt++) {{
    try {{
        if (Test-Path -LiteralPath $BakExe) {{
            Remove-Item -LiteralPath $BakExe -Force -ErrorAction SilentlyContinue
        }}
        Move-Item -LiteralPath $TargetExe -Destination $BakExe -Force
        Move-Item -LiteralPath $StagedExe -Destination $TargetExe -Force
        $swapped = $true
        Write-UpdateLog "Swapped executable on attempt $attempt"
        break
    }} catch {{
        Write-UpdateLog "Attempt $attempt failed: $($_.Exception.Message)"
        if ((Test-Path -LiteralPath $BakExe) -and -not (Test-Path -LiteralPath $TargetExe)) {{
            Move-Item -LiteralPath $BakExe -Destination $TargetExe -Force -ErrorAction SilentlyContinue
        }}
        Start-Sleep -Milliseconds 500
    }}
}}

if (-not $swapped) {{
    Write-UpdateLog "Swap failed after 20 attempts; relaunching previous executable"
}}

Get-ChildItem Env: | Where-Object {{ $_.Name -like '_MEI*' -or $_.Name -like '_PYI_*' -or $_.Name -in @('FORGEHUB_FRONTEND_DIR','FORGEHUB_WORKFLOW_DIR','FORGEHUB_BUNDLED_WILDCARDS','IVIAI_FRONTEND_DIR','IVIAI_WORKFLOW_DIR','IVIAI_BUNDLED_WILDCARDS','SSL_CERT_FILE','REQUESTS_CA_BUNDLE') }} | Remove-Item -ErrorAction SilentlyContinue
Start-Process -FilePath $TargetExe -ArgumentList '--no-browser'
Remove-Item -LiteralPath $MyInvocation.MyCommand.Path -Force -ErrorAction SilentlyContinue
"""


def apply_staged_update() -> dict[str, Any]:
    if not sys.platform.startswith("win") or not getattr(sys, "frozen", False):
        return {"ok": False, "error": "Self-update is only supported on frozen Windows builds"}

    with _DOWNLOAD_LOCK:
        state = _DOWNLOAD_STATE.get("state")
        staged_raw = _DOWNLOAD_STATE.get("staged_path")

    if state != "ready" or not staged_raw:
        return {"ok": False, "error": "No verified update is ready to apply"}

    staged_exe = Path(str(staged_raw))
    if not staged_exe.is_file():
        return {"ok": False, "error": "Staged update file not found"}

    target_exe = Path(sys.executable).resolve()
    updates_dir = SETTINGS.default_data_dir / "updates"
    updates_dir.mkdir(parents=True, exist_ok=True)
    script_path = updates_dir / "apply_update.ps1"
    log_path = updates_dir / "apply_update.log"
    script_path.write_text(
        render_windows_apply_script(
            os.getpid(),
            os.getppid(),
            target_exe,
            staged_exe,
            log_path=log_path,
        ),
        encoding="utf-8",
    )

    _set_download_state(state="applying")
    creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    clean_env = {
        k: v
        for k, v in os.environ.items()
        if not k.startswith(("_MEI", "_PYI_"))
        and k not in {
            "FORGEHUB_FRONTEND_DIR",
            "FORGEHUB_WORKFLOW_DIR",
            "FORGEHUB_BUNDLED_WILDCARDS",
            "IVIAI_FRONTEND_DIR",
            "IVIAI_WORKFLOW_DIR",
            "IVIAI_BUNDLED_WILDCARDS",
            "SSL_CERT_FILE",
            "REQUESTS_CA_BUNDLE",
        }
    }
    subprocess.Popen(
        [
            "powershell.exe",
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-WindowStyle",
            "Hidden",
            "-File",
            str(script_path),
        ],
        creationflags=creationflags,
        env=clean_env,
        close_fds=True,
    )

    def _shutdown_soon() -> None:
        if _SHUTDOWN_CALLBACK is not None:
            try:
                _SHUTDOWN_CALLBACK()
            except Exception:
                pass
        time.sleep(3.0)
        os._exit(0)

    threading.Timer(0.4, _shutdown_soon).start()
    return {"ok": True, "restarting": True}


def cleanup_previous_update_backup() -> None:
    """Remove leftover `.exe.bak` after a successful Windows self-update."""
    if not sys.platform.startswith("win") or not getattr(sys, "frozen", False):
        return
    try:
        bak = Path(f"{Path(sys.executable).resolve()}.bak")
        if bak.is_file():
            bak.unlink(missing_ok=True)
    except Exception:
        pass
