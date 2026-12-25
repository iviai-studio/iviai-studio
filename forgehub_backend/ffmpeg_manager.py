"""On-demand FFmpeg binary locator and downloader.

Locates FFmpeg in this order:
1. Explicit env var override (`IVIAI_FFMPEG_BIN` / `FORGEHUB_FFMPEG_BIN`).
2. System PATH (`shutil.which("ffmpeg")`) and common system install paths.
3. Managed local cache under `SETTINGS.default_data_dir / "bin"`.
4. Optional `imageio_ffmpeg` package if present in a dev environment.
5. On-demand download of a static FFmpeg binary into the managed local cache.
"""

from __future__ import annotations

import gzip
import logging
import os
import platform
import shutil
import ssl
import subprocess
import sys
import threading
import time
import urllib.request
import uuid
from pathlib import Path
from typing import Any

from forgehub_backend.config import SETTINGS

logger = logging.getLogger("forgehub.ffmpeg")

FFMPEG_STATIC_RELEASE = "b6.1.1"
FFMPEG_STATIC_BASE_URL = (
    f"https://github.com/eugeneware/ffmpeg-static/releases/download/{FFMPEG_STATIC_RELEASE}"
)

_DOWNLOAD_LOCK = threading.Lock()
_LAST_FAILURE_TS: float = 0.0
_FAILURE_COOLDOWN_S: float = 300.0
_DOWNLOAD_TIMEOUT_S: float = 120.0


def _platform_asset_name(sys_platform: str | None = None, machine: str | None = None) -> str | None:
    plat = (sys_platform or sys.platform).lower()
    arch = (machine or platform.machine()).lower()

    if plat.startswith("win"):
        # Windows ARM64 can run x64 binaries seamlessly via emulation.
        if arch in ("amd64", "x86_64", "x64", "arm64", "aarch64"):
            return "ffmpeg-win32-x64.gz"
        return None
    if plat == "darwin":
        if arch in ("arm64", "aarch64"):
            return "ffmpeg-darwin-arm64.gz"
        if arch in ("x86_64", "amd64", "x64"):
            return "ffmpeg-darwin-x64.gz"
        return None
    if plat.startswith("linux"):
        if arch in ("x86_64", "amd64", "x64"):
            return "ffmpeg-linux-x64.gz"
        if arch in ("arm64", "aarch64"):
            return "ffmpeg-linux-arm64.gz"
        if arch.startswith("arm"):
            return "ffmpeg-linux-arm.gz"
        if arch in ("i386", "i686", "x86", "ia32"):
            return "ffmpeg-linux-ia32.gz"
        return None
    return None


def managed_ffmpeg_path() -> Path:
    bin_name = "ffmpeg.exe" if sys.platform.startswith("win") else "ffmpeg"
    return SETTINGS.default_data_dir / "bin" / bin_name


def _ssl_context() -> ssl.SSLContext | None:
    try:
        import certifi
        return ssl.create_default_context(cafile=certifi.where())
    except Exception:
        return None


def _urlopen(req: urllib.request.Request, *, timeout: float, context: ssl.SSLContext | None):
    return urllib.request.urlopen(req, timeout=timeout, context=context)


def _auto_download_enabled() -> bool:
    raw = os.getenv("IVIAI_FFMPEG_AUTO_DOWNLOAD", os.getenv("FORGEHUB_FFMPEG_AUTO_DOWNLOAD", "1"))
    return raw.strip().lower() not in ("0", "false", "no", "off")


def _download_ffmpeg(target: Path) -> bool:
    global _LAST_FAILURE_TS
    asset = _platform_asset_name()
    if not asset:
        logger.warning(
            "No static FFmpeg binary available for platform=%s arch=%s",
            sys.platform,
            platform.machine(),
        )
        _LAST_FAILURE_TS = time.monotonic()
        return False

    url = f"{FFMPEG_STATIC_BASE_URL}/{asset}"
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp_gz = target.with_name(f".{target.name}.{uuid.uuid4().hex[:8]}.gz.tmp")
    tmp_bin = target.with_name(f".{target.name}.{uuid.uuid4().hex[:8]}.tmp")

    logger.info("FFmpeg not found locally; downloading on-demand from %s", url)
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "IVIAI-Studio"})
        with _urlopen(req, timeout=_DOWNLOAD_TIMEOUT_S, context=_ssl_context()) as resp:
            if getattr(resp, "status", 200) != 200:
                raise RuntimeError(f"HTTP {resp.status} downloading {url}")
            with tmp_gz.open("wb") as out_gz:
                shutil.copyfileobj(resp, out_gz, length=256 * 1024)

        with gzip.open(tmp_gz, "rb") as src, tmp_bin.open("wb") as dst:
            shutil.copyfileobj(src, dst, length=256 * 1024)

        if not sys.platform.startswith("win"):
            tmp_bin.chmod(0o755)

        if tmp_bin.stat().st_size < 1024 * 1024:
            raise RuntimeError("Downloaded FFmpeg binary is unexpectedly small")

        os.replace(tmp_bin, target)
        _LAST_FAILURE_TS = 0.0
        logger.info("Downloaded FFmpeg on-demand to %s (%.1f MB)", target, target.stat().st_size / (1024 * 1024))
        return True
    except Exception as exc:
        _LAST_FAILURE_TS = time.monotonic()
        logger.warning("On-demand FFmpeg download failed (%s): %s", url, exc)
        return False
    finally:
        tmp_gz.unlink(missing_ok=True)
        tmp_bin.unlink(missing_ok=True)


def get_ffmpeg_exe(*, auto_download: bool = True) -> str:
    """Return path to an available FFmpeg executable, downloading on demand if needed."""
    for env_key in ("IVIAI_FFMPEG_BIN", "FORGEHUB_FFMPEG_BIN"):
        override = os.getenv(env_key, "").strip()
        if override and Path(override).is_file():
            return override

    exe = shutil.which("ffmpeg")
    if exe:
        return exe

    for cand in ("/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg", "/usr/bin/ffmpeg"):
        if Path(cand).is_file():
            return cand

    cached = managed_ffmpeg_path()
    try:
        if cached.is_file() and cached.stat().st_size > 0:
            return str(cached)
    except OSError:
        pass

    try:
        import imageio_ffmpeg  # type: ignore[import-not-found]
        bundled = imageio_ffmpeg.get_ffmpeg_exe()
        if bundled and Path(bundled).is_file():
            return bundled
    except Exception:
        pass

    if auto_download and _auto_download_enabled():
        with _DOWNLOAD_LOCK:
            try:
                if cached.is_file() and cached.stat().st_size > 0:
                    return str(cached)
            except OSError:
                pass
            if _LAST_FAILURE_TS and (time.monotonic() - _LAST_FAILURE_TS) < _FAILURE_COOLDOWN_S:
                return "ffmpeg"
            if _download_ffmpeg(cached):
                return str(cached)

    return "ffmpeg"


def get_ffprobe_exe() -> str:
    """Return path to ffprobe if installed on the system or next to ffmpeg."""
    exe = shutil.which("ffprobe")
    if exe:
        return exe
    for cand in ("/opt/homebrew/bin/ffprobe", "/usr/local/bin/ffprobe", "/usr/bin/ffprobe"):
        if Path(cand).is_file():
            return cand
    ff = get_ffmpeg_exe(auto_download=False)
    if ff and ff != "ffmpeg":
        probe_name = "ffprobe.exe" if sys.platform.startswith("win") else "ffprobe"
        sib = Path(ff).with_name(probe_name)
        if sib.is_file():
            return str(sib)
    return "ffprobe"


def subprocess_no_window_kwargs() -> dict[str, Any]:
    """Return subprocess kwargs that suppress console window flashes on Windows."""
    if sys.platform.startswith("win"):
        flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        if flags:
            return {"creationflags": flags}
    return {}
