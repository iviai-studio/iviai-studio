"""Verify that all RunPod workflows in ForgeHub/workflows/ align with runpod-forgehub manifests."""

import json
from pathlib import Path

import pytest

_REPO_ROOT = Path(__file__).resolve().parent.parent
_WORKFLOWS_DIR = _REPO_ROOT / "workflows"
_MANIFESTS_DIR = (
    _REPO_ROOT.parent / "iviai-server" / "manifests"
    if (_REPO_ROOT.parent / "iviai-server" / "manifests").is_dir()
    else _REPO_ROOT.parent / "runpod-forgehub" / "manifests"
)

_MODEL_EXTS = (
    ".safetensors", ".sft", ".ckpt", ".pth", ".pt", ".bin",
    ".gguf", ".onnx", ".engine", ".trt", ".pkl",
)
_NOTE_TYPES = {"Note", "MarkdownNote", "PixaromaNote", "Reroute", "PrimitiveNode"}


def _load_manifest_basenames() -> set[str]:
    names: set[str] = set()
    for mf in sorted(_MANIFESTS_DIR.glob("*.txt")):
        for line in mf.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            parts = line.split("\t")
            if len(parts) >= 2:
                names.add(parts[1].strip())
    return names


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


def _extract_model_refs(wf_path: Path) -> tuple[str, list[tuple[str, str]]]:
    data = json.loads(wf_path.read_text(encoding="utf-8"))
    meta_path = wf_path.with_suffix(".meta.json")
    meta = json.loads(meta_path.read_text(encoding="utf-8")) if meta_path.exists() else {}
    provider = meta.get("provider") or "runpod"

    refs: list[tuple[str, str]] = []
    if isinstance(data, dict) and "nodes" not in data:
        for nid, node in data.items():
            if not isinstance(node, dict):
                continue
            ct = str(node.get("class_type") or "")
            if ct in _NOTE_TYPES or "Note" in ct:
                continue
            for k, v in (node.get("inputs") or {}).items():
                if _is_model_str(v):
                    refs.append((f"{ct}#{nid}.{k}", _clean_basename(v)))
    elif isinstance(data, dict) and "nodes" in data:
        def _walk(nodes, prefix=""):
            for n in nodes or []:
                if not isinstance(n, dict):
                    continue
                ct = str(n.get("type") or "")
                if ct in _NOTE_TYPES or "Note" in ct:
                    continue
                nid = f"{prefix}{n.get('id')}"
                wv = n.get("widgets_values")
                if isinstance(wv, list):
                    for i, v in enumerate(wv):
                        if _is_model_str(v):
                            refs.append((f"{ct}#{nid}[{i}]", _clean_basename(v)))
                elif isinstance(wv, dict):
                    for k, v in wv.items():
                        if _is_model_str(v):
                            refs.append((f"{ct}#{nid}.{k}", _clean_basename(v)))

        _walk(data.get("nodes"))
        for sg in (data.get("definitions") or {}).get("subgraphs") or []:
            _walk(sg.get("nodes"), prefix=f"sg({sg.get('name', '?')})/")

    for p in meta.get("parameters") or []:
        if not isinstance(p, dict):
            continue
        pname = str(p.get("name") or p.get("id") or "?")
        d = p.get("default")
        if _is_model_str(d):
            refs.append((f"meta.default:{pname}", _clean_basename(d)))
        for opt in p.get("options") or []:
            ov = opt.get("value") if isinstance(opt, dict) else opt
            if _is_model_str(ov):
                refs.append((f"meta.option:{pname}", _clean_basename(ov)))

    return provider, refs


def test_runpod_workflows_align_with_manifests():
    if not _MANIFESTS_DIR.is_dir():
        pytest.skip(f"Sibling manifests dir not found: {_MANIFESTS_DIR}")

    manifest_names = _load_manifest_basenames()
    assert manifest_names, "No model entries loaded from manifests"

    mismatches: list[str] = []
    for wf_path in sorted(_WORKFLOWS_DIR.glob("*.json")):
        if wf_path.name.endswith(".meta.json"):
            continue
        provider, refs = _extract_model_refs(wf_path)
        if provider == "comfy_cloud":
            continue
        for loc, bname in refs:
            if bname not in manifest_names:
                mismatches.append(f"{wf_path.name} -> {loc}: '{bname}'")

    assert not mismatches, "Workflows reference models missing from manifests:\n" + "\n".join(mismatches)
