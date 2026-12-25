from __future__ import annotations

import hashlib
import io
import json
import urllib.error
from pathlib import Path

from forgehub_backend import updater
from forgehub_backend.config import SETTINGS


class _FakeResp(io.BytesIO):
    def __init__(self, data: bytes, *, status: int = 200, headers: dict[str, str] | None = None, url: str = ""):
        super().__init__(data)
        self.status = status
        self.headers = headers or {}
        self.url = url

    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.close()


def test_check_for_updates_etag_304_uses_cache(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "default_data_dir", tmp_path)
    monkeypatch.setattr(SETTINGS, "github_token", "")

    rel_payload = {
        "tag_name": "v0.4.0",
        "html_url": "https://github.com/iviai-studio/iviai-studio/releases/tag/v0.4.0",
        "body": "## Changes\n- New feature",
        "assets": [
            {"name": "IVIai-Studio.exe", "browser_download_url": "https://example.com/IVIai-Studio.exe", "size": 1234},
            {"name": "SHA256SUMS.txt", "browser_download_url": "https://example.com/SHA256SUMS.txt"},
        ],
    }

    calls = {"n": 0}

    def fake_urlopen(req, *, timeout, context):
        calls["n"] += 1
        if calls["n"] == 1:
            return _FakeResp(
                json.dumps(rel_payload).encode("utf-8"),
                headers={"ETag": '"etag-1"'},
            )
        assert req.headers.get("If-none-match") == '"etag-1"'
        raise urllib.error.HTTPError(req.full_url, 304, "Not Modified", {}, None)

    monkeypatch.setattr(updater, "_urlopen", fake_urlopen)

    first = updater.check_for_updates("0.3.0", force=True)
    assert first["upToDate"] is False
    assert first["latest"] == "0.4.0"

    second = updater.check_for_updates("0.3.0", force=True)
    assert second["upToDate"] is False
    assert second["latest"] == "0.4.0"
    assert calls["n"] == 2


def test_check_for_updates_403_falls_back_to_web_redirect(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "default_data_dir", tmp_path)
    monkeypatch.setattr(SETTINGS, "github_token", "")
    monkeypatch.setattr(updater.sys, "platform", "win32")

    def fake_urlopen(req, *, timeout, context):
        if "api.github.com" in req.full_url:
            raise urllib.error.HTTPError(req.full_url, 403, "rate limit", {}, None)
        if "raw.githubusercontent.com" in req.full_url:
            return _FakeResp(
                b"## [Unreleased]\n\n## [0.5.0] - 2026-12-25\n\n### Added\n- Splash screen\n\n## [0.4.0] - 2026-12-24\n- Old\n"
            )
        return _FakeResp(
            b"",
            url="https://github.com/iviai-studio/iviai-studio/releases/tag/v0.5.0",
        )

    monkeypatch.setattr(updater, "_urlopen", fake_urlopen)

    info = updater.check_for_updates("0.3.0", force=True)
    assert info["upToDate"] is False
    assert info["latest"] == "0.5.0"
    assert info["downloadUrl"].endswith("/v0.5.0/IVIai-Studio.exe")
    assert info["checksumUrl"].endswith("/v0.5.0/SHA256SUMS.txt")
    assert "Splash screen" in info["notes"]
    assert "Old" not in info["notes"]

    # Graceful fallback to empty notes if CHANGELOG.md fetch fails
    def fake_urlopen_no_changelog(req, *, timeout, context):
        if "api.github.com" in req.full_url:
            raise urllib.error.HTTPError(req.full_url, 403, "rate limit", {}, None)
        if "raw.githubusercontent.com" in req.full_url:
            raise OSError("network error")
        return _FakeResp(
            b"",
            url="https://github.com/iviai-studio/iviai-studio/releases/tag/v0.5.0",
        )

    monkeypatch.setattr(updater, "_urlopen", fake_urlopen_no_changelog)
    info2 = updater.check_for_updates("0.3.0", force=True)
    assert info2["notes"] == ""


def test_can_self_update_guards(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(updater.sys, "platform", "linux")
    assert updater._can_self_update("https://x/a.exe", "https://x/SHA256SUMS.txt") == (False, "not_windows")

    monkeypatch.setattr(updater.sys, "platform", "win32")
    monkeypatch.delattr(updater.sys, "frozen", raising=False)
    assert updater._can_self_update("https://x/a.exe", "https://x/SHA256SUMS.txt") == (False, "dev_mode")

    monkeypatch.setattr(updater.sys, "frozen", True, raising=False)
    fake_exe = tmp_path / "IVIai-Studio.exe"
    fake_exe.write_bytes(b"exe")
    monkeypatch.setattr(updater.sys, "executable", str(fake_exe))
    assert updater._can_self_update("https://x/a.exe", "https://x/SHA256SUMS.txt") == (True, None)


def test_download_worker_sha256_match_and_mismatch(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "default_data_dir", tmp_path)
    payload = b"MZ" + b"payload-bytes" * 100
    digest = hashlib.sha256(payload).hexdigest()
    sums_text = f"{digest}  IVIai-Studio.exe\n".encode("utf-8")

    def fake_urlopen_ok(req, *, timeout, context):
        if req.full_url.endswith("SHA256SUMS.txt"):
            return _FakeResp(sums_text)
        return _FakeResp(payload, headers={"Content-Length": str(len(payload))})

    monkeypatch.setattr(updater, "_urlopen", fake_urlopen_ok)
    updater._set_download_state(state="downloading", version="0.4.0", staged_path=None, error=None)
    updater._download_worker("0.4.0", "IVIai-Studio.exe", "https://x/IVIai-Studio.exe", "https://x/SHA256SUMS.txt")
    st = updater.get_update_status()
    assert st["state"] == "ready"
    assert Path(st["staged_path"]).is_file()

    # Mismatch
    bad_sums = f"{'0' * 64}  IVIai-Studio.exe\n".encode("utf-8")

    def fake_urlopen_bad(req, *, timeout, context):
        if req.full_url.endswith("SHA256SUMS.txt"):
            return _FakeResp(bad_sums)
        return _FakeResp(payload, headers={"Content-Length": str(len(payload))})

    monkeypatch.setattr(updater, "_urlopen", fake_urlopen_bad)
    updater._set_download_state(state="downloading", version="0.4.1", staged_path=None, error=None)
    updater._download_worker("0.4.1", "IVIai-Studio.exe", "https://x/IVIai-Studio.exe", "https://x/SHA256SUMS.txt")
    st_bad = updater.get_update_status()
    assert st_bad["state"] == "error"
    assert "mismatch" in (st_bad["error"] or "").lower()
    assert not (tmp_path / "updates" / "IVIai-Studio-0.4.1.exe.part").exists()


def test_check_for_updates_skips_auto_check_in_dev_mode(monkeypatch):
    monkeypatch.delattr(updater.sys, "frozen", raising=False)
    called = False

    def fake_urlopen(*_args, **_kwargs):
        nonlocal called
        called = True
        raise AssertionError("Should not hit network in dev mode when force=False")

    monkeypatch.setattr(updater, "_urlopen", fake_urlopen)
    res = updater.check_for_updates("0.3.0", force=False)
    assert res == {"upToDate": True, "skippedDev": True, "current": "0.3.0"}
    assert called is False


def test_render_windows_apply_script():
    script = updater.render_windows_apply_script(
        1234,
        5678,
        Path(r"C:\App\IVIai-Studio.exe"),
        Path(r"C:\Data\updates\IVIai-Studio-0.4.0.exe"),
    )
    assert "$TargetPid = 1234" in script
    assert "$ParentPid = 5678" in script
    assert ".bak" in script
    assert "Move-Item -LiteralPath $TargetExe -Destination $BakExe -Force" in script
    assert "_MEI*" in script
    assert "_PYI_*" in script
    assert "FORGEHUB_FRONTEND_DIR" in script
    assert "Start-Process -FilePath $TargetExe -ArgumentList '--no-browser'" in script


def test_cached_empty_body_backfills_notes_from_changelog(tmp_path: Path, monkeypatch):
    import time

    monkeypatch.setattr(SETTINGS, "default_data_dir", tmp_path)
    monkeypatch.setattr(updater.sys, "frozen", True, raising=False)
    monkeypatch.setattr(updater.sys, "platform", "win32")

    cache_file = tmp_path / "update_check_cache.json"
    cache_file.write_text(
        json.dumps(
            {
                "etag": '"etag-1"',
                "checked_at": time.time(),
                "release": {
                    "tag_name": "v0.4.1",
                    "html_url": "https://github.com/iviai-studio/iviai-studio/releases/tag/v0.4.1",
                    "body": "",
                    "assets": [
                        {
                            "name": "IVIai-Studio.exe",
                            "browser_download_url": "https://github.com/iviai-studio/iviai-studio/releases/download/v0.4.1/IVIai-Studio.exe",
                        },
                        {
                            "name": "SHA256SUMS.txt",
                            "browser_download_url": "https://github.com/iviai-studio/iviai-studio/releases/download/v0.4.1/SHA256SUMS.txt",
                        },
                    ],
                },
            }
        ),
        encoding="utf-8",
    )

    def fake_urlopen(req, *, timeout, context):
        assert "raw.githubusercontent.com" in req.full_url
        return _FakeResp(b"## [Unreleased]\n\n## [0.4.1] - 2026-12-25\n\n### Added\n- Bootloader splash\n")

    monkeypatch.setattr(updater, "_urlopen", fake_urlopen)

    info = updater.check_for_updates("0.4.0", force=False)
    assert info["upToDate"] is False
    assert info["latest"] == "0.4.1"
    assert "Bootloader splash" in info["notes"]

    healed = json.loads(cache_file.read_text(encoding="utf-8"))
    assert "Bootloader splash" in healed["release"]["body"]
