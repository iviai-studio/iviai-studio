from pathlib import Path

from forgehub_backend import files


def test_save_preview_bytes_cleans_stale_extensions(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(files, "preview_dir_for", lambda job_id: tmp_path / "previews" / job_id)

    p_mp4 = files.save_preview_bytes("job-1", b"mp4-bytes", "video/mp4")
    assert p_mp4.name == "latest.mp4"
    assert files.find_latest_preview("job-1") == p_mp4

    p_webp = files.save_preview_bytes("job-1", b"webp-bytes", "image/webp")
    assert p_webp.name == "latest.webp"
    assert not p_mp4.exists()
    assert files.find_latest_preview("job-1") == p_webp

    p_jpg = files.save_preview_bytes("job-1", b"jpg-bytes", "image/jpeg")
    assert p_jpg.name == "latest.jpg"
    assert not p_webp.exists()
    assert files.find_latest_preview("job-1") == p_jpg


def test_has_valid_media_magic() -> None:
    assert files.has_valid_media_magic(b"\xff\xd8\xff\xe0\x00\x10JFIF")
    assert files.has_valid_media_magic(b"\x89PNG\r\n\x1a\n\x00\x00")
    assert files.has_valid_media_magic(b"RIFF\x00\x00\x00\x00WEBPVP8 ")
    assert files.has_valid_media_magic(b"GIF89a\x01\x00")
    assert files.has_valid_media_magic(b"\x00\x00\x00\x18ftypmp42")
    assert files.has_valid_media_magic(b"\x1a\x45\xdf\xa3\x9f\x42")

    assert not files.has_valid_media_magic(b"")
    assert not files.has_valid_media_magic(b"12345")
    assert not files.has_valid_media_magic(b"<html>not an image</html>")
    assert not files.has_valid_media_magic(b'{"error":"not found"}')
