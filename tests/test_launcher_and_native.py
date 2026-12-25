from fastapi.testclient import TestClient

from forgehub_backend import desktop_native, launcher
from forgehub_backend.main import app


def test_build_custom_browser_command_with_placeholder():
    cmd = launcher.build_custom_browser_command(
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        '--profile-directory="Profile 2" --incognito {url}',
        "http://127.0.0.1:8484",
    )
    assert cmd[0].endswith("chrome.exe")
    assert "--incognito" in cmd
    assert cmd[-1] == "http://127.0.0.1:8484"
    assert any("Profile 2" in part for part in cmd)


def test_build_custom_browser_command_appends_url_when_missing():
    cmd = launcher.build_custom_browser_command(
        "firefox",
        "-private-window",
        "http://127.0.0.1:8484",
    )
    assert cmd == ["firefox", "-private-window", "http://127.0.0.1:8484"]


def test_open_studio_browser_none_mode():
    assert launcher.open_studio_browser("http://127.0.0.1:8484", mode="none") is False


def test_version_comparison():
    assert desktop_native._is_newer_version("0.2.12", "0.2.11") is True
    assert desktop_native._is_newer_version("0.2.11", "0.2.11") is False
    assert desktop_native._is_newer_version("0.2.10", "0.2.11") is False


def test_system_endpoints_block_cross_origin():
    client = TestClient(app)
    res = client.post(
        "/system/open-path",
        json={"path": "."},
        headers={"Origin": "https://evil.example.com"},
    )
    assert res.status_code == 403


def test_browser_settings_roundtrip(tmp_path, monkeypatch):
    from forgehub_backend import config

    settings_file = tmp_path / "settings.json"
    monkeypatch.setattr(config, "SETTINGS_FILE", settings_file)
    monkeypatch.setattr(config.SETTINGS, "settings_file", settings_file)

    client = TestClient(app)
    resp = client.put(
        "/settings",
        json={
            "browser_mode": "custom",
            "browser_executable": "C:\\Browsers\\chrome.exe",
            "browser_args": "--incognito {url}",
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["browser_mode"] == "custom"
    assert data["browser_executable"] == "C:\\Browsers\\chrome.exe"
    assert data["browser_args"] == "--incognito {url}"


def test_is_backend_running_uses_health_endpoint(monkeypatch):
    import urllib.request

    requested = []

    class _FakeResp:
        status = 200

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

    def _fake_urlopen(url, timeout=1.0):
        requested.append(url)
        return _FakeResp()

    monkeypatch.setattr(urllib.request, "urlopen", _fake_urlopen)
    assert launcher.is_backend_running("127.0.0.1", 8484) is True
    assert requested == ["http://127.0.0.1:8484/health"]

    def _fake_fail(url, timeout=1.0):
        raise OSError("connection refused")

    monkeypatch.setattr(urllib.request, "urlopen", _fake_fail)
    assert launcher.is_backend_running("127.0.0.1", 8484) is False


def test_splash_helpers_noop_and_mocked(monkeypatch):
    import sys
    import types

    # Safe no-op when pyi_splash is absent
    monkeypatch.delitem(sys.modules, "pyi_splash", raising=False)
    launcher._splash_update("Loading...")
    launcher._splash_close()

    # Invokes update_text / close when pyi_splash is present
    calls = []
    fake_splash = types.SimpleNamespace(
        is_alive=lambda: True,
        update_text=lambda msg: calls.append(("update", msg)),
        close=lambda: calls.append(("close", None)),
    )
    monkeypatch.setitem(sys.modules, "pyi_splash", fake_splash)
    launcher._splash_update("Starting local server...")
    launcher._splash_close()
    assert calls == [("update", "Starting local server..."), ("close", None)]


def test_render_splash_image_and_patch_spec(tmp_path):
    import importlib.util
    from pathlib import Path
    from PIL import Image

    spec_loader = importlib.util.spec_from_file_location(
        "build_standalone",
        Path(__file__).resolve().parent.parent / "packaging" / "build_standalone.py",
    )
    mod = importlib.util.module_from_spec(spec_loader)
    spec_loader.loader.exec_module(mod)

    splash_path = mod.render_splash_image(tmp_path / "splash.png", "0.4.0")
    assert splash_path.is_file()
    img = Image.open(splash_path)
    assert img.size == (520, 310)
    assert img.mode == "RGB"
    assert (255, 0, 255) not in getattr(img, "get_flattened_data", img.getdata)()

    spec_file = tmp_path / "IVIai-Studio.spec"
    spec_file.write_text(
        "splash = Splash(\n    'splash.png',\n    binaries=a.binaries,\n    datas=a.datas,\n"
        "    text_pos=None,\n    text_size=12,\n    minify_script=True,\n    always_on_top=True,\n)\n",
        encoding="utf-8",
    )
    mod.patch_spec_splash(spec_file)
    patched = spec_file.read_text(encoding="utf-8")
    assert "text_pos=(24, 294)" in patched
    assert "text_color='#cfc9e0'" in patched


def test_config_and_settings_expose_app_version():
    from forgehub_backend._version import APP_VERSION

    client = TestClient(app)
    cfg = client.get("/config")
    assert cfg.status_code == 200
    assert cfg.json()["app_version"] == APP_VERSION

    settings = client.get("/settings")
    assert settings.status_code == 200
    assert settings.json()["app_version"] == APP_VERSION

