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

from forgehub_backend._version import APP_VERSION as _DEFAULT_APP_VERSION

APP_VERSION = os.getenv("IVIAI_APP_VERSION", _DEFAULT_APP_VERSION).strip() or _DEFAULT_APP_VERSION
_RELEASES_API_URL = "https://api.github.com/repos/iviai-studio/iviai-studio/releases/latest"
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
    """Check GitHub releases for a newer version of IVIAI Studio."""
    req = urllib.request.Request(
        _RELEASES_API_URL,
        headers={
            "User-Agent": "IVIAI-Studio",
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


def _select_directory_win32_com(initial: str) -> dict[str, Any]:
    """Open the modern Windows Vista+ IFileOpenDialog (FOS_PICKFOLDERS) via ctypes.

    Uses an invisible WS_EX_TOPMOST owner window on our STA thread positioned at
    the active foreground window so the dialog always opens above the browser
    even when launched from a `--noconsole` System Tray executable.
    """
    import ctypes
    from ctypes import POINTER, Structure, WINFUNCTYPE, byref, c_byte, c_int, c_long, c_uint, c_ulong, c_ushort, c_void_p, wintypes

    class GUID(Structure):
        _fields_ = [
            ("Data1", c_ulong),
            ("Data2", c_ushort),
            ("Data3", c_ushort),
            ("Data4", c_byte * 8),
        ]

    class RECT(Structure):
        _fields_ = [
            ("left", c_long),
            ("top", c_long),
            ("right", c_long),
            ("bottom", c_long),
        ]

    ole32 = ctypes.windll.ole32
    shell32 = ctypes.windll.shell32
    user32 = ctypes.windll.user32

    ole32.CLSIDFromString.argtypes = [wintypes.LPCWSTR, POINTER(GUID)]
    ole32.CLSIDFromString.restype = c_long
    ole32.CoInitializeEx.argtypes = [c_void_p, wintypes.DWORD]
    ole32.CoInitializeEx.restype = c_long
    ole32.CoUninitialize.argtypes = []
    ole32.CoUninitialize.restype = None
    ole32.CoCreateInstance.argtypes = [POINTER(GUID), c_void_p, wintypes.DWORD, POINTER(GUID), POINTER(c_void_p)]
    ole32.CoCreateInstance.restype = c_long
    ole32.CoTaskMemFree.argtypes = [c_void_p]
    ole32.CoTaskMemFree.restype = None

    shell32.SHCreateItemFromParsingName.argtypes = [wintypes.LPCWSTR, c_void_p, POINTER(GUID), POINTER(c_void_p)]
    shell32.SHCreateItemFromParsingName.restype = c_long

    user32.GetForegroundWindow.argtypes = []
    user32.GetForegroundWindow.restype = wintypes.HWND
    user32.GetWindowRect.argtypes = [wintypes.HWND, POINTER(RECT)]
    user32.GetWindowRect.restype = wintypes.BOOL
    user32.CreateWindowExW.argtypes = [
        wintypes.DWORD, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.DWORD,
        c_int, c_int, c_int, c_int,
        wintypes.HWND, wintypes.HMENU, wintypes.HINSTANCE, c_void_p,
    ]
    user32.CreateWindowExW.restype = wintypes.HWND
    user32.DestroyWindow.argtypes = [wintypes.HWND]
    user32.DestroyWindow.restype = wintypes.BOOL

    def _guid(text: str) -> GUID:
        g = GUID()
        hr = ole32.CLSIDFromString(text, byref(g))
        if hr < 0:
            raise OSError(f"CLSIDFromString failed: 0x{hr & 0xFFFFFFFF:08X}")
        return g

    def _vtable_fn(com_ptr: c_void_p, index: int, proto):
        vtbl = ctypes.cast(com_ptr, POINTER(POINTER(c_void_p))).contents
        return proto(vtbl[index])

    def _release(com_ptr: c_void_p) -> None:
        if com_ptr and com_ptr.value:
            release_fn = _vtable_fn(com_ptr, 2, WINFUNCTYPE(c_ulong, c_void_p))
            release_fn(com_ptr)

    # Position invisible WS_EX_TOPMOST owner at the center of the foreground window (browser).
    WS_EX_TOPMOST = 0x00000008
    WS_EX_TOOLWINDOW = 0x00000080
    cx, cy = 200, 200
    fg = user32.GetForegroundWindow()
    if fg:
        rect = RECT()
        if user32.GetWindowRect(fg, byref(rect)):
            cx = int((rect.left + rect.right) // 2)
            cy = int((rect.top + rect.bottom) // 2)

    owner_hwnd = user32.CreateWindowExW(
        WS_EX_TOPMOST | WS_EX_TOOLWINDOW,
        "STATIC",
        "",
        0,
        cx,
        cy,
        0,
        0,
        None,
        None,
        None,
        None,
    )

    COINIT_APARTMENTTHREADED = 0x2
    COINIT_DISABLE_OLE1DDE = 0x4
    CLSCTX_INPROC_SERVER = 0x1
    FOS_PICKFOLDERS = 0x00000020
    FOS_FORCEFILESYSTEM = 0x00000040
    FOS_NOCHANGEDIR = 0x00000008
    SIGDN_FILESYSPATH = 0x80058000
    HRESULT_ERROR_CANCELLED = -2147023673  # 0x800704C7

    co_hr = ole32.CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE)
    co_inited = co_hr in (0, 1)  # S_OK or S_FALSE

    dlg_ptr = c_void_p()
    folder_item = c_void_p()
    result_item = c_void_p()
    try:
        clsid_dlg = _guid("{DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7}")
        iid_dlg = _guid("{d57c7288-d4ad-4768-be02-9d969532d960}")
        iid_shell_item = _guid("{43826d1e-e718-42ee-bc55-a1e261c37bfe}")

        hr = ole32.CoCreateInstance(
            byref(clsid_dlg),
            None,
            CLSCTX_INPROC_SERVER,
            byref(iid_dlg),
            byref(dlg_ptr),
        )
        if hr < 0 or not dlg_ptr.value:
            raise OSError(f"CoCreateInstance(IFileOpenDialog) failed: 0x{hr & 0xFFFFFFFF:08X}")

        get_options = _vtable_fn(dlg_ptr, 10, WINFUNCTYPE(c_long, c_void_p, POINTER(wintypes.DWORD)))
        set_options = _vtable_fn(dlg_ptr, 9, WINFUNCTYPE(c_long, c_void_p, wintypes.DWORD))
        set_folder = _vtable_fn(dlg_ptr, 12, WINFUNCTYPE(c_long, c_void_p, c_void_p))
        set_title = _vtable_fn(dlg_ptr, 17, WINFUNCTYPE(c_long, c_void_p, wintypes.LPCWSTR))
        show_dlg = _vtable_fn(dlg_ptr, 3, WINFUNCTYPE(c_long, c_void_p, wintypes.HWND))
        get_result = _vtable_fn(dlg_ptr, 20, WINFUNCTYPE(c_long, c_void_p, POINTER(c_void_p)))

        opts = wintypes.DWORD(0)
        if get_options(dlg_ptr, byref(opts)) >= 0:
            set_options(dlg_ptr, opts.value | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_NOCHANGEDIR)
        else:
            set_options(dlg_ptr, FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_NOCHANGEDIR)

        set_title(dlg_ptr, "Select folder")

        if initial:
            if shell32.SHCreateItemFromParsingName(initial, None, byref(iid_shell_item), byref(folder_item)) >= 0 and folder_item.value:
                set_folder(dlg_ptr, folder_item)

        hr_show = show_dlg(dlg_ptr, owner_hwnd)
        if hr_show == HRESULT_ERROR_CANCELLED:
            return {"canceled": True}
        if hr_show < 0:
            raise OSError(f"IFileOpenDialog::Show failed: 0x{hr_show & 0xFFFFFFFF:08X}")

        hr_res = get_result(dlg_ptr, byref(result_item))
        if hr_res < 0 or not result_item.value:
            return {"canceled": True}

        get_display_name = _vtable_fn(
            result_item,
            5,
            WINFUNCTYPE(c_long, c_void_p, c_uint, POINTER(wintypes.LPWSTR)),
        )
        psz_name = wintypes.LPWSTR()
        hr_name = get_display_name(result_item, SIGDN_FILESYSPATH, byref(psz_name))
        if hr_name < 0 or not psz_name.value:
            return {"canceled": True}
        try:
            chosen = str(psz_name.value).strip()
        finally:
            ole32.CoTaskMemFree(psz_name)
        return {"canceled": False, "path": chosen} if chosen else {"canceled": True}
    finally:
        _release(result_item)
        _release(folder_item)
        _release(dlg_ptr)
        if co_inited:
            ole32.CoUninitialize()
        if owner_hwnd:
            user32.DestroyWindow(owner_hwnd)


def _select_directory_win32_powershell_fallback(initial: str) -> dict[str, Any]:
    """Fallback PowerShell FolderBrowserDialog with a TopMost owner Form."""
    escaped = initial.replace("'", "''")
    ps_script = (
        "Add-Type -AssemblyName System.Windows.Forms; "
        "$owner = New-Object System.Windows.Forms.Form; "
        "$owner.TopMost = $true; "
        "$owner.StartPosition = 'CenterScreen'; "
        "$dlg = New-Object System.Windows.Forms.FolderBrowserDialog; "
        "$dlg.Description = 'Select folder'; "
        "$dlg.UseDescriptionForTitle = $true; "
        "$dlg.ShowNewFolderButton = $true; "
        + (f"$dlg.SelectedPath = '{escaped}'; " if escaped else "")
        + "try { "
        "if ($dlg.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { "
        "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; "
        "Write-Output $dlg.SelectedPath } "
        "} finally { $owner.Dispose() }"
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


def select_directory_native(default_path: str | None = None) -> dict[str, Any]:
    """Open a native OS folder selection dialog without requiring tkinter."""
    initial = ""
    if default_path:
        cand = Path(default_path).expanduser()
        if cand.is_dir():
            initial = str(cand.resolve())

    if sys.platform.startswith("win"):
        try:
            import threading

            box: dict[str, Any] = {}

            def _sta_worker() -> None:
                try:
                    box["res"] = _select_directory_win32_com(initial)
                except Exception as exc:
                    box["err"] = exc

            t = threading.Thread(target=_sta_worker, daemon=True, name="iviai-win32-folder-dlg")
            t.start()
            t.join()
            if "err" in box:
                raise box["err"]
            return box.get("res", {"canceled": True})
        except Exception:
            return _select_directory_win32_powershell_fallback(initial)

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
