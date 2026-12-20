import base64

from forgehub_backend.comfy_cloud_client import ComfyCloudClient


def test_map_comfy_cloud_sse_event_to_progress():
    mapped = ComfyCloudClient.map_sse_event_to_progress(
        "progress",
        {"node": "14", "node_type": "KSampler", "value": 15, "max": 30},
    )
    assert mapped is not None
    assert mapped["stage"] == "sampling"
    assert mapped["node_id"] == "14"
    assert mapped["step"] == 15
    assert mapped["total_steps"] == 30
    assert mapped["progress_pct"] == 50

    assert ComfyCloudClient.map_sse_event_to_progress("unknown", {}) is None


def test_map_comfy_cloud_sse_v2_progress_and_preview():
    v2_prog = ComfyCloudClient.map_sse_event_to_progress(
        "progress",
        {
            "value": 0.5,
            "nodes_done": 2,
            "nodes_total": 8,
            "current_node": "36",
            "step": 4,
            "steps": 8,
        },
    )
    assert v2_prog is not None
    assert v2_prog["stage"] == "sampling"
    assert v2_prog["node_id"] == "36"
    assert v2_prog["step"] == 4
    assert v2_prog["total_steps"] == 8
    assert v2_prog["progress_pct"] == 50
    assert v2_prog["nodes_done"] == 2
    assert v2_prog["nodes_total"] == 8

    png_b64 = base64.b64encode(b"\x89PNG\r\n\x1a\nfake").decode()
    prev = ComfyCloudClient.map_sse_event_to_progress(
        "preview",
        {"node_id": "36", "content_type": "image/png", "data_base64": png_b64},
        preview_seq=3,
    )
    assert prev is not None
    assert prev["_preserve_progress"] is True
    assert prev["node_id"] == "36"
    assert prev["preview"]["seq"] == 3
    assert prev["preview"]["media_type"] == "image"
    assert prev["preview"]["mime_type"] == "image/png"
    assert prev["preview"]["b64"] == png_b64
