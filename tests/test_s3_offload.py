"""Unit tests for dual-storage RunPod S3 offload modes, R2 support, and remote cleanup."""

from unittest.mock import MagicMock, patch

from forgehub_backend.config import SETTINGS, apply_overrides
from forgehub_backend.files import delete_s3_object, probe_s3_connection
from forgehub_backend.runpod_client import is_runpod_s3_datacenter, runpod_s3_endpoint_for


def test_resolved_s3_config_modes():
    orig = {
        "mode": SETTINGS.runpod_s3_mode,
        "endpoint": SETTINGS.runpod_s3_endpoint,
        "bucket": SETTINGS.runpod_s3_bucket,
        "dc": SETTINGS.runpod_s3_datacenter,
        "region": SETTINGS.runpod_s3_region,
        "aid": SETTINGS.runpod_s3_access_id,
        "sec": SETTINGS.runpod_s3_access_secret,
    }
    try:
        apply_overrides({
            "runpod_s3_mode": "runpod_volume",
            "runpod_s3_bucket": "vol_abc",
            "runpod_s3_datacenter": "eu-ro-1",
            "runpod_s3_access_id": "user_1",
            "runpod_s3_access_secret": "rps_1",
            "runpod_s3_region": "",
        })
        cfg = SETTINGS.resolved_s3_config()
        assert cfg == {
            "endpointUrl": "https://s3api-eu-ro-1.runpod.io/",
            "bucketName": "vol_abc",
            "accessId": "user_1",
            "accessSecret": "rps_1",
            "region": "eu-ro-1",
        }

        apply_overrides({
            "runpod_s3_mode": "cloudflare_r2",
            "runpod_s3_endpoint": "https://acct123.r2.cloudflarestorage.com",
            "runpod_s3_bucket": "forgehub-out",
            "runpod_s3_region": "",
        })
        cfg_r2 = SETTINGS.resolved_s3_config()
        assert cfg_r2 == {
            "endpointUrl": "https://acct123.r2.cloudflarestorage.com",
            "bucketName": "forgehub-out",
            "accessId": "user_1",
            "accessSecret": "rps_1",
            "region": "auto",
        }

        apply_overrides({"runpod_s3_mode": "off"})
        assert SETTINGS.resolved_s3_config() is None
    finally:
        SETTINGS.runpod_s3_mode = orig["mode"]
        SETTINGS.runpod_s3_endpoint = orig["endpoint"]
        SETTINGS.runpod_s3_bucket = orig["bucket"]
        SETTINGS.runpod_s3_datacenter = orig["dc"]
        SETTINGS.runpod_s3_region = orig["region"]
        SETTINGS.runpod_s3_access_id = orig["aid"]
        SETTINGS.runpod_s3_access_secret = orig["sec"]


def test_runpod_s3_datacenter_helpers():
    assert is_runpod_s3_datacenter("EU-RO-1") is True
    assert is_runpod_s3_datacenter("us-ne-1") is True
    assert is_runpod_s3_datacenter("eu-se-1") is False
    assert runpod_s3_endpoint_for("eu-ro-1") == "https://s3api-eu-ro-1.runpod.io/"
    assert runpod_s3_endpoint_for("eu-se-1") == ""


def test_delete_s3_object_signs_delete_for_matching_host():
    orig_mode = SETTINGS.runpod_s3_mode
    orig_dc = SETTINGS.runpod_s3_datacenter
    orig_b = SETTINGS.runpod_s3_bucket
    orig_aid = SETTINGS.runpod_s3_access_id
    orig_sec = SETTINGS.runpod_s3_access_secret
    try:
        apply_overrides({
            "runpod_s3_mode": "runpod_volume",
            "runpod_s3_datacenter": "eu-ro-1",
            "runpod_s3_bucket": "vol123",
            "runpod_s3_access_id": "user_1",
            "runpod_s3_access_secret": "rps_1",
        })
        fake_resp = MagicMock()
        fake_resp.status = 204
        fake_resp.__enter__ = MagicMock(return_value=fake_resp)
        fake_resp.__exit__ = MagicMock(return_value=False)

        with patch("urllib.request.urlopen", return_value=fake_resp) as mock_open:
            ok = delete_s3_object("https://s3api-eu-ro-1.runpod.io/vol123/outputs/j1/video.mp4")
        assert ok is True
        req = mock_open.call_args[0][0]
        assert req.get_method() == "DELETE"

        with patch("urllib.request.urlopen") as mock_open_other:
            ok_other = delete_s3_object("https://other-host.example.com/file.mp4")
        assert ok_other is False
        mock_open_other.assert_not_called()
    finally:
        SETTINGS.runpod_s3_mode = orig_mode
        SETTINGS.runpod_s3_datacenter = orig_dc
        SETTINGS.runpod_s3_bucket = orig_b
        SETTINGS.runpod_s3_access_id = orig_aid
        SETTINGS.runpod_s3_access_secret = orig_sec


def test_test_s3_connection_head_request():
    fake_resp = MagicMock()
    fake_resp.status = 200
    fake_resp.__enter__ = MagicMock(return_value=fake_resp)
    fake_resp.__exit__ = MagicMock(return_value=False)

    with patch("urllib.request.urlopen", return_value=fake_resp) as mock_open:
        res = probe_s3_connection(
            "https://s3api-eu-ro-1.runpod.io/",
            "vol123",
            "user_1",
            "rps_1",
            "eu-ro-1",
        )
    assert res["ok"] is True
    assert res["status"] == 200
    req = mock_open.call_args[0][0]
    assert req.get_method() == "HEAD"
