"""Regression tests for V1 -> V2 transpiler across all 17 official ComfyUI RunPod workflows."""

import json
from pathlib import Path

import pytest

from forgehub_backend.models import WorkflowMeta
from forgehub_backend.param_roles import (
    ROLE_PRIMARY_PROMPT,
    first_with_role,
    node_addresses,
    runpod_media_only_plan,
)
from forgehub_backend.workflow_catalog import WorkflowCatalog
from forgehub_backend.workflow_inspector import validate_workflow_meta
from forgehub_backend.workflow_v1_transpiler import transpile_v1_to_v2

WORKFLOWS_DIR = Path(__file__).resolve().parents[1] / "workflows"


def _official_comfy_workflows():
    items = []
    for mp in sorted(WORKFLOWS_DIR.glob("*.meta.json")):
        raw_meta = json.loads(mp.read_text(encoding="utf-8"))
        if raw_meta.get("public_endpoint"):
            continue
        wp = mp.with_name(mp.name.replace(".meta.json", ".json"))
        graph = json.loads(wp.read_text(encoding="utf-8"))
        items.append((wp.stem, graph, raw_meta))
    return items


@pytest.mark.parametrize(
    "name,graph,raw_meta",
    _official_comfy_workflows(),
    ids=[item[0] for item in _official_comfy_workflows()],
)
def test_transpile_all_official_comfy_workflows(name, graph, raw_meta):
    v2_meta, report = transpile_v1_to_v2(graph, raw_meta)

    if "Director" in name:
        assert report["requires_phase_b"] is True
        assert report["ready_for_v2_worker"] is False
        return

    assert report["requires_phase_b"] is False
    assert report["ready_for_v2_worker"] is True
    assert report["unmapped"] == []
    assert v2_meta["schema_version"] == 2

    meta_obj = WorkflowMeta(**{**v2_meta, "is_custom": True})
    eligible, _ = runpod_media_only_plan(meta_obj)
    assert eligible is True

    validation = validate_workflow_meta(graph, meta_obj)
    assert validation["has_errors"] is False, validation["issues"]
    assert validation["has_warnings"] is False, validation["issues"]

    primary = first_with_role(
        v2_meta["parameters"],
        ROLE_PRIMARY_PROMPT,
        (v2_meta.get("bypass_groups") or {}).keys(),
    )
    if primary is not None:
        assert node_addresses(primary), f"{name}: primary_prompt must be bound to physical node(s)"


def test_clone_workflow_transpiles_v1_to_v2_pure(tmp_path):
    catalog = WorkflowCatalog(directory=WORKFLOWS_DIR, custom_directory=tmp_path)
    for wf_id in ("mmh3-t2va", "mmh3-i2va"):
        _, saved_meta, report = catalog.clone_workflow_with_report(wf_id)
        assert saved_meta.schema_version == 2
        assert report["ready_for_v2_worker"] is True
        eligible, _ = runpod_media_only_plan(saved_meta)
        assert eligible is True
        primary = first_with_role(saved_meta.parameters, ROLE_PRIMARY_PROMPT, saved_meta.bypass_groups.keys())
        assert primary is not None
        assert node_addresses(primary)
