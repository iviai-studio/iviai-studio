from pathlib import Path

from fastapi.testclient import TestClient

from forgehub_backend import files, main
from forgehub_backend.config import SETTINGS


class _FakeStore:
    def __init__(self):
        self.deleted: list[tuple[str, str]] = []

    def delete_media_item(self, filename: str, subfolder: str = "") -> bool:
        self.deleted.append((filename, subfolder))
        return True


def test_delete_output_retries_on_permission_error(monkeypatch):
    fake_store = _FakeStore()
    monkeypatch.setattr(main, "_get_store", lambda: fake_store)

    async def fast_sleep(_delay: float) -> None:
        return None

    monkeypatch.setattr(main.asyncio, "sleep", fast_sleep)

    attempts = {"count": 0}

    def flaky_delete(filename: str, subfolder: str = "") -> None:
        attempts["count"] += 1
        if attempts["count"] < 3:
            raise PermissionError("WinError 32")

    monkeypatch.setattr(main, "delete_output_file", flaky_delete)

    with TestClient(main.app) as client:
        resp = client.delete("/outputs/edited.mp4")

    assert resp.status_code == 200
    assert resp.json() == {"ok": True}
    assert attempts["count"] == 3
    assert fake_store.deleted == [("edited.mp4", "")]


def test_delete_output_returns_409_when_file_stays_locked(monkeypatch):
    fake_store = _FakeStore()
    monkeypatch.setattr(main, "_get_store", lambda: fake_store)

    async def fast_sleep(_delay: float) -> None:
        return None

    monkeypatch.setattr(main.asyncio, "sleep", fast_sleep)

    def always_locked(_filename: str, _subfolder: str = "") -> None:
        raise PermissionError("WinError 32")

    monkeypatch.setattr(main, "delete_output_file", always_locked)

    with TestClient(main.app) as client:
        resp = client.delete("/outputs/edited.mp4")

    assert resp.status_code == 409
    assert "in use" in resp.json()["detail"].lower()
    assert fake_store.deleted == []


def test_delete_output_file_ignores_locked_sidecar(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    out_dir = tmp_path / "outputs"
    out_dir.mkdir(parents=True)
    video = out_dir / "clip.mp4"
    video.write_bytes(b"video")
    sidecar = out_dir / "clip.mp4.meta.json"
    sidecar.write_text("{}", encoding="utf-8")

    real_unlink = Path.unlink

    def selective_unlink(self: Path, missing_ok: bool = False) -> None:
        if self == sidecar:
            raise PermissionError("locked sidecar")
        real_unlink(self, missing_ok=missing_ok)

    monkeypatch.setattr(Path, "unlink", selective_unlink)

    files.delete_output_file("clip.mp4")
    assert not video.exists()
    assert sidecar.exists()
