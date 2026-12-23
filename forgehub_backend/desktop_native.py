"""Local desktop OS integrations served safely over loopback HTTP.

Replaces the Electron IPC helpers (`selectDirectory`, `openPath`,
`checkForUpdates`) so the standalone browser-based executable works without
bundling Chromium.
"""

from __future__ import annotations

import json
import os
import shutil
import ssl
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

from fastapi import HTTPException, Request

APP_VERSION = os.getenv("IVIAU_APP_VERSION", "0.2.11").strip() or "0.2.11"
_RELEASES_API_URL = "https://api.github.com/repos/iviau-ai-studio/iviau-ai-studio/releases/latest"
_LOOPBACK_HOSTS = {"127.0.0.1", "::1", "localhost", "testclient"}


def require_local_request(request: Request) -> None:
    """Reject non-loopback clients and cross-site browser origins."""
    client_host = (request.client.host if request.client else "").strip().lower()
    if client_host and client_host not in _LOOPBACK_HOSTS:
        raise HTTPException(status_code=403, detail="Local-only endpoint")

    origin = (request.headers.get("origin") or "").strip()
    if origin:
        parsed = urllib.parse.urlparse(origin)
        if (parsed.hostname or "").lower() not in {"127.0.0.1", "localhost", "::1"}:
            raise HTTPException(status_code=403, detail="Cross-origin access denied")


def _ssl_context() -> ssl.SSLContext | None:
    try:
        import certifi
        return ssl.create_default_context(cafile=certifi.where())
    except Exception:
        return None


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


def check_for_updates(current_version: str = APP_VERSION) -> dict[str, Any]:
    """Check GitHub releases for a newer version of IVIAU AI Studio."""
    req = urllib.request.Request(
        _RELEASES_API_URL,
        headers={
            "User-Agent": "IVIAU-AI-Studio",
            "Accept": "application/vnd.github+json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=10, context=_ssl_context()) as resp:
            rel = json.loads(resp.read().decode("utf-8", errors="replace"))
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            return {"upToDate": True, "noReleases": True, "current": current_version}
        return {"error": f"HTTP {exc.code}", "current": current_version}
    except Exception as exc:
        return {"error": str(exc), "current": current_version}

    latest = str(rel.get("tag_name") or "").lstrip("v").strip()
    if not latest or not _is_newer_version(latest, current_version):
        return {"upToDate": True, "current": current_version, "latest": latest or current_version}

    assets = rel.get("assets") or []

    def _pick(suffixes: tuple[str, ...]) -> str | None:
        for asset in assets:
            name = str(asset.get("name") or "").lower()
            if any(name.endswith(sfx) for sfx in suffixes):
                url = asset.get("browser_download_url")
                if isinstance(url, str) and url:
                    return url
        return None

    if sys.platform == "darwin":
        download_url = _pick((".dmg", ".zip"))
    elif sys.platform.startswith("win"):
        download_url = _pick((".exe", ".zip"))
    else:
        download_url = _pick((".appimage", ".deb", ".tar.gz"))

    return {
        "upToDate": False,
        "current": current_version,
        "latest": latest,
        "releaseUrl": rel.get("html_url"),
        "downloadUrl": download_url,
        "notes": str(rel.get("body") or "")[:600],
    }


def open_path_native(raw_path: str) -> bool:
    """Open an existing local directory or file with the OS default handler."""
    cleaned = (raw_path or "").strip()
    if not cleaned:
        return False
    target = Path(cleaned).expanduser()
    if not target.exists():
        return False
    try:
        if sys.platform.startswith("win"):
            os.startfile(str(target))  # type: ignore[attr-defined]
            return True
        if sys.platform == "darwin":
            subprocess.Popen(["open", str(target)])
            return True
        subprocess.Popen(["xdg-open", str(target)])
        return True
    except Exception:
        return False


def select_directory_native(default_path: str | None = None) -> dict[str, Any]:
    """Open a native OS folder selection dialog without requiring tkinter."""
    initial = ""
    if default_path:
        cand = Path(default_path).expanduser()
        if cand.is_dir():
            initial = str(cand.resolve())

    if sys.platform.startswith("win"):
        escaped = initial.replace("'", "''")
        ps_script = (
            "Add-Type -AssemblyName System.Windows.Forms; "
            "$dlg = New-Object System.Windows.Forms.FolderBrowserDialog; "
            "$dlg.Description = 'Select folder'; "
            "$dlg.UseDescriptionForTitle = $true; "
            "$dlg.ShowNewFolderButton = $true; "
            + (f"$dlg.SelectedPath = '{escaped}'; " if escaped else "")
            + "if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { "
            "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; "
            "Write-Output $dlg.SelectedPath }"
        )
        creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        res = subprocess.run(
            ["powershell.exe", "-NoProfile", "-STA", "-Command", ps_script],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=300,
            creationflags=creationflags,
        )
        chosen = (res.stdout or "").strip()
        if res.returncode == 0 and chosen:
            return {"canceled": False, "path": chosen}
        return {"canceled": True}

    if sys.platform == "darwin":
        escaped = initial.replace('"', '\\"')
        script = (
            f'POSIX path of (choose folder default location (POSIX file "{escaped}"))'
            if escaped
            else "POSIX path of (choose folder)"
        )
        res = subprocess.run(["osascript", "-e", script], capture_output=True, text=True, timeout=300)
        chosen = (res.stdout or "").strip()
        if res.returncode == 0 and chosen:
            return {"canceled": False, "path": chosen}
        return {"canceled": True}

    # Linux: try zenity, then kdialog
    if shutil.which("zenity"):
        cmd = ["zenity", "--file-selection", "--directory", "--title=Select folder"]
        if initial:
            cmd.append(f"--filename={initial.rstrip('/')}/")
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
        chosen = (res.stdout or "").strip()
        if res.returncode == 0 and chosen:
            return {"canceled": False, "path": chosen}
        return {"canceled": True}

    if shutil.which("kdialog"):
        cmd = ["kdialog", "--getexistingdirectory", initial or str(Path.home())]
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
        chosen = (res.stdout or "").strip()
        if res.returncode == 0 and chosen:
            return {"canceled": False, "path": chosen}
        return {"canceled": True}

    return {"canceled": True, "error": "No native folder picker available"}
