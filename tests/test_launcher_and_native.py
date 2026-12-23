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
