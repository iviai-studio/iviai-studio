"""Standalone desktop launcher for IVIAI Studio (local server + browser + system tray).

Replaces the Electron shell by serving the built frontend directly from the
local FastAPI backend, opening the user's configured browser (default, app
window, custom executable/profile/incognito, or headless), and managing the
server lifecycle from a lightweight system tray icon.
"""

from __future__ import annotations

import argparse
import logging
import os
import shlex
import shutil
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path
from typing import Sequence

logger = logging.getLogger("forgehub.launcher")


def _splash_update(message: str) -> None:
    """Update PyInstaller bootloader splash text when running frozen."""
    try:
        import pyi_splash  # type: ignore[import-not-found]
        if pyi_splash.is_alive():
            pyi_splash.update_text(message)
    except Exception:
        pass


def _splash_close() -> None:
    """Close PyInstaller bootloader splash screen if open."""
    try:
        import pyi_splash  # type: ignore[import-not-found]
        if pyi_splash.is_alive():
            pyi_splash.close()
    except Exception:
        pass


def default_user_data_dir() -> Path:
    """Return the platform-standard user data directory (matches Electron userData)."""
    if sys.platform.startswith("win"):
        base = Path(os.getenv("APPDATA") or Path.home())
        return base / "IVIAI Studio"
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "IVIAI Studio"
    base = Path(os.getenv("XDG_CONFIG_HOME") or (Path.home() / ".config"))
    return base / "iviai-studio"


def bundle_root_dir() -> Path:
    """Return the root directory containing bundled assets (PyInstaller or repo)."""
    meipass = getattr(sys, "_MEIPASS", None)
    if meipass:
        return Path(meipass)
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parent.parent


def configure_frozen_environment(
    *,
    data_dir: str | None = None,
    host: str | None = None,
    port: int | None = None,
) -> Path:
    """Populate default env vars and log redirection when running as a frozen executable."""
    if data_dir:
        os.environ["FORGEHUB_CLI_DATA_DIR"] = data_dir
    if host:
        os.environ["FORGEHUB_HOST"] = host
    if port is not None:
        os.environ["FORGEHUB_PORT"] = str(port)

    is_frozen = bool(getattr(sys, "frozen", False))
    user_data = default_user_data_dir()
    log_path = user_data / "iviai-studio.log"

    if is_frozen:
        root = bundle_root_dir()
        os.environ.setdefault("FORGEHUB_HOST", "127.0.0.1")
        os.environ.setdefault("FORGEHUB_PORT", "8484")
        os.environ.setdefault("FORGEHUB_DEFAULT_DATA_DIR", str(user_data))

        active_host = os.environ["FORGEHUB_HOST"]
        active_port = os.environ["FORGEHUB_PORT"]
        os.environ.setdefault(
            "FORGEHUB_CORS_ORIGINS",
            f"http://{active_host}:{active_port},http://localhost:{active_port},http://127.0.0.1:{active_port}",
        )

        for env_key, rel_candidates in (
            ("FORGEHUB_FRONTEND_DIR", ("frontend", "forgehub-app/dist")),
            ("FORGEHUB_WORKFLOW_DIR", ("workflows",)),
            ("FORGEHUB_BUNDLED_WILDCARDS", ("wildcards",)),
        ):
            existing = os.environ.get(env_key)
            if existing is None or (existing != "" and not Path(existing).is_dir()):
                for rel in rel_candidates:
                    cand = root / rel
                    if cand.is_dir():
                        os.environ[env_key] = str(cand)
                        break

        user_data.mkdir(parents=True, exist_ok=True)
        # In --noconsole Windows builds, sys.stdout/stderr are None; redirect to log file
        # so uvicorn and logging handlers never fail on stream.isatty().
        if sys.stdout is None or sys.stderr is None:
            log_file = open(log_path, "a", encoding="utf-8", buffering=1)
            if sys.stdout is None:
                sys.stdout = log_file
            if sys.stderr is None:
                sys.stderr = log_file

    return log_path


def is_backend_running(host: str, port: int, timeout: float = 1.0) -> bool:
    check_host = "127.0.0.1" if host in ("0.0.0.0", "::", "") else host
    url = f"http://{check_host}:{port}/health"
    try:
        with urllib.request.urlopen(url, timeout=timeout) as resp:
            return getattr(resp, "status", 0) == 200
    except Exception:
        return False


def find_chromium_browser() -> str | None:
    """Locate an installed Chromium-based browser that supports `--app=<url>`."""
    if sys.platform.startswith("win"):
        pf = os.getenv("ProgramFiles", r"C:\Program Files")
        pf86 = os.getenv("ProgramFiles(x86)", r"C:\Program Files (x86)")
        local = os.getenv("LOCALAPPDATA", "")
        candidates = [
            Path(pf86) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
            Path(pf) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
            Path(pf) / "Google" / "Chrome" / "Application" / "chrome.exe",
            Path(pf86) / "Google" / "Chrome" / "Application" / "chrome.exe",
            Path(local) / "Google" / "Chrome" / "Application" / "chrome.exe",
            Path(pf) / "BraveSoftware" / "Brave-Browser" / "Application" / "brave.exe",
            Path(local) / "BraveSoftware" / "Brave-Browser" / "Application" / "brave.exe",
        ]
        for cand in candidates:
            if cand.is_file():
                return str(cand)
        for name in ("msedge", "chrome", "brave"):
            found = shutil.which(name)
            if found:
                return found
        return None

    if sys.platform == "darwin":
        candidates = [
            Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
            Path("/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"),
            Path("/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"),
            Path("/Applications/Chromium.app/Contents/MacOS/Chromium"),
        ]
        for cand in candidates:
            if cand.is_file():
                return str(cand)
        return None

    for name in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "brave-browser"):
        found = shutil.which(name)
        if found:
            return found
    return None


def _split_cli_args(raw_args: str) -> list[str]:
    """Split CLI arguments preserving Windows backslashes and quoted values (e.g. --profile-directory="Profile 2")."""
    tokens: list[str] = []
    buf: list[str] = []
    quote: str | None = None
    i = 0
    n = len(raw_args)
    while i < n:
        ch = raw_args[i]
        if quote:
            if ch == quote:
                quote = None
            elif ch == "\\" and i + 1 < n and raw_args[i + 1] == quote:
                buf.append(quote)
                i += 1
            else:
                buf.append(ch)
        else:
            if ch in ('"', "'"):
                quote = ch
            elif ch.isspace():
                if buf:
                    tokens.append("".join(buf))
                    buf.clear()
            else:
                buf.append(ch)
        i += 1
    if buf:
        tokens.append("".join(buf))
    return tokens


def build_custom_browser_command(executable: str, args_template: str, url: str) -> list[str]:
    """Build argv list for a custom browser executable + CLI arguments template."""
    exe = executable.strip().strip('"').strip("'")
    raw_args = (args_template or "").strip()
    tokens = _split_cli_args(raw_args) if raw_args else []

    has_placeholder = any("{url}" in tok for tok in tokens)
    resolved = [tok.replace("{url}", url) for tok in tokens]
    if not has_placeholder:
        resolved.append(url)
    return [exe, *resolved]


def open_studio_browser(
    url: str,
    *,
    mode: str = "default",
    executable: str = "",
    args: str = "",
) -> bool:
    """Open IVIAI Studio in the configured browser."""
    cleaned_mode = (mode or "default").strip().lower()
    if cleaned_mode == "none":
        return False

    if cleaned_mode == "custom" and executable.strip():
        cmd = build_custom_browser_command(executable, args, url)
        try:
            subprocess.Popen(cmd, close_fds=not sys.platform.startswith("win"))
            return True
        except Exception as exc:
            logger.warning("Failed to launch custom browser %s: %s; falling back to system default", cmd, exc)

    if cleaned_mode == "app":
        chromium = find_chromium_browser()
        if chromium:
            try:
                subprocess.Popen([chromium, f"--app={url}"], close_fds=not sys.platform.startswith("win"))
                return True
            except Exception as exc:
                logger.warning("Failed to launch browser in app mode (%s): %s; falling back to default", chromium, exc)

    try:
        return bool(webbrowser.open(url, new=2))
    except Exception as exc:
        logger.warning("Failed to open default web browser: %s", exc)
        return False


def _load_tray_icon():
    from PIL import Image, ImageDraw

    root = bundle_root_dir()
    for rel in (
        "icons/icon.png",
        "icons/icon.ico",
        "forgehub-app/icons/icon.png",
        "forgehub-app/icons/icon.ico",
    ):
        cand = root / rel
        if cand.is_file():
            try:
                return Image.open(cand).convert("RGBA")
            except Exception:
                pass

    img = Image.new("RGBA", (64, 64), (24, 24, 32, 255))
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle((6, 6, 58, 58), radius=14, fill=(99, 102, 241, 255))
    return img


def parse_launcher_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="IVIai Studio standalone launcher")
    parser.add_argument("--data-dir", dest="data_dir", default=None, help="Override data directory")
    parser.add_argument("--host", dest="host", default=None, help="Bind host (default: 127.0.0.1)")
    parser.add_argument("--port", dest="port", type=int, default=None, help="Bind port (default: 8484)")
    parser.add_argument("--no-browser", action="store_true", help="Start server without opening a browser")
    parser.add_argument("--browser-mode", choices=("default", "app", "custom", "none"), default=None)
    parser.add_argument("--browser", dest="browser_executable", default=None, help="Custom browser executable path")
    parser.add_argument("--browser-args", dest="browser_args", default=None, help="Custom browser CLI arguments (use {url})")
    parser.add_argument("--no-tray", action="store_true", help="Disable system tray icon and run in foreground")
    parser.add_argument("--version", action="store_true", help="Print version information and exit")
    args, _ = parser.parse_known_args(argv)
    return args


def run_standalone(argv: Sequence[str] | None = None) -> int:
    args = parse_launcher_args(argv)
    if args.version:
        _splash_close()
        from forgehub_backend._version import format_version_string

        if sys.stdout is not None:
            print(format_version_string())
        return 0

    try:
        _splash_update("Starting IVIai Studio...")
        log_path = configure_frozen_environment(
            data_dir=args.data_dir,
            host=args.host,
            port=args.port,
        )

        _splash_update("Loading backend modules...")
        import certifi
        import uvicorn

        os.environ.setdefault("SSL_CERT_FILE", certifi.where())
        os.environ.setdefault("REQUESTS_CA_BUNDLE", certifi.where())

        from forgehub_backend import updater
        from forgehub_backend.config import SETTINGS, load_overrides
        from forgehub_backend.desktop_native import open_path_native
        from forgehub_backend.main import app

        updater.cleanup_previous_update_backup()

        load_overrides()

        host = SETTINGS.app_host or "127.0.0.1"
        port = SETTINGS.app_port or 8484
        open_host = "127.0.0.1" if host in ("0.0.0.0", "::", "") else host
        studio_url = f"http://{open_host}:{port}"

        # If spawned as a headless sidecar (e.g. legacy Electron sets FORGEHUB_FRONTEND_DIR=""),
        # run Uvicorn directly without opening a browser or system tray.
        is_headless_sidecar = os.environ.get("FORGEHUB_FRONTEND_DIR") == ""
        if is_headless_sidecar:
            _splash_close()

        def _resolve_browser_cfg() -> tuple[str, str, str]:
            if args.no_browser or is_headless_sidecar:
                return "none", "", ""
            if args.browser_executable:
                return "custom", args.browser_executable, args.browser_args or ""
            mode = args.browser_mode or SETTINGS.browser_mode or "default"
            exe = SETTINGS.browser_executable or ""
            cli_args = args.browser_args if args.browser_args is not None else (SETTINGS.browser_args or "")
            return mode, exe, cli_args

        def _open_now() -> None:
            mode, exe, cli_args = _resolve_browser_cfg()
            open_studio_browser(studio_url, mode=mode, executable=exe, args=cli_args)

        _splash_update("Checking existing instance...")
        # Single-instance behavior: if already running, just open the browser and exit.
        if is_backend_running(open_host, port, timeout=1.0):
            _splash_update("Opening IVIai Studio...")
            _open_now()
            _splash_close()
            return 0

        _splash_update("Starting local server...")
        config = uvicorn.Config(
            app,
            host=host,
            port=port,
            log_level=(SETTINGS.log_level or "info").lower(),
            use_colors=False,
        )
        server = uvicorn.Server(config)

        mode_init, _, _ = _resolve_browser_cfg()

        def _open_when_ready() -> None:
            for _ in range(160):
                if server.should_exit:
                    _splash_close()
                    return
                if is_backend_running(open_host, port, timeout=0.5):
                    if mode_init != "none":
                        _splash_update("Opening browser...")
                        _open_now()
                    _splash_close()
                    return
                time.sleep(0.15)
            _splash_close()

        if not is_headless_sidecar:
            threading.Thread(target=_open_when_ready, daemon=True, name="iviai-browser-open").start()

        use_tray = not args.no_tray and not is_headless_sidecar
        tray_module = None
        if use_tray:
            try:
                import pystray
                tray_module = pystray
            except Exception:
                tray_module = None

        if tray_module is None:
            updater.register_shutdown_callback(lambda: setattr(server, "should_exit", True))
            try:
                server.run()
            finally:
                _splash_close()
            return 0

        server_thread = threading.Thread(target=server.run, daemon=True, name="iviai-uvicorn")
        server_thread.start()

        def _on_open(_icon, _item):
            # Always allow manual open from tray even if startup mode was 'none'.
            mode = args.browser_mode or SETTINGS.browser_mode or "default"
            if mode == "none":
                mode = "default"
            exe = args.browser_executable or SETTINGS.browser_executable or ""
            cli_args = args.browser_args if args.browser_args is not None else (SETTINGS.browser_args or "")
            open_studio_browser(studio_url, mode=mode, executable=exe, args=cli_args)

        def _on_open_data(_icon, _item):
            SETTINGS.data_dir.mkdir(parents=True, exist_ok=True)
            open_path_native(str(SETTINGS.data_dir))

        def _on_open_logs(_icon, _item):
            if log_path.exists():
                open_path_native(str(log_path))
            else:
                open_path_native(str(log_path.parent))

        def _on_quit(icon, _item):
            server.should_exit = True
            icon.stop()

        from forgehub_backend._version import APP_VERSION

        menu = tray_module.Menu(
            tray_module.MenuItem(f"IVIai Studio v{APP_VERSION}", None, enabled=False),
            tray_module.Menu.SEPARATOR,
            tray_module.MenuItem("Open IVIai Studio", _on_open, default=True),
            tray_module.MenuItem("Open Data Folder", _on_open_data),
            tray_module.MenuItem("Open Logs", _on_open_logs),
            tray_module.Menu.SEPARATOR,
            tray_module.MenuItem("Quit", _on_quit),
        )
        icon = tray_module.Icon("IVIai Studio", _load_tray_icon(), f"IVIai Studio v{APP_VERSION}", menu)

        def _shutdown_all() -> None:
            server.should_exit = True
            try:
                icon.stop()
            except Exception:
                pass

        updater.register_shutdown_callback(_shutdown_all)

        try:
            icon.run()
        finally:
            _splash_close()
            server.should_exit = True
            server_thread.join(timeout=5.0)

        return 0
    except BaseException:
        _splash_close()
        raise
