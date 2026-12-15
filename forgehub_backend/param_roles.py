"""Semantic roles for workflow ``.meta.json`` parameters (schema v2).

``key``    -> unique form/state identifier (never carries behaviour in v2).
``role``   -> business/runtime behaviour (this module).
``target`` -> physical graph address (``node:<id>:<widget>``, ``prompt``, ``job``).
``widget`` -> visual control only.

Official RunPod workflows stay on schema v1 (no ``role``); for them the role is
inferred from legacy ``key``/``type``/``target`` conventions by ``effective_role``.
Custom workflows (Workflow Studio) are always migrated to v2 by
``migrate_parameters_to_v2`` so the Studio only ever edits v2 metas.
"""

from __future__ import annotations

from typing import Any, Iterable

SCHEMA_VERSION = 2

ROLE_NONE = "none"
ROLE_PRIMARY_PROMPT = "primary_prompt"
ROLE_PROMPT_MODIFIER = "prompt_modifier"
ROLE_RANDOM_SEED = "random_seed"
ROLE_ENHANCER_TOGGLE = "enhancer_toggle"
ROLE_BYPASS_TOGGLE = "bypass_toggle"
ROLE_MEDIA_IMAGE = "media_image"
ROLE_MEDIA_VIDEO = "media_video"
ROLE_MEDIA_AUDIO = "media_audio"
ROLE_RESOLUTION_SPLIT = "resolution_split"

VALID_ROLES: frozenset[str] = frozenset({
    ROLE_NONE,
    ROLE_PRIMARY_PROMPT,
    ROLE_PROMPT_MODIFIER,
    ROLE_RANDOM_SEED,
    ROLE_ENHANCER_TOGGLE,
    ROLE_BYPASS_TOGGLE,
    ROLE_MEDIA_IMAGE,
    ROLE_MEDIA_VIDEO,
    ROLE_MEDIA_AUDIO,
    ROLE_RESOLUTION_SPLIT,
})

BYPASS_TARGET_PREFIX = "bypass_group:"

_MEDIA_TYPE_TO_ROLE = {
    "images": ROLE_MEDIA_IMAGE,
    "video": ROLE_MEDIA_VIDEO,
    "audio": ROLE_MEDIA_AUDIO,
}


def node_address(param: dict[str, Any]) -> str | None:
    """Graph address ``<node_id>:<widget>`` of a param, or None if not node-bound.

    ``node:<id>:<widget>`` targets win. For legacy v1 params with ``target ==
    "node"`` the address is the key itself (``"58:15:noise_seed"``).
    """
    target = str(param.get("target") or "job")
    key = str(param.get("key") or "")
    if target.startswith("node:"):
        return target[5:] or None
    if target == "node" and ":" in key:
        return key
    return None


def node_addresses(param: dict[str, Any]) -> list[str]:
    """Ordered list of ``<node_id>:<widget>`` addresses from ``targets`` or ``target``."""
    raw_targets = param.get("targets")
    if isinstance(raw_targets, list) and raw_targets:
        out: list[str] = []
        seen: set[str] = set()
        for item in raw_targets:
            s = str(item or "").strip()
            addr = s[5:].strip() if s.startswith("node:") else s
            if addr and ":" in addr and addr not in seen:
                seen.add(addr)
                out.append(addr)
        if out:
            return out
    single = node_address(param)
    return [single] if single else []


def is_seed_name(*candidates: str | None) -> bool:
    for candidate in candidates:
        s = str(candidate or "").strip().lower()
        if not s:
            continue
        if s in ("seed", "noise_seed") or s.endswith((":seed", ":noise_seed", ".seed")):
            return True
    return False


def bypass_group_of(param: dict[str, Any]) -> str | None:
    target = str(param.get("target") or "")
    if target.startswith(BYPASS_TARGET_PREFIX):
        return target[len(BYPASS_TARGET_PREFIX):] or None
    key = str(param.get("key") or "")
    if key.startswith("enable_") and len(key) > 7:
        return key[7:]
    return None


def infer_legacy_role(param: dict[str, Any], bypass_groups: Iterable[str] = ()) -> str:
    """Role implied by v1 conventions (key names, type, target)."""
    key = str(param.get("key") or "")
    ptype = str(param.get("type") or "")
    target = str(param.get("target") or "job")

    if key == "prompt":
        return ROLE_PRIMARY_PROMPT
    if target == "prompt":
        return ROLE_PROMPT_MODIFIER
    if key == "enhance":
        return ROLE_ENHANCER_TOGGLE
    if key.startswith("enable_") and key[7:] in set(bypass_groups):
        return ROLE_BYPASS_TOGGLE
    if ptype in _MEDIA_TYPE_TO_ROLE:
        return _MEDIA_TYPE_TO_ROLE[ptype]
    if param.get("splits"):
        return ROLE_RESOLUTION_SPLIT
    if node_address(param) and is_seed_name(key, node_address(param)):
        return ROLE_RANDOM_SEED
    return ROLE_NONE


def effective_role(param: dict[str, Any], bypass_groups: Iterable[str] = ()) -> str:
    """Explicit valid ``role`` wins; otherwise infer from legacy conventions."""
    explicit = str(param.get("role") or "").strip()
    if explicit in VALID_ROLES:
        return explicit
    return infer_legacy_role(param, bypass_groups)


def params_with_role(
    parameters: Iterable[Any], role: str, bypass_groups: Iterable[str] = ()
) -> list[dict[str, Any]]:
    groups = list(bypass_groups)
    return [
        p for p in parameters
        if isinstance(p, dict) and effective_role(p, groups) == role
    ]


def first_with_role(
    parameters: Iterable[Any], role: str, bypass_groups: Iterable[str] = ()
) -> dict[str, Any] | None:
    found = params_with_role(parameters, role, bypass_groups)
    return found[0] if found else None


def has_role(parameters: Iterable[Any], role: str, bypass_groups: Iterable[str] = ()) -> bool:
    return first_with_role(parameters, role, bypass_groups) is not None


def migrate_parameters_to_v2(
    parameters: list[dict[str, Any]], bypass_groups: Iterable[str] = ()
) -> list[dict[str, Any]]:
    """Return a v2 copy of ``parameters`` (idempotent).

    * promotes legacy ``target == "node"`` + colon key to ``node:<key>``;
    * fills in a missing/invalid ``role`` from legacy inference.
    ``key`` is preserved (it stays the unique form id).
    """
    groups = list(bypass_groups)
    migrated: list[dict[str, Any]] = []
    for p in parameters:
        if not isinstance(p, dict):
            migrated.append(p)
            continue
        q = dict(p)
        if str(q.get("target") or "") == "node" and ":" in str(q.get("key") or ""):
            q["target"] = f"node:{q['key']}"
        q["role"] = effective_role(q, groups)
        migrated.append(q)
    return migrated


def migrate_meta_dict_to_v2(raw: dict[str, Any]) -> dict[str, Any]:
    """Return a v2 copy of a raw meta dict (idempotent)."""
    out = dict(raw)
    groups = list((out.get("bypass_groups") or {}).keys())
    out["parameters"] = migrate_parameters_to_v2(list(out.get("parameters") or []), groups)
    out["schema_version"] = SCHEMA_VERSION
    return out


_MEDIA_TARGET_KIND = {
    ROLE_MEDIA_IMAGE: "images",
    ROLE_MEDIA_VIDEO: "video",
    ROLE_MEDIA_AUDIO: "audio",
}
_GRAPH_RESOLVED_ROLES = frozenset({
    ROLE_BYPASS_TOGGLE,  # ForgeHub removes the nodes itself (bypass_nodes)
    ROLE_PROMPT_MODIFIER,  # merged into the primary prompt (checked separately)
    ROLE_MEDIA_IMAGE,
    ROLE_MEDIA_VIDEO,
    ROLE_MEDIA_AUDIO,
})


def collect_media_params(
    parameters: Iterable[Any], bypass_groups: Iterable[str] = ()
) -> list[tuple[dict[str, Any], str, str | None]]:
    """Return ``(param, kind, node_addr)`` for every media param in order.

    ``kind`` is ``"images"``, ``"video"``, or ``"audio"``; ``node_addr`` is
    ``"<node_id>:<widget>"`` when node-bound, or ``None`` for ``target == "job"``.
    """
    groups = list(bypass_groups)
    out: list[tuple[dict[str, Any], str, str | None]] = []
    for p in parameters:
        if not isinstance(p, dict):
            continue
        kind = _MEDIA_TARGET_KIND.get(effective_role(p, groups))
        if kind:
            out.append((p, kind, node_address(p)))
    return out


def collect_media_params_multi(
    parameters: Iterable[Any], bypass_groups: Iterable[str] = ()
) -> list[tuple[dict[str, Any], str, list[str]]]:
    """Return ``(param, kind, node_addrs)`` for every media param in order.

    ``node_addrs`` is an ordered list of ``"<node_id>:<widget>"`` addresses
    (from ``targets`` or ``target``), or ``[]`` for ``target == "job"``.
    """
    groups = list(bypass_groups)
    out: list[tuple[dict[str, Any], str, list[str]]] = []
    for p in parameters:
        if not isinstance(p, dict):
            continue
        kind = _MEDIA_TARGET_KIND.get(effective_role(p, groups))
        if kind:
            out.append((p, kind, node_addresses(p)))
    return out


def _is_node_dest(dest: Any) -> bool:
    d = str(dest or "").strip()
    return d.startswith("node:") or ":" in d


def runpod_media_only_plan(meta: Any) -> tuple[bool, dict[str, list[str]]]:
    """Decide whether a RunPod job can use the worker's ``patch_mode: "media_only"``.

    Eligible only for custom schema-v2 graph workflows whose every parameter is
    resolved by ForgeHub into the graph (node targets, bypass groups, media,
    node-addressed splits). Any parameter still riding a job-level field (e.g. a
    clone of an official MMH3 workflow with ``config``/``seconds``/``enhance``)
    needs the worker's legacy heuristics, so the legacy ``_patch`` is kept.

    Returns ``(eligible, media_targets)``; ``media_targets`` maps
    ``images``/``video``/``audio`` to ``<node_id>:<widget>`` lists in form order.
    """
    if not getattr(meta, "is_custom", False) or int(getattr(meta, "schema_version", 1) or 1) < SCHEMA_VERSION:
        return False, {}
    if getattr(meta, "public_endpoint", False) or getattr(meta, "provider", "runpod") != "runpod":
        return False, {}
    params = list(getattr(meta, "parameters", None) or [])
    groups = list((getattr(meta, "bypass_groups", None) or {}).keys())
    director_cfg = getattr(meta, "director_config", None)
    has_director = isinstance(director_cfg, dict) and bool(director_cfg.get("node_id"))
    director_keys = frozenset({
        "prompt", "segments", "segment_seconds", "seconds", "fps",
        "global_prompt", "style", "subject_description", "reference_mode",
        "enhance", "vl_preset", "image_size", "images",
    })
    media_targets: dict[str, list[str]] = {}
    for _p, kind, addrs in collect_media_params_multi(params, groups):
        if addrs:
            media_targets.setdefault(kind, []).extend(addrs)
    for p in params:
        if not isinstance(p, dict):
            continue
        role = effective_role(p, groups)
        target = str(p.get("target") or "job")
        raw_targets = p.get("targets")
        has_node_targets = isinstance(raw_targets, list) and bool(raw_targets) and all(_is_node_dest(t) for t in raw_targets)
        if target == "ui" or target.startswith(("node:", BYPASS_TARGET_PREFIX)) or has_node_targets or role in _GRAPH_RESOLVED_ROLES:
            continue
        if role == ROLE_RESOLUTION_SPLIT and p.get("splits") and all(_is_node_dest(d) for d in p["splits"]):
            continue
        raw_jsplits = p.get("json_splits")
        if isinstance(raw_jsplits, list) and raw_jsplits and all(
            _is_node_dest(str(d).split("#", 1)[0].split(":max", 1)[0]) for d in raw_jsplits
        ):
            continue
        if isinstance(p.get("option_patches"), dict) and p["option_patches"]:
            continue
        if has_director and str(p.get("key") or "") in director_keys:
            continue
        return False, {}
    primary = first_with_role(params, ROLE_PRIMARY_PROMPT, groups)
    if primary is not None and not node_addresses(primary):
        return False, {}
    return True, media_targets
