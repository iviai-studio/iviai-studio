"""Regression tests for LTX 2.5 transpiler fixes (seconds, auto aspect, latent_upscaler)."""

import json
from pathlib import Path

from forgehub_backend.models import WorkflowMeta
from forgehub_backend.workflow_v1_transpiler import transpile_v1_to_v2

WORKFLOWS_DIR = Path(__file__).resolve().parents[1] / "workflows"


def test_ltx25_i2va_t2va_transpiles_seconds_and_latent_upscaler_and_image1():
    graph = json.loads((WORKFLOWS_DIR / "LTX25-I2VA-T2VA.json").read_text(encoding="utf-8"))
    meta_dict = json.loads((WORKFLOWS_DIR / "LTX25-I2VA-T2VA.meta.json").read_text(encoding="utf-8"))
    meta = WorkflowMeta(**meta_dict)

    assert graph["419"]["inputs"].get("image1") == ["426", 0]

    v2_meta, _ = transpile_v1_to_v2(graph, meta_dict)
    params = {p["key"]: p for p in v2_meta["parameters"]}

    sec_patches = params["seconds"].get("option_patches") or {}
    assert sec_patches["20"]["nodes"]["node:398:362:value"] == 20
    assert sec_patches["20"]["nodes"]["node:398:423:duration"] == "20s"

    lu_patches = params["latent_upscaler"].get("option_patches") or {}
    assert lu_patches["spatial"]["nodes"]["node:398:363:value"] is False
    assert lu_patches["temporal"]["nodes"]["node:398:363:value"] is True
