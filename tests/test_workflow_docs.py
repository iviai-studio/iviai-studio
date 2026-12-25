"""Tests for workflow Markdown documentation discovery and API endpoint."""

from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient

from forgehub_backend.main import app
from forgehub_backend.models import WorkflowMeta
from forgehub_backend.workflow_catalog import WorkflowCatalog, resolve_workflow_doc_path


def test_mmh3_twopass_v2_has_sidecar_doc_and_endpoint():
    catalog = WorkflowCatalog(Path(__file__).resolve().parent.parent / "workflows")
    found = catalog.get_workflow("mmh3-twopass-v2")
    assert found is not None
    _, meta = found
    assert meta.has_doc is True

    app.state.catalog = catalog
    client = TestClient(app)
    res = client.get("/workflows/mmh3-twopass-v2/doc")
    assert res.status_code == 200
    body = res.json()
    assert body["workflow_id"] == "mmh3-twopass-v2"
    assert body["filename"] == "MiniMaxH3-TwoPass-V2.md"
    assert "forgehub-preset" in body["content"]

    missing = client.get("/workflows/nonexistent-workflow-id/doc")
    assert missing.status_code == 404


def test_resolve_workflow_doc_path_lang_fallback_and_traversal_guard(tmp_path: Path):
    wf_dir = tmp_path / "workflows"
    wf_dir.mkdir()
    wf_path = wf_dir / "Demo.json"
    wf_path.write_text("{}", encoding="utf-8")
    (wf_dir / "Demo.md").write_text("# Default", encoding="utf-8")
    (wf_dir / "Demo.pt-br.md").write_text("# PT-BR", encoding="utf-8")

    # Traversal outside allowed roots must be rejected
    secret = tmp_path / "secret.md"
    secret.write_text("secret", encoding="utf-8")
    meta_bad = WorkflowMeta(id="demo", name="Demo", doc_file="../secret.md")
    assert resolve_workflow_doc_path(wf_path, meta_bad) == (wf_dir / "Demo.md").resolve()

    # Language fallback: pt -> Demo.pt-br.md, en -> Demo.md
    meta_ok = WorkflowMeta(id="demo", name="Demo")
    assert resolve_workflow_doc_path(wf_path, meta_ok, lang="pt") == (wf_dir / "Demo.pt-br.md").resolve()
    assert resolve_workflow_doc_path(wf_path, meta_ok, lang="en") == (wf_dir / "Demo.md").resolve()
