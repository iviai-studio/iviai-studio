# Business & Domain Documentation

## Product Overview

ForgeHub originally focused on pre-packaged ComfyUI workflows for **RunPod** (Serverless and Pods), where each graph is paired with a `.meta.json` file that renders a user-friendly parameter form. With the **Workflow Studio** and **Comfy Cloud (`https://cloud.comfy.org`)** integration, ForgeHub also enables users to:

1. **Consume workflows from their Comfy.org account** — browse, download, sync remote updates, execute jobs, and automatically download generated outputs.
2. **Import external ComfyUI JSON workflows** — supporting both API format and UI canvas format (including nested Subgraphs).
3. **Clone and customize official RunPod workflows** — create editable copies without modifying the read-only official originals.
4. **Visually build, edit, and validate `.meta.json` definitions** — with a live `<RecipeForm />` preview and dual Visual/JSON editing modes.

## Core Business Rules

- **BR-001 (Official RunPod Immutability):** Official RunPod workflows in `ForgeHub/workflows/` are strictly read-only and must never be edited or overwritten via Studio (edit/delete attempts return `403`). Customizations are created by cloning into `data/storage/custom_workflows/runpod/`.
- **BR-002 (Safe Deletion on Comfy.org):** Deleting an imported Comfy Cloud workflow requires an explicit user choice between deleting only the local copy or also deleting the remote file on Comfy.org (`delete_remote=true`).
- **BR-003 (Schema v2 Separation — `Key` / `Role` / `Target` / `Widget`):** In `schema_version: 2`, `key` is strictly the unique form/state identifier; `role` defines runtime/business behavior; `target` (or ordered `targets`) is the physical graph address (read-only in Studio, changeable only via the node/widget binding picker); and `widget` controls UI presentation only. Custom workflows in Studio are automatically migrated to `schema_version: 2`.
- **BR-004 (Semantic Roles vs. Legacy v1 Fallback):** In v2, special behaviors are driven by `role` (`primary_prompt`, `prompt_modifier`, `random_seed`, `enhancer_toggle`, `bypass_toggle`, `media_image`, `media_video`, `media_audio`, `resolution_split`), allowing multiple `random_seed` parameters in the same workflow. Official v1 `.meta.json` files without `role` preserve legacy key-based inference (`prompt`, `enhance`, `images`, `image_size`, `seed`, `enable_<group>`).
- **BR-005 (Seed `-1 = Random` Convention):** `-1` means **randomize on every submission** (including batch runs with `repeat_count > 1` and workflows with multiple `random_seed` nodes). Values `>= 0` fix the seed for reproducibility.
- **BR-006 (Key Uniqueness):** Two parameters in the same `.meta.json` cannot share the same `key`, because form values and job history are indexed by `key`. Multiple parameters may share the same `role` (except `primary_prompt` and `enhancer_toggle`).
- **BR-007 (Comfy Cloud Partner Nodes Opt-In):** Sending `extra_data.api_key_comfy_org` for paid Partner Nodes is disabled by default globally (`comfy_cloud_send_partner_key: false`) with a tri-state per-workflow override (`send_comfy_org_key`: inherit / enabled / disabled). The key is injected in-memory only at submission time and is never persisted to SQLite or logs. The UI warns when `comfy_cloud_base_url` or `comfy_cloud_url` points to a non-official host.
- **BR-008 (Remote Media Cleanup Policy):** Comfy Cloud remote asset deletion (`DELETE /api/v2/assets/{id}`) is configurable globally (`comfy_cloud_remote_cleanup`: `off` / `outputs` / `all`) and per workflow (`remote_media_cleanup`). Cleanup runs in best-effort mode **only after** confirmed local file write (`size > 0`) and never fails a completed job.
- **BR-009 (Studio Editing Safety):** Unsaved changes are tracked via snapshot comparison (`isDirty`), protected by a unified 3-option leave guard (Save / Discard / Cancel) across navigation, mode switches (`Ctrl+1..3`), and `beforeunload`, and backed by in-memory Undo/Redo (30 snapshots) plus debounced `localStorage` crash/refresh recovery drafts.

## Key User Flows

```mermaid
flowchart TD
    A[Open Workflow Studio] --> B{Choose Source}
    B -->|Comfy.org| C[Browse & Download Remote Workflow]
    B -->|Clone RunPod| D[Clone Official Workflow to Custom]
    B -->|Import JSON| E[Inspect Local API/UI JSON]
    C --> F[UI-to-API Conversion & Draft .meta.json]
    D --> F
    E --> F
    F --> G[Edit Form & Parameters + Live Preview]
    G --> H[Validate & Auto-Fix]
    H -->|Valid| I[Save Custom Workflow v2]
    I --> J{Execute Provider}
    J -->|comfy_cloud| K[Prune Empty Media + Upload Assets + Submit /api/v2/jobs]
    J -->|runpod| L[Submit Job + patch_mode media_only if v2]
```

- **Journey A — Import & Execute from Comfy.org:** Configure Comfy Cloud API Key in **Settings → Comfy Cloud**, browse remote workflows in **Studio → Comfy.org**, click **Download** (fetches remote JSON + `/api/object_info`, converts UI → API, generates v2 `draft_meta`), customize parameters with live `<RecipeForm />` preview, validate, and click **Save & Execute**.
- **Journey B — Sync Remote Edits:** After editing a graph on `cloud.comfy.org`, click **Sync** in Studio. ForgeHub re-downloads the remote graph, preserves custom labels/sections/widgets, updates `options`, flags orphaned parameters (removed nodes), and suggests newly discovered widgets.
- **Journey C — Clone & Customize Official RunPod Workflow:** Select an official workflow in **Clone RunPod** to copy it into `data/storage/custom_workflows/runpod/`, leaving `ForgeHub/workflows/` untouched.
- **Journey D — Safe Visual/JSON Editing:** Toggle between Visual and JSON modes, reorder cards via drag-and-drop or `↑`/`↓` buttons with 3-pane synchronized selection, revert to last saved snapshot, or undo/redo edits before saving.

## Edge Cases & Constraints

- **Empty & Orphaned Media Loaders on Comfy Cloud:** Workflows imported from Comfy.org often contain `LoadImage` nodes pre-filled with template assets. Leaving a media slot empty prunes that node (and orphaned `LoadImage` nodes with no downstream consumer) from the per-job graph copy without mutating the saved `.json`.
- **Multi-Target Dynamic Images (`targets`):** A single `images` parameter can bind to an ordered `targets` list (`["node:<id>:<widget>", ...]`). When fewer images than `targets` are submitted, unused trailing slots (`targets[len(vals):]`) are pruned per job. `validate_workflow_meta` warns if `max` exceeds `len(targets)`.
- **Subgraph Promoted Widgets & `COMFY_DYNAMICCOMBO_V3`:** Nested Subgraphs and `ComfySwitchNode` promoted widgets are flattened with `:`-prefixed node IDs (e.g., `459:458`) and `.`-delimited dynamic combo sub-widgets.
- **RunPod Public Endpoints (`public_endpoint: true`):** Node-less `{}` stub workflows targeting managed RunPod Public Endpoints (`https://api.runpod.ai/v2/<endpoint_id>`) have no ComfyUI graph and are excluded from Workflow Studio cloning and editing.

## Domain Glossary

| Term | Definition |
| :--- | :--- |
| **Workflow Studio** | ForgeHub's 3-pane visual/JSON editor for inspecting ComfyUI graphs, building `.meta.json` forms, and previewing `<RecipeForm />` live. |
| **`.meta.json` (Schema v1 / v2)** | Metadata file describing workflow provider, outputs, and UI parameters. Schema v2 introduces explicit `role` and `targets`. |
| **Role** | Semantic runtime behavior of a parameter (`primary_prompt`, `random_seed`, `media_image`, `bypass_toggle`, etc.), decoupled from `key`. |
| **Target / Targets** | Physical graph address (`node:<node_id>:<widget>`, `prompt`, `bypass_group:<name>`, or `job`), or an ordered list of node addresses for multi-image slots. |
| **Subgraph** | Reusable nested ComfyUI graph definition (`definitions.subgraphs`) flattened during UI-to-API conversion. |
| **Partner Nodes** | Paid third-party API nodes on Comfy Cloud (`api_node: true` in `object_info`) requiring `extra_data.api_key_comfy_org`. |
| **`patch_mode: "media_only"`** | Execution flag sent to `runpod-minimax-h3` for graph-resolved custom v2 workflows, skipping legacy `_patch()` heuristics. |
| **Bypass Group** | Named group of node IDs (`bypass_groups`) disabled when its `bypass_toggle` parameter is `"off"`. |
| **Wildcards** | Dynamic text expansion tokens (`__prefix/name__`) resolved backend-side per job/iteration. |
| **Prompt Translator** | Full-screen bidirectional Native ↔ English prompt editor (`translate` mode, `Alt+T`) with OS locale detection, 4 selectable engines (`google_free`, `google_cloud`, `gemini`, `llm`), job input media/thumbnail preview respecting `Hide Outputs` (`Alt+H`), manual QwenVL (`Qwen3.8-27B-Heretic`) image-to-English description extraction/append, and bilingual job history persistence/re-import. |
