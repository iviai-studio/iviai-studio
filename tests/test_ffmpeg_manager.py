import gzip
import io
from pathlib import Path

from forgehub_backend import ffmpeg_manager
from forgehub_backend.config import SETTINGS


def test_platform_asset_mapping():
    assert ffmpeg_manager._platform_asset_name("win32", "AMD64") == "ffmpeg-win32-x64.gz"
    assert ffmpeg_manager._platform_asset_name("win32", "ARM64") == "ffmpeg-win32-x64.gz"
    assert ffmpeg_manager._platform_asset_name("darwin", "arm64") == "ffmpeg-darwin-arm64.gz"
    assert ffmpeg_manager._platform_asset_name("darwin", "x86_64") == "ffmpeg-darwin-x64.gz"
    assert ffmpeg_manager._platform_asset_name("linux", "x86_64") == "ffmpeg-linux-x64.gz"
    assert ffmpeg_manager._platform_asset_name("linux", "aarch64") == "ffmpeg-linux-arm64.gz"


def test_env_override_takes_precedence(tmp_path: Path, monkeypatch):
    fake_bin = tmp_path / "custom-ffmpeg.exe"
    fake_bin.write_bytes(b"binary")
    monkeypatch.setenv("IVIAI_FFMPEG_BIN", str(fake_bin))
    assert ffmpeg_manager.get_ffmpeg_exe(auto_download=False) == str(fake_bin)


def test_on_demand_download_extracts_and_caches(tmp_path: Path, monkeypatch):
    monkeypatch.delenv("IVIAI_FFMPEG_BIN", raising=False)
    monkeypatch.delenv("FORGEHUB_FFMPEG_BIN", raising=False)
    monkeypatch.setattr(SETTINGS, "default_data_dir", tmp_path)
    monkeypatch.setattr(ffmpeg_manager.shutil, "which", lambda _name: None)
    monkeypatch.setattr(ffmpeg_manager, "_LAST_FAILURE_TS", 0.0)

    # Prevent fallback to an already-installed imageio_ffmpeg in dev venvs
    import builtins
    real_import = builtins.__import__

    def fake_import(name, *args, **kwargs):
        if name == "imageio_ffmpeg":
            raise ImportError("not installed")
        return real_import(name, *args, **kwargs)

    monkeypatch.setattr(builtins, "__import__", fake_import)

    payload = b"MZ" + (b"\x00" * (1024 * 1024 + 64))
    gz_buf = io.BytesIO()
    with gzip.GzipFile(fileobj=gz_buf, mode="wb") as gz:
        gz.write(payload)
    gz_bytes = gz_buf.getvalue()

    calls = {"count": 0}

    class FakeResp(io.BytesIO):
        status = 200

        def __enter__(self):
            return self

        def __exit__(self, *args):
            self.close()

    def fake_urlopen(req, timeout=None, context=None):
        assert req.full_url.startswith(ffmpeg_manager.FFMPEG_STATIC_BASE_URL)
        calls["count"] += 1
        return FakeResp(gz_bytes)

    monkeypatch.setattr(ffmpeg_manager, "_urlopen", fake_urlopen)

    first = ffmpeg_manager.get_ffmpeg_exe(auto_download=True)
    assert Path(first).is_file()
    assert Path(first).read_bytes() == payload
    assert calls["count"] == 1

    # Second call uses cached binary without downloading again
    second = ffmpeg_manager.get_ffmpeg_exe(auto_download=True)
    assert second == first
    assert calls["count"] == 1


def test_subprocess_no_window_kwargs(monkeypatch):
    monkeypatch.setattr(ffmpeg_manager.sys, "platform", "win32")
    monkeypatch.setattr(ffmpeg_manager.subprocess, "CREATE_NO_WINDOW", 0x08000000, raising=False)
    assert ffmpeg_manager.subprocess_no_window_kwargs() == {"creationflags": 0x08000000}

    for non_win in ("linux", "darwin"):
        monkeypatch.setattr(ffmpeg_manager.sys, "platform", non_win)
        assert ffmpeg_manager.subprocess_no_window_kwargs() == {}


def test_ffmpeg_call_sites_pass_creationflags_on_windows(tmp_path: Path, monkeypatch):
    import subprocess
    from forgehub_backend import files, video_editor

    monkeypatch.setattr(ffmpeg_manager.sys, "platform", "win32")
    monkeypatch.setattr(ffmpeg_manager.subprocess, "CREATE_NO_WINDOW", 0x08000000, raising=False)

    captured_kwargs: list[dict] = []

    def fake_run(cmd, *args, **kwargs):
        captured_kwargs.append(kwargs)
        return subprocess.CompletedProcess(cmd, 1, stdout="", stderr="")

    monkeypatch.setattr(files, "_ffmpeg_bin", lambda: "ffmpeg")
    monkeypatch.setattr(files.subprocess, "run", fake_run)
    files._extract_video_frame(tmp_path / "in.mp4", tmp_path / "out.jpg")
    assert captured_kwargs and all(kw.get("creationflags") == 0x08000000 for kw in captured_kwargs)

    captured_kwargs.clear()
    monkeypatch.setattr(video_editor, "_ffmpeg_bin", lambda: "ffmpeg")
    monkeypatch.setattr(video_editor.subprocess, "run", fake_run)
    video_editor._probe_with_ffmpeg_stderr(tmp_path / "in.mp4")
    assert captured_kwargs and all(kw.get("creationflags") == 0x08000000 for kw in captured_kwargs)
