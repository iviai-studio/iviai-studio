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


def test_thumb_url_includes_mtime_version():
    assert files.thumb_url("a.png") == "/outputs/a.png/thumb"
    assert files.thumb_url("a.png", mtime=1700000000.5) == "/outputs/a.png/thumb?v=1700000000500"
    assert (
        files.thumb_url("a.png", subfolder="sub/dir", mtime=1700000000.5)
        == "/outputs/a.png/thumb?subfolder=sub/dir&v=1700000000500"
    )
    assert files.thumb_url("clip.wav", mtime=1700000000.5) is None


def test_output_url_includes_mtime_version():
    assert files.output_url("a.png") == "/outputs/a.png"
    assert files.output_url("a.png", mtime=1700000000.5) == "/outputs/a.png?v=1700000000500"
    assert (
        files.output_url("a.png", subfolder="sub/dir", mtime=1700000000.5)
        == "/outputs/a.png?subfolder=sub/dir&v=1700000000500"
    )


def test_output_thumb_cache_headers_and_etag(tmp_path: Path, monkeypatch):
    from PIL import Image

    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    out_dir = tmp_path / "outputs"
    out_dir.mkdir(parents=True)
    img_path = out_dir / "sample.png"
    Image.new("RGB", (32, 32), color=(255, 0, 0)).save(img_path, "PNG")

    with TestClient(main.app) as client:
        r_no_v = client.get("/outputs/sample.png/thumb")
        assert r_no_v.status_code == 200
        assert r_no_v.headers.get("cache-control") == "no-cache"
        etag = r_no_v.headers.get("etag")
        assert etag

        r_with_v = client.get("/outputs/sample.png/thumb?v=12345")
        assert r_with_v.status_code == 200
        assert r_with_v.headers.get("cache-control") == "private, max-age=3600"
        assert r_with_v.headers.get("etag") == etag

        r_304 = client.get("/outputs/sample.png/thumb?v=12345", headers={"If-None-Match": etag})
        assert r_304.status_code == 304
        assert r_304.headers.get("etag") == etag

        r_full = client.get("/outputs/sample.png")
        assert r_full.status_code == 200
        assert r_full.headers.get("cache-control") == "no-cache"


def test_delete_and_regenerate_same_filename_busts_thumb_cache(tmp_path: Path, monkeypatch):
    import os
    from PIL import Image

    fake_store = _FakeStore()
    monkeypatch.setattr(SETTINGS, "storage_dir", tmp_path)
    monkeypatch.setattr(main, "_get_store", lambda: fake_store)

    out_dir = tmp_path / "outputs"
    out_dir.mkdir(parents=True)
    img_path = out_dir / "regen_001.png"

    Image.new("RGB", (32, 32), color=(255, 0, 0)).save(img_path, "PNG")
    os.utime(img_path, (1700000000, 1700000000))

    with TestClient(main.app) as client:
        list1 = client.get("/outputs").json()["outputs"]
        assert len(list1) == 1
        url1 = list1[0]["url"]
        thumb1_url = list1[0]["thumb"]
        assert "v=1700000000000" in url1
        assert "v=1700000000000" in thumb1_url
        r_full1 = client.get(url1)
        assert r_full1.status_code == 200
        r1 = client.get(thumb1_url)
        assert r1.status_code == 200
        etag1 = r1.headers["etag"]
        bytes1 = r1.content

        del_resp = client.delete("/outputs/regen_001.png")
        assert del_resp.status_code == 200

        Image.new("RGB", (32, 32), color=(0, 0, 255)).save(img_path, "PNG")
        os.utime(img_path, (1700000010, 1700000010))

        list2 = client.get("/outputs").json()["outputs"]
        assert len(list2) == 1
        url2 = list2[0]["url"]
        thumb2_url = list2[0]["thumb"]
        assert "v=1700000010000" in url2
        assert "v=1700000010000" in thumb2_url
        assert url2 != url1
        assert thumb2_url != thumb1_url

        r_full2 = client.get(url2)
        assert r_full2.status_code == 200
        assert r_full2.content != r_full1.content

        r2 = client.get(thumb2_url)
        assert r2.status_code == 200
        assert r2.headers["etag"] != etag1
        assert r2.content != bytes1
