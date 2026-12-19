# Development Backlog

Self-contained pending items, technical debt, and next steps so any future prompt can resume work without prior chat history.

## Open Items

### [P1] RunPod Serverless with Global Volumes, Option-A Worker Shutdown & Cloudflare R2 Offload
- **Type:** Feature
- **Status:** Open
- **Full Plan:** [`docs/RUNPOD_SERVERLESS_GLOBAL_VOLUME_PLAN.md`](RUNPOD_SERVERLESS_GLOBAL_VOLUME_PLAN.md)
- **Context:** Enable region-independent RunPod Serverless execution using **Global Volumes** (100 GB free tier), **`idleTimeout = 120s`** with a Serverless-only **Shut Down Worker (Option A)** control in ForgeHub, and **Cloudflare R2** (\$0/month free tier, free egress) for >10 MB outputs — while keeping full backward compatibility with classic **RunPod Network Volumes (RunPod S3)** and **RunPod Pods**.
- **Acceptance Criteria:**
  - [ ] **Phase 1 (`runpod-forgehub`):** Unified `VOLUME_READ_ONLY=true` + `COMFYUI_DIR=/opt/comfyui-baked` + `/tmp/comfy.log` + `/tmp/pod_outputs` across Serverless and GPU Pods (CPU Pod handles `update-models.sh`); Cloudflare R2 `boto3` (`s3v4`, `region="auto"`, `when_required` checksums) compatibility in `handler.py`; `pytest` green.
  - [ ] **Phase 2 (`ForgeHub` Backend):** Detect `storageType` (`network_volume` vs `global_volume`), separate `external_s3_*` (Cloudflare R2) from `runpod_s3_*`, enforce Global Volume R2 gate with `GLOBAL_VOLUME_R2_REQUIRED` (`422`) + `allow_env_s3_override` option, implement Serverless-only `/runpod/endpoint-health`, Option-A `/runpod/endpoint-sleep` (`workers.max = 0` when idle, `idleTimeout = 1` when busy), persisted `serverless_sleep_state`, and automatic wake/restore before `POST /run`; `pytest` green.
  - [ ] **Phase 3 (`ForgeHub` Frontend):** External S3 / Cloudflare R2 settings + connection test + override toggle in `SettingsDialog.tsx`, Serverless-only worker status & Shut Down button in `EndpointSwitcher.tsx` (hidden for Pods; never clobbers RunPod S3 on Global Volume switch), override confirmation modal listing required `S3_*` env vars, 4-locale `i18n.ts`; `npm.cmd run build` clean.
  - [ ] **Phase 4 (Live E2E):** Verify classic Network Volume S3, GPU Pod with Global Volume, Global Volume R2 gate + override, >10 MB video download via R2, and Option-A idle/busy shutdown + auto-wake on live RunPod.

### [P1] Manual Verification of Recent Studio v2 Features
- **Type:** Improvement
- **Status:** Open
- **Context:** Two recently implemented `feat/workflow-studio` features were marked for manual E2E verification in `Workflow-Studio-Tests.md`:
  1. Multi-target dynamic images (`targets`, e.g., `max: 10` on `Qwen 2.1 Edit 2`) — single `images` parameter binding and partial-slot submission on Comfy Cloud and RunPod `media_only`.
  2. Studio Undo/Redo (`Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`) and `localStorage` crash/refresh recovery banner (`forgehub.studioRecovery.<id>`).
- **Acceptance Criteria:**
  - [ ] Verify submitting 1, N, and `max` images through a single multi-target `images` parameter on Comfy Cloud without leaking template defaults.
  - [ ] Verify Undo/Redo across parameter edits/reorders and confirm the recovery banner restores/clears drafts properly after a forced refresh.

### [P1] Output Viewer Stale Thumbnail Cache After Delete & Regenerate
- **Type:** Bug
- **Status:** Open
- **Context:** Reported during Workflow Studio testing: after physically deleting a media file (image/video) in the Output viewer and generating a new output, the Output viewer displays the deleted image's thumbnail until a hard browser refresh (`Ctrl+F5`). Likely caused by filename reuse combined with browser caching without cache-busting query params.
- **Acceptance Criteria:**
  - [ ] Identify where output URLs/thumbnails are served and cached (`forgehub_backend/files.py` / `forgehub-app/src/components/OutputThumb.tsx` or gallery).
  - [ ] Ensure deleted-then-regenerated outputs immediately display the new thumbnail without requiring `Ctrl+F5`.

### [P1] RunPod Live Preview & Mid-Flight Download (`MiniMaxH3 I2VA` / `T2I` + Provider-Agnostic Base)
- **Type:** Feature
- **Status:** Open
- **Context:** Allow users to view and download intermediate video/image previews for `MiniMaxH3-Turbo-I2VA.json` and `MiniMaxH3-Image-Txt2Img.json` **while the RunPod job is still running** (Serverless or Pod), enabling early cancellation of unwanted generations.
  - **Architecture:** Do **not** spawn a 2nd concurrent job (RunPod Serverless `/run` will not route to the busy worker and would cause GPU contention/OOM). Instead, the running job captures intermediate previews via `ModelPreviewOverrideKJ` (`ComfyUI-KJNodes`, already in `runpod-minimax-h3/Dockerfile`) + `taeh3.safetensors` (`models/vae_approx/`, ~22.7 MB from `madebyollin/taehv`) over local ComfyUI WebSocket (`kj_preview_override`), encoding MP4/WebP or JPEG asynchronously (~0.1s/step) and publishing via `runpod.serverless.progress_update` / `_pod_progress_fn`.
  - **Provider-Agnostic Base:** `JobLivePreview`, `data/storage/previews/{job_id}/`, `GET /jobs/{job_id}/preview`, `ActiveJobsBar.tsx`, and `LivePreviewModal.tsx` must be provider-agnostic so Comfy Cloud SSE (`/api/v2/jobs/{id}/events`) can reuse them.
  - **Multi-Repo Scope:**
    1. `runpod-minimax-h3`: `models-manifest.txt` (`vae_approx/taeh3.safetensors`), `handler.py` (`--preview-method taesd` fallback, `_configure_live_preview(prompt, inputs)` for both `_patch` and `_patch_media_only`, `aiohttp` WS in `_queue_and_wait()`, `_ProgressReporter` with keep-latest queue of size 1, monotonic `seq`, ~1s throttle, mandatory drain before final return, hybrid transport `<= 512 KB` inline `preview.b64` / `> 512 KB` S3 or Pod `/files/{job_id}/...`), `pod_server.py` (`_pod_progress_fn` + `POD_FILES_DIR` cleanup), Docker rebuild.
    2. `ForgeHub/workflows/`: insert `ModelPreviewOverrideKJ` in `MiniMaxH3-Turbo-I2VA.json` (between `105:193` and `105:16`, keeping `105:9` wired to `105:193`) and `MiniMaxH3-Image-Txt2Img.json` (between `23:30` and `23:7`); add `supports_live_preview: true`, `live_preview`, and `preview_audio` to their `.meta.json`.
    3. `forgehub_backend/`: `models.py` (`JobLivePreview`, `WorkflowMeta.supports_live_preview`), `executor.py` (ingest `output._type == "live_preview"` on `IN_PROGRESS` when `seq > last_seq`, atomic write to `storage/previews/{job_id}/latest.{ext}`, ~2s adaptive polling, cleanup), `main.py` & `files.py` (`GET /jobs/{job_id}/preview?download=1` with `Cache-Control: no-store`, include `storage/previews` in storage cleanup).
    4. `forgehub-app/`: `api.ts`, `ActiveJobsBar.tsx`, `LivePreviewModal.tsx` (double-buffered `<video>`/`<img>`, early `job.texts`, Download & Cancel actions), `App.tsx`, `i18n.ts` (4 locales).
- **Acceptance Criteria:**
  - [x] **Phase A (`runpod-forgehub`):** Unit tests pass for WS progress, `ModelPreviewOverrideKJ` non-destructive injection + fallback, 512 KB hybrid cutoff, and Pod SSE `/events/{id}`.
  - [x] **Phase C (`ForgeHub` Backend):** In-memory `JobProgress`, `GET /jobs/{id}/preview?download=1`, `data/storage/previews/` cleanup & Storage Cleanup accounting, and `detect_live_preview_candidates`.
  - [ ] **Phase D (`forgehub-app/` & Live E2E):** Wire `LivePreviewModal` trigger into `ActiveJobsBar.tsx`, add Live Preview config UI in `WorkflowStudioView.tsx`, add `CreatePodModal`/`CreateServerlessModal` wizards in `RunpodControlCenterView.tsx`, hook background Comfy Cloud SSE stream consumer in `executor.py`, and run live E2E RunPod verification.
  - [ ] **Phase C (`forgehub_backend/`):** `pytest` covers `live_preview` ingestion, `GET /jobs/{id}/preview?download=1`, job completion/cancellation cleanup, and storage cleanup.
  - [ ] **Phase D (`forgehub-app/`):** `npm.cmd run build` (`tsc --noEmit`) clean + live E2E RunPod test (T2I & I2VA) with mid-flight preview, download, and early cancellation.

### [P2] AI-Powered Image Cataloging & Image-to-Prompt Reverse Engineering (`Qwen3.8-27B` / Multimodal LLM)
- **Type:** Feature
- **Status:** Open
- **Context:** ForgeHub's Outputs Library already persists manual `tags`, `notes`, and `collections` (`MediaAnnotationsCard.tsx`, `PATCH /outputs/{filename}/annotations`, `POST /library/batch-annotations`), and `CHAT_PROXY.complete_llm(..., images=[...])` already supports multimodal OpenAI-compatible VLMs (including `<think>` stripping in `prompt_enhancer.py`). However, there is no automated AI auto-tagging/captioning flow for library assets, and `ChatDrawer.tsx` currently sends chat requests without image attachments.
- **Acceptance Criteria:**
  - [ ] Add `POST /library/auto-annotate` (single + batch) calling `CHAT_PROXY.complete_llm(..., images=[...])` with a strict JSON schema (`tags`, `notes`, `suggested_prompt`) and persisting results via `JobStore.update_media_annotations` / `batch_update_media_annotations`.
  - [ ] Add an "Analyze with AI" trigger in `MediaAnnotationsCard.tsx` and `BatchAnnotationsPanel.tsx`.
  - [ ] Add optional image attachment support to `ChatDrawer.tsx` so users can reverse-engineer reference images into workflow-ready prompts directly in Prompt Assist.

### [P2] Visual Diff on Comfy.org Workflow Sync
- **Type:** Feature
- **Status:** Open
- **Context:** `POST /comfy-cloud/workflows/{workflow_id}/sync` returns preserved parameters, updated options, orphaned parameters, and newly recommended widgets, but the Studio UI lacks a side-by-side visual diff.
- **Acceptance Criteria:**
  - [ ] Display preserved, updated, orphaned, and newly recommended parameters side-by-side in Studio with one-click checkboxes to add new parameters.

### [P2] Real-Time Progress via Comfy Cloud SSE (`/api/v2/jobs/{id}/events`)
- **Type:** Feature
- **Status:** Open
- **Context:** Comfy Cloud monitoring currently polls `GET /api/v2/jobs/{id}` without consuming the SSE stream `GET /api/v2/jobs/{id}/events` for per-node/step progress.
- **Acceptance Criteria:**
  - [ ] Consume `/api/v2/jobs/{id}/events` and surface step/node progress using the provider-agnostic `JobLivePreview` contract and UI.

### [P2] Multi-Output Extraction & Studio Output Mapping
- **Type:** Feature
- **Status:** Open
- **Context:** Users may want to recover and display multiple heterogeneous outputs (audio, video, image, and text) from a single workflow rather than a single output type.
- **Acceptance Criteria:**
  - [ ] Audit how multiple outputs are currently collected in `executor.py` and rendered in the gallery/lightbox.
  - [ ] Design and implement configurable output mapping in Workflow Studio `.meta.json` if needed.

### [P2] Random Seed Convention UX (`0` vs `-1` / Negative Integer Input)
- **Type:** Improvement
- **Status:** Open
- **Context:** Currently `-1` means random seed, which can conflict with numeric UI inputs or user expectations if negative integers are restricted.
- **Acceptance Criteria:**
  - [ ] Evaluate switching the random seed sentinel from `-1` to `0` or ensuring integer inputs in `RecipeForm.tsx` / `WorkflowStudioView.tsx` cleanly support negative values.

### [P3] ComfyUI V3 Dynamic Slot / Autogrow Controls (`COMFY_DYNAMICSLOT_V3` / `COMFY_AUTOGROW_V3`)
- **Type:** Improvement
- **Status:** Open
- **Context:** Variable-length list inputs on ComfyUI V3 autogrow nodes do not yet have dedicated visual controls in `.meta.json` / `RecipeForm.tsx`.
- **Acceptance Criteria:**
  - [ ] Support inspecting and rendering variable-length `COMFY_DYNAMICSLOT_V3` / `COMFY_AUTOGROW_V3` inputs in Studio and `RecipeForm`.

### [P2] Display Available Comfy.org Credits & RunPod Dollar Balance
- **Type:** Feature
- **Status:** Completed
- **Context:** Surface the user's remaining account balance directly in ForgeHub (Comfy.org credits when Comfy Cloud is configured, and RunPod USD balance when the RunPod API key is configured) so users can monitor remaining funds before launching large batches.
- **Acceptance Criteria:**
  - [x] Fetch and display available Comfy.org credits and RunPod USD balance in the UI (in the global bottom Status Bar via `AccountBalancesBar.tsx` and `GET /balances`) with graceful handling when keys are unset or endpoints are unreachable.

### [P3] Export / Import Shareable Workflow Bundle (`.zip`)
- **Type:** Feature
- **Status:** Open
- **Context:** Allow sharing custom workflows cleanly across ForgeHub installations.
- **Acceptance Criteria:**
  - [ ] Export `<workflow>.json` + `<workflow>.meta.json` + referenced wildcards into a `.zip` bundle and support importing it in Studio.

### [P3] Starter Templates in Workflow Studio
- **Type:** Feature
- **Status:** Open
- **Context:** Speed up creating new workflows from scratch in Workflow Studio.
- **Acceptance Criteria:**
  - [ ] Add a *"New from template"* action (T2I, I2I, T2V) pre-populated with standard sections and keys.

### [P3] Extract Workflow Notes (`Note` / `MarkdownNote`)
- **Type:** Feature
- **Status:** Open
- **Context:** `Note` and `MarkdownNote` UI nodes are currently skipped in `_SKIP_UI_NODE_TYPES` during UI-to-API conversion (`workflow_inspector.py`).
- **Acceptance Criteria:**
  - [ ] Extract `widgets_values[0]` from `Note` / `MarkdownNote` nodes during inspection, store them in `.meta.json` (e.g., `notes`), and display them in the job submission UI.

### [P3] RunPod Network Volume Provisioning & Self-Configuring Image Helper
- **Type:** Feature
- **Status:** Open
- **Context:** Provide a ForgeHub UI/script generator to prepare a shared RunPod Network Volume (models, custom nodes, config) so a single unified RunPod image can auto-configure itself from that manifest.
- **Acceptance Criteria:**
  - [ ] Design storage location and UI flow for generating Network Volume provisioning scripts/configs from ForgeHub.

### [P2] Extend Prompt Translator Beyond `primary_prompt`
- **Type:** Feature
- **Status:** Open
- **Context:** `PromptTranslatorView.tsx` currently targets `primary_prompt` as the initial scope. Once the workflow is refined, extend it to support `negative_prompt` and `DirectorStoryboardEditor` scene prompts.
- **Acceptance Criteria:**
  - [ ] Allow targeting `negative_prompt` or individual storyboard scenes from `PromptTranslatorView`.

---

## Completed (Recent)

- **Paginated Job History, Date Timeline & Text Copy UX:** Extended `GET /jobs` (`limit`, `offset`, `has_more`, `date_from`, `date_to`, `provider`, `sort`) and added `GET /jobs/timeline`; wired `paginationMode` (`continuous` / `paged`) and `pageSize` into `JobsHistoryView` and `JobsHistoryDrawer`, added `DateTimelineBar` period jumping in `JobsHistoryView`, and added top-right `Copy`/`Copied` buttons on all job history text boxes.

- **Left Activity Bar (`Ctrl+1..9`), Unified 3-Pane Job History & Centered Execution Bar:** Reordered the 52px Left Activity Bar to `Ctrl+1..9` (`Workflows`, `Outputs`, `Job History`, `Prompt Assist`, `Video Editor` at top; `Wildcard Manager`, `Workflow Studio`, `Hide/Show Outputs`, `Settings` at bottom), added a full-window 3-pane `JobsHistoryView` (left list/filters with `↑`/`↓` navigation, center media/error preview + filmstrip, right generation parameters inspector) paired with a non-blocking compact `JobsHistoryDrawer` (`Maximize2`/`Minimize2` toggle), centered the Workflows header execution controls (`Reset Defaults`, batch stepper, `Execute`), and added `Ctrl+Alt+Enter` and `Ctrl+Alt++/-` shortcuts.

- **Workflow Studio & Comfy Cloud (`cloud.comfy.org`) Integration:** Comfy Cloud v1/v2 client, `ui_to_api` with nested Subgraphs/`Reroute`/`COMFY_DYNAMICCOMBO_V3`/selective `Primitive*`, full 3-pane Studio UI, validation engine + auto-fix, `Seed (-1 = random)`, `Prompt Assist`, and authenticated output downloads.
- **Schema v2 (`key` / `role` / `target` / `widget`) & RunPod `patch_mode: "media_only"`:** Semantic roles (`param_roles.py` / `paramRoles.ts`), read-only `target` in Studio, automatic v1→v2 migration, and `media_only` execution on `runpod-minimax-h3`.
- **Partner Nodes (`extra_data.api_key_comfy_org`) & Target-Directed Media Patching:** Two-level opt-in, in-memory-only key injection, `api_node` validator hint, `media_slots`/`media_bindings` routing (including audio & subgraph IDs).
- **Ordered Multi-Target Dynamic Images (`targets`), Empty/Orphan `LoadImage` Pruning & Remote Cleanup:** Single-field `1..N` image binding, per-job `_prune_nodes()`, and best-effort `DELETE /api/v2/assets/{id}` after confirmed local write.
- **Phase A: V1 → V2 Transpiler, Declarative V2 Primitives & Sibling `runpod-forgehub` Worker:** `workflow_v1_transpiler.py` (15/17 official ComfyUI workflows V2-pure, 2 Director workflows flagged for Phase B), declarative V2 transforms, `RunPodClient.get_object_info()`, Studio V2 mode badges & UI binding for `target: "job"`, and sibling `runpod-forgehub` V2-only repo.
- **Phase B: Director Timeline Compiler & Visual Storyboard Editor:** `director_compiler.py` + `director_config` compiling `MiniMaxH3DirectorCS` and `LTXDirector` timelines into V2-pure `prompt_graph` payloads (17/17 official ComfyUI workflows now V2-pure with 0 errors/warnings), plus `DirectorStoryboardEditor.tsx` with Visual/Raw toggle in `RecipeForm`.
- **Studio UX & Editing Safety:** 3-pane synchronized selection/auto-scroll, `useLayoutEffect` card anchoring, DnD insertion indicators, snapshot `isDirty`, `Revert`, 3-option leave guard, 30-step Undo/Redo, and `localStorage` crash recovery.
- **Sidebar V1/V2 Filtering, Ephemeral V1→V2 Execution & Upstream V1 Importer:** `All | V2 | V1` segmented filter, `Hide V1 migrated to V2` toggle, `PE`/`Comfy`/`V2`/`V1` badges, compact favorites star toggle next to search, TTL-cached `/runpod/endpoint-capabilities` + in-memory V1→V2 transpilation on `v2_only` workers, and `UpstreamV1ImportModal.tsx` with structured graph/meta diffing and V2 customization merge.

### [P2] Evaluate Upstream `LoraPanel` + Civitai API Key Integration
- **Type:** Feature
- **Status:** Open
- **Context:** Upstream `huchukato/ForgeHub` (`04cd8e0`, `23320a1`, `v0.3.3`–`v0.4.1`) added `LoraPanel.tsx` (list/browse/download/delete LoRAs with per-LoRA weight and worker-side graph injection) plus Civitai API key support in Settings.
- **Acceptance Criteria:**
  - [ ] Evaluate compatibility with `runpod-forgehub` worker-side graph injection and Workflow Studio V2 `media_only` patching.
  - [ ] Align with the RunPod Control / Global Volumes roadmap before porting.

### [P3] Evaluate Optional Layered Image Editor (Without Mandatory `rembg`)
- **Type:** Feature
- **Status:** Open
- **Context:** Upstream `v0.4.0` (`cb0d855`) introduced a ~3,350-line layered Image Editor (`imageEditor/`). Deferred to avoid `rembg`/`onnxruntime` PyInstaller bloat, `qwen21-turbo` hardcoding, and `BUSL-1.1` surface while focusing on RunPod Control.
- **Acceptance Criteria:**
  - [ ] If adopted later, make `rembg` optional (or route background removal to a RunPod workflow), wire `onGenerate` to Workflow Studio V2 workflows, and index `/outputs/save` into the Media Library FTS5 database.

### [P2] Workflow Markdown Docs Phase 3: ChatDrawer Context Injection & Studio Markdown Editor
- **Type:** Feature
- **Status:** Open
- **Context:** Phases 1 and 2 of Workflow Markdown Docs (`WorkflowDocDrawer.tsx`, `GET /workflows/{id}/doc`, `prompt` and `forgehub-preset` interactive blocks) are implemented. Two follow-up capabilities remain:
  1. Injecting the active workflow's `.md` guide into `ChatDrawer` system context so Prompt Assist automatically respects workflow-specific rules (e.g., FL2VA transition prompting vs R2VA `<Picture 1..3>`).
  2. Adding `PUT /workflows/{workflow_id}/doc` and a Markdown editor/live-preview tab in `WorkflowStudioView.tsx` for custom workflows.
- **Acceptance Criteria:**
  - [ ] Pass resolved workflow Markdown doc into `ChatDrawer` / `/chat` prompt context when available.
  - [ ] Add `PUT /workflows/{workflow_id}/doc` (restricted to custom workflows) and an editor/preview tab in `WorkflowStudioView.tsx`.
