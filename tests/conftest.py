"""Global pytest fixtures to isolate tests from the real data/ directory."""

from __future__ import annotations

from pathlib import Path

import pytest

from forgehub_backend import config as cfg
from forgehub_backend import runpod_auth, runpod_client
from forgehub_backend.config import SETTINGS


def _reset_runtime_caches() -> None:
    for bg in list(runpod_client._POPULATE_BG.values()):
        if bg and not bg.done():
            bg.cancel()
    runpod_client._POPULATE_BG.clear()
    runpod_client._POPULATE_TASKS.clear()
    runpod_client._POPULATE_LOADED = False

    runpod_auth._TOKENS.clear()
    runpod_auth._NO_TOKEN_UNTIL.clear()
    runpod_auth._LOADED_PATH = None


@pytest.fixture(autouse=True)
def _isolate_test_storage(tmp_path: Path, monkeypatch):
    """Redirect all SETTINGS paths to a temporary directory for every test."""
    test_data = (tmp_path / "iviai_test_data").resolve()
    test_storage = (test_data / "storage").resolve()
    test_data.mkdir(parents=True, exist_ok=True)
    test_storage.mkdir(parents=True, exist_ok=True)

    settings_file = test_data / "settings.json"

    monkeypatch.setattr(SETTINGS, "default_data_dir", test_data)
    monkeypatch.setattr(SETTINGS, "bootstrap_settings_file", settings_file)
    monkeypatch.setattr(SETTINGS, "default_storage_dir", test_storage)
    monkeypatch.setattr(SETTINGS, "data_dir", test_data)
    monkeypatch.setattr(SETTINGS, "storage_dir", test_storage)
    monkeypatch.setattr(SETTINGS, "settings_file", settings_file)
    monkeypatch.setattr(cfg, "SETTINGS_FILE", settings_file)

    monkeypatch.setenv("IVIAI_NO_WORKFLOW_SYNC", "1")
    monkeypatch.setenv("FORGEHUB_NO_WORKFLOW_SYNC", "1")
    monkeypatch.setattr("forgehub_backend.main.start_wildcard_sync", lambda: None)
    monkeypatch.setattr("forgehub_backend.main.start_workflow_sync", lambda: None)

    _reset_runtime_caches()
    try:
        yield test_data
    finally:
        _reset_runtime_caches()
