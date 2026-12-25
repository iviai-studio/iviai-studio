import importlib.util
from pathlib import Path

from forgehub_backend import _version, desktop_native, launcher
from forgehub_backend.main import app

REPO_ROOT = Path(__file__).resolve().parent.parent


def _load_repo_module(name: str, rel_path: str):
    spec = importlib.util.spec_from_file_location(name, REPO_ROOT / rel_path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


version_sync = _load_repo_module("repo_version_sync", "packaging/version_sync.py")
build_standalone = _load_repo_module("repo_build_standalone", "packaging/build_standalone.py")


def test_version_ssot_is_synchronized():
    ok, versions = version_sync.check_versions()
    assert ok, f"Version mismatch: {versions}"
    assert desktop_native.APP_VERSION == _version.APP_VERSION
    assert app.version == _version.APP_VERSION


def test_launcher_version_flag(capsys):
    rc = launcher.run_standalone(["--version"])
    assert rc == 0
    captured = capsys.readouterr()
    assert _version.APP_VERSION in captured.out
    assert "IVIai Studio" in captured.out


def test_windows_version_info_rendering():
    assert build_standalone.parse_windows_version_tuple("0.3.0") == (0, 3, 0, 0)
    assert build_standalone.parse_windows_version_tuple("v1.2.3-rc1") == (1, 2, 3, 0)

    rendered = build_standalone.render_windows_version_info("0.3.0", git_commit="abc1234")
    assert "VSVersionInfo(" in rendered
    assert "filevers=(0, 3, 0, 0)" in rendered
    assert "StringStruct('OriginalFilename', 'IVIai-Studio.exe')" in rendered
    assert "StringStruct('ProductVersion', '0.3.0')" in rendered
    assert "Build commit: abc1234" in rendered
