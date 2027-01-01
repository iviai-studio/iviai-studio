"""Workflow catalog: load and inspect ComfyUI API-format workflows."""

import json
import os
import re
import uuid
from pathlib import Path
from typing import Any

from forgehub_backend.config import SETTINGS
from forgehub_backend.models import WorkflowMeta
from forgehub_backend.param_roles import SCHEMA_VERSION, migrate_meta_dict_to_v2


CATEGORY_HINTS = {
    "image": ["LoadImage", "SaveImage", "PreviewImage", "EmptyLatentImage", "VAEEncode", "VAEDecode"],
    "video": ["LoadVideo", "SaveVideo", "VideoCombine", "LTX", "Wan", "MiniMax", "MMAudio", "CogVideo"],
    "audio": ["LoadAudio", "SaveAudio", "Audio", "MMAudio", "SeedanceAudio"],
    "agent": ["Qwen", "LLM", "Prompt", "Text"],
}


def _slugify(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def _workflow_id(path: Path, base_dir: Path) -> str:
    try:
        rel = path.relative_to(base_dir)
    except ValueError:
        rel = Path(path.name)
    return _slugify(str(rel.with_suffix("")))


def _is_api_format(workflow: dict[str, Any]) -> bool:
    return any(
        isinstance(node, dict) and "class_type" in node
        for node in workflow.values()
    )


def _score_categories(classes: set[str]) -> str:
    # Output type is the strongest signal: a workflow that saves video/audio
    # belongs to that category even when image nodes (frames, previews) are
    # present in the graph.
    if any("videocombine" in cls or "savevideo" in cls for cls in classes):
        return "video"
    if any("saveaudio" in cls or "audiosave" in cls for cls in classes):
        return "audio"
    scores = {}
    for category, hints in CATEGORY_HINTS.items():
        score = sum(1 for hint in hints if any(hint.lower() in cls for cls in classes))
        scores[category] = score
    if not scores or max(scores.values()) == 0:
        return "other"
    return max(scores, key=scores.get)


def _guess_category(workflow: dict[str, Any]) -> str:
    classes = {node.get("class_type", "").lower() for node in workflow.values() if isinstance(node, dict)}
    return _score_categories(classes)


def _ui_node_types(workflow: dict[str, Any]) -> set[str]:
    """Collect node type names from a UI-format (canvas) workflow graph."""
    nodes = workflow.get("nodes")
    if not isinstance(nodes, list):
        return set()
    return {
        str(node.get("type", "")).lower()
        for node in nodes
        if isinstance(node, dict)
    }


def _guess_category_ui(workflow: dict[str, Any]) -> str:
    return _score_categories(_ui_node_types(workflow))


def _outputs_from_types(classes: set[str]) -> list[str]:
    outputs = []
    for cls in classes:
        if cls in ("saveimage", "previewimage"):
            outputs.append("image")
        elif "savevideo" in cls or "videocombine" in cls:
            outputs.append("video")
        elif "saveaudio" in cls or "audiosave" in cls:
            outputs.append("audio")
    return list(set(outputs)) or ["unknown"]


def _extract_parameters(workflow: dict[str, Any]) -> list[dict[str, Any]]:
    parameters = []
    for node_id, node in workflow.items():
        if not isinstance(node, dict):
            continue
        inputs = node.get("inputs", {})
        for key, value in inputs.items():
            if isinstance(value, (str, int, float, bool)) and not isinstance(value, list):
                parameters.append({
                    "node_id": node_id,
                    "widget": key,
                    "type": type(value).__name__,
                    "value": value,
                })
    return parameters[:50]


def _extract_outputs(workflow: dict[str, Any]) -> list[str]:
    outputs = []
    for node in workflow.values():
        if not isinstance(node, dict):
            continue
        class_type = node.get("class_type", "")
        if class_type in ("SaveImage", "PreviewImage"):
            outputs.append("image")
        elif class_type in ("SaveVideo", "VideoCombine"):
            outputs.append("video")
        elif "SaveAudio" in class_type or "AudioSave" in class_type:
            outputs.append("audio")
    return list(set(outputs)) or ["unknown"]


def load_workflow(path: Path) -> dict[str, Any]:
    with open(path, "r", encoding="utf-8") as f:
        data = json.load(f)
    if isinstance(data, dict):
        return data
    raise ValueError(f"Workflow file {path} does not contain a JSON object")


def _write_json_atomic(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.{uuid.uuid4().hex[:8]}.tmp")
    try:
        tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def _as_v2(meta: WorkflowMeta) -> WorkflowMeta:
    """Custom workflows are persisted only as schema v2 (explicit roles)."""
    return WorkflowMeta(**migrate_meta_dict_to_v2(meta.model_dump(exclude_none=True)))


def is_v2_catalog_eligible(meta: WorkflowMeta | dict[str, Any]) -> bool:
    """Return True if a workflow is eligible for the V2-only official catalog.

    Eligible workflows are declarative V2 graphs (``schema_version >= 2``)
    or graphless cloud APIs (``public_endpoint == True``).
    """
    if isinstance(meta, dict):
        sv = int(meta.get("schema_version") or 1)
        pe = bool(meta.get("public_endpoint", False))
    else:
        sv = int(getattr(meta, "schema_version", 1) or 1)
        pe = bool(getattr(meta, "public_endpoint", False))
    return sv >= SCHEMA_VERSION or pe


def load_meta(
    path: Path,
    workflow: dict[str, Any] | None = None,
    base_dir: Path | None = None,
    *,
    is_custom: bool = False,
) -> WorkflowMeta:
    meta_path = path.with_suffix(".meta.json")
    if meta_path.exists():
        with open(meta_path, "r", encoding="utf-8") as f:
            raw = json.load(f)
        if is_custom or raw.get("is_custom"):
            # Custom workflows (Workflow Studio) are always served as schema v2.
            raw = migrate_meta_dict_to_v2(raw)
        meta = WorkflowMeta(**raw)
        meta.is_custom = is_custom or bool(raw.get("is_custom", False))
        if "requires_endpoint" in raw:
            meta.requires_endpoint = bool(raw["requires_endpoint"]) and (meta.provider != "comfy_cloud")
        else:
            meta.requires_endpoint = (meta.provider != "comfy_cloud") and ("endpoint_id" in raw or "endpoint_name" in raw)
        if workflow is not None and not _is_api_format(workflow) and not raw.get("public_endpoint") and not meta.requires_endpoint:
            meta.format = "ui"
        meta.has_doc = resolve_workflow_doc_path(path, meta) is not None
        return meta

    wf_id = _workflow_id(path, base_dir) if base_dir else _slugify(path.stem)
    name = path.stem.replace("_", " ").replace("-", " ").title()
    is_api = _is_api_format(workflow) if workflow else True
    if workflow and is_api:
        category = _guess_category(workflow)
        parameters = _extract_parameters(workflow)
        outputs = _extract_outputs(workflow)
    elif workflow:
        # UI format: category/outputs inferred from nodes[].type, parameters
        # left empty (widgets are resolved at conversion time via object_info).
        ui_types = _ui_node_types(workflow)
        category = _score_categories(ui_types)
        parameters = []
        outputs = _outputs_from_types(ui_types)
    else:
        category = "other"
        parameters = []
        outputs = ["unknown"]
    return WorkflowMeta(
        id=wf_id,
        name=name,
        category=category,
        description="",
        parameters=parameters,
        outputs=outputs,
        format="api" if is_api else "ui",
        is_custom=is_custom,
    )


def _safe_existing_md(candidate: Path, allowed_roots: list[Path]) -> Path | None:
    try:
        resolved = candidate.resolve()
    except OSError:
        return None
    if resolved.suffix.lower() != ".md" or not resolved.is_file():
        return None
    for root in allowed_roots:
        try:
            resolved.relative_to(root.resolve())
            return resolved
        except (ValueError, OSError):
            continue
    return None


def resolve_workflow_doc_path(
    wf_path: Path,
    meta: WorkflowMeta,
    lang: str | None = None,
) -> Path | None:
    """Resolve a workflow's Markdown documentation file safely."""
    repo_docs = Path(__file__).resolve().parents[1] / "docs"
    wf_docs = SETTINGS.workflow_dir.parent / "docs"
    allowed_roots = [
        wf_path.parent,
        SETTINGS.workflow_dir,
        SETTINGS.custom_workflows_dir,
        repo_docs,
        wf_docs,
    ]
    if meta.doc_file:
        doc_rel = Path(meta.doc_file)
        if not doc_rel.is_absolute():
            for base in (wf_path.parent, SETTINGS.workflow_dir, SETTINGS.workflow_dir.parent, Path(__file__).resolve().parents[1]):
                found = _safe_existing_md(base / doc_rel, allowed_roots)
                if found is not None:
                    return found

    candidates: list[Path] = []
    if lang:
        norm_lang = lang.strip().lower()
        if norm_lang:
            candidates.append(wf_path.with_name(f"{wf_path.stem}.{norm_lang}.md"))
            if norm_lang == "pt":
                candidates.append(wf_path.with_name(f"{wf_path.stem}.pt-br.md"))
    candidates.append(wf_path.with_suffix(".md"))
    if meta.id:
        candidates.append(wf_path.with_name(f"{meta.id}.md"))

    for cand in candidates:
        found = _safe_existing_md(cand, allowed_roots)
        if found is not None:
            return found
    return None


class WorkflowCatalog:
    def __init__(self, directory: Path | None = None, custom_directory: Path | None = None):
        self.directory = directory
        self.custom_directory = custom_directory

    def _dir(self) -> Path:
        # Resolved per call: the startup workflow sync repoints
        # SETTINGS.workflow_dir when the synced copy lands.
        return self.directory or SETTINGS.workflow_dir

    def _custom_dir(self) -> Path | None:
        if self.custom_directory is not None:
            return self.custom_directory
        if self.directory is not None:
            return None
        return SETTINGS.custom_workflows_dir

    def _scan_roots(self) -> list[tuple[Path, bool]]:
        roots: list[tuple[Path, bool]] = [(self._dir(), False)]
        custom_dir = self._custom_dir()
        if custom_dir is not None:
            roots.append((custom_dir, True))
        return roots

    def list_workflows(self, *, v2_only: bool = False) -> list[WorkflowMeta]:
        results: list[WorkflowMeta] = []
        seen_ids: set[str] = set()
        for directory, is_custom in self._scan_roots():
            if not directory.exists():
                continue
            for path in sorted(directory.rglob("*.json")):
                if path.name.endswith(".meta.json"):
                    continue
                try:
                    workflow = load_workflow(path)
                    meta = load_meta(path, workflow, directory, is_custom=is_custom)
                    if v2_only and not is_v2_catalog_eligible(meta):
                        continue
                    if (
                        meta.provider != "comfy_cloud"
                        and meta.requires_endpoint
                        and not meta.endpoint_id
                        and not meta.endpoint_name
                    ):
                        continue  # dedicated endpoint not configured yet
                    if meta.id in seen_ids:
                        continue
                    seen_ids.add(meta.id)
                    results.append(meta)
                except Exception as exc:
                    print(f"[ForgeHub] Failed to load workflow {path}: {exc}")
        results.sort(key=lambda m: (m.order if m.order is not None else 9999, m.name.lower()))
        return results

    def official_stem_to_id(self) -> dict[str, str]:
        """Map slugified official filename stems (and workflow ids) to their official meta.id."""
        mapping: dict[str, str] = {}
        directory = self._dir()
        if not directory.exists():
            return mapping
        for path in sorted(directory.rglob("*.json")):
            if path.name.endswith(".meta.json"):
                continue
            try:
                workflow = load_workflow(path)
                meta = load_meta(path, workflow, directory, is_custom=False)
                mapping[_slugify(path.stem)] = meta.id
                mapping[meta.id] = meta.id
                if meta.remote_file:
                    mapping[_slugify(Path(meta.remote_file).stem)] = meta.id
            except Exception:
                continue
        return mapping

    def find_workflow_path(self, workflow_id: str) -> tuple[Path, dict[str, Any], WorkflowMeta, bool] | None:
        # Search custom workflows first, then official synced workflows.
        roots: list[tuple[Path, bool]] = []
        custom_dir = self._custom_dir()
        if custom_dir is not None:
            roots.append((custom_dir, True))
        roots.append((self._dir(), False))
        for directory, is_custom in roots:
            if not directory.exists():
                continue
            for path in sorted(directory.rglob("*.json")):
                if path.name.endswith(".meta.json"):
                    continue
                try:
                    workflow = load_workflow(path)
                    meta = load_meta(path, workflow, directory, is_custom=is_custom)
                    if meta.id == workflow_id or _slugify(path.stem) == workflow_id:
                        return path, workflow, meta, is_custom
                except Exception:
                    continue
        return None

    def get_workflow(self, workflow_id: str) -> tuple[dict[str, Any], WorkflowMeta] | None:
        found = self.find_workflow_path(workflow_id)
        if found is None:
            return None
        return found[1], found[2]

    def get_workflow_doc(self, workflow_id: str, lang: str | None = None) -> tuple[Path, str] | None:
        found = self.find_workflow_path(workflow_id)
        if found is None:
            return None
        wf_path, _, meta, _ = found
        doc_path = resolve_workflow_doc_path(wf_path, meta, lang=lang)
        if doc_path is None:
            return None
        return doc_path, doc_path.read_text(encoding="utf-8")

    def save_custom_workflow(
        self,
        workflow: dict[str, Any],
        meta: WorkflowMeta,
        *,
        overwrite: bool = False,
    ) -> tuple[Path, WorkflowMeta]:
        custom_root = self._custom_dir() or SETTINGS.custom_workflows_dir
        subdir = "comfy-cloud" if meta.provider == "comfy_cloud" else "runpod"
        slug = _slugify(meta.id or meta.name)
        if not slug:
            raise ValueError("Workflow id or name must contain alphanumeric characters")
        if not overwrite and self.find_workflow_path(slug) is not None:
            raise ValueError(f"Workflow '{slug}' already exists")
        saved_meta = _as_v2(meta).model_copy(update={
            "id": slug,
            "is_custom": True,
            "format": "api" if _is_api_format(workflow) else "ui",
            "requires_endpoint": False if meta.provider == "comfy_cloud" else meta.requires_endpoint,
        })
        dest_dir = custom_root / subdir
        wf_path = dest_dir / f"{slug}.json"
        meta_path = dest_dir / f"{slug}.meta.json"
        _write_json_atomic(wf_path, workflow)
        _write_json_atomic(meta_path, saved_meta.model_dump(exclude_none=True))
        return wf_path, saved_meta

    def update_custom_workflow(
        self,
        workflow_id: str,
        meta: WorkflowMeta,
        workflow: dict[str, Any] | None = None,
    ) -> tuple[Path, WorkflowMeta]:
        found = self.find_workflow_path(workflow_id)
        if found is None:
            raise FileNotFoundError(f"Workflow '{workflow_id}' not found")
        path, existing_wf, existing_meta, is_custom = found
        if not is_custom:
            raise PermissionError("Official RunPod workflows are read-only; clone to custom first.")
        if existing_meta.public_endpoint or meta.public_endpoint:
            raise ValueError("RunPod Public Endpoint workflows cannot be edited in Workflow Studio")
        target_wf = workflow if workflow is not None else existing_wf
        updated_meta = _as_v2(meta).model_copy(update={
            "id": workflow_id,
            "is_custom": True,
            "format": "api" if _is_api_format(target_wf) else "ui",
            "requires_endpoint": False if meta.provider == "comfy_cloud" else meta.requires_endpoint,
        })
        if workflow is not None:
            _write_json_atomic(path, workflow)
        _write_json_atomic(path.with_suffix(".meta.json"), updated_meta.model_dump(exclude_none=True))
        return path, updated_meta

    def delete_custom_workflow(self, workflow_id: str) -> WorkflowMeta:
        found = self.find_workflow_path(workflow_id)
        if found is None:
            raise FileNotFoundError(f"Workflow '{workflow_id}' not found")
        path, _, meta, is_custom = found
        if not is_custom:
            raise PermissionError("Official RunPod workflows cannot be deleted.")
        path.unlink(missing_ok=True)
        path.with_suffix(".meta.json").unlink(missing_ok=True)
        return meta

    def clone_workflow_with_report(
        self,
        source_id: str,
        *,
        new_name: str = "",
        new_id: str = "",
        object_info: dict[str, Any] | None = None,
    ) -> tuple[dict[str, Any], WorkflowMeta, dict[str, Any]]:
        found = self.get_workflow(source_id)
        if found is None:
            raise FileNotFoundError(f"Workflow '{source_id}' not found")
        workflow, src_meta = found
        if src_meta.public_endpoint:
            raise ValueError("RunPod Public Endpoint workflows cannot be cloned or edited in Workflow Studio")
        if new_id.strip():
            slug = _slugify(new_id)
            if not slug:
                raise ValueError("Invalid workflow id")
            if self.find_workflow_path(slug) is not None:
                raise ValueError(f"Workflow '{slug}' already exists")
        else:
            base_slug = f"{src_meta.id}-custom"
            slug = base_slug
            idx = 2
            while self.find_workflow_path(slug) is not None:
                slug = f"{base_slug}-{idx}"
                idx += 1

        report: dict[str, Any] = {
            "requires_phase_b": False,
            "ready_for_v2_worker": True,
            "migrated": [],
            "unmapped": [],
        }
        base_meta_dict = src_meta.model_dump(exclude_none=True)
        if src_meta.schema_version < 2:
            from forgehub_backend.workflow_v1_transpiler import transpile_v1_to_v2

            base_meta_dict, report = transpile_v1_to_v2(workflow, base_meta_dict, object_info=object_info)

        cloned_meta = WorkflowMeta(**base_meta_dict).model_copy(update={
            "id": slug,
            "name": new_name.strip() or f"{src_meta.name} (Custom)",
            "is_custom": True,
            "base_workflow_id": src_meta.id,
            "remote_source_path": "",
        })
        _, saved_meta = self.save_custom_workflow(workflow, cloned_meta, overwrite=True)
        return workflow, saved_meta, report

    def clone_workflow(
        self,
        source_id: str,
        *,
        new_name: str = "",
        new_id: str = "",
    ) -> tuple[dict[str, Any], WorkflowMeta]:
        workflow, saved_meta, _ = self.clone_workflow_with_report(
            source_id,
            new_name=new_name,
            new_id=new_id,
        )
        return workflow, saved_meta

    def find_v2_derivatives(self, base_workflow_id: str) -> list[WorkflowMeta]:
        """Return custom V2 workflows whose base_workflow_id matches base_workflow_id."""
        target = (base_workflow_id or "").strip()
        if not target:
            return []
        custom_dir = self._custom_dir()
        if custom_dir is None or not custom_dir.exists():
            return []
        matches: list[WorkflowMeta] = []
        for path in sorted(custom_dir.rglob("*.json")):
            if path.name.endswith(".meta.json"):
                continue
            try:
                wf = load_workflow(path)
                meta = load_meta(path, wf, custom_dir, is_custom=True)
                if meta.base_workflow_id == target and int(meta.schema_version or 1) >= 2:
                    matches.append(meta)
            except Exception:
                continue
        return matches

    def save_v1_workflow(
        self,
        workflow: dict[str, Any],
        meta: dict[str, Any] | None,
        *,
        workflow_id: str = "",
        filename_stem: str = "",
    ) -> tuple[Path, WorkflowMeta]:
        """Persist a V1 workflow (.json + .meta.json) into the official workflow directory."""
        raw_meta = dict(meta or {})
        is_public = bool(raw_meta.get("public_endpoint"))
        is_graphless = is_public or (isinstance(workflow, dict) and len(workflow) == 0 and bool(raw_meta))
        if not is_graphless and not _is_api_format(workflow):
            raise ValueError("V1 import requires ComfyUI API-format JSON (with class_type nodes).")
        stem = Path(filename_stem).stem if filename_stem else ""
        resolved_id = _slugify(workflow_id or str(raw_meta.get("id") or "") or stem or str(raw_meta.get("name") or ""))
        if not resolved_id:
            raise ValueError("Workflow id or name must contain alphanumeric characters")
        file_stem = stem or resolved_id
        raw_meta.setdefault("id", resolved_id)
        raw_meta.setdefault("name", file_stem)
        raw_meta["id"] = resolved_id
        raw_meta["schema_version"] = 1
        raw_meta["is_custom"] = False
        raw_meta.setdefault("provider", "runpod")
        if is_graphless:
            if "category" not in raw_meta or not raw_meta["category"]:
                raw_meta["category"] = "RunPod Cloud" if is_public else "other"
        else:
            raw_meta["format"] = "api"
            if "category" not in raw_meta or not raw_meta["category"]:
                raw_meta["category"] = _guess_category(workflow)
            if "outputs" not in raw_meta or not raw_meta["outputs"]:
                raw_meta["outputs"] = _extract_outputs(workflow)
        saved_meta = WorkflowMeta(**raw_meta)
        dest_dir = self._dir()
        wf_path = dest_dir / f"{file_stem}.json"
        meta_path = dest_dir / f"{file_stem}.meta.json"
        _write_json_atomic(wf_path, workflow)
        _write_json_atomic(meta_path, saved_meta.model_dump(exclude_none=True))
        return wf_path, saved_meta
