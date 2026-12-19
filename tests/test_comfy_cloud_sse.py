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
