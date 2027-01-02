"""Automated V2 workflow curation contract & catalog eligibility gate.

Implements Section 4 & Phase 1 of:
``docs/epics/Descontinuidade Workflow V1.md``
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from forgehub_backend.main import app
from forgehub_backend.models import WorkflowMeta
from forgehub_backend.param_roles import (
    ROLE_BYPASS_TOGGLE,
    ROLE_MEDIA_AUDIO,
    ROLE_MEDIA_IMAGE,
    ROLE_MEDIA_VIDEO,
    ROLE_PROMPT_MODIFIER,
    ROLE_RANDOM_SEED,
    SCHEMA_VERSION,
    effective_role,
    node_addresses,
    runpod_media_only_plan,
)
from forgehub_backend.workflow_catalog import (
    WorkflowCatalog,
    is_v2_catalog_eligible,
    resolve_workflow_doc_path,
)
from forgehub_backend.workflow_inspector import validate_workflow_meta

REPO_ROOT = Path(__file__).resolve().parent.parent
WORKFLOWS_DIR = REPO_ROOT / "workflows"
IVIAI_SERVER_DIR = REPO_ROOT.parent / "iviai-server"
MANIFESTS_DIR = IVIAI_SERVER_DIR / "manifests"
DOCKERFILE_PATH = IVIAI_SERVER_DIR / "Dockerfile"

_MODEL_EXTS = (
    ".safetensors",
    ".sft",
    ".ckpt",
    ".pth",
    ".pt",
    ".bin",
    ".gguf",
    ".onnx",
    ".engine",
    ".trt",
    ".pkl",
)
_NOTE_TYPES = {"Note", "MarkdownNote", "PixaromaNote", "Reroute", "PrimitiveNode"}
_FORBIDDEN_PREVIEW_NODES = {"LTXPreviewOverride", "NGH3Preview"}
_VIDEO_SAVER_CLASSES = {"PixaromaSaveVideo", "VHS_VideoCombine", "SaveVideo"}
_EXPECTED_QWENVL_MODEL = "GGUF: qwen35-9b-heretic-forge-Q6_K.gguf"
_LEGACY_QWENVL_STRINGS = (
    "Qwen3.5-9B-The-Defiant-Fable",
    "Qwen3.8-27B-Heretic-RVN-Q4_K_M",
)

COMFYUI_CORE_CLASS_TYPES: frozenset[str] = frozenset({
    "BasicGuider",
    "BasicScheduler",
    "BlockSparseAttention",
    "CFGGuider",
    "CLIPLoader",
    "CLIPTextEncode",
    "ComfyMathExpression",
    "ConditioningZeroOut",
    "CreateVideo",
    "EmptyLatentImage",
    "EmptyLTXVLatentVideo",
    "EmptyMiniMaxH3LatentAV",
    "GetImageSize",
    "KSampler",
    "KSamplerSelect",
    "LTXVAddGuide",
    "LTXVAudioVAEDecode",
    "LTXVConditioning",
    "LTXVConcatAVLatent",
    "LTXVCropGuides",
    "LTXVDualCFGGuider",
    "LTXVEmptyLatentAudio",
    "LTXVImgToVideoInplace",
    "LTXVLatentUpsampler",
    "LTXVPreprocess",
    "LTXVSeparateAVLatent",
    "LatentUpscaleModelLoader",
    "LoadAudio",
    "LoadImage",
    "LoraLoader",
    "LoraLoaderModelOnly",
    "ManualSigmas",
    "MiniMaxH3AddGuide",
    "MiniMaxH3ReferenceToVideo",
    "MiniMaxH3SigmaShift",
    "ModelAttentionBackend",
    "PreviewImage",
    "PrimitiveBoolean",
    "PrimitiveFloat",
    "PrimitiveInt",
    "PrimitiveString",
    "PrimitiveStringMultiline",
    "RandomNoise",
    "ResizeImageMaskNode",
    "SamplerCustomAdvanced",
    "SamplerEulerAncestral",
    "SaveAudio",
    "SaveImage",
    "SaveVideo",
    "StringConcatenate",
    "UNETLoader",
    "VAEDecode",
    "VAEDecodeAudio",
    "VAEDecodeTiled",
    "VAEEncode",
    "VAELoader",
})

_CUSTOM_NODE_EXACT_TO_PACKAGE: dict[str, str] = {
    "AutoLoadRifeTensorrtModel": "ComfyUI-RIFE-TensorRT-Auto",
    "AutoRifeTensorrt": "ComfyUI-RIFE-TensorRT-Auto",
    "FilmGrainLTXV": "ComfyUI-FilmGrainLTXV",
    "ForgeEnhance": "ComfyUI-ForgePack",
    "LoadUpscalerTensorrtModel": "ComfyUI-Upscaler-TensorRT-Auto",
    "MinimaxH3LatentUpscalerNode2D": "Comfyui_Minimax_h3_latent_Upscaler",
    "ComfyUI-PerfectVideoResolution": "ComfyUI-PerfectVideoResolution",
    "ModelPreviewOverrideKJ": "ComfyUI-KJNodes",
    "UpscalerTensorrt": "ComfyUI-Upscaler-TensorRT-Auto",
}

_CUSTOM_NODE_PREFIX_TO_PACKAGE: tuple[tuple[str, str], ...] = (
    ("VHS_", "ComfyUI-VideoHelperSuite"),
    ("QwenVL_", "ComfyUI-QwenVL-Mod"),
    ("Pixaroma", "ComfyUI-Pixaroma"),
    ("LTXDirector", "ComfyUI-LTX-Director-Enhanced"),
    ("MiniMaxH3Director", "ComfyUI-MiniMaxH3-Director-Enhanced"),
    ("TagForge", "ComfyUI-TagForge"),
    ("easy ", "ComfyUI-Easy-Use"),
)

_DIRECTOR_ALLOWED_JOB_KEYS = frozenset({
    "prompt",
    "segments",
    "segment_seconds",
    "seconds",
    "fps",
    "global_prompt",
    "style",
    "subject_description",
    "reference_mode",
    "enhance",
    "vl_preset",
    "image_size",
    "images",
})

_PRESET_BLOCK_RE = re.compile(r"```forgehub-preset\s*\r?\n(.*?)```", re.DOTALL)


def _discover_official_v2_workflows() -> list[tuple[Path, Path]]:
    pairs: list[tuple[Path, Path]] = []
    for wf_path in sorted(WORKFLOWS_DIR.glob("*.json")):
        if wf_path.name.endswith(".meta.json"):
            continue
        meta_path = wf_path.with_suffix(".meta.json")
        if not meta_path.exists():
            continue
        meta_raw = json.loads(meta_path.read_text(encoding="utf-8"))
        if int(meta_raw.get("schema_version") or 1) == SCHEMA_VERSION:
            pairs.append((wf_path, meta_path))
    return pairs


OFFICIAL_V2_WORKFLOWS = _discover_official_v2_workflows()


def _load_manifest_basenames(manifests_dir: Path = MANIFESTS_DIR) -> set[str]:
    names: set[str] = set()
    for mf in sorted(manifests_dir.glob("*.txt")):
        for line in mf.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            parts = line.split("\t")
            if len(parts) >= 2:
                names.add(parts[1].strip())
    return names


def _parse_dockerfile_custom_nodes(dockerfile_path: Path = DOCKERFILE_PATH) -> set[str]:
    pkgs: set[str] = set()
    dl_re = re.compile(r"\bdl\s+\S+\s+\S+\s+\S+\s+([A-Za-z0-9_.-]+)")
    for line in dockerfile_path.read_text(encoding="utf-8").splitlines():
        m = dl_re.search(line)
        if m:
            pkgs.add(m.group(1))
    return pkgs


def _resolve_custom_node_package(class_type: str) -> str | None:
    if class_type in _CUSTOM_NODE_EXACT_TO_PACKAGE:
        return _CUSTOM_NODE_EXACT_TO_PACKAGE[class_type]
    for prefix, pkg in _CUSTOM_NODE_PREFIX_TO_PACKAGE:
        if class_type.startswith(prefix):
            return pkg
    if class_type.startswith("Auto") and "Upscaler" in class_type:
        return "ComfyUI-Upscaler-TensorRT-Auto"
    return None


def _is_model_str(val: object) -> bool:
    if not isinstance(val, str):
        return False
    s = val.strip()
    if not s or len(s) > 220 or "\n" in s or "<" in s or s.startswith("http"):
        return False
    return s.lower().endswith(_MODEL_EXTS)


def _clean_basename(val: str) -> str:
    s = val.strip()
    if s.startswith("GGUF:"):
        s = s[5:].strip()
    if "::" in s:
        s = s.split("::")[-1].strip()
    return Path(s.replace("\\", "/")).name


def _extract_model_refs(wf: dict[str, Any], meta: dict[str, Any]) -> list[tuple[str, str]]:
    refs: list[tuple[str, str]] = []
    for nid, node in wf.items():
        if not isinstance(node, dict):
            continue
        ct = str(node.get("class_type") or "")
        if ct in _NOTE_TYPES or "Note" in ct:
            continue
        for k, v in (node.get("inputs") or {}).items():
            if _is_model_str(v):
                refs.append((f"{ct}#{nid}.{k}", _clean_basename(v)))
    for p in meta.get("parameters") or []:
        if not isinstance(p, dict):
            continue
        pname = str(p.get("key") or p.get("name") or "?")
        d = p.get("default")
        if _is_model_str(d):
            refs.append((f"meta.default:{pname}", _clean_basename(d)))
        for opt in p.get("options") or []:
            ov = opt.get("value") if isinstance(opt, dict) else opt
            if _is_model_str(ov):
                refs.append((f"meta.option:{pname}", _clean_basename(ov)))
    return refs


# ---------------------------------------------------------------------------
# Reusable Contract Checkers (Section 4)
# ---------------------------------------------------------------------------

def check_schema_and_unmapped(wf: dict[str, Any], meta: WorkflowMeta) -> None:
    assert meta.schema_version == SCHEMA_VERSION, f"{meta.id}: expected schema_version=2, got {meta.schema_version}"
    val = validate_workflow_meta(wf, meta)
    assert val["valid"] is True, f"{meta.id}: validate_workflow_meta failed: {val['issues']}"
    assert val["has_errors"] is False, f"{meta.id}: has_errors: {val['issues']}"
    assert val["has_warnings"] is False, f"{meta.id}: has_warnings: {val['issues']}"

    if meta.provider == "runpod" and not meta.public_endpoint:
        eligible, _ = runpod_media_only_plan(meta)
        assert eligible is True, f"{meta.id}: not eligible for runpod_media_only_plan"

    groups = list((meta.bypass_groups or {}).keys())
    director_cfg = meta.director_config
    has_director = isinstance(director_cfg, dict) and bool(director_cfg.get("node_id"))
    unmapped: list[str] = []
    for p in meta.parameters:
        if not isinstance(p, dict):
            continue
        key = str(p.get("key") or "")
        role = effective_role(p, groups)
        target = str(p.get("target") or "job")
        if role in (ROLE_MEDIA_IMAGE, ROLE_MEDIA_VIDEO, ROLE_MEDIA_AUDIO):
            if not node_addresses(p) and not (has_director and key in _DIRECTOR_ALLOWED_JOB_KEYS):
                unmapped.append(key)
            continue
        if (
            target == "job"
            and not node_addresses(p)
            and not p.get("splits")
            and not p.get("json_splits")
            and not p.get("option_patches")
            and not (has_director and key in _DIRECTOR_ALLOWED_JOB_KEYS)
            and role not in (ROLE_BYPASS_TOGGLE, ROLE_PROMPT_MODIFIER)
        ):
            unmapped.append(key)
    assert unmapped == [], f"{meta.id}: unmapped parameters found: {unmapped}"


def _assert_node_addr_exists(wf: dict[str, Any], addr: str, context: str) -> None:
    raw = addr[5:] if addr.startswith("node:") else addr
    assert ":" in raw, f"{context}: malformed node address '{addr}'"
    nid, widget = raw.rsplit(":", 1)
    assert nid in wf and isinstance(wf[nid], dict), f"{context}: node '{nid}' not found in graph"
    inputs = wf[nid].get("inputs") or {}
    assert widget in inputs, f"{context}: widget '{widget}' not found in node '{nid}' inputs ({list(inputs.keys())})"


def check_targets_and_option_patches(wf: dict[str, Any], meta: WorkflowMeta) -> None:
    bypass_groups = meta.bypass_groups or {}
    for p in meta.parameters:
        if not isinstance(p, dict):
            continue
        key = str(p.get("key") or "?")
        target = str(p.get("target") or "job")
        if target.startswith("node:"):
            _assert_node_addr_exists(wf, target, f"{meta.id}:{key}.target")
        for t in p.get("targets") or []:
            _assert_node_addr_exists(wf, str(t), f"{meta.id}:{key}.targets")
        for s in p.get("splits") or []:
            _assert_node_addr_exists(wf, str(s), f"{meta.id}:{key}.splits")
        for js in p.get("json_splits") or []:
            base = str(js).split("#", 1)[0].split(":max", 1)[0]
            _assert_node_addr_exists(wf, base, f"{meta.id}:{key}.json_splits")

        option_patches = p.get("option_patches")
        if isinstance(option_patches, dict) and option_patches:
            options = [str(o) for o in (p.get("options") or [])]
            stripped_options = {re.sub(r"^\[[^\]]*\]\s*-\s*", "", o).strip() for o in options}
            valid_option_keys = set(options) | stripped_options
            for opt_key, patch in option_patches.items():
                assert opt_key in valid_option_keys, (
                    f"{meta.id}:{key}.option_patches key '{opt_key}' does not match any entry in options {options}"
                )
                if isinstance(patch, dict):
                    for n_addr in (patch.get("nodes") or {}).keys():
                        _assert_node_addr_exists(wf, str(n_addr), f"{meta.id}:{key}.option_patches['{opt_key}'].nodes")
                    for g_name in (patch.get("bypass_groups") or {}).keys():
                        assert g_name in bypass_groups, (
                            f"{meta.id}:{key}.option_patches['{opt_key}'] references unknown bypass_group '{g_name}'"
                        )

    for g_name, overrides in (meta.bypass_group_overrides or {}).items():
        assert g_name in bypass_groups, f"{meta.id}: bypass_group_overrides references unknown group '{g_name}'"
        if isinstance(overrides, dict):
            for n_addr in overrides.keys():
                _assert_node_addr_exists(wf, str(n_addr), f"{meta.id}:bypass_group_overrides['{g_name}']")

    if isinstance(meta.director_config, dict) and meta.director_config.get("node_id"):
        dnid = str(meta.director_config["node_id"])
        assert dnid in wf, f"{meta.id}: director_config.node_id '{dnid}' not in graph"

    if meta.live_preview and meta.live_preview.target_node_id:
        lnid = str(meta.live_preview.target_node_id)
        assert lnid in wf, f"{meta.id}: live_preview.target_node_id '{lnid}' not in graph"


def check_models_in_manifests(wf: dict[str, Any], meta: WorkflowMeta, manifest_names: set[str]) -> None:
    refs = _extract_model_refs(wf, meta.model_dump())
    missing = [f"{loc}: '{bname}'" for loc, bname in refs if bname not in manifest_names]
    assert not missing, f"{meta.id}: models missing from iviai-server manifests: {missing}"


def check_custom_nodes_in_dockerfile(wf: dict[str, Any], meta: WorkflowMeta, installed_pkgs: set[str]) -> None:
    uncovered: list[str] = []
    for nid, node in wf.items():
        if not isinstance(node, dict) or "class_type" not in node:
            continue
        ct = str(node["class_type"])
        if ct in COMFYUI_CORE_CLASS_TYPES or ct in _NOTE_TYPES:
            continue
        pkg = _resolve_custom_node_package(ct)
        if pkg is None:
            uncovered.append(f"node {nid} ({ct}): no package mapping")
        elif pkg not in installed_pkgs:
            uncovered.append(f"node {nid} ({ct}): package '{pkg}' not in iviai-server/Dockerfile")
    assert not uncovered, f"{meta.id}: uncovered custom node class_types:\n" + "\n".join(uncovered)


def check_no_redundant_preview_nodes(wf: dict[str, Any], meta: WorkflowMeta) -> None:
    found = [
        f"{nid}:{node.get('class_type')}"
        for nid, node in wf.items()
        if isinstance(node, dict) and node.get("class_type") in _FORBIDDEN_PREVIEW_NODES
    ]
    assert not found, f"{meta.id}: redundant preview override node(s) present: {found}"


def check_single_video_saver_and_fps(wf: dict[str, Any], meta: WorkflowMeta) -> None:
    savers = [
        (str(nid), node)
        for nid, node in wf.items()
        if isinstance(node, dict) and node.get("class_type") in _VIDEO_SAVER_CLASSES
    ]
    if "video" not in (meta.outputs or []) and not savers:
        return
    assert len(savers) == 1, f"{meta.id}: expected exactly 1 video saver node, found {len(savers)}: {[s[0] for s in savers]}"

    saver_id, saver_node = savers[0]
    saver_inputs = saver_node.get("inputs") or {}
    fps_widget = "frame_rate" if "frame_rate" in saver_inputs else ("fps" if "fps" in saver_inputs else None)
    if fps_widget is None:
        return
    fps_val = saver_inputs[fps_widget]
    if isinstance(fps_val, list):
        return  # dynamically wired

    # Check if a RIFE interpolation node is inside a bypass_group
    rife_groups = [
        g_name
        for g_name, nids in (meta.bypass_groups or {}).items()
        if any(
            isinstance(wf.get(str(nid)), dict)
            and "rife" in str(wf[str(nid)].get("class_type") or "").lower()
            for nid in (nids or [])
        )
    ]
    if not rife_groups:
        return

    expected_addr = f"node:{saver_id}:{fps_widget}"
    overrides = meta.bypass_group_overrides or {}
    has_override = any(
        expected_addr in (overrides.get(g) or {})
        for g in rife_groups
    )
    assert has_override, (
        f"{meta.id}: RIFE bypass group(s) {rife_groups} must define bypass_group_overrides['{expected_addr}'] "
        "to keep video saver FPS synced when interpolation is disabled"
    )


def check_qwenvl_vram_contract(wf: dict[str, Any], meta: WorkflowMeta) -> None:
    raw = json.dumps(wf)
    for legacy in _LEGACY_QWENVL_STRINGS:
        assert legacy not in raw, f"{meta.id}: legacy QwenVL string '{legacy}' found"

    for nid, node in wf.items():
        if not isinstance(node, dict):
            continue
        ct = str(node.get("class_type") or "")
        inp = node.get("inputs") or {}
        if "QwenVL_Unified" in ct:
            assert inp.get("model_name") == _EXPECTED_QWENVL_MODEL, (
                f"{meta.id} node {nid} ({ct}) has model_name={inp.get('model_name')!r}"
            )
            assert inp.get("keep_model_loaded") is False, (
                f"{meta.id} node {nid} ({ct}) must set keep_model_loaded=False"
            )
        elif ct == "LTXDirector":
            assert "qwen35-9b-heretic-forge-Q6_K.gguf" in str(inp.get("enhancer_model") or ""), (
                f"{meta.id} node {nid} (LTXDirector) has unexpected enhancer_model={inp.get('enhancer_model')!r}"
            )


def check_auto_aspect_wiring(wf: dict[str, Any], meta: WorkflowMeta) -> None:
    pvr_nodes = [
        (str(nid), node)
        for nid, node in wf.items()
        if isinstance(node, dict) and node.get("class_type") == "ComfyUI-PerfectVideoResolution"
    ]
    if not pvr_nodes:
        return
    has_image_loader = any(
        isinstance(n, dict) and n.get("class_type") == "LoadImage"
        for n in wf.values()
    )
    if not has_image_loader:
        return
    for nid, node in pvr_nodes:
        img1 = (node.get("inputs") or {}).get("image1")
        assert isinstance(img1, list) and len(img1) == 2 and str(img1[0]) in wf, (
            f"{meta.id}: ComfyUI-PerfectVideoResolution node {nid} must wire 'image1' to a valid loader node"
        )


def check_markdown_presets(doc_text: str, meta: WorkflowMeta, doc_name: str = "doc.md") -> None:
    params_by_key = {
        str(p.get("key")): p
        for p in meta.parameters
        if isinstance(p, dict) and p.get("key")
    }
    groups = list((meta.bypass_groups or {}).keys())
    blocks = _PRESET_BLOCK_RE.findall(doc_text)
    for idx, raw_block in enumerate(blocks):
        try:
            parsed = json.loads(raw_block)
        except json.JSONDecodeError as exc:
            raise AssertionError(f"{doc_name} preset #{idx + 1}: invalid JSON: {exc}") from exc
        assert isinstance(parsed, dict) and isinstance(parsed.get("params"), dict) and parsed["params"], (
            f"{doc_name} preset #{idx + 1}: must be a JSON object with non-empty 'params' dict"
        )
        for k, v in parsed["params"].items():
            assert k in params_by_key, f"{doc_name} preset #{idx + 1}: unknown parameter key '{k}'"
            p = params_by_key[k]
            ptype = str(p.get("type") or "text")
            if ptype == "select":
                opts = [str(o) for o in (p.get("options") or [])]
                assert str(v) in opts, f"{doc_name} preset #{idx + 1}: '{k}'={v!r} not in options {opts}"
            elif ptype == "bool":
                assert isinstance(v, bool), f"{doc_name} preset #{idx + 1}: '{k}' expected bool, got {type(v).__name__}"
            elif ptype in ("int", "float"):
                assert isinstance(v, (int, float)) and not isinstance(v, bool), (
                    f"{doc_name} preset #{idx + 1}: '{k}' expected number, got {type(v).__name__}"
                )
                is_random_seed = effective_role(p, groups) == ROLE_RANDOM_SEED and v == -1
                if not is_random_seed:
                    if p.get("min") is not None:
                        assert v >= p["min"], f"{doc_name} preset #{idx + 1}: '{k}'={v} < min {p['min']}"
                    if p.get("max") is not None:
                        assert v <= p["max"], f"{doc_name} preset #{idx + 1}: '{k}'={v} > max {p['max']}"


# ---------------------------------------------------------------------------
# Parametrized Official V2 Workflow Contract Gate
# ---------------------------------------------------------------------------

def test_official_v2_workflows_discovered():
    assert len(OFFICIAL_V2_WORKFLOWS) >= 5, "Expected at least 5 official V2 workflows in workflows/"


@pytest.mark.parametrize("wf_path,meta_path", OFFICIAL_V2_WORKFLOWS, ids=lambda p: p.stem if isinstance(p, Path) else str(p))
def test_v2_workflow_schema_targets_and_runtime_safety(wf_path: Path, meta_path: Path):
    wf = json.loads(wf_path.read_text(encoding="utf-8"))
    meta = WorkflowMeta(**json.loads(meta_path.read_text(encoding="utf-8")))

    check_schema_and_unmapped(wf, meta)
    check_targets_and_option_patches(wf, meta)
    check_no_redundant_preview_nodes(wf, meta)
    check_single_video_saver_and_fps(wf, meta)
    check_qwenvl_vram_contract(wf, meta)
    check_auto_aspect_wiring(wf, meta)
    for p in meta.parameters:
        if not isinstance(p, dict):
            continue
        if p.get("key") == "image_size" or p.get("role") == "resolution_split":
            assert p.get("widget") == "aspect_ratio", (
                f"{meta.id}: param '{p.get('key')}' must declare widget='aspect_ratio'"
            )
        if p.get("key") == "post_processing" or p.get("segmented") is True:
            assert p.get("widget") == "segmented", (
                f"{meta.id}: param '{p.get('key')}' must declare widget='segmented'"
            )


@pytest.mark.parametrize("wf_path,meta_path", OFFICIAL_V2_WORKFLOWS, ids=lambda p: p.stem if isinstance(p, Path) else str(p))
def test_v2_workflow_models_in_manifests(wf_path: Path, meta_path: Path):
    if not MANIFESTS_DIR.is_dir():
        pytest.skip(f"Sibling iviai-server manifests dir not found: {MANIFESTS_DIR}")
    wf = json.loads(wf_path.read_text(encoding="utf-8"))
    meta = WorkflowMeta(**json.loads(meta_path.read_text(encoding="utf-8")))
    if meta.provider == "comfy_cloud":
        pytest.skip("comfy_cloud workflows do not use local RunPod manifests")
    manifest_names = _load_manifest_basenames(MANIFESTS_DIR)
    check_models_in_manifests(wf, meta, manifest_names)


@pytest.mark.parametrize("wf_path,meta_path", OFFICIAL_V2_WORKFLOWS, ids=lambda p: p.stem if isinstance(p, Path) else str(p))
def test_v2_workflow_custom_nodes_in_dockerfile(wf_path: Path, meta_path: Path):
    if not DOCKERFILE_PATH.is_file():
        pytest.skip(f"Sibling iviai-server Dockerfile not found: {DOCKERFILE_PATH}")
    wf = json.loads(wf_path.read_text(encoding="utf-8"))
    meta = WorkflowMeta(**json.loads(meta_path.read_text(encoding="utf-8")))
    if meta.provider == "comfy_cloud" or meta.public_endpoint:
        pytest.skip("Non-RunPod-graph workflow")
    installed_pkgs = _parse_dockerfile_custom_nodes(DOCKERFILE_PATH)
    check_custom_nodes_in_dockerfile(wf, meta, installed_pkgs)


@pytest.mark.parametrize("wf_path,meta_path", OFFICIAL_V2_WORKFLOWS, ids=lambda p: p.stem if isinstance(p, Path) else str(p))
def test_v2_workflow_markdown_presets_valid(wf_path: Path, meta_path: Path):
    meta = WorkflowMeta(**json.loads(meta_path.read_text(encoding="utf-8")))
    checked_any = False
    for lang in (None, "pt"):
        doc_path = resolve_workflow_doc_path(wf_path, meta, lang=lang)
        if doc_path is not None:
            checked_any = True
            check_markdown_presets(doc_path.read_text(encoding="utf-8"), meta, doc_name=doc_path.name)
    if not checked_any:
        pytest.skip(f"No .md doc for {wf_path.name}")


# ---------------------------------------------------------------------------
# Catalog Eligibility Tests
# ---------------------------------------------------------------------------

def test_is_v2_catalog_eligible():
    assert is_v2_catalog_eligible(WorkflowMeta(id="v2", name="V2", schema_version=2)) is True
    assert is_v2_catalog_eligible(WorkflowMeta(id="pe", name="PE", schema_version=1, public_endpoint=True)) is True
    assert is_v2_catalog_eligible(WorkflowMeta(id="v1", name="V1", schema_version=1, public_endpoint=False)) is False
    assert is_v2_catalog_eligible({"schema_version": 2}) is True
    assert is_v2_catalog_eligible({"schema_version": 1, "public_endpoint": True}) is True
    assert is_v2_catalog_eligible({"schema_version": 1, "public_endpoint": False}) is False


def test_catalog_v2_only_filter_on_fixture_and_official_dir(tmp_path: Path):
    (tmp_path / "v1.json").write_text(json.dumps({"1": {"class_type": "KSampler", "inputs": {}}}), encoding="utf-8")
    (tmp_path / "v1.meta.json").write_text(json.dumps({"id": "v1", "name": "V1", "schema_version": 1}), encoding="utf-8")

    (tmp_path / "v2.json").write_text(json.dumps({"1": {"class_type": "KSampler", "inputs": {}}}), encoding="utf-8")
    (tmp_path / "v2.meta.json").write_text(json.dumps({"id": "v2", "name": "V2", "schema_version": 2}), encoding="utf-8")

    (tmp_path / "pe.json").write_text(json.dumps({}), encoding="utf-8")
    (tmp_path / "pe.meta.json").write_text(
        json.dumps({"id": "pe", "name": "PE", "schema_version": 1, "public_endpoint": True}),
        encoding="utf-8",
    )

    catalog = WorkflowCatalog(tmp_path)
    assert [m.id for m in catalog.list_workflows(v2_only=False)] == ["pe", "v1", "v2"]
    assert [m.id for m in catalog.list_workflows(v2_only=True)] == ["pe", "v2"]

    official_catalog = WorkflowCatalog(WORKFLOWS_DIR)
    v2_official = official_catalog.list_workflows(v2_only=True)
    assert len(v2_official) >= 12  # 2 V2 + 10 public_endpoint
    assert all(is_v2_catalog_eligible(m) for m in v2_official)

    app.state.catalog = official_catalog
    client = TestClient(app)
    res = client.get("/workflows?v2_only=true")
    assert res.status_code == 200
    body = res.json()
    assert all(is_v2_catalog_eligible(item) for item in body["workflows"])


# ---------------------------------------------------------------------------
# Negative Unit Tests (Synthetic Violations)
# ---------------------------------------------------------------------------

def _minimal_v2_pair() -> tuple[dict[str, Any], WorkflowMeta]:
    wf = {
        "1": {"class_type": "CLIPTextEncode", "inputs": {"text": "hi"}},
        "2": {"class_type": "SaveImage", "inputs": {"images": ["1", 0], "filename_prefix": "out"}},
    }
    meta = WorkflowMeta(
        id="synth-v2",
        name="Synth V2",
        schema_version=2,
        outputs=["image"],
        parameters=[
            {"key": "prompt", "type": "text", "role": "primary_prompt", "target": "node:1:text", "default": "hi"},
        ],
    )
    return wf, meta


def test_negative_unmapped_param_rejected():
    wf, meta = _minimal_v2_pair()
    meta.parameters.append({"key": "mystery_knob", "type": "int", "role": "none", "target": "job", "default": 5})
    with pytest.raises(AssertionError, match="runpod_media_only_plan|unmapped"):
        check_schema_and_unmapped(wf, meta)


def test_negative_bad_node_target_rejected():
    wf, meta = _minimal_v2_pair()
    meta.parameters[0]["target"] = "node:1:nonexistent_widget"
    with pytest.raises(AssertionError, match="nonexistent_widget"):
        check_targets_and_option_patches(wf, meta)


def test_negative_mismatched_option_patches_rejected():
    wf, meta = _minimal_v2_pair()
    meta.parameters.append({
        "key": "preset",
        "type": "select",
        "role": "none",
        "target": "job",
        "options": ["Fast", "Quality"],
        "default": "Fast",
        "option_patches": {"Turbo": {"nodes": {"node:1:text": "turbo"}}},
    })
    with pytest.raises(AssertionError, match="does not match any entry in options"):
        check_targets_and_option_patches(wf, meta)


def test_negative_forbidden_preview_node_rejected():
    wf, meta = _minimal_v2_pair()
    wf["99"] = {"class_type": "LTXPreviewOverride", "inputs": {}}
    with pytest.raises(AssertionError, match="redundant preview override"):
        check_no_redundant_preview_nodes(wf, meta)


def test_negative_duplicate_video_savers_rejected():
    wf = {
        "1": {"class_type": "VHS_VideoCombine", "inputs": {"frame_rate": 24}},
        "2": {"class_type": "PixaromaSaveVideo", "inputs": {"fps": 24}},
    }
    meta = WorkflowMeta(id="dup-saver", name="Dup", schema_version=2, outputs=["video"])
    with pytest.raises(AssertionError, match="expected exactly 1 video saver"):
        check_single_video_saver_and_fps(wf, meta)


def test_negative_missing_rife_fps_override_rejected():
    wf = {
        "1": {"class_type": "AutoRifeTensorrt", "inputs": {}},
        "2": {"class_type": "VHS_VideoCombine", "inputs": {"frame_rate": 48}},
    }
    meta = WorkflowMeta(
        id="rife-no-override",
        name="Rife",
        schema_version=2,
        outputs=["video"],
        bypass_groups={"rife": ["1"]},
    )
    with pytest.raises(AssertionError, match="bypass_group_overrides"):
        check_single_video_saver_and_fps(wf, meta)


def test_negative_qwenvl_keep_model_loaded_rejected():
    wf, meta = _minimal_v2_pair()
    wf["10"] = {
        "class_type": "QwenVL_Unified",
        "inputs": {"model_name": _EXPECTED_QWENVL_MODEL, "keep_model_loaded": True},
    }
    with pytest.raises(AssertionError, match="keep_model_loaded=False"):
        check_qwenvl_vram_contract(wf, meta)


def test_negative_auto_aspect_unwired_image1_rejected():
    wf, meta = _minimal_v2_pair()
    wf["20"] = {"class_type": "LoadImage", "inputs": {"image": "a.png"}}
    wf["21"] = {"class_type": "ComfyUI-PerfectVideoResolution", "inputs": {"use_image_aspect": True}}
    with pytest.raises(AssertionError, match="must wire 'image1'"):
        check_auto_aspect_wiring(wf, meta)
    for p in meta.parameters:
        if not isinstance(p, dict):
            continue
        if p.get("key") == "image_size" or p.get("role") == "resolution_split":
            assert p.get("widget") == "aspect_ratio", (
                f"{meta.id}: param '{p.get('key')}' must declare widget='aspect_ratio'"
            )
        if p.get("key") == "post_processing" or p.get("segmented") is True:
            assert p.get("widget") == "segmented", (
                f"{meta.id}: param '{p.get('key')}' must declare widget='segmented'"
            )


def test_negative_invalid_markdown_preset_rejected():
    _, meta = _minimal_v2_pair()
    meta.parameters.append({
        "key": "mode",
        "type": "select",
        "role": "none",
        "target": "job",
        "options": ["a", "b"],
        "default": "a",
    })
    bad_md = '```forgehub-preset\n{"label": "Bad", "params": {"mode": "c"}}\n```'
    with pytest.raises(AssertionError, match="not in options"):
        check_markdown_presets(bad_md, meta)


def test_negative_uncovered_custom_node_rejected():
    wf, meta = _minimal_v2_pair()
    wf["50"] = {"class_type": "UnknownThirdPartyNode", "inputs": {}}
    with pytest.raises(AssertionError, match="uncovered custom node"):
        check_custom_nodes_in_dockerfile(wf, meta, {"ComfyUI-VideoHelperSuite"})
