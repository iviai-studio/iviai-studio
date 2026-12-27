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


def test_ltx25_director_preflight_does_not_false_positive_mmh3(monkeypatch):
    import asyncio
    import forgehub_backend.main as main_mod

    import forgehub_backend.runpod_client as rc_mod
    from forgehub_backend.workflow_catalog import WorkflowCatalog

    cat = WorkflowCatalog(WORKFLOWS_DIR, WORKFLOWS_DIR / "_unused")
    monkeypatch.setattr(main_mod, "_get_catalog", lambda: cat)
    monkeypatch.setattr(main_mod, "get_runpod_api_key", lambda: "test-key")

    async def fake_list_endpoints(include_stopped=True):
        return ([{"id": "ep1", "networkVolumeId": "vol1", "networkVolumeName": "test-vol"}], [])

    monkeypatch.setattr(rc_mod, "list_endpoints_with_warnings", fake_list_endpoints)
    monkeypatch.setattr(
        main_mod,
        "_load_manifest_model_to_profiles",
        lambda: {
            "relayvsr_x2_lightx2v_int8_convrot.safetensors": {"ltx25", "mmh3"},
            "relayvsr_flash_vae_x2_fp32.safetensors": {"ltx25", "mmh3"},
            "ltx-2.5-22b-distilled-transformer-comfy-int8-convrot.safetensors": {"ltx25"},
            "rife_v4.26.safetensors": {"ltx25"},
        },
    )
    monkeypatch.setattr(rc_mod, "get_volume_profiles", lambda vid: ["core", "krea2", "ltx25", "pimpmypony", "qwen21"])

    res = asyncio.run(main_mod.workflow_preflight("ltx25-director", endpoint_id="ep1"))
    assert res["missing_profiles"] == []
    assert res["missing_models"] == []

    monkeypatch.setattr(rc_mod, "get_volume_profiles", lambda vid: ["core", "krea2", "pimpmypony", "qwen21"])
    res_missing = asyncio.run(main_mod.workflow_preflight("ltx25-director", endpoint_id="ep1"))
    assert "ltx25" in res_missing["missing_profiles"]
    assert len(res_missing["missing_models"]) > 0


def test_ltx25_director_transpiles_ready_for_v2_with_no_unmapped_params():
    graph = json.loads((WORKFLOWS_DIR / "LTX25-Director.json").read_text(encoding="utf-8"))
    meta_dict = json.loads((WORKFLOWS_DIR / "LTX25-Director.meta.json").read_text(encoding="utf-8"))

    assert "736" not in graph
    assert "727" not in graph
    assert "726" in graph
    v2_meta, report = transpile_v1_to_v2(graph, meta_dict)
    assert report["ready_for_v2_worker"] is True
    assert report["unmapped"] == []

    params = {p["key"]: p for p in v2_meta["parameters"]}
    assert "live_preview" not in params

    pp_patches = params["post_processing"]["option_patches"]
    assert pp_patches["Upscale + RIFE - upscale_rife"]["nodes"]["node:728:mode"] == "Upscale + RIFE"
    assert pp_patches["Upscale + RIFE - upscale_rife"]["nodes"]["node:726:fps"] == 50
    assert pp_patches["Passthrough - passthrough"]["nodes"]["node:728:mode"] == "Passthrough"
    assert "node:726:fps" not in pp_patches["Passthrough - passthrough"]["nodes"]
