"""Upstream V1 workflow fetching, structured graph/meta diffing, and V2 customization merge."""

from __future__ import annotations

import json
import os
import re
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

DEFAULT_UPSTREAM_REPO = "huchukato/ForgeHub"
DEFAULT_UPSTREAM_BRANCH = "main"

_REPO_RE = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")
_MODEL_EXTS = (".safetensors", ".gguf", ".ckpt", ".pt", ".pth", ".bin")
_MODEL_WIDGET_HINTS = ("model", "unet", "lora", "vae", "clip", "ckpt", "checkpoint")


def _slugify(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def _validate_repo_branch(repo: str, branch: str) -> tuple[str, str]:
    r = (repo or DEFAULT_UPSTREAM_REPO).strip()
    b = (branch or DEFAULT_UPSTREAM_BRANCH).strip()
    if not _REPO_RE.match(r):
        raise ValueError(f"Invalid GitHub repository '{r}' (expected owner/repo)")
    if not b or ".." in b or any(ch.isspace() for ch in b):
        raise ValueError(f"Invalid branch name '{b}'")
    return r, b


def _validate_workflow_path(path: str) -> str:
    p = (path or "").strip().lstrip("/")
    if not p.startswith("workflows/") or not p.endswith(".json") or p.endswith(".meta.json") or ".." in p:
        raise ValueError(f"Invalid upstream workflow path '{p}'")
    return p


def _github_headers() -> dict[str, str]:
    headers = {"User-Agent": "ForgeHub", "Accept": "application/vnd.github+json"}
    token = os.environ.get("GITHUB_TOKEN", "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def list_upstream_workflows(
    repo: str = DEFAULT_UPSTREAM_REPO,
    branch: str = DEFAULT_UPSTREAM_BRANCH,
) -> list[dict[str, Any]]:
    """List V1 workflows under workflows/ in an upstream GitHub repository."""
    r, b = _validate_repo_branch(repo, branch)
    url = f"https://api.github.com/repos/{r}/git/trees/{urllib.parse.quote(b, safe='')}?recursive=1"
    req = urllib.request.Request(url, headers=_github_headers())
    tree = json.loads(urllib.request.urlopen(req, timeout=15).read())
    blobs = {
        blob["path"]
        for blob in tree.get("tree", [])
        if blob.get("type") == "blob" and isinstance(blob.get("path"), str)
    }
    items: list[dict[str, Any]] = []
    for path in sorted(blobs):
        if not path.startswith("workflows/") or not path.endswith(".json") or path.endswith(".meta.json"):
            continue
        meta_path = str(Path(path).with_suffix(".meta.json")).replace("\\", "/")
        stem = Path(path).stem
        items.append({
            "id": _slugify(stem),
            "name": stem,
            "path": path,
            "meta_path": meta_path if meta_path in blobs else None,
            "has_meta": meta_path in blobs,
        })
    return items


def fetch_upstream_workflow(
    repo: str,
    branch: str,
    path: str,
) -> tuple[dict[str, Any], dict[str, Any] | None]:
    """Download a workflow .json and optional .meta.json from an upstream GitHub repo."""
    r, b = _validate_repo_branch(repo, branch)
    wf_path = _validate_workflow_path(path)
    raw_base = f"https://raw.githubusercontent.com/{r}/{urllib.parse.quote(b, safe='')}/"
    wf_url = raw_base + urllib.parse.quote(wf_path, safe="/")
    wf_data = json.loads(urllib.request.urlopen(urllib.request.Request(wf_url, headers={"User-Agent": "ForgeHub"}), timeout=20).read())
    if not isinstance(wf_data, dict):
        raise ValueError("Upstream workflow file does not contain a JSON object")

    meta_path = str(Path(wf_path).with_suffix(".meta.json")).replace("\\", "/")
    meta_data: dict[str, Any] | None = None
    try:
        meta_url = raw_base + urllib.parse.quote(meta_path, safe="/")
        raw_meta = json.loads(urllib.request.urlopen(urllib.request.Request(meta_url, headers={"User-Agent": "ForgeHub"}), timeout=15).read())
        if isinstance(raw_meta, dict):
            meta_data = raw_meta
    except Exception:
        meta_data = None
    return wf_data, meta_data


def _is_model_like(widget: str, old_val: Any, new_val: Any) -> bool:
    w_low = widget.lower()
    if any(h in w_low for h in _MODEL_WIDGET_HINTS):
        return True
    for v in (old_val, new_val):
        if isinstance(v, str) and v.lower().endswith(_MODEL_EXTS):
            return True
    return False


def _node_title(node: dict[str, Any]) -> str:
    meta = node.get("_meta")
    if isinstance(meta, dict) and meta.get("title"):
        return str(meta["title"])
    return str(node.get("class_type") or "")


def diff_workflows(
    incoming_graph: dict[str, Any],
    incoming_meta: dict[str, Any] | None,
    existing_graph: dict[str, Any] | None,
    existing_meta: dict[str, Any] | None,
) -> dict[str, Any]:
    """Compute structured graph_diff and meta_diff between incoming and existing workflows."""
    inc_nodes = {
        str(k): v for k, v in (incoming_graph or {}).items()
        if isinstance(v, dict) and "class_type" in v
    }
    ext_nodes = {
        str(k): v for k, v in (existing_graph or {}).items()
        if isinstance(v, dict) and "class_type" in v
    }

    added_nodes: list[dict[str, Any]] = []
    removed_nodes: list[dict[str, Any]] = []
    changed_nodes: list[dict[str, Any]] = []
    unchanged_count = 0

    for nid in sorted(set(inc_nodes) | set(ext_nodes), key=lambda x: (len(x), x)):
        in_n = inc_nodes.get(nid)
        ex_n = ext_nodes.get(nid)
        if in_n is not None and ex_n is None:
            added_nodes.append({
                "node_id": nid,
                "class_type": str(in_n.get("class_type") or ""),
                "title": _node_title(in_n),
            })
        elif ex_n is not None and in_n is None:
            removed_nodes.append({
                "node_id": nid,
                "class_type": str(ex_n.get("class_type") or ""),
                "title": _node_title(ex_n),
            })
        elif in_n is not None and ex_n is not None:
            in_ct = str(in_n.get("class_type") or "")
            ex_ct = str(ex_n.get("class_type") or "")
            in_inputs = in_n.get("inputs") if isinstance(in_n.get("inputs"), dict) else {}
            ex_inputs = ex_n.get("inputs") if isinstance(ex_n.get("inputs"), dict) else {}
            changed_inputs: list[dict[str, Any]] = []
            for w in sorted(set(in_inputs) | set(ex_inputs)):
                ov = ex_inputs.get(w)
                nv = in_inputs.get(w)
                if ov != nv:
                    changed_inputs.append({
                        "widget": w,
                        "old": ov,
                        "new": nv,
                        "is_model_like": _is_model_like(w, ov, nv),
                    })
            if in_ct != ex_ct or changed_inputs:
                changed_nodes.append({
                    "node_id": nid,
                    "class_type": in_ct,
                    "old_class_type": ex_ct,
                    "changed_inputs": changed_inputs,
                })
            else:
                unchanged_count += 1

    # Meta diff
    inc_params = {
        str(p.get("key")): p
        for p in ((incoming_meta or {}).get("parameters") or [])
        if isinstance(p, dict) and p.get("key")
    }
    ext_params = {
        str(p.get("key")): p
        for p in ((existing_meta or {}).get("parameters") or [])
        if isinstance(p, dict) and p.get("key")
    }
    added_params = [inc_params[k] for k in inc_params if k not in ext_params]
    removed_params = [ext_params[k] for k in ext_params if k not in inc_params]
    changed_params: list[dict[str, Any]] = []
    for k in inc_params:
        if k not in ext_params:
            continue
        ip = inc_params[k]
        ep = ext_params[k]
        fields: dict[str, dict[str, Any]] = {}
        for f in sorted(set(ip) | set(ep)):
            if ip.get(f) != ep.get(f):
                fields[f] = {"old": ep.get(f), "new": ip.get(f)}
        if fields:
            changed_params.append({"key": k, "fields": fields})

    top_level_changes: dict[str, dict[str, Any]] = {}
    for field in ("name", "description", "category", "bypass_groups", "bypass_group_overrides", "director_config"):
        ov = (existing_meta or {}).get(field)
        nv = (incoming_meta or {}).get(field)
        if ov != nv:
            top_level_changes[field] = {"old": ov, "new": nv}

    return {
        "graph_diff": {
            "added_nodes": added_nodes,
            "removed_nodes": removed_nodes,
            "changed_nodes": changed_nodes,
            "summary": {
                "added": len(added_nodes),
                "removed": len(removed_nodes),
                "changed": len(changed_nodes),
                "unchanged": unchanged_count,
            },
        },
        "meta_diff": {
            "added_params": added_params,
            "removed_params": removed_params,
            "changed_params": changed_params,
            "top_level_changes": top_level_changes,
            "summary": {
                "added": len(added_params),
                "removed": len(removed_params),
                "changed": len(changed_params),
            },
        },
    }


def merge_v2_customizations(new_v2_meta: dict[str, Any], existing_v2_meta: dict[str, Any]) -> dict[str, Any]:
    """Preserve user UI customizations from an existing V2 derivative when re-transpiling from V1."""
    merged = dict(new_v2_meta)
    for field in ("name", "description", "category", "order", "send_comfy_org_key", "remote_media_cleanup"):
        if field in existing_v2_meta and existing_v2_meta[field] is not None:
            merged[field] = existing_v2_meta[field]

    existing_by_key = {
        str(p.get("key")): p
        for p in (existing_v2_meta.get("parameters") or [])
        if isinstance(p, dict) and p.get("key")
    }
    new_params: list[dict[str, Any]] = []
    for p in merged.get("parameters") or []:
        if not isinstance(p, dict):
            continue
        p_copy = dict(p)
        old_p = existing_by_key.get(str(p_copy.get("key") or ""))
        if old_p:
            for ui_field in ("label", "section", "widget", "wildcard_prefix"):
                if old_p.get(ui_field) is not None:
                    p_copy[ui_field] = old_p[ui_field]
        new_params.append(p_copy)
    merged["parameters"] = new_params
    return merged
