# Development Backlog

Self-contained pending items, technical debt, and next steps so any future prompt can resume work without prior chat history.

## Open Items

### [P1] Workflow V1 Runtime Discontinuation & V2-Only Official Curation
- **Type:** Architecture / Refactor
- **Status:** Open (4-Phase Epic)
- **Reference:** [`docs/epics/Descontinuidade Workflow V1.md`](epics/Descontinuidade%20Workflow%20V1.md)
- **Context:** Shift IVIai Studio to curating official ComfyUI workflows exclusively in declarative V2 format (`schema_version: 2`) plus `public_endpoint: true` cloud APIs, eliminating fragile runtime ephemeral V1→V2 transpilation (`_ephemeral_v2` in `forgehub_backend/main.py`). Retain `workflow_v1_transpiler.py` strictly as a design-time assisted import tool (Workflow Studio / ForgeHub import) backed by an automated `pytest` V2 contract gate.
- **Acceptance Criteria:**
  - [ ] **Phase 1 — V2 Contract & Validator:** Add `tests/test_v2_workflows_contract.py` validating `schema_version == 2`, zero `unmapped` params, valid `node:<id>:<widget>` targets & `option_patches`, manifest/Dockerfile coverage, native Live Preview (no redundant `LTXPreviewOverride`/`NGH3Preview`), single video saver with synced FPS, QwenVL `keep_model_loaded: false`, Auto Aspect wiring, and valid `.md` `forgehub-preset` blocks; define catalog eligibility (`schema_version == 2` or `public_endpoint == true`).
  - [ ] **Phase 2 — Block-by-Block Assisted Migration:** Migrate and pod-validate the 18 V1 workflows across Block 1 (LTX 2.5), Block 2 (Qwen 2.1 / Krea 2 / Pony, removing duplicate `QwenImageEdit21-Turbo-Wildcards`), Block 3 (MiniMax H3 + legacy decision), and Block 4 (RelayVSR utilities + TTS contract review).
  - [ ] **Phase 3 — V1 Runtime Discontinuation:** Filter default UI/catalog to vetted V2 + `public_endpoint` workflows and remove the `_ephemeral_v2` execution path from `forgehub_backend/main.py` with a clear error for unmigrated V1 workflows.
  - [ ] **Phase 4 — Design-Time Import Transpiler:** Restrict `workflow_v1_transpiler.py` to the V1→V2 import flow (Workflow Studio / ForgeHub import) producing a V2 draft + curation report.

### [P1] Prompt Assistant Reformulation & Unified Prompt/Vision Pipeline
- **Type:** Feature / Refactor
- **Status:** Open (Studies Consolidated — Pending Decisions)
- **Reference:** [`docs/epics/PROMPT_ASSISTANT_REFORMULATION.md`](epics/PROMPT_ASSISTANT_REFORMULATION.md) (related: `[P2] Extend Prompt Translator Beyond primary_prompt`, `[P2] Workflow Markdown Docs Phase 3: ChatDrawer Context Injection & Studio Markdown Editor`)
- **Context:** Unify the four currently disconnected prompt/vision surfaces (`ChatDrawer` `Alt+C`, inline *Enhance* in `RecipeForm.tsx`, *Translate* / *Describe (QwenVL)* in `PromptTranslatorView.tsx` `Alt+T`, and job-submission `Enhancer` card). Separate configured AI providers from per-role model routing (evaluating a hybrid setup combining a fast ForgeHub-tuned model such as `qwen35-9b-heretic-forge-GGUF` for Prompt Assist/wildcards/Director JSON with `Qwen3.8-27B-Heretic-RVN` on RunPod for heavy vision), unify `/prompt/enhance` and `/translator/describe-image` around orthogonal `mode` (`describe` | `enhance` | `auto`) and `engine` (`auto` | `qwenvl` | `prompt_assist` | `gemini`) axes, and fix existing bugs (hardcoded `"prompt"` write in `RecipeForm.tsx`, double-enhancement risk, raw unresized images, and wildcard destruction during preview).
- **Acceptance Criteria:**
  - [ ] Resolve the 8 open architecture/UX decisions in Section 5 of `PROMPT_ASSISTANT_REFORMULATION.md` (model architecture, surface boundaries, local vs. cloud execution, structured wildcard/Director output, anti-double-enhance policy, unified Settings credentials, preview wildcard preservation, and default `ChatDrawer` context) and record confirmed choices in `docs/DECISIONS.md`.
  - [ ] Unify backend prompt/vision service in `prompt_enhancer.py` (`mode` + `engine` routing, generalized `QwenVL_Unified` graph, shared image resizing, `protect_prompt_tokens` preservation, single system-prompt source, and unified output cleanup, keeping `/translator/describe-image` backward-compatible).
  - [ ] Align UX across `RecipeForm.tsx` (fix `primaryPromptKey` write, multi-engine *Enhance*, anti-double-enhance), `PromptTranslatorView.tsx` (unified *Describe* + workflow-aware *Enhance* + Undo/Replace-vs-Append), `ChatDrawer.tsx` (optional workflow context & vision toggle + direct prompt actions), and `SettingsDialog.tsx` (centralized provider catalog + configurable QwenVL model + per-role routing).

### [P1] Zero-Trust Per-Pod Secret (`POD_API_KEY` Isolation) & Unified RunPod Credential Provider (Phase 3 & Case C)
- **Type:** Security / Improvement
- **Status:** Open (Phases 1 & 2 Completed per `ADR-052`; Phase 3 & Case C Remaining)
- **Reference:** [`docs/epics/Arquitetura de Autenticação e Comunicação com RunPod (API, CLI e Storage).md`](epics/Arquitetura%20de%20Autentica%C3%A7%C3%A3o%20e%20Comunica%C3%A7%C3%A3o%20com%20RunPod%20(API%2C%20CLI%20e%20Storage).md) · `ADR-052`
- **Remaining Deferred Scope (Phase 3 & Case C):**
  - **Phase 3 — Local Secret Hardening & Guided Onboarding:** Replace plaintext secret persistence (`settings.json` `runpod_api_key` and `pod_tokens.json`) with Windows DPAPI (`CryptProtectData`) encryption with graceful migration; upgrade onboarding with a direct link to `console.runpod.io/user/credentials`, visual 2-click creation guide, instant balance validation via `/v2/billing/balance`, and a `$0` credit top-up prompt; optionally auto-detect existing `~/.runpod/config.toml` via Python stdlib `tomllib` for advanced users (without bundling or requiring `rp login`, per `ADR-052`).
  - **Case C (Advanced) — Manual Pod/URL Token Entry (`PUT /runpod/pod-token`):** Allow advanced users to manually register a bearer token for Pods configured with `{{ RUNPOD_SECRET_* }}` placeholders or external/self-hosted/Vast.ai endpoints whose `POD_API_KEY` cannot be auto-discovered via `api.runpod.io`.
- **Acceptance Criteria:**
  - [ ] Encrypt `runpod_api_key` and `pod_tokens.json` with Windows DPAPI (`CryptProtectData`) with graceful migration from plaintext, and optionally detect `~/.runpod/config.toml` via stdlib `tomllib`.
  - [ ] Add guided RunPod credential onboarding (visual 2-click guide, live `/v2/billing/balance` check, and `$0` credit top-up prompt).
  - [ ] Add `PUT /runpod/pod-token` (and minimal UI entry) for `{{ RUNPOD_SECRET_* }}` and external/self-hosted/Vast.ai endpoints (Case C).

### [P1] Lay-User "Easy Mode" Cloud Experience & Zero-S3 Execution Strategy
- **Type:** Feature
- **Status:** Open (Proposal — Pending Decisions)
- **Reference:** [`docs/epics/Arquitetura de Autenticação e Comunicação com RunPod (API, CLI e Storage).md`](epics/Arquitetura%20de%20Autentica%C3%A7%C3%A3o%20e%20Comunica%C3%A7%C3%A3o%20com%20RunPod%20(API%2C%20CLI%20e%20Storage).md)
- **Context:**
  - **End Goal:** Make IVIai Studio effortless for non-technical ("lay") users — create a RunPod account, add credits, and let IVIai Studio provision Pods/Serverless, storage, and models for desired workflows — while preserving advanced infrastructure controls in **RunPod Control Center** (progressive disclosure).
  - **Serverless & S3 Access Key Bottleneck:** RunPod has no API or CLI to programmatically create S3 keys (`user_...` / `rps_...`), requiring manual Console creation. Code audit verified S3 is **not** needed for model loading (solved by auto-terminating CPU/GPU Populate Storage per `ADR-044`/`ADR-046`), **not** needed for Pods (`pod_server.py` serves large files via signed `/files/` URLs), and **not** needed for small Serverless outputs (< 10 MB inline, e.g., most images). S3 is **only** required for Serverless outputs > 10–15 MB (videos).
  - **Evaluated Architectural Options:**
    - **Option A (Recommended 1st Line) — Pod-First with Managed Auto-Sleep:** Easy Mode default using GPU Pods (zero S3, no IVIai-hosted backend, videos of any size, full SSE Live Preview, no cold starts) paired with strict financial guardrails: inactivity auto-stop + sliding server-side `stopAt` fail-safe + System Tray quit prompt when a GPU Pod is running.
    - **Option B — Zero-Knowledge Ephemeral Relay:** Minimal IVIai-hosted Cloudflare Worker + R2 (`$0` egress, 1h lifecycle) issuing short-lived presigned PUT/GET URLs with per-job client/worker AES-GCM encryption so IVIai never sees user media — unlocking zero-S3 Serverless for large videos.
    - **Option C — Image-Only Serverless + Contextual Video Switch:** Serverless without S3 for images (< 10 MB inline) + contextual warning and 1-click switch to Pod or S3 setup for videos.
    - *(Ruled out for interactive Serverless outputs: spinning up a temporary CPU Pod via SSH/SFTP per output due to 30–90s boot latency and extra cost.)*
  - **Easy Mode UX & Zero-Infra Entry:**
    - Add an Easy Mode / One-Click Cloud Setup wizard oriented by creative goal (*Images*, *Video with Audio*, *All-in-One*) or workflow-driven provisioning (*"Prepare models for this workflow"* built on `POST /workflows/{id}/preflight` + volume profile tags) that auto-selects the best datacenter (high GPU stock + CPU populate availability + S3 support for future upgrade), auto-sizes the volume, shows transparent human-readable cost estimates, and provisions end-to-end.
    - Surface existing RunPod Public Endpoints (`public_endpoint: true`) and Comfy Cloud as an immediate *"Zero-Infra / Try in 10 seconds"* option with zero monthly Network Volume fees.
  - **Open Decisions Pending User Input:**
    1. Default lay-user execution mode: **Pod-First with Auto-Sleep (Option A)** vs **Serverless from Day 1**?
    2. Infrastructure posture: strictly local-only/decentralized vs accepting a minimal IVIai-hosted **Zero-Knowledge R2 Relay (Option B)**?
- **Acceptance Criteria:**
  - [ ] Resolve the 2 open product/architecture decisions above and record confirmed choices in `docs/DECISIONS.md`.
  - [ ] Implement Easy Mode / One-Click Cloud Setup wizard (creative-goal & workflow-driven provisioning) with automatic datacenter scoring, volume sizing, transparent cost estimates, and preserved Advanced mode in RunPod Control Center.
  - [ ] Implement Pod-First financial guardrails (inactivity auto-stop, sliding server-side `stopAt` fail-safe, System Tray quit prompt when a GPU Pod is running) and/or chosen Serverless S3-bypass strategy.
  - [ ] Surface RunPod Public Endpoints (`public_endpoint: true`) and Comfy Cloud as a *"Zero-Infra / Try in 10 seconds"* option without Network Volume commitments.

### [P2] Infra Recipes (One-Click Compute Provisioning) & Deferred Recipe Manager
- **Type:** Feature
- **Status:** Open (Deferred — paused while higher-priority items are addressed)
- **Reference:** [`docs/epics/Recipe & Recipe Manager.pt-br.md`](epics/Recipe%20%26%20Recipe%20Manager.pt-br.md) · `ADR-054` (related: `[P1] Lay-User "Easy Mode" Cloud Experience & Zero-S3 Execution Strategy`, `ADR-052`, `ADR-053`)
- **Context:** Introduce declarative `.recipe.json` (`schema_version: 1`) infrastructure templates in `infra-recipes/` (official, read-only) and `<data_dir>/storage/custom_infra_recipes/` (user-customizable) to enable one-click Pod/Serverless provisioning in the RunPod Control Center (**Recipes** Tile tab), with dynamic GPU/datacenter/price-ceiling resolution, 7-stage SQLite-persisted provisioning monitoring, defense-in-depth budget caps, and a deferred visual **Recipe Manager** (Phase 3).
- **Acceptance Criteria:**
  - [ ] **Phase 1 (One-Click Catalog):** Define `schema_version: 1` Pydantic/TS models + loader, implement the Recipe Resolver & 7-stage `provisioning_runs` state machine with transactional rollback, and add the **Recipes** Tile tab (**Launch** + **Customize** pre-filling `CreateComputeModal.tsx`).
  - [ ] **Phase 2 (Guardrails & Bridges):** Implement defense-in-depth `budget.max_total_usd` (local watchdog + app-close warning + optional `iviai-server` idle/uptime env vars), **"Save as Recipe"** in `CreateComputeModal` / active compute cards, and contextual recipe suggestions in Workflows & `OnboardingWizard`.
  - [ ] **Phase 3 (Recipe Manager & Multi-Provider):** Build the visual/JSON **Recipe Manager** (reusing `WorkflowStudioView` safety patterns) and extract `InfraProvider` for `vast.ai` / self-hosted targets.

### [P2] Global Volume Staging Monitor & Lazy Per-Job Caching Polish
- **Type:** Improvement
- **Status:** Open
- **Reference:** `ADR-053`
- **Context:**
  1. In `forgehub_backend/runpod_client.py` (`_monitor_populate_task`), when `stage_global_models.py` finishes with `failed == 0` and `missing > 0` (e.g., an optional file not yet populated on the Global Volume), the monitor rounds `downloaded = total - skipped` instead of subtracting `missing`.
  2. Currently `GLOBAL_STAGE_LOCAL=true` stages all selected `MODEL_PROFILES` at Pod boot; a future optimization can add lazy per-job staging with LRU eviction for multi-profile sessions.
- **Acceptance Criteria:**
  - [ ] Subtract `missing` from `downloaded` in `_monitor_populate_task` completion summary when `prep.missing` is reported.
  - [ ] (Optional) Evaluate lazy per-job staging from `/mnt/global-volume` to `/opt/local-models` with LRU eviction.

### [P2] RunPod Account Secrets Integration (`POST/GET/DELETE /v2/account/secrets`)
- **Type:** Security / Improvement
- **Status:** Open (Deferred Proposal)
- **Reference:** `ADR-052` (related: `[P1] Zero-Trust Per-Pod Secret (POD_API_KEY Isolation) & Unified RunPod Credential Provider (Phase 3 & Case C)`)
- **Context:** RunPod exposes `/v2/account/secrets` (`POST`, `GET`, `DELETE`) with `{{ RUNPOD_SECRET_<name> }}` interpolation in Pod/Serverless environment variables so sensitive values are never visible in the RunPod Console UI or returned by `GET /v2/pods` / `GET /v2/serverless`.
  - **High-ROI Reusable Account Secrets (1 secret per credential, zero orphan risk, preserves multi-PC):**
    - `HF_TOKEN` → `{{ RUNPOD_SECRET_iviai_hf_token }}`
    - `GITHUB_TOKEN` → `{{ RUNPOD_SECRET_iviai_github_token }}`
    - `S3_SECRET_ACCESS_KEY` (Serverless only) → `{{ RUNPOD_SECRET_iviai_s3_secret }}`
  - **Optional Opt-In Hardening on Pod Creation (Per-Pod `POD_API_KEY`):**
    - Store per-Pod `POD_API_KEY` as a write-only RunPod Secret (`{{ RUNPOD_SECRET_iviai_pod_<slug> }}`), hidden from the RunPod Console UI and `GET /v2/pods`.
    - Persist `{token, secret_id}` in `pod_tokens.json`, delete the secret on `terminate_pod`, run orphan-secret garbage collection, and handle HTTP `403` cleanly when Scoped API Keys lack `secrets:write`.
    - **Trade-off:** Opting into per-Pod secret storage disables multi-PC auto-discovery for those Pods (`env.POD_API_KEY` returns only the `{{ RUNPOD_SECRET_* }}` template) and requires recreating the Pod if the local token is lost (until/unless manually re-registered via Case C `PUT /runpod/pod-token`).
- **Acceptance Criteria:**
  - [ ] Add RunPod Account Secrets client helpers (`POST/GET/DELETE /v2/account/secrets`) with graceful `403` handling when Scoped API Keys lack `secrets:write`.
  - [ ] Sync reusable credentials (`HF_TOKEN` → `{{ RUNPOD_SECRET_iviai_hf_token }}`, `GITHUB_TOKEN` → `{{ RUNPOD_SECRET_iviai_github_token }}`, and Serverless `S3_SECRET_ACCESS_KEY` → `{{ RUNPOD_SECRET_iviai_s3_secret }}`) without creating per-resource orphan secrets.
  - [ ] Add an optional opt-in Pod-creation hardening toggle storing per-Pod `POD_API_KEY` as `{{ RUNPOD_SECRET_iviai_pod_<slug> }}`, persisting `{token, secret_id}` in `pod_tokens.json`, deleting the secret in `terminate_pod`, and performing orphan-secret GC, with explicit UX warning about the multi-PC auto-discovery / token-loss trade-off.

### [P2] Visual Diff on Comfy.org Workflow Sync
- **Type:** Feature
- **Status:** Open
- **Context:** `POST /comfy-cloud/workflows/{workflow_id}/sync` returns preserved parameters, updated options, orphaned parameters, and newly recommended widgets, but the Studio UI lacks a side-by-side visual diff.
- **Acceptance Criteria:**
  - [ ] Display preserved, updated, orphaned, and newly recommended parameters side-by-side in Studio with one-click checkboxes to add new parameters.

### [P2] Multi-Output Extraction & Studio Output Mapping
- **Type:** Feature
- **Status:** Open
- **Context:** Users may want to recover and display multiple heterogeneous outputs (audio, video, image, and text) from a single workflow rather than a single output type.
- **Acceptance Criteria:**
  - [ ] Audit how multiple outputs are currently collected in `executor.py` and rendered in the gallery/lightbox.
  - [ ] Design and implement configurable output mapping in Workflow Studio `.meta.json` if needed.

### [P2] Extend Prompt Translator Beyond `primary_prompt`
- **Type:** Feature
- **Status:** Open
- **Context:** `PromptTranslatorView.tsx` currently targets `primary_prompt` as the initial scope. Once the workflow is refined, extend it to support `negative_prompt` and `DirectorStoryboardEditor` scene prompts.
- **Acceptance Criteria:**
  - [ ] Allow targeting `negative_prompt` or individual storyboard scenes from `PromptTranslatorView`.

### [P2] Workflow Markdown Docs Phase 3: ChatDrawer Context Injection & Studio Markdown Editor
- **Type:** Feature
- **Status:** Open
- **Context:** Phases 1 and 2 of Workflow Markdown Docs (`WorkflowDocDrawer.tsx`, `GET /workflows/{id}/doc`, `prompt` and `forgehub-preset` interactive blocks) are implemented. Two follow-up capabilities remain:
  1. Injecting the active workflow's `.md` guide into `ChatDrawer` system context so Prompt Assist automatically respects workflow-specific rules (e.g., FL2VA transition prompting vs R2VA `<Picture 1..3>`).
  2. Adding `PUT /workflows/{workflow_id}/doc` and a Markdown editor/live-preview tab in `WorkflowStudioView.tsx` for custom workflows.
- **Acceptance Criteria:**
  - [ ] Pass resolved workflow Markdown doc into `ChatDrawer` / `/chat` prompt context when available.
  - [ ] Add `PUT /workflows/{workflow_id}/doc` (restricted to custom workflows) and an editor/preview tab in `WorkflowStudioView.tsx`.

### [P2] MSIX Packaging & Microsoft Store Submission (`docs/epics/MSIX_STORE_PLAN.md`)
- **Type:** Feature
- **Status:** Open
- **Full Plan:** [`docs/epics/MSIX_STORE_PLAN.md`](epics/MSIX_STORE_PLAN.md)
- **Context:** Legal notice UI (`SettingsDialog.tsx` `about` tab, Status Bar badge, `OnboardingWizard.tsx` footer) and TopMost `IFileOpenDialog` are complete. Remaining work covers Store-compliant build flags (`IVIAI_STORE_BUILD=1`: no runtime FFmpeg download, no GitHub self-updater), `packaging/msix/` (`AppxManifest.xml` with `runFullTrust` + Store PNG `Assets/`), `-Target msix` in `iviai-studio-build.ps1`, local WACK (`appcert.exe`) validation, and Partner Center submission (free app, BSL 1.1 custom license terms).
- **Acceptance Criteria:**
  - [ ] Implement `IVIAI_STORE_BUILD=1` behavior (bundled FFmpeg or disabled auto-download, hidden GitHub update check) and copy `LICENSE`/`NOTICE` into MSIX staging.
  - [ ] Create `packaging/msix/AppxManifest.xml` and generate required PNG `Assets/` from the app icon.
  - [ ] Add `-Target msix` (`--onedir` + `makeappx.exe` + optional `-SelfSign`) to `iviai-studio-build.ps1`.
  - [ ] Validate local `.msix` install + WACK (`appcert.exe`) and submit to Microsoft Partner Center.

### [P2] Evaluate Upstream `LoraPanel` + Civitai API Key Integration
- **Type:** Feature
- **Status:** Open
- **Context:** Upstream `huchukato/ForgeHub` (`04cd8e0`, `23320a1`, `v0.3.3`–`v0.4.1`) added `LoraPanel.tsx` (list/browse/download/delete LoRAs with per-LoRA weight and worker-side graph injection) plus Civitai API key support in Settings.
- **Acceptance Criteria:**
  - [ ] Evaluate compatibility with `iviai-server` worker-side graph injection and Workflow Studio V2 `media_only` patching.
  - [ ] Align with the RunPod Control / Global Volumes roadmap before porting.

### [P3] Import External Media Files into Outputs Library
- **Type:** Feature
- **Status:** Open
- **Context:** Allow users to import external local media files (images, videos, audio) directly into the Outputs Library directory and FTS5 media index from the UI, so imported assets can be browsed, annotated, compared, optionally AI auto description added, or used in the Video Editor alongside generated outputs.
- **Acceptance Criteria:**
  - [ ] Add a backend endpoint (e.g., `POST /outputs/import`) that safely copies/validates media files into the outputs directory and indexes them in SQLite/FTS5.
  - [ ] Add an Import action in `OutputsLibraryView.tsx` / `OutputsGallery.tsx` (file picker and/or drag-and-drop).

### [P3] ComfyUI V3 Dynamic Slot / Autogrow Controls (`COMFY_DYNAMICSLOT_V3` / `COMFY_AUTOGROW_V3`)
- **Type:** Improvement
- **Status:** Open
- **Context:** Variable-length list inputs on ComfyUI V3 autogrow nodes do not yet have dedicated visual controls in `.meta.json` / `RecipeForm.tsx`.
- **Acceptance Criteria:**
  - [ ] Support inspecting and rendering variable-length `COMFY_DYNAMICSLOT_V3` / `COMFY_AUTOGROW_V3` inputs in Studio and `RecipeForm`.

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

### [P3] Evaluate Optional Layered Image Editor (Without Mandatory `rembg`)
- **Type:** Feature
- **Status:** Open
- **Context:** Upstream `v0.4.0` (`cb0d855`) introduced a ~3,350-line layered Image Editor (`imageEditor/`). Deferred to avoid `rembg`/`onnxruntime` PyInstaller bloat, `qwen21-turbo` hardcoding, and `BUSL-1.1` surface while focusing on RunPod Control.
- **Acceptance Criteria:**
  - [ ] If adopted later, make `rembg` optional (or route background removal to a RunPod workflow), wire `onGenerate` to Workflow Studio V2 workflows, and index `/outputs/save` into the Media Library FTS5 database.

### [P3] Optional Windows `--onedir` Installer (NSIS / Inno Setup)
- **Type:** Improvement
- **Status:** Open
- **Context:** The portable `--onefile` `IVIai-Studio.exe` extracts its bundle to `%TEMP%\_MEI*` on every launch, which adds cold-start latency (mitigated visually by the PyInstaller `--splash` screen). Providing an optional Windows installer built from `--target dir` (`--onedir`) would eliminate extraction overhead for installed users while keeping the portable `.exe`.
- **Acceptance Criteria:**
  - [ ] Add an optional installer packaging step (NSIS or Inno Setup) consuming `forgehub-app/release/IVIai-Studio/` (`--target dir`).
  - [ ] Keep `IVIai-Studio.exe` (`--target portable`) as the zero-install portable distribution.

---

## Blocked / Deferred

### [P2] RunPod Billing Explorer — Prepaid Credit Top-Up Events
- **Type:** Feature
- **Status:** Blocked / Deferred (awaiting RunPod API support)
- **Context:** Display prepaid credit top-up/deposit events highlighted in green inline with daily spend rows in the RunPod Control Center *Billing explorer*. Currently blocked because RunPod's public REST v2 (`/v2/billing`, `/v2/billing/balance`) and legacy GraphQL APIs do not expose Stripe/payment deposit transactions. Only implement if/when RunPod exposes credit/deposit transaction history via public API.

---

## Completed (Recent)

- **Output Viewer Stale Cache After Delete & Regenerate (`files.py`, `main.py`, `api.ts`, `OutputLightbox.tsx`):** Added `mtime`-based `?v=<mtime_ms>` cache-busting to both `thumb_url()` and `output_url()`, `ETag` + `Cache-Control` revalidation headers on `/outputs/{filename}` and `/outputs/{filename}/thumb`, `absMediaUrl()` defense-in-depth in `api.ts`, and decoupled `/meta` fetch in `OutputLightbox.tsx`.

- **Global Volumes, Cloudflare R2 Offload & Read-Only Volume Runtime ([`RUNPOD_SERVERLESS_GLOBAL_VOLUME_PLAN.md`](Archive/RUNPOD_SERVERLESS_GLOBAL_VOLUME_PLAN.md), `ADR-053`):** Implemented unified `VOLUME_READ_ONLY=true` + `COMFYUI_DIR=/opt/comfyui-baked` + `/tmp/comfy.log` + `/tmp/pod_outputs` across `iviai-server` Serverless and GPU Pods, Cloudflare R2 `boto3` (`s3v4`, `region="auto"`, `when_required` checksums) compatibility in `handler.py`, `runpod_s3_mode: "cloudflare_r2"` + connection test in `SettingsDialog.tsx`, Global Volume populate/metrics/100 GB free-tier costing, and `stage_global_models.py` local NVMe staging for GPU Pods.

- **Standalone PyInstaller Packaging & GitHub Actions Release Pipeline (`.github/workflows/release.yml`, `packaging/build_standalone.py`):** Migrated `.github/workflows/release.yml` to build the standalone PyInstaller executable (`IVIai-Studio.exe` + `IVIai-Studio-v*-win-x64.zip` + `SHA256SUMS.txt`) with PE metadata verification and automated changelog-backed GitHub Releases.

- **Account Balances & Quotas Bar (`AccountBalancesBar.tsx`, `GET /balances`):** Added live display of RunPod USD balance, Comfy.org credits, and Google Cloud Translate monthly free-tier usage in the global UI.

- **Zero-Trust Per-Pod `POD_API_KEY` Isolation & Strict RunPod Credential Boundary (Phases 1 & 2, `ADR-052`):** Implemented `forgehub_backend/runpod_auth.py` (`get_runpod_api_key`, `is_runpod_platform_url` strict `api.runpod.io`/`api.runpod.ai` boundary, `iviai_pod_*` per-Pod token generation, atomic `default_data_dir/pod_tokens.json` persistence, and multi-PC auto-discovery with 401 refresh retry and zero `RUNPOD_API_KEY` fallback across `runpod_client.py`, `executor.py`, `main.py`, and `chat_proxy.py`), paired with `iviai-server` container hardening (`pod_server.py` removing `RUNPOD_API_KEY` fallback; `handler.py` stripping `POD_API_KEY`/`RUNPOD_API_KEY`/`S3_*` from ComfyUI subprocesses and redacting `iviai_pod_*` tokens).

- **RunPod Control Center, Live Telemetry & Generic Live Preview (Phases 1, 2A/2B & 3A/3B/3C):** Completed all three plans ([`RUNPOD_CONTROL_PHASE1_PLAN.md`](Archive/RUNPOD_CONTROL_PHASE1_PLAN.md), [`RUNPOD_CONTROL_PHASE2_PLAN.md`](Archive/RUNPOD_CONTROL_PHASE2_PLAN.md), [`RUNPOD_CONTROL_PHASE3_PLAN.md`](Archive/RUNPOD_CONTROL_PHASE3_PLAN.md)): free Serverless Platform Health, Pod lifecycle (`start`/`stop`/`restart`, `stopAt`, `terminate` with double confirmation) and real GPU `/interrupt`; ComfyUI `/ws` live node/step telemetry + `/system_stats` VRAM pill + autonomy hours estimate; generic multi-frame real-time Live Preview (`ModelPreviewOverrideKJ` + `audio_vae` + `taeltx2_3`, 512 KB hybrid cutoff, inline `JobsHistoryView` player with timestamp persistence, per-generation toggle in `RecipeForm`, Studio config); `POST /free`, redacted `/logs` & `/logs/stream` SSE, proactive preflight, `RunpodControlCenterView` (`Alt+R`) with Pod/Serverless/Volume provisioning and `update-models.sh` (`VOLUME_READ_ONLY` guard); and provider-agnostic Comfy Cloud SSE.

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
