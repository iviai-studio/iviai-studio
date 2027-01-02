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
    assert "latent_upscaler" not in params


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


def test_all_three_ltx25_workflows_use_forge_enhance_segmented_and_aspect_ratio():
    for fname in ("LTX25-Director", "LTX25-I2VA-T2VA", "LTX25-FL2VA"):
        graph = json.loads((WORKFLOWS_DIR / f"{fname}.json").read_text(encoding="utf-8"))
        meta = json.loads((WORKFLOWS_DIR / f"{fname}.meta.json").read_text(encoding="utf-8"))
        assert any(
            isinstance(n, dict) and n.get("class_type") == "ForgeEnhance"
            for n in graph.values()
        ), f"{fname} must use ForgeEnhance"
        assert any(
            isinstance(n, dict) and n.get("class_type") == "PixaromaSaveVideo"
            for n in graph.values()
        ), f"{fname} must use PixaromaSaveVideo"
        assert not any(
            isinstance(n, dict) and n.get("class_type") == "VHS_VideoCombine"
            for n in graph.values()
        ), f"{fname} must not use VHS_VideoCombine"
        params = {p["key"]: p for p in meta["parameters"]}
        assert params["image_size"]["widget"] == "aspect_ratio"
        assert params["image_size"]["section"] == "Generation"
        assert "auto" in params["image_size"]["options"]
        assert params["post_processing"]["widget"] == "segmented"
        assert params["post_processing"]["segmented"] is True
        assert params["post_processing"]["section"] == "Post-processing"
        assert params["fps"]["widget"] == "segmented"
        assert params["fps"]["section"] == "Advanced"
        assert params["fps"]["options"] == ["24", "25"]
        adv_keys = {k for k, v in params.items() if v.get("section") == "Advanced"}
        fmt_key = next(k for k in adv_keys if k.endswith(":format"))
        qual_key = next(k for k in adv_keys if k.endswith(":quality"))
        assert params[fmt_key]["widget"] == "segmented"
        assert params[fmt_key]["options"] == ["mp4", "webm", "gif"]
        assert params[qual_key]["default"] == 75
        assert params[qual_key]["min"] == 0
        assert params[qual_key]["max"] == 100
        assert params[qual_key]["options"] == ["60", "75", "90"]


def test_apply_declarative_v2_params_syncs_vhs_frame_rate_with_rife():
    from forgehub_backend.main import _apply_declarative_v2_params

    graph = json.loads((WORKFLOWS_DIR / "LTX25-I2VA-T2VA.json").read_text(encoding="utf-8"))
    meta = WorkflowMeta(**json.loads((WORKFLOWS_DIR / "LTX25-I2VA-T2VA.meta.json").read_text(encoding="utf-8")))

    for fps_val, pp_opt, expected_fr in [
        ("24", "Upscale + RIFE - upscale_rife", 48),
        ("24", "Passthrough - passthrough", 24),
        ("25", "RIFE 50fps - rife", 50),
        ("25", "Upscale x2 - upscale", 25),
    ]:
        node_params = {"398:361:value": int(fps_val)}
        job_params = {"post_processing": pp_opt}
        _apply_declarative_v2_params(graph, meta, job_params, node_params)
        assert node_params["407:fps"] == expected_fr


def test_director_compiler_syncs_rife_fps_with_selected_fps():
    import asyncio
    from forgehub_backend.director_compiler import compile_director_params

    graph = json.loads((WORKFLOWS_DIR / "LTX25-Director.json").read_text(encoding="utf-8"))
    meta = WorkflowMeta(**json.loads((WORKFLOWS_DIR / "LTX25-Director.meta.json").read_text(encoding="utf-8")))

    node_params = {"728:mode": "Upscale + RIFE"}
    job_params = {"prompt": "test", "fps": "24", "image_size": "auto"}
    asyncio.run(compile_director_params(graph, meta, job_params, node_params, [], {}))
    assert node_params["726:fps"] == 48
    assert node_params["724:custom_width"] == 0
    assert node_params["724:custom_height"] == 0

    node_params_25 = {"728:mode": "RIFE"}
    job_params_25 = {"prompt": "test", "fps": "25", "image_size": "1376x768 (16:9)"}
    asyncio.run(compile_director_params(graph, meta, job_params_25, node_params_25, [], {}))
    assert node_params_25["726:fps"] == 50
    assert node_params_25["724:custom_width"] == 1376
    assert node_params_25["724:custom_height"] == 768
