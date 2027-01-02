export type ParamRole =
  | "none"
  | "primary_prompt"
  | "prompt_modifier"
  | "random_seed"
  | "enhancer_toggle"
  | "bypass_toggle"
  | "media_image"
  | "media_video"
  | "media_audio"
  | "resolution_split";

export interface RunPodBalanceInfo {
  configured: boolean;
  available: boolean;
  balance_usd: number | null;
  billing_mode?: string | null;
  spend_per_hr?: number | null;
  source?: string;
  error?: string;
}

export type BalanceProvider = "runpod" | "comfy_cloud" | "google_translate";

export interface ComfyCloudBalanceInfo {
  configured: boolean;
  available: boolean;
  credits: number | null;
  usd?: number | null;
  pending_credits?: number | null;
  portal_url: string;
  reason?: string;
  error?: string;
}

export interface GoogleTranslateQuotaInfo {
  configured: boolean;
  active: boolean;
  provider: string;
  monthly_chars_used: number;
  free_tier_chars: number;
  remaining_free_chars: number;
  estimated_cost_usd: number;
}

export interface AccountBalancesResponse {
  runpod: RunPodBalanceInfo;
  comfy_cloud: ComfyCloudBalanceInfo;
  google_translate: GoogleTranslateQuotaInfo;
  updated_at: number;
}

export interface WorkflowParam {
  key: string; // unique form-state id (v2: carries no behaviour)
  role?: ParamRole; // v2 semantic role; absent on legacy v1 metas
  label?: string;
  type?: string; // text | int | float | select | images | video
  target?: string; // "job" | "node:<id>:<widget>"
  targets?: string[]; // ordered multi-node targets (e.g. ["node:470:image", ...])
  widget?: string; // aspect_ratio | segmented | searchable_select | chips | toggle | textarea | wildcard_textarea | input | select
  section?: string; // Prompt | Generation | Post-processing | Parameters
  segmented?: boolean;
  options?: string[];
  min?: number;
  max?: number;
  default?: unknown;
  wildcard_prefix?: string;
  prepend?: boolean;
  splits?: string[];
  cast?: "int" | "float" | string;
  parent?: string;
  invert?: boolean;
  format?: string;
  scale?: number;
  json_field?: string;
  json_splits?: string[];
  option_patches?: Record<string, Record<string, unknown>>;
}

export type RemoteMediaCleanup = "off" | "outputs" | "all";

export interface Workflow {
  id: string;
  name: string;
  category: string;
  description: string;
  tags: string[];
  parameters: WorkflowParam[];
  outputs: string[];
  handler?: string;
  public_endpoint?: boolean;
  price_hint?: string;
  order?: number | null;
  endpoint_id?: string;
  endpoint_name?: string;
  bypass_groups?: Record<string, string[]>;
  bypass_group_overrides?: Record<string, Record<string, unknown>>;
  director_config?: DirectorConfig | null;
  provider?: "runpod" | "comfy_cloud";
  comfy_cloud_url?: string;
  remote_source_path?: string;
  base_workflow_id?: string;
  is_custom?: boolean;
  schema_version?: number; // 2 = explicit roles (custom/Studio workflows are always 2)
  send_comfy_org_key?: boolean | null; // null/undefined = inherit Settings.comfy_cloud_send_partner_key
  remote_media_cleanup?: RemoteMediaCleanup | null; // null/undefined = inherit Settings.comfy_cloud_remote_cleanup
  doc_file?: string;
  has_doc?: boolean;
  live_preview?: WorkflowLivePreviewConfig | null;
}

export interface WorkflowDoc {
  workflow_id: string;
  content: string;
  filename: string;
  updated_at: number;
}

export interface DirectorConfig {
  kind: "minimax_h3" | "ltx25" | string;
  node_id: string;
  fps?: number;
}

export interface MigrationReport {
  requires_phase_b?: boolean;
  ready_for_v2_worker?: boolean;
  public_endpoint?: boolean;
  graphless?: boolean;
  reason?: string;
  migrated?: string[];
  unmapped?: string[];
}

export interface UpstreamWorkflowItem {
  id: string;
  name: string;
  path: string;
  meta_path?: string | null;
  has_meta: boolean;
  local_exists: boolean;
  v2_derivatives: Array<{ id: string; name: string }>;
}

export interface WorkflowDiffResult {
  graph_diff: {
    added_nodes: Array<{ node_id: string; class_type: string; title: string }>;
    removed_nodes: Array<{ node_id: string; class_type: string; title: string }>;
    changed_nodes: Array<{
      node_id: string;
      class_type: string;
      old_class_type: string;
      changed_inputs: Array<{ widget: string; old: unknown; new: unknown; is_model_like: boolean }>;
    }>;
    summary: { added: number; removed: number; changed: number; unchanged: number };
  };
  meta_diff: {
    added_params: Array<Record<string, unknown>>;
    removed_params: Array<Record<string, unknown>>;
    changed_params: Array<{ key: string; fields: Record<string, { old: unknown; new: unknown }> }>;
    top_level_changes: Record<string, { old: unknown; new: unknown }>;
    summary: { added: number; removed: number; changed: number };
  };
}

export interface ImportV1PreviewResponse {
  workflow_id: string;
  filename_stem: string;
  local_exists: boolean;
  v2_derivatives: Array<{ id: string; name: string }>;
  diff: WorkflowDiffResult;
  transpile_preview: MigrationReport;
  workflow: Record<string, unknown>;
  meta?: Record<string, unknown> | null;
}

export interface ImportV1ApplyResponse {
  v1_meta?: Workflow | null;
  v2_meta?: Workflow | null;
  migration_report?: MigrationReport | null;
}

export interface ComfyCloudRemoteWorkflow {
  path: string;
  name: string;
  size?: number;
  modified?: number;
  imported: boolean;
  local_workflow_id?: string | null;
}

export interface InspectedWidget {
  node_id: string;
  widget: string;
  key: string;
  target: string;
  label: string;
  type: string;
  display_widget?: string;
  section?: string;
  default: unknown;
  options?: string[];
  min?: number;
  max?: number;
  recommended: boolean;
  is_media: boolean;
  promoted?: boolean;
  connected?: boolean;
  consumer_hint?: string;
}

export interface InspectedNode {
  node_id: string;
  class_type: string;
  title: string;
  widgets: InspectedWidget[];
}

export interface InspectWorkflowResult {
  format: string;
  was_converted: boolean;
  warnings: string[];
  api_graph: Record<string, unknown>;
  nodes: InspectedNode[];
  draft_meta: Workflow;
  existing_meta?: Workflow;
}

export interface SyncWorkflowResult {
  merged_meta: Workflow;
  api_graph: Record<string, unknown>;
  nodes: InspectedNode[];
  orphaned_parameters: WorkflowParam[];
  new_recommended_parameters: WorkflowParam[];
  warnings: string[];
  saved: boolean;
}

export interface WorkflowValidationIssue {
  severity: "error" | "warning" | "info";
  code: string;
  message: string;
  param_index?: number | null;
  param_key?: string | null;
  fixable?: boolean;
  fix?: Record<string, unknown> | null;
}

export interface WorkflowValidationResult {
  valid: boolean;
  has_errors: boolean;
  has_warnings: boolean;
  summary: {
    errors: number;
    warnings: number;
    infos: number;
  };
  issues: WorkflowValidationIssue[];
}

export interface UpdateInfo {
  upToDate?: boolean;
  noReleases?: boolean;
  error?: string;
  current?: string;
  latest?: string;
  releaseUrl?: string;
  downloadUrl?: string;
  checksumUrl?: string | null;
  assetName?: string | null;
  assetSize?: number | null;
  notes?: string;
  canSelfUpdate?: boolean;
  selfUpdateReason?: string | null;
}

export interface UpdateDownloadStatus {
  state: "idle" | "downloading" | "verifying" | "ready" | "applying" | "error";
  version?: string | null;
  downloaded_bytes: number;
  total_bytes: number;
  progress: number;
  staged_path?: string | null;
  error?: string | null;
}

export interface ForgehubBridge {
  backendUrl?: string;
  platform?: string;
  checkForUpdates?: () => Promise<UpdateInfo>;
  openExternal?: (url: string) => void;
  selectDirectory?: (defaultPath?: string) => Promise<{ canceled: boolean; path?: string }>;
  revealFile?: (filePath: string) => Promise<boolean>;
  openPath?: (dirPath: string) => Promise<boolean>;
  getSystemLocale?: () => Promise<string>;
  getZoom?: () => Promise<number>;
  setZoom?: (factor: number) => Promise<number>;
  zoomIn?: () => Promise<number>;
  zoomOut?: () => Promise<number>;
  zoomReset?: () => Promise<number>;
  onZoomChanged?: (cb: (factor: number) => void) => () => void;
  zipBuild?: (
    name: string,
    files: Array<{ name: string; path?: string; url?: string }>,
  ) => Promise<{ ok: boolean; path?: string; canceled?: boolean; error?: string }>;
}

export interface ChatChoice {
  label: string;
  send: string;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  thinking?: string;
  choices?: ChatChoice[];
  error?: boolean;
}

export interface ChatOptions {
  backend?: string;
  model?: string;
  max_tokens?: number;
  temperature?: number;
  thinking?: boolean;
}

export interface EnhancePromptParams {
  workflow_id: string;
  prompt: string;
  vl_preset?: string;
  seconds?: string | number | null;
  camera_tag?: string;
  style_tag?: string;
  style?: string;
  images?: string[];
  use_vision?: boolean;
  model?: string;
}

export interface EnhancePromptResult {
  prompt: string;
  enhanced_prompt: string;
  used_vision: boolean;
  warning?: string | null;
}

export interface EnhanceStoryboardSceneInput {
  prompt: string;
  seconds?: string | number | null;
  image?: string | null;
}

export interface EnhanceStoryboardParams {
  workflow_id: string;
  mode: "scene" | "all";
  target_scene_index?: number | null;
  global_prompt?: string;
  scenes: EnhanceStoryboardSceneInput[];
  vl_preset?: string;
  total_seconds?: string | number | null;
  style?: string;
  use_vision?: boolean | null;
  model?: string;
}

export interface EnhanceStoryboardResult {
  mode: "scene" | "all";
  target_scene_index?: number | null;
  global_prompt?: string | null;
  scenes: string[];
  used_vision: boolean;
  warning?: string | null;
}

export interface ChatResult {
  thinking: string;
  message: string;
  actions: Array<Record<string, unknown>>;
  choices?: ChatChoice[];
}

export interface ExecuteResult {
  prompt_id: string;
  status: string;
  batch_id?: string | null;
  total_count?: number;
}

export interface OutputFile {
  filename: string;
  subfolder: string;
  type: string;
  url: string;
  remote_url?: string; // original PE URL — reusable as chained input (~7d expiry)
  remote_deleted?: boolean;
  cost_usd?: number;
  thumb?: string;
  size?: number;
  mtime?: number;
  is_favorite?: boolean;
  favorited_at?: number | null;
  media_type?: string | null;
  job_id?: string | null;
  workflow_id?: string | null;
  workflow_name?: string | null;
  prompt_snippet?: string | null;
  meta_source?: string | null;
  tags?: string[];
  notes?: string;
  collection_ids?: string[];
  duration_s?: number | null;
  width?: number | null;
  height?: number | null;
  has_audio?: boolean | null;
  has_editor_project?: boolean;
}

export type LibrarySort =
  | "mtime_desc"
  | "mtime_asc"
  | "size_desc"
  | "duration_desc"
  | "duration_asc"
  | "name_asc"
  | "favorited_desc";
export type BatchNotesMode = "append" | "replace" | "clear";

export interface LibraryItem extends OutputFile {
  media_type: "image" | "video" | "audio" | "file" | string;
  is_favorite: boolean;
  workflow_id: string;
  workflow_name: string;
  prompt_snippet: string;
  meta_source: string;
  tags: string[];
  notes: string;
  collection_ids: string[];
}

export interface LibraryListResponse {
  items: LibraryItem[];
  total: number;
  limit: number;
  offset: number;
  has_more: boolean;
}

export interface LibraryWorkflowFacet {
  workflow_id: string;
  workflow_name: string;
  count: number;
}

export interface LibrarySubfolderFacet {
  subfolder: string;
  count: number;
}

export interface LibraryTagFacet {
  tag: string;
  count: number;
}

export interface LibraryCollectionFacet {
  collection_id: string;
  name: string;
  description: string;
  count: number;
}

export interface LibraryFacetsResponse {
  total: number;
  total_bytes: number;
  favorites: number;
  by_kind: Record<string, number>;
  workflows: LibraryWorkflowFacet[];
  subfolders: LibrarySubfolderFacet[];
  tags: LibraryTagFacet[];
  collections: LibraryCollectionFacet[];
  unlinked_count: number;
}

export interface RevealOutputResponse {
  path: string;
  revealed: boolean;
}

export interface LibraryExportRequest {
  destination_dir: string;
  scope: "items" | "favorites" | "collection";
  items?: Array<{ filename: string; subfolder: string }>;
  collection_id?: string;
  include_meta?: boolean;
  conflict?: "skip" | "rename";
}

export interface LibraryExportResponse {
  destination_dir: string;
  copied: number;
  skipped: number;
  errors: string[];
  total_bytes: number;
}

export interface LibraryTimelineDay {
  day: string;
  count: number;
}

export interface LibraryTimelineMonth {
  month: string;
  count: number;
  days: LibraryTimelineDay[];
}

export interface LibraryTimelineYear {
  year: number;
  count: number;
  months: LibraryTimelineMonth[];
}

export interface LibraryTimelineResponse {
  total: number;
  years: LibraryTimelineYear[];
}

export interface ReindexResponse {
  scanned: number;
  indexed: number;
  updated: number;
  removed: number;
  total: number;
}

export interface OutputListResponse {
  outputs: OutputFile[];
  total: number;
  limit: number;
  offset: number;
  has_more: boolean;
}

export interface OutputMetaEntry {
  filename: string;
  subfolder: string;
  workflow: string;
  prompt: string;
  prompt_expanded?: string;
  parameters: Record<string, unknown>;
  texts: Record<string, string>;
  created: string;
}

export interface OutputJobLookup {
  source: "job_store" | "embedded_meta" | "none";
  job: JobRecord | null;
  has_editor_project?: boolean;
  project_filename?: string | null;
}

export interface RunpodEndpoint {
  id: string;
  podId?: string;
  name: string;
  gpus: string;
  workers?: number;
  workersMin?: number | null;
  idleTimeout?: number | null;
  executionTimeout?: number | null;
  scalerType?: string | null;
  scalerValue?: number | null;
  flashboot?: boolean;
  costPerHr?: number | null;
  stopAt?: string | null;
  lastStartedAt?: string | null;
  uptimeSeconds?: number | null;
  createdAt?: string;
  kind?: "serverless" | "pod";
  status?: string;
  port8000?: boolean;
  networkVolumeId?: string;
  globalVolumeId?: string;
  networkVolumeName?: string;
  datacenter?: string;
}

export interface SystemTelemetry {
  gpu_name?: string | null;
  vram_total_mb?: number | null;
  vram_free_mb?: number | null;
  torch_vram_total_mb?: number | null;
  torch_vram_free_mb?: number | null;
  ram_total_mb?: number | null;
  ram_free_mb?: number | null;
  comfyui_version?: string | null;
  pytorch_version?: string | null;
  disk_vol_free_gb?: number | null;
  disk_vol_total_gb?: number | null;
  disk_tmp_free_gb?: number | null;
}

export interface JobLivePreview {
  seq: number;
  media_type: "image" | "video";
  mime_type: string;
  url?: string | null;
  step?: number | null;
  total_steps?: number | null;
  node_type?: string | null;
  updated_at?: number | null;
}

export interface JobProgress {
  stage?: string | null;
  node_id?: string | null;
  node_type?: string | null;
  step?: number | null;
  total_steps?: number | null;
  progress_pct?: number | null;
  nodes_done?: number | null;
  nodes_total?: number | null;
  message?: string | null;
  updated_at?: number | null;
  preview?: JobLivePreview | null;
  early_texts?: Record<string, string> | null;
}

export interface WorkflowLivePreviewConfig {
  enabled: boolean;
  mode: "auto" | "ws_binary" | "video_kj" | "intermediate";
  target_node_id?: string | null;
  model_input?: string;
  taehv_model?: string | null;
  intermediate_nodes?: string[];
  default_on?: boolean;
}

export interface RunpodPlatformHealth {
  kind: "serverless" | "pod";
  endpointId: string;
  reachable: boolean;
  comfyui?: "ready" | "booting" | "failed";
  comfyui_error?: string | null;
  error?: string;
  workers?: {
    idle?: number;
    initializing?: number;
    ready?: number;
    running?: number;
    throttled?: number;
  };
  jobs?: {
    inQueue?: number;
    inProgress?: number;
    completed?: number;
    failed?: number;
    retried?: number;
  };
  mode?: string;
  system?: SystemTelemetry | null;
}

export interface UpdateServerlessConfigRequest {
  endpoint_id?: string;
  workers_min?: number;
  workers_max?: number;
  idle_timeout?: number;
  execution_timeout?: number;
  scaler_type?: "QUEUE_DELAY" | "REQUEST_COUNT";
  scaler_value?: number;
  api_key?: string;
}

export interface UpdateServerlessConfigResponse {
  endpointId: string;
  workersMax?: number | null;
  workersMin?: number | null;
  idleTimeout?: number | null;
  executionTimeout?: number | null;
  scalerType?: string | null;
  scalerValue?: number | null;
}

export interface ServerlessPurgeQueueResponse {
  endpointId: string;
  removed: number;
  status: string;
}

export type PodActionType = "start" | "stop" | "restart";

export interface PodActionResponse {
  podId: string;
  action: PodActionType;
  status?: string;
}

export interface UpdatePodRequest {
  name?: string;
  stop_at?: string | null;
  api_key?: string;
}

export interface UpdatePodResponse {
  podId: string;
  name?: string | null;
  stopAt?: string | null;
}

export interface RunpodEndpointsResponse {
  endpoints: RunpodEndpoint[];
  warnings?: string[];
}

export type RunpodS3Mode = "auto" | "runpod_volume" | "cloudflare_r2" | "off";

export interface RunpodStorageDetection {
  found: boolean;
  endpointId: string;
  endpointName?: string;
  kind?: "serverless" | "pod" | "";
  networkVolumeId: string;
  globalVolumeId?: string;
  networkVolumeName?: string;
  datacenter: string;
  workers?: number | null;
  workersMin?: number | null;
  idleTimeout?: number | null;
  executionTimeout?: number | null;
  scalerType?: string | null;
  scalerValue?: number | null;
  podId?: string | null;
  status?: string | null;
  costPerHr?: number | null;
  stopAt?: string | null;
  warnings?: string[];
}

export interface RunpodWorkersUpdateResponse {
  endpointId: string;
  workersMax: number;
  workersMin?: number | null;
}

export interface RunpodVolume {
  id: string;
  name: string;
  datacenter?: string;
  dataCenterId?: string;
  size?: number;
  storageTier?: string;
  s3Supported?: boolean;
  s3Endpoint?: string;
  profiles?: string[];
  createdAt?: string;
  costCenter?: string;
  measuredBytes?: number | null;
  objectCount?: number | null;
  measuredAt?: string | null;
  billedMonthUsd?: number | null;
}

export interface RunpodGlobalVolume {
  id: string;
  name: string;
  sizeBytes?: number | null;
  createdAt?: string;
  createdByUserId?: string;
  profiles?: string[];
  measuredBytes?: number | null;
  objectCount?: number | null;
  measuredAt?: string | null;
}

export interface RunpodDockerTag {
  tag: string;
  image: string;
  lastUpdated?: string;
  sizeBytes?: number | null;
}

export interface RunpodCpuTemplate {
  id: string;
  name: string;
  image: string;
  disk?: number;
  official?: boolean;
}

export interface RunpodRegistry {
  id: string;
  name: string;
}

export interface RunpodBillingRecord {
  startTime: string;
  endTime: string;
  total: number;
  gpuCloud: number;
  cpuCloud: number;
  endpoint: number;
  serverless: number;
  storage: number;
  globalVolumes: number;
  cluster: number;
}

export interface RunpodBillingResponse {
  records: RunpodBillingRecord[];
  totals: RunpodBillingRecord;
  query: {
    startTime: string;
    endTime: string;
    bucketSize: string;
  };
  recordCount: number;
}

export interface RunpodDockerTagsResponse {
  repository: string;
  prefix: string;
  tags: RunpodDockerTag[];
}

export interface RunpodHardwareGpu {
  id: string;
  displayName: string;
  memoryInGb?: number | null;
  pricePerHr?: number | null;
  stockStatus: string;
  available: boolean;
  poolId?: string | null;
}

export interface RunpodServerlessPool {
  id: string;
  poolId: string;
  displayName: string;
  gpuNames: string[];
  gpuCount: number;
  memoryInGb?: number | null;
  pricePerHr?: number | null;
  stockStatus: string;
  available: boolean;
  generation: "latest" | "previous";
  pro: boolean;
}

export interface RunpodHardwareCpu {
  id: string;
  group?: string;
  displayName: string;
  vcpuCount?: number | null;
  ramGbPerVcpu?: number | null;
  pricePerVcpu?: number | null;
  pricePerHr?: number | null;
  stockStatus: string;
  available: boolean;
}

export interface RunpodHardwareCatalog {
  product: "pod" | "serverless";
  datacenterId: string;
  gpus: RunpodHardwareGpu[];
  cpus: RunpodHardwareCpu[];
  serverlessPools: RunpodServerlessPool[];
  warnings?: string[];
}

export interface RunpodDatacenterInfo {
  id: string;
  name: string;
  region: string;
  globalNetwork: boolean;
  s3Supported: boolean;
  networkVolumeTypes: string[];
  networkVolumePrice: Record<string, number>;
  gpuAvailability: RunpodHardwareGpu[];
  cpuAvailability?: RunpodHardwareCpu[];
  hasCpu?: boolean;
}

export interface RunpodServerlessWorker {
  id: string;
  status: string;
  gpuType?: string;
  startedAt?: string;
}

export interface RunpodPopulateTask {
  podId: string;
  podName: string;
  networkVolumeId: string;
  globalVolumeId?: string;
  volumeType?: "network" | "global";
  profiles: string;
  autoTerminate: boolean;
  phase: "booting" | "populating" | "terminating" | "completed" | "partial" | "failed" | "cancelled";
  terminated: boolean;
  prep?: {
    status?: string;
    total?: number;
    downloaded?: number;
    skipped?: number;
    failed?: number;
    failed_models?: string[];
    current_file?: string | null;
    resuming?: boolean;
    file_pct?: number | null;
    speed?: string | null;
    eta?: string | null;
    overall_pct?: number;
    error?: string | null;
  } | null;
  logs: string[];
  error?: string | null;
  startedAt: string;
  updatedAt: string;
}

export type DataDirSource = "default" | "config" | "cli" | "env" | "fallback";

export type TranslatorProvider = "google_free" | "google_cloud" | "gemini" | "llm";

export interface PromptTranslation {
  native_lang: string;
  native_prompt: string;
  english_prompt: string;
  provider?: string;
}

export interface TranslateRequest {
  text: string;
  source_lang: string;
  target_lang: string;
  provider?: TranslatorProvider;
  preserve_tokens?: boolean;
  images?: string[];
  api_key?: string;
  model?: string;
}

export interface GeminiModelOption {
  id: string;
  display_name: string;
}

export interface TranslateResponse {
  translated_text: string;
  provider: string;
  source_lang: string;
  target_lang: string;
  cached?: boolean;
  detected_lang?: string | null;
  monthly_chars_used?: number | null;
  warning?: string | null;
}

export interface DescribeImageRequest {
  image: string;
  workflow_id?: string;
  preset_prompt?: string;
  custom_instruction?: string;
}

export interface DescribeImageResponse {
  description: string;
  model: string;
  endpoint_id: string;
}

export type BrowserLaunchMode = "default" | "app" | "custom" | "none";

export interface ForgeHubSettings {
  app_version?: string;
  runpod_endpoint_id: string;
  runpod_api_key_set: boolean;
  comfy_cloud_api_key_set?: boolean;
  comfy_cloud_base_url?: string;
  comfy_cloud_send_partner_key?: boolean;
  comfy_cloud_remote_cleanup?: RemoteMediaCleanup;
  chat_base_url?: string;
  chat_llm_url: string;
  chat_llm_model: string;
  chat_llm_key_set: boolean;
  enhancer_send_images?: boolean;
  favorite_workflows?: string[];
  favorites_only_default?: boolean;
  lang?: "en" | "it" | "es" | "pt";
  outputs_pagination_mode?: "continuous" | "paged";
  outputs_page_size?: number;
  batch_confirm_threshold?: number;
  outputs_hidden?: boolean;
  collapsed_groups?: string[];
  last_workflow_id?: string;
  runpod_s3_mode?: RunpodS3Mode;
  runpod_s3_endpoint?: string;
  runpod_s3_region?: string;
  runpod_s3_cleanup_after_download?: boolean;
  runpod_s3_access_id_set: boolean;
  runpod_s3_access_secret_set: boolean;
  runpod_s3_bucket: string;
  runpod_s3_datacenter: string;
  batch_concurrency?: number;
  translator_native_lang?: string;
  translator_provider?: TranslatorProvider;
  translator_google_cloud_key_set?: boolean;
  translator_gemini_api_key_set?: boolean;
  translator_gemini_model?: string;
  translator_gcloud_monthly_chars?: number;
  browser_mode?: BrowserLaunchMode;
  browser_executable?: string;
  browser_args?: string;
  hf_token_set?: boolean;
  github_token_set?: boolean;
  hf_fast_transfer?: boolean;
  runpod_registry_id?: string;
  runpod_default_container_disk_gb?: number;
  runpod_default_min_cuda?: string;
  runpod_default_datacenter?: string;
  runpod_default_model_profiles?: string[];
  runpod_default_sv_workers_max?: number;
  runpod_default_sv_idle_timeout?: number;
  runpod_default_sv_exec_timeout?: number;
  runpod_default_sv_flashboot?: boolean;
  runpod_low_balance_warn_days?: number;
  data_dir?: string;
  default_data_dir?: string;
  configured_data_dir?: string;
  cli_data_dir?: string;
  data_dir_source?: DataDirSource;
  data_dir_fallback?: boolean;
  data_dir_requested?: string;
  data_dir_fallback_reason?: string;
  data_dir_generation?: number;
}

export interface StorageCategoryStats {
  files: number;
  bytes: number;
}

export interface StorageCleanupSummary {
  data_dir: string;
  storage_dir: string;
  has_active_work: boolean;
  categories: {
    outputs: StorageCategoryStats;
    uploads: StorageCategoryStats;
    thumbs: StorageCategoryStats;
    database: StorageCategoryStats & { jobs: number; batches: number };
    settings: StorageCategoryStats & { exists: boolean };
  };
  favorites?: { items: number; files: number; bytes: number };
  totals_keep_settings: StorageCategoryStats;
  totals_reset_all: StorageCategoryStats;
  totals_preserve_favorites_keep_settings?: StorageCategoryStats;
  totals_preserve_favorites_reset_all?: StorageCategoryStats;
}

export interface StorageCleanupResult {
  deleted_files: number;
  deleted_bytes: number;
  skipped_errors: string[];
  keep_settings: boolean;
  preserve_favorites?: boolean;
  preserved_favorites?: number;
  settings: ForgeHubSettings;
}

export interface ExecutionStatus {
  prompt_id: string;
  status: string;
  outputs: OutputFile[];
  texts?: Record<string, string>;
  error?: string;
  remote_status?: string;
  elapsed_ms?: number;
  cost_usd?: number | null;
  bytes_downloaded?: number | null;
  bytes_total?: number | null;
  files_done?: number | null;
  files_total?: number | null;
}

export interface JobOutput extends OutputFile {
  media_type?: "image" | "video" | "audio" | "file" | string;
  exists?: boolean;
}

export interface JobRecord {
  job_id: string;
  workflow_id: string;
  workflow_name: string;
  endpoint_id: string;
  status: "queued" | "in_progress" | "downloading" | "success" | "error" | "cancelled" | string;
  remote_status?: string | null;
  created_at: number;
  started_at?: number | null;
  finished_at?: number | null;
  elapsed_ms?: number | null;
  batch_wait_ms?: number | null;
  delay_ms?: number | null;
  execution_ms?: number | null;
  download_ms?: number | null;
  cost_usd?: number | null;
  error?: string | null;
  parameters: Record<string, unknown>;
  parameters_expanded: Record<string, unknown>;
  inputs: Record<string, unknown>;
  texts: Record<string, string>;
  total_download_bytes: number;
  bytes_downloaded: number;
  bytes_total?: number | null;
  files_done: number;
  files_total: number;
  outputs: JobOutput[];
  batch_id?: string | null;
  batch_index?: number | null;
  batch_total?: number | null;
  prompt_translation?: PromptTranslation | null;
  progress?: JobProgress | null;
}

export type JobSort = "newest" | "oldest" | "cost_desc" | "duration_desc";

export interface JobListResponse {
  jobs: JobRecord[];
  total: number;
  limit?: number;
  offset?: number;
  has_more?: boolean;
}

export interface BatchRecord {
  batch_id: string;
  workflow_id: string;
  workflow_name: string;
  endpoint_id: string;
  status: "running" | "completed" | "cancelled" | "error" | string;
  total_count: number;
  submitted_count: number;
  completed_count: number;
  failed_count: number;
  cancelled_count: number;
  active_count: number;
  max_in_flight: number;
  created_at: number;
  finished_at?: number | null;
  error?: string | null;
}

export interface BatchListResponse {
  batches: BatchRecord[];
  total: number;
}

export interface VideoProbeItem {
  filename: string;
  subfolder: string;
  file_type?: "output" | "input";
  media_type?: "video" | "image" | "audio";
  duration_s: number;
  width: number;
  height: number;
  fps: number;
  video_codec: string;
  has_audio: boolean;
  audio_codec: string;
  sample_rate: number;
  size_bytes: number;
  error?: string | null;
}

export interface VideoProbeResponse {
  items: VideoProbeItem[];
}

export type SegmentDirection = "normal" | "reverse" | "boomerang";
export type TransitionType =
  | "none"
  | "fade"
  | "fadeblack"
  | "wipeleft"
  | "wiperight"
  | "slideleft"
  | "dissolve";
export type SegmentMediaKind = "video" | "image";
export type KenBurnsEffect = "none" | "zoom_in" | "zoom_out" | "pan_left" | "pan_right";
export type TextOverlayPosition = "top" | "center" | "bottom";
export type EditorOutputFormat = "mp4" | "webm" | "gif" | "webp";
export type HwAccelMode = "auto" | "cpu" | "nvenc" | "amf" | "qsv" | "vaapi";

export interface VideoTextOverlayPayload {
  text: string;
  position: TextOverlayPosition;
  font_size: number;
  color: string;
  bg_opacity: number;
}

export interface EditorAudioTrackPayload {
  filename: string;
  subfolder: string;
  file_type?: "output" | "input";
  start_offset_s: number;
  trim_start_s: number;
  trim_end_s?: number | null;
  volume: number;
  loop: boolean;
  fade_in_s: number;
  fade_out_s: number;
  duck_video_audio: number;
}

export interface EditorCapabilitiesResponse {
  hw_encoders: string[];
  default_hw: string;
  formats: string[];
}

export interface VideoTransitionPayload {
  type: TransitionType;
  duration_s: number;
}

export interface VideoEditSegmentPayload {
  filename: string;
  subfolder: string;
  media_kind?: SegmentMediaKind;
  start_s: number;
  end_s?: number | null;
  mute?: boolean;
  speed?: number;
  direction?: SegmentDirection;
  volume?: number;
  fade_in_s?: number;
  fade_out_s?: number;
  ken_burns?: KenBurnsEffect;
  text_overlay?: VideoTextOverlayPayload | null;
  transition_out?: VideoTransitionPayload | null;
}

export interface EditorVideoRef {
  filename: string;
  subfolder: string;
  file_type?: "output" | "input";
}

export interface EditorTrimDraftPayload {
  in_s: number;
  out_s: number;
  mute: boolean;
}

export interface EditorExportSettingsPayload {
  output_filename: string;
  save_to_outputs: boolean;
  subfolder: string;
  mode: "reencode" | "copy";
  format: EditorOutputFormat;
  quality: "high" | "balanced" | "compact";
  resolution: "auto" | "first" | "1080p" | "720p";
  fit_mode: "contain" | "cover";
  include_audio: boolean;
  hw_accel?: HwAccelMode;
}

export interface EditorProjectPayload {
  app?: string;
  type?: string;
  schema_version?: number;
  project_name: string;
  saved_at?: string;
  rendered_output?: EditorVideoRef | null;
  active_source?: EditorVideoRef | null;
  sources: EditorVideoRef[];
  trim_drafts: Record<string, EditorTrimDraftPayload>;
  segments: VideoEditSegmentPayload[];
  audio_track?: EditorAudioTrackPayload | null;
  export_settings: EditorExportSettingsPayload;
}

export interface EditorProjectSummary {
  project_id: string;
  name: string;
  source_kind: "autosave" | "draft" | "output_file";
  thumbnail?: string | null;
  segment_count: number;
  total_duration_s: number;
  updated_at: number;
  created_at: number;
  output_filename?: string | null;
  output_subfolder: string;
  project_filename?: string | null;
  missing_count: number;
}

export interface EditorProjectListResponse {
  autosave: EditorProjectSummary | null;
  drafts: EditorProjectSummary[];
  output_projects: EditorProjectSummary[];
}

export interface EditorProjectLoadResponse {
  project_id?: string | null;
  name: string;
  source_kind: "autosave" | "draft" | "output_file" | "imported";
  project: EditorProjectPayload;
  resolved_sources: OutputFile[];
  missing_files: EditorVideoRef[];
}

export interface VideoRenderRequest {
  segments: VideoEditSegmentPayload[];
  output_filename?: string;
  save_to_outputs?: boolean;
  subfolder?: string;
  mode?: "reencode" | "copy";
  format?: EditorOutputFormat;
  quality?: "high" | "balanced" | "compact";
  resolution?: "auto" | "first" | "1080p" | "720p";
  fit_mode?: "contain" | "cover";
  include_audio?: boolean;
  hw_accel?: HwAccelMode;
  audio_track?: EditorAudioTrackPayload | null;
  project?: EditorProjectPayload | null;
}

export interface VideoRenderStatus {
  render_id: string;
  status: "queued" | "running" | "success" | "error" | "cancelled";
  progress: number;
  elapsed_ms: number;
  total_duration_s: number;
  output_filename: string;
  subfolder: string;
  save_to_outputs: boolean;
  output?: LibraryItem | null;
  download_url?: string | null;
  project_filename?: string | null;
  project_download_url?: string | null;
  notice?: string | null;
  error?: string | null;
}

export interface VideoExtractFrameRequest {
  filename: string;
  subfolder?: string;
  time_s: number;
  save_to_outputs?: boolean;
  output_subfolder?: string;
  output_filename?: string;
}

export interface VideoExtractFrameResponse {
  filename: string;
  subfolder: string;
  width: number;
  height: number;
  time_s: number;
  save_to_outputs: boolean;
  url: string;
  download_url: string;
  output?: LibraryItem | null;
}

export type WildcardSource = "user" | "garage" | "bundled";

export interface WildcardTreeEntry {
  key: string;
  token: string;
  source: WildcardSource;
  overridden: boolean;
  readonly: boolean;
  file: string;
  rel_file: string;
  format: "yaml" | "txt" | string;
  count: number;
  base_source?: WildcardSource | null;
  base_count?: number | null;
}

export interface WildcardTreeCounts {
  total: number;
  user: number;
  overrides: number;
  garage: number;
  bundled: number;
}

export interface WildcardTreeResponse {
  entries: WildcardTreeEntry[];
  counts: WildcardTreeCounts;
  user_dir: string;
}

export interface WildcardItem {
  text: string;
  weight: number;
  raw?: string;
}

export interface WildcardUsedBy {
  wildcards: string[];
  workflows: Array<{ id: string; name: string; field: string }>;
}

export interface WildcardEntryDetail {
  key: string;
  token: string;
  source: WildcardSource;
  overridden: boolean;
  readonly: boolean;
  file: string;
  rel_file: string;
  format: "yaml" | "txt" | string;
  items: WildcardItem[];
  base_source?: WildcardSource | null;
  base_items?: WildcardItem[] | null;
  used_by: WildcardUsedBy;
}

export interface WildcardFileResponse {
  path: string;
  rel_path: string;
  source: WildcardSource;
  readonly: boolean;
  format: "yaml" | "txt" | string;
  content: string;
}

export interface WildcardValidateResponse {
  valid: boolean;
  errors: string[];
  warnings: string[];
  keys: string[];
  duplicate_count: number;
}

export interface WildcardPreviewSample {
  seed: number;
  text: string;
  unresolved: string[];
}

export interface WildcardPreviewResponse {
  samples: WildcardPreviewSample[];
  has_unresolved: boolean;
}

export interface WildcardImportResponse {
  imported: string[];
  skipped: string[];
  renamed: Record<string, string>;
  errors: string[];
}

export interface WildcardExportResponse {
  filename: string;
  mime: string;
  content: string;
}

export interface WildcardAiGenerateResponse {
  items: WildcardItem[];
  raw_count: number;
}

export class ForgeHubClient {
  // Empty baseUrl = same-origin relative URLs (GUI served by the backend itself).
  private baseUrl: string;
  private dataDirGeneration = 1;

  constructor(baseUrl: string = "") {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  // Media URLs come back relative ("/outputs/...") — absolutize them so they
  // also work when the UI is loaded from file:// in the packaged app.
  abs(url: string): string {
    return url.startsWith("/") ? `${this.baseUrl}${url}` : url;
  }

  private absMediaUrl(url: string, mtime?: number): string {
    let full = this.abs(url);
    if (mtime != null && Number.isFinite(mtime) && mtime > 0 && !/[?&]v=/.test(full)) {
      const sep = full.includes("?") ? "&" : "?";
      full = `${full}${sep}v=${Math.round(mtime * 1000)}`;
    }
    if (this.dataDirGeneration > 1 && !/[?&]g=/.test(full)) {
      const sep = full.includes("?") ? "&" : "?";
      full = `${full}${sep}g=${this.dataDirGeneration}`;
    }
    return full;
  }

  private absThumb(url: string | undefined, mtime?: number): string | undefined {
    if (!url) return undefined;
    return this.absMediaUrl(url, mtime);
  }

  private absOutputItem<T extends OutputFile>(o: T): T {
    const qs = o.subfolder ? `?subfolder=${encodeURIComponent(o.subfolder)}` : "";
    const fallbackThumb =
      o.type === "output" && /\.(mp4|webm|mov|png|jpg|jpeg|webp|gif)$/i.test(o.filename)
        ? `/outputs/${encodeURIComponent(o.filename)}/thumb${qs}`
        : undefined;
    const rawThumb = o.thumb || fallbackThumb;
    return {
      ...o,
      url: this.absMediaUrl(o.url, o.mtime),
      thumb: this.absThumb(rawThumb, o.mtime),
    };
  }

  private absOutputs<T extends OutputFile>(outputs: T[] | undefined): T[] {
    return (outputs ?? []).map((o) => this.absOutputItem(o));
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...init?.headers,
      },
    });
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`${response.status}: ${text}`);
    }
    return response.json() as Promise<T>;
  }

  async getConfig() {
    const cfg = await this.request<{
      app_version?: string;
      workflow_dir: string;
      chat_enabled?: boolean;
      enhancer_send_images?: boolean;
      favorite_workflows?: string[];
      favorites_only_default?: boolean;
      data_dir?: string;
      default_data_dir?: string;
      data_dir_source?: DataDirSource;
      data_dir_fallback?: boolean;
      data_dir_requested?: string;
      data_dir_fallback_reason?: string;
      data_dir_generation?: number;
    }>("/config");
    if (typeof cfg.data_dir_generation === "number") {
      this.dataDirGeneration = cfg.data_dir_generation;
    }
    return cfg;
  }

  async getEndpointCapabilities(endpointId = "", refresh = false): Promise<{
    endpoint_id: string;
    v2_only: boolean;
    capabilities: string[];
    api_version: number;
    reachable: boolean;
  }> {
    const qs = new URLSearchParams();
    if (endpointId) qs.set("endpoint_id", endpointId);
    if (refresh) qs.set("refresh", "true");
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.request(`/runpod/endpoint-capabilities${suffix}`);
  }

  async listUpstreamWorkflows(
    repo = "huchukato/ForgeHub",
    branch = "main",
  ): Promise<{ repo: string; branch: string; workflows: UpstreamWorkflowItem[] }> {
    const qs = new URLSearchParams({ repo, branch });
    return this.request(`/workflows/upstream/list?${qs.toString()}`);
  }

  async previewImportV1(body: {
    source: "upstream" | "upload";
    repo?: string;
    branch?: string;
    path?: string;
    filename?: string;
    workflow?: Record<string, unknown>;
    meta?: Record<string, unknown> | null;
  }): Promise<ImportV1PreviewResponse> {
    return this.request("/workflows/import-v1/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async applyImportV1(body: {
    workflow: Record<string, unknown>;
    meta?: Record<string, unknown> | null;
    workflow_id?: string;
    filename_stem?: string;
    mode: "save_v1" | "save_v1_and_v2" | "save_v2_only";
    v2_target_id?: string;
    v2_name?: string;
  }): Promise<ImportV1ApplyResponse> {
    return this.request("/workflows/import-v1/apply", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async getSettings(): Promise<ForgeHubSettings> {
    const s = await this.request<ForgeHubSettings>("/settings");
    if (typeof s.data_dir_generation === "number") {
      this.dataDirGeneration = s.data_dir_generation;
    }
    return s;
  }

  async getBalances(force = false, provider?: BalanceProvider): Promise<AccountBalancesResponse> {
    const qs = `?force=${force ? "true" : "false"}${provider ? `&provider=${provider}` : ""}`;
    return this.request<AccountBalancesResponse>(`/balances${qs}`);
  }

  async saveSettings(
    body: Partial<ForgeHubSettings> & {
      runpod_api_key?: string;
      comfy_cloud_api_key?: string;
      comfy_cloud_base_url?: string;
      chat_llm_key?: string;
      runpod_s3_access_id?: string;
      runpod_s3_access_secret?: string;
      translator_google_cloud_key?: string;
      translator_gemini_api_key?: string;
      hf_token?: string;
      github_token?: string;
      hf_fast_transfer?: boolean;
      runpod_registry_id?: string;
      runpod_default_container_disk_gb?: number;
      runpod_default_min_cuda?: string;
      runpod_default_datacenter?: string;
      runpod_default_model_profiles?: string[];
      runpod_default_sv_workers_max?: number;
      runpod_default_sv_idle_timeout?: number;
      runpod_default_sv_exec_timeout?: number;
      runpod_default_sv_flashboot?: boolean;
      runpod_low_balance_warn_days?: number;
    }
  ): Promise<ForgeHubSettings> {
    const s = await this.request<ForgeHubSettings>("/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (typeof s.data_dir_generation === "number") {
      this.dataDirGeneration = s.data_dir_generation;
    }
    return s;
  }

  async listNetworkVolumes(): Promise<{
    volumes: Array<{
      id: string;
      name?: string;
      datacenter?: string;
      size?: number;
      s3Supported?: boolean;
      s3Endpoint?: string;
    }>;
  }> {
    return this.request("/runpod/volumes");
  }

  async testS3Connection(body?: {
    mode?: RunpodS3Mode;
    endpoint?: string;
    bucket?: string;
    datacenter?: string;
    region?: string;
    access_id?: string;
    access_secret?: string;
  }): Promise<{ ok: boolean; status?: number | null; endpoint?: string; bucket?: string; region?: string; error?: string }> {
    return this.request("/settings/s3/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body ?? {}),
    });
  }

  async testComfyCloud(body?: {
    api_key?: string;
    base_url?: string;
  }): Promise<{ ok: boolean; base_url: string; user?: Record<string, unknown> }> {
    return this.request<{ ok: boolean; base_url: string; user?: Record<string, unknown> }>(
      "/comfy-cloud/test",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body ?? {}),
      },
    );
  }

  async listComfyCloudWorkflows(directory = "workflows/"): Promise<{ workflows: ComfyCloudRemoteWorkflow[] }> {
    const qs = new URLSearchParams({ directory });
    return this.request<{ workflows: ComfyCloudRemoteWorkflow[] }>(`/comfy-cloud/workflows?${qs}`);
  }

  async downloadComfyCloudWorkflow(path: string, fetchObjectInfo = true): Promise<InspectWorkflowResult> {
    return this.request<InspectWorkflowResult>("/comfy-cloud/workflows/download", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path, fetch_object_info: fetchObjectInfo }),
    });
  }

  async syncComfyCloudWorkflow(workflowId: string, apply = false): Promise<SyncWorkflowResult> {
    return this.request<SyncWorkflowResult>(
      `/comfy-cloud/workflows/${encodeURIComponent(workflowId)}/sync`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apply }),
      },
    );
  }

  async deleteComfyCloudRemoteWorkflow(path: string): Promise<{ deleted: boolean; path: string }> {
    return this.request<{ deleted: boolean; path: string }>("/comfy-cloud/workflows/remote", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path }),
    });
  }

  async inspectWorkflow(body: {
    workflow: Record<string, unknown>;
    provider: "runpod" | "comfy_cloud";
    name?: string;
    remote_source_path?: string;
    use_comfy_object_info?: boolean;
  }): Promise<InspectWorkflowResult> {
    return this.request<InspectWorkflowResult>("/workflows/inspect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async validateWorkflow(body: {
    workflow: Record<string, unknown>;
    meta: Record<string, unknown>;
  }): Promise<WorkflowValidationResult> {
    return this.request<WorkflowValidationResult>("/workflows/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async inspectExistingWorkflow(workflowId: string): Promise<InspectWorkflowResult> {
    return this.request<InspectWorkflowResult>(
      `/workflows/${encodeURIComponent(workflowId)}/inspect`,
    );
  }

  async cloneWorkflow(
    workflowId: string,
    body?: { name?: string; id?: string },
  ): Promise<{ workflow: Record<string, unknown>; meta: Workflow; migration_report?: MigrationReport }> {
    return this.request<{ workflow: Record<string, unknown>; meta: Workflow; migration_report?: MigrationReport }>(
      `/workflows/${encodeURIComponent(workflowId)}/clone`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body ?? {}),
      },
    );
  }

  async createCustomWorkflow(body: {
    workflow: Record<string, unknown>;
    meta: Record<string, unknown>;
    overwrite?: boolean;
  }): Promise<Workflow> {
    return this.request<Workflow>("/workflows/custom", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async updateCustomWorkflow(
    workflowId: string,
    body: { meta: Record<string, unknown>; workflow?: Record<string, unknown> },
  ): Promise<Workflow> {
    return this.request<Workflow>(`/workflows/custom/${encodeURIComponent(workflowId)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async deleteCustomWorkflow(
    workflowId: string,
    deleteRemote = false,
  ): Promise<{ deleted: boolean; workflow_id: string; remote_deleted: boolean }> {
    const qs = new URLSearchParams({ delete_remote: deleteRemote ? "true" : "false" });
    return this.request<{ deleted: boolean; workflow_id: string; remote_deleted: boolean }>(
      `/workflows/custom/${encodeURIComponent(workflowId)}?${qs}`,
      { method: "DELETE" },
    );
  }

  async setDataDir(dataDir: string, opts?: { copySettings?: boolean }): Promise<ForgeHubSettings> {
    const s = await this.request<ForgeHubSettings>("/settings/data-dir", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        data_dir: dataDir,
        copy_settings: opts?.copySettings ?? true,
      }),
    });
    if (typeof s.data_dir_generation === "number") {
      this.dataDirGeneration = s.data_dir_generation;
    }
    return s;
  }

  async getStorageCleanupSummary(): Promise<StorageCleanupSummary> {
    return this.request<StorageCleanupSummary>("/settings/storage/cleanup-summary");
  }

  async cleanupStorage(opts: {
    confirm: string;
    keepSettings: boolean;
    preserveFavorites?: boolean;
  }): Promise<StorageCleanupResult> {
    const res = await this.request<StorageCleanupResult>("/settings/storage/cleanup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        confirm: opts.confirm,
        keep_settings: opts.keepSettings,
        preserve_favorites: opts.preserveFavorites ?? false,
      }),
    });
    if (typeof res.settings?.data_dir_generation === "number") {
      this.dataDirGeneration = res.settings.data_dir_generation;
    }
    return res;
  }

  previewUrl(jobId: string, seq?: number, download = false): string {
    const params = new URLSearchParams();
    if (seq != null) params.set("seq", String(seq));
    if (download) params.set("download", "1");
    const qs = params.toString() ? `?${params.toString()}` : "";
    return `${this.baseUrl}/jobs/${encodeURIComponent(jobId)}/preview${qs}`;
  }

  async getRunpodEndpoints(
    opts?: string | { apiKey?: string; includeStopped?: boolean },
  ): Promise<RunpodEndpointsResponse> {
    const params = new URLSearchParams();
    if (typeof opts === "string") {
      if (opts) params.set("api_key", opts);
    } else if (opts) {
      if (opts.apiKey) params.set("api_key", opts.apiKey);
      if (opts.includeStopped) params.set("include_stopped", "true");
    }
    const qs = params.toString() ? `?${params.toString()}` : "";
    const data = await this.request<RunpodEndpointsResponse>(`/runpod/endpoints${qs}`);
    return { endpoints: data.endpoints ?? [], warnings: data.warnings };
  }

  async getRunpodEndpointHealth(endpointId?: string, force = false): Promise<RunpodPlatformHealth> {
    const params = new URLSearchParams();
    if (endpointId) params.set("endpoint_id", endpointId);
    if (force) params.set("force", "true");
    const qs = params.toString() ? `?${params.toString()}` : "";
    return this.request<RunpodPlatformHealth>(`/runpod/endpoint-health${qs}`);
  }

  async updateServerlessConfig(
    body: UpdateServerlessConfigRequest,
  ): Promise<UpdateServerlessConfigResponse> {
    return this.request<UpdateServerlessConfigResponse>("/runpod/serverless/config", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async purgeServerlessQueue(
    endpointId?: string,
    apiKey?: string,
  ): Promise<ServerlessPurgeQueueResponse> {
    return this.request<ServerlessPurgeQueueResponse>("/runpod/serverless/purge-queue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint_id: endpointId || "",
        api_key: apiKey || undefined,
      }),
    });
  }

  async podAction(podId: string, action: PodActionType, apiKey?: string): Promise<PodActionResponse> {
    return this.request<PodActionResponse>(`/runpod/pods/${encodeURIComponent(podId)}/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, api_key: apiKey || undefined }),
    });
  }

  async updatePod(podId: string, body: UpdatePodRequest): Promise<UpdatePodResponse> {
    return this.request<UpdatePodResponse>(`/runpod/pods/${encodeURIComponent(podId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async freePodVram(endpointId?: string): Promise<{ freed: boolean; system?: SystemTelemetry }> {
    return this.request("/runpod/pod/free", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint_id: endpointId || "" }),
    });
  }

  async getPodLogs(endpointId?: string, tail = 200): Promise<{ lines: string[]; prep?: unknown }> {
    const params = new URLSearchParams();
    if (endpointId) params.set("endpoint_id", endpointId);
    params.set("tail", String(tail));
    return this.request(`/runpod/pod/logs?${params.toString()}`);
  }

  podLogsStreamUrl(endpointId?: string): string {
    const params = new URLSearchParams();
    if (endpointId) params.set("endpoint_id", endpointId);
    const qs = params.toString() ? `?${params.toString()}` : "";
    return `${this.baseUrl}/runpod/pod/logs/stream${qs}`;
  }

  async listRunpodServerlessWorkers(endpointId: string): Promise<{ workers: RunpodServerlessWorker[] }> {
    return this.request<{ workers: RunpodServerlessWorker[] }>(
      `/runpod/serverless/${encodeURIComponent(endpointId)}/workers`,
    );
  }

  async getRunpodServerlessWorkerLogs(
    endpointId: string,
    workerId: string,
    tail = 200,
  ): Promise<{ lines: string[]; workerId: string; endpointId: string }> {
    return this.request(
      `/runpod/serverless/${encodeURIComponent(endpointId)}/workers/${encodeURIComponent(workerId)}/logs?tail=${tail}`,
    );
  }

  serverlessWorkerLogsStreamUrl(endpointId: string, workerId: string): string {
    return `${this.baseUrl}/runpod/serverless/${encodeURIComponent(endpointId)}/workers/${encodeURIComponent(workerId)}/logs/stream`;
  }

  async triggerPodModelUpdate(body: {
    endpoint_id?: string;
    profiles?: string;
    missing_only?: boolean;
    dry_run?: boolean;
    prune_models?: boolean;
    clean_cache?: boolean;
  }): Promise<{ started: boolean; state?: Record<string, unknown> }> {
    return this.request("/runpod/pod/update-models", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async getPodMaintenanceStatus(endpointId?: string): Promise<Record<string, unknown>> {
    const params = new URLSearchParams();
    if (endpointId) params.set("endpoint_id", endpointId);
    const qs = params.toString() ? `?${params.toString()}` : "";
    return this.request(`/runpod/pod/update-models/status${qs}`);
  }

  async createRunpodPod(spec: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.request("/runpod/pods", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ spec }),
    });
  }

  async createRunpodServerless(spec: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.request("/runpod/serverless", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ spec }),
    });
  }

  async renameRunpodServerless(endpointId: string, name: string): Promise<unknown> {
    return this.request(`/runpod/serverless/${encodeURIComponent(endpointId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
  }

  async deleteRunpodServerless(endpointId: string, confirmName: string): Promise<unknown> {
    return this.request(`/runpod/serverless/${encodeURIComponent(endpointId)}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirm_name: confirmName }),
    });
  }

  async getRunpodManifests(): Promise<{ profiles: Array<{ name: string; estimate: string }> }> {
    return this.request("/runpod/manifests");
  }

  async getRunpodDockerTags(force = false): Promise<RunpodDockerTagsResponse> {
    const qs = force ? "?force=true" : "";
    return this.request<RunpodDockerTagsResponse>(`/runpod/docker-tags${qs}`);
  }

  async getRunpodHardwareCatalog(
    product: "pod" | "serverless",
    datacenterId = "",
    force = false,
  ): Promise<RunpodHardwareCatalog> {
    const params = new URLSearchParams({ product });
    if (datacenterId) params.set("datacenter_id", datacenterId);
    if (force) params.set("force", "true");
    return this.request<RunpodHardwareCatalog>(`/runpod/catalog/hardware?${params.toString()}`);
  }

  async getRunpodDatacenters(force = false): Promise<{ dataCenters: RunpodDatacenterInfo[] }> {
    const qs = force ? "?force=true" : "";
    return this.request<{ dataCenters: RunpodDatacenterInfo[] }>(`/runpod/catalog/datacenters${qs}`);
  }

  async getRunpodCpuTemplates(force = false): Promise<{ templates: RunpodCpuTemplate[] }> {
    const qs = force ? "?force=true" : "";
    return this.request<{ templates: RunpodCpuTemplate[] }>(`/runpod/catalog/cpu-templates${qs}`);
  }

  async getRunpodRegistries(): Promise<{ registries: RunpodRegistry[] }> {
    return this.request<{ registries: RunpodRegistry[] }>("/runpod/registries");
  }

  async getRunpodBilling(params?: {
    startTime?: string;
    endTime?: string;
    bucketSize?: "day" | "week" | "month" | "hour";
  }): Promise<RunpodBillingResponse> {
    const qs = new URLSearchParams();
    if (params?.startTime) qs.set("start_time", params.startTime);
    if (params?.endTime) qs.set("end_time", params.endTime);
    if (params?.bucketSize) qs.set("bucket_size", params.bucketSize);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.request<RunpodBillingResponse>(`/runpod/billing${suffix}`);
  }

  async startRunpodStoragePopulate(
    spec: Record<string, unknown>,
    autoTerminate = true,
  ): Promise<RunpodPopulateTask> {
    const qs = `?auto_terminate=${autoTerminate ? "true" : "false"}`;
    return this.request<RunpodPopulateTask>(`/runpod/storage/populate${qs}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ spec }),
    });
  }

  async getRunpodStoragePopulateStatus(): Promise<{ tasks: RunpodPopulateTask[] }> {
    return this.request<{ tasks: RunpodPopulateTask[] }>("/runpod/storage/populate/status");
  }

  async cancelRunpodStoragePopulate(podId: string): Promise<RunpodPopulateTask> {
    return this.request<RunpodPopulateTask>(`/runpod/storage/populate/${encodeURIComponent(podId)}/cancel`, {
      method: "POST",
    });
  }

  async dismissRunpodStoragePopulate(podId: string): Promise<{ dismissed: boolean; podId: string }> {
    return this.request<{ dismissed: boolean; podId: string }>(
      `/runpod/storage/populate/${encodeURIComponent(podId)}`,
      { method: "DELETE" },
    );
  }

  async preflightWorkflow(
    workflowId: string,
    endpointId?: string,
  ): Promise<{
    ready: boolean;
    missing_nodes: string[];
    missing_models: string[];
    missing_profiles?: string[];
    required_profiles?: string[];
    volume_profiles?: string[];
    volume_id?: string;
    volume_name?: string;
    active_profiles: string[];
    node_count: number;
  }> {
    const params = new URLSearchParams();
    if (endpointId) params.set("endpoint_id", endpointId);
    const qs = params.toString() ? `?${params.toString()}` : "";
    return this.request(`/workflows/${encodeURIComponent(workflowId)}/preflight${qs}`, {
      method: "POST",
    });
  }

  async listRunpodVolumes(apiKey?: string): Promise<{ volumes: RunpodVolume[] }> {
    const qs = apiKey ? `?api_key=${encodeURIComponent(apiKey)}` : "";
    return this.request(`/runpod/volumes${qs}`);
  }

  async createRunpodVolume(body: { name: string; size_gb: number; datacenter_id: string; storage_tier?: string }): Promise<unknown> {
    return this.request("/runpod/volumes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async updateRunpodVolume(volumeId: string, body: { name?: string; size_gb?: number }): Promise<unknown> {
    return this.request(`/runpod/volumes/${encodeURIComponent(volumeId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async deleteRunpodVolume(volumeId: string, confirmName: string): Promise<unknown> {
    return this.request(`/runpod/volumes/${encodeURIComponent(volumeId)}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirm_name: confirmName }),
    });
  }

  async listRunpodGlobalVolumes(): Promise<{ volumes: RunpodGlobalVolume[] }> {
    return this.request<{ volumes: RunpodGlobalVolume[] }>("/runpod/global-volumes");
  }

  async createRunpodGlobalVolume(name: string): Promise<unknown> {
    return this.request("/runpod/global-volumes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
  }

  async updateRunpodGlobalVolume(volumeId: string, name: string): Promise<unknown> {
    return this.request(`/runpod/global-volumes/${encodeURIComponent(volumeId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
  }

  async deleteRunpodGlobalVolume(volumeId: string, confirmName: string): Promise<unknown> {
    return this.request(`/runpod/global-volumes/${encodeURIComponent(volumeId)}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirm_name: confirmName }),
    });
  }

  async terminateRunpodPod(podId: string, confirmName: string): Promise<unknown> {
    return this.request(`/runpod/pods/${encodeURIComponent(podId)}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirm_name: confirmName }),
    });
  }

  async detectRunpodStorage(endpointId?: string, apiKey?: string): Promise<RunpodStorageDetection> {
    const params = new URLSearchParams();
    if (endpointId) params.set("endpoint_id", endpointId);
    if (apiKey) params.set("api_key", apiKey);
    const qs = params.toString() ? `?${params.toString()}` : "";
    return this.request<RunpodStorageDetection>(`/runpod/endpoint-storage${qs}`);
  }

  async updateRunpodWorkers(
    workersMax: number,
    endpointId?: string,
    apiKey?: string
  ): Promise<RunpodWorkersUpdateResponse> {
    return this.request<RunpodWorkersUpdateResponse>("/runpod/endpoint-workers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint_id: endpointId || "",
        workers_max: workersMax,
        api_key: apiKey || undefined,
      }),
    });
  }

  async listWildcards(): Promise<string[]> {
    const data = await this.request<{ wildcards: string[] }>("/wildcards");
    return data.wildcards;
  }
  async listWildcardValues(key: string): Promise<string[]> {
    const data = await this.request<{ values: string[] }>(`/wildcards/values?key=${encodeURIComponent(key)}`);
    return data.values;
  }

  async getWildcardTree(params: {
    q?: string;
    search_content?: boolean;
    source?: "all" | "user" | "overrides" | "garage" | "bundled";
    prefix?: string;
  } = {}): Promise<WildcardTreeResponse> {
    const sp = new URLSearchParams();
    if (params.q) sp.set("q", params.q);
    if (params.search_content) sp.set("search_content", "true");
    if (params.source && params.source !== "all") sp.set("source", params.source);
    if (params.prefix) sp.set("prefix", params.prefix);
    const qs = sp.toString() ? `?${sp.toString()}` : "";
    return this.request<WildcardTreeResponse>(`/wildcards/tree${qs}`);
  }

  async getWildcardEntry(key: string): Promise<WildcardEntryDetail> {
    return this.request<WildcardEntryDetail>(`/wildcards/entry?key=${encodeURIComponent(key)}`);
  }

  async saveWildcardEntry(payload: {
    key: string;
    items: Array<{ text: string; weight: number }>;
    target_file?: string;
  }): Promise<WildcardEntryDetail> {
    return this.request<WildcardEntryDetail>("/wildcards/entry", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  }

  async deleteWildcardEntry(key: string): Promise<{ deleted: string; restored_base: boolean }> {
    return this.request<{ deleted: string; restored_base: boolean }>(
      `/wildcards/entry?key=${encodeURIComponent(key)}`,
      { method: "DELETE" },
    );
  }

  async forkWildcardEntry(source_key: string, target_key?: string): Promise<WildcardEntryDetail> {
    return this.request<WildcardEntryDetail>("/wildcards/entry/fork", {
      method: "POST",
      body: JSON.stringify({ source_key, target_key: target_key || null }),
    });
  }

  async renameWildcardEntry(old_key: string, new_key: string): Promise<{ entry: WildcardEntryDetail; used_by_old: WildcardUsedBy }> {
    return this.request<{ entry: WildcardEntryDetail; used_by_old: WildcardUsedBy }>("/wildcards/entry/rename", {
      method: "POST",
      body: JSON.stringify({ old_key, new_key }),
    });
  }

  async getWildcardFile(params: { key?: string; rel_path?: string }): Promise<WildcardFileResponse> {
    const sp = new URLSearchParams();
    if (params.key) sp.set("key", params.key);
    if (params.rel_path) sp.set("rel_path", params.rel_path);
    return this.request<WildcardFileResponse>(`/wildcards/file?${sp.toString()}`);
  }

  async saveWildcardFile(rel_path: string, content: string): Promise<{ rel_path: string; keys: string[]; warnings: string[] }> {
    return this.request<{ rel_path: string; keys: string[]; warnings: string[] }>("/wildcards/file", {
      method: "PUT",
      body: JSON.stringify({ rel_path, content }),
    });
  }

  async validateWildcards(payload: {
    mode: "yaml" | "txt" | "items";
    content?: string;
    items?: Array<{ text: string; weight: number }>;
    key?: string;
  }): Promise<WildcardValidateResponse> {
    return this.request<WildcardValidateResponse>("/wildcards/validate", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  async previewWildcards(template: string, count = 5, seed?: number | null): Promise<WildcardPreviewResponse> {
    return this.request<WildcardPreviewResponse>("/wildcards/preview", {
      method: "POST",
      body: JSON.stringify({ template, count, seed: seed ?? null }),
    });
  }

  async importWildcards(payload: {
    filename: string;
    content: string;
    target_namespace?: string;
    conflict?: "skip" | "overwrite" | "rename";
    apply_namespace_to_yaml?: boolean;
  }): Promise<WildcardImportResponse> {
    return this.request<WildcardImportResponse>("/wildcards/import", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  async exportWildcards(
    scope: "key" | "namespace" | "user_all",
    key = "",
    fmt: "yaml" | "txt" = "yaml",
  ): Promise<WildcardExportResponse> {
    const sp = new URLSearchParams({ scope, fmt });
    if (key) sp.set("key", key);
    return this.request<WildcardExportResponse>(`/wildcards/export?${sp.toString()}`);
  }

  async aiGenerateWildcards(payload: {
    instruction: string;
    key?: string;
    existing_items?: string[];
    count?: number;
    use_syntax?: boolean;
    model?: string;
  }): Promise<WildcardAiGenerateResponse> {
    return this.request<WildcardAiGenerateResponse>("/wildcards/ai-generate", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  async listOutputsPage(opts: {
    limit?: number;
    offset?: number;
    kind?: "all" | "image" | "video" | "audio";
  } = {}): Promise<OutputListResponse> {
    const sp = new URLSearchParams();
    if (opts.limit !== undefined) sp.set("limit", String(opts.limit));
    if (opts.offset !== undefined) sp.set("offset", String(opts.offset));
    if (opts.kind && opts.kind !== "all") sp.set("kind", opts.kind);
    const qs = sp.toString() ? `?${sp.toString()}` : "";
    const data = await this.request<OutputListResponse>(`/outputs${qs}`);
    const outputs = this.absOutputs(data.outputs);
    const total = typeof data.total === "number" ? data.total : outputs.length;
    const limit = typeof data.limit === "number" ? data.limit : (opts.limit ?? 200);
    const offset = typeof data.offset === "number" ? data.offset : (opts.offset ?? 0);
    const has_more = typeof data.has_more === "boolean" ? data.has_more : (offset + outputs.length) < total;
    return { outputs, total, limit, offset, has_more };
  }

  async listOutputs(limit = 200): Promise<OutputFile[]> {
    const data = await this.listOutputsPage({ limit, offset: 0 });
    return data.outputs;
  }

  async listOutputMeta(limit = 30): Promise<OutputMetaEntry[]> {
    const data = await this.request<{ entries: OutputMetaEntry[] }>(`/outputs/meta?limit=${limit}`);
    return data.entries;
  }

  async getOutputJob(o: Pick<OutputFile, "filename" | "subfolder">): Promise<OutputJobLookup> {
    const qs = o.subfolder ? `?subfolder=${encodeURIComponent(o.subfolder)}` : "";
    const data = await this.request<OutputJobLookup>(`/outputs/${encodeURIComponent(o.filename)}/job${qs}`);
    return {
      source: data.source,
      job: data.job ? this.absJob(data.job) : null,
    };
  }

  async deleteOutput(o: OutputFile): Promise<void> {
    const qs = o.subfolder ? `?subfolder=${encodeURIComponent(o.subfolder)}` : "";
    await this.request(`/outputs/${encodeURIComponent(o.filename)}${qs}`, { method: "DELETE" });
  }

  async listLibraryItems(opts: {
    q?: string;
    kind?: "all" | "image" | "video" | "audio";
    favoriteOnly?: boolean;
    excludeFavorites?: boolean;
    workflowId?: string;
    subfolder?: string;
    tag?: string;
    collectionId?: string;
    dateFrom?: number;
    dateTo?: number;
    sort?: LibrarySort;
    limit?: number;
    offset?: number;
  } = {}): Promise<LibraryListResponse> {
    const sp = new URLSearchParams();
    if (opts.q && opts.q.trim()) sp.set("q", opts.q.trim());
    if (opts.kind && opts.kind !== "all") sp.set("kind", opts.kind);
    if (opts.favoriteOnly) sp.set("favorite_only", "true");
    if (opts.excludeFavorites) sp.set("exclude_favorites", "true");
    if (opts.workflowId) sp.set("workflow_id", opts.workflowId);
    if (opts.subfolder) sp.set("subfolder", opts.subfolder);
    if (opts.tag) sp.set("tag", opts.tag);
    if (opts.collectionId) sp.set("collection_id", opts.collectionId);
    if (opts.dateFrom !== undefined) sp.set("date_from", String(opts.dateFrom));
    if (opts.dateTo !== undefined) sp.set("date_to", String(opts.dateTo));
    if (opts.sort) sp.set("sort", opts.sort);
    if (opts.limit !== undefined) sp.set("limit", String(opts.limit));
    if (opts.offset !== undefined) sp.set("offset", String(opts.offset));
    const qs = sp.toString() ? `?${sp.toString()}` : "";
    const data = await this.request<LibraryListResponse>(`/library/items${qs}`);
    const items = this.absOutputs(data.items);
    const total = typeof data.total === "number" ? data.total : items.length;
    const limit = typeof data.limit === "number" ? data.limit : (opts.limit ?? 100);
    const offset = typeof data.offset === "number" ? data.offset : (opts.offset ?? 0);
    const has_more = typeof data.has_more === "boolean" ? data.has_more : (offset + items.length) < total;
    return { items, total, limit, offset, has_more };
  }

  async getLibraryFacets(): Promise<LibraryFacetsResponse> {
    return this.request<LibraryFacetsResponse>("/library/facets");
  }

  async getLibraryTimeline(opts: {
    q?: string;
    kind?: "all" | "image" | "video" | "audio";
    favoriteOnly?: boolean;
    excludeFavorites?: boolean;
    workflowId?: string;
    subfolder?: string;
    tag?: string;
    collectionId?: string;
    tzOffsetMinutes?: number;
  } = {}): Promise<LibraryTimelineResponse> {
    const sp = new URLSearchParams();
    if (opts.q && opts.q.trim()) sp.set("q", opts.q.trim());
    if (opts.kind && opts.kind !== "all") sp.set("kind", opts.kind);
    if (opts.favoriteOnly) sp.set("favorite_only", "true");
    if (opts.excludeFavorites) sp.set("exclude_favorites", "true");
    if (opts.workflowId) sp.set("workflow_id", opts.workflowId);
    if (opts.subfolder) sp.set("subfolder", opts.subfolder);
    if (opts.tag) sp.set("tag", opts.tag);
    if (opts.collectionId) sp.set("collection_id", opts.collectionId);
    if (opts.tzOffsetMinutes !== undefined) {
      sp.set("tz_offset_minutes", String(Math.round(opts.tzOffsetMinutes)));
    }
    const qs = sp.toString() ? `?${sp.toString()}` : "";
    return this.request<LibraryTimelineResponse>(`/library/timeline${qs}`);
  }

  async reindexLibrary(force = false): Promise<ReindexResponse> {
    const qs = force ? "?force=true" : "";
    return this.request<ReindexResponse>(`/library/reindex${qs}`, { method: "POST" });
  }

  async revealOutput(
    o: Pick<OutputFile, "filename" | "subfolder">,
    openOnHost = false
  ): Promise<RevealOutputResponse> {
    const qs = o.subfolder ? `?subfolder=${encodeURIComponent(o.subfolder)}` : "";
    return this.request<RevealOutputResponse>(
      `/outputs/${encodeURIComponent(o.filename)}/reveal${qs}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ open_on_host: openOnHost }),
      }
    );
  }

  async openOutputsDir(openOnHost = false): Promise<RevealOutputResponse> {
    return this.request<RevealOutputResponse>("/library/open-outputs-dir", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ open_on_host: openOnHost }),
    });
  }

  async checkForUpdates(force = false): Promise<UpdateInfo> {
    return this.request<UpdateInfo>(`/system/update-check?force=${force ? "1" : "0"}`);
  }

  async startUpdateDownload(): Promise<{ ok: boolean; status?: UpdateDownloadStatus; error?: string }> {
    return this.request("/system/update-download", { method: "POST" });
  }

  async getUpdateStatus(): Promise<UpdateDownloadStatus> {
    return this.request<UpdateDownloadStatus>("/system/update-status");
  }

  async applyUpdate(): Promise<{ ok: boolean; restarting?: boolean; error?: string }> {
    return this.request("/system/update-apply", { method: "POST" });
  }

  async selectDirectory(defaultPath?: string): Promise<{ canceled: boolean; path?: string }> {
    return this.request<{ canceled: boolean; path?: string }>("/system/select-directory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ default_path: defaultPath ?? "" }),
    });
  }

  async openPath(targetPath: string): Promise<boolean> {
    const res = await this.request<{ ok: boolean }>("/system/open-path", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: targetPath }),
    });
    return Boolean(res.ok);
  }

  async renameOutput(
    o: Pick<OutputFile, "filename" | "subfolder">,
    newName: string
  ): Promise<LibraryItem> {
    const qs = o.subfolder ? `?subfolder=${encodeURIComponent(o.subfolder)}` : "";
    const item = await this.request<LibraryItem>(
      `/outputs/${encodeURIComponent(o.filename)}/rename${qs}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ new_name: newName }),
      }
    );
    return this.absOutputItem(item);
  }

  async exportLibraryMedia(req: LibraryExportRequest): Promise<LibraryExportResponse> {
    return this.request<LibraryExportResponse>("/library/export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
  }

  async setOutputFavorite(
    o: Pick<OutputFile, "filename" | "subfolder">,
    favorite: boolean
  ): Promise<LibraryItem> {
    const qs = o.subfolder ? `?subfolder=${encodeURIComponent(o.subfolder)}` : "";
    const item = await this.request<LibraryItem>(
      `/outputs/${encodeURIComponent(o.filename)}/favorite${qs}`,
      {
        method: "PATCH",
        body: JSON.stringify({ favorite }),
      }
    );
    return this.absOutputItem(item);
  }

  async batchSetFavorite(
    items: Array<Pick<OutputFile, "filename" | "subfolder">>,
    favorite: boolean
  ): Promise<{ updated: number; favorite: boolean }> {
    return this.request<{ updated: number; favorite: boolean }>("/library/batch-favorite", {
      method: "POST",
      body: JSON.stringify({
        items: items.map((it) => ({ filename: it.filename, subfolder: it.subfolder || "" })),
        favorite,
      }),
    });
  }

  async updateOutputAnnotations(
    o: Pick<OutputFile, "filename" | "subfolder">,
    body: { notes?: string; tags?: string[] }
  ): Promise<LibraryItem> {
    const qs = o.subfolder ? `?subfolder=${encodeURIComponent(o.subfolder)}` : "";
    const item = await this.request<LibraryItem>(
      `/outputs/${encodeURIComponent(o.filename)}/annotations${qs}`,
      {
        method: "PATCH",
        body: JSON.stringify(body),
      }
    );
    return this.absOutputItem(item);
  }

  async batchUpdateTags(
    items: Array<Pick<OutputFile, "filename" | "subfolder">>,
    opts: { addTags?: string[]; removeTags?: string[] }
  ): Promise<{ updated: number }> {
    return this.request<{ updated: number }>("/library/batch-tags", {
      method: "POST",
      body: JSON.stringify({
        items: items.map((it) => ({ filename: it.filename, subfolder: it.subfolder || "" })),
        add_tags: opts.addTags ?? [],
        remove_tags: opts.removeTags ?? [],
      }),
    });
  }

  async batchUpdateAnnotations(
    items: Array<Pick<OutputFile, "filename" | "subfolder">>,
    opts: {
      addTags?: string[];
      removeTags?: string[];
      addCollectionIds?: string[];
      removeCollectionIds?: string[];
      notesMode?: BatchNotesMode;
      notes?: string;
    }
  ): Promise<{ updated: number }> {
    return this.request<{ updated: number }>("/library/batch-annotations", {
      method: "POST",
      body: JSON.stringify({
        items: items.map((it) => ({ filename: it.filename, subfolder: it.subfolder || "" })),
        add_tags: opts.addTags ?? [],
        remove_tags: opts.removeTags ?? [],
        add_collection_ids: opts.addCollectionIds ?? [],
        remove_collection_ids: opts.removeCollectionIds ?? [],
        notes_mode: opts.notesMode ?? null,
        notes: opts.notes ?? null,
      }),
    });
  }

  async listCollections(): Promise<LibraryCollectionFacet[]> {
    const data = await this.request<{ collections: LibraryCollectionFacet[] }>("/library/collections");
    return data.collections ?? [];
  }

  async createCollection(name: string, description = ""): Promise<LibraryCollectionFacet> {
    return this.request<LibraryCollectionFacet>("/library/collections", {
      method: "POST",
      body: JSON.stringify({ name, description }),
    });
  }

  async updateCollection(
    collectionId: string,
    name: string,
    description?: string
  ): Promise<LibraryCollectionFacet> {
    return this.request<LibraryCollectionFacet>(
      `/library/collections/${encodeURIComponent(collectionId)}`,
      {
        method: "PATCH",
        body: JSON.stringify({ name, description }),
      }
    );
  }

  async deleteCollection(collectionId: string): Promise<void> {
    await this.request(`/library/collections/${encodeURIComponent(collectionId)}`, {
      method: "DELETE",
    });
  }

  async addItemsToCollection(
    collectionId: string,
    items: Array<Pick<OutputFile, "filename" | "subfolder">>
  ): Promise<{ updated: number }> {
    return this.request<{ updated: number }>(
      `/library/collections/${encodeURIComponent(collectionId)}/items`,
      {
        method: "POST",
        body: JSON.stringify({
          items: items.map((it) => ({ filename: it.filename, subfolder: it.subfolder || "" })),
        }),
      }
    );
  }

  async removeItemsFromCollection(
    collectionId: string,
    items: Array<Pick<OutputFile, "filename" | "subfolder">>
  ): Promise<{ removed: number }> {
    return this.request<{ removed: number }>(
      `/library/collections/${encodeURIComponent(collectionId)}/items/remove`,
      {
        method: "POST",
        body: JSON.stringify({
          items: items.map((it) => ({ filename: it.filename, subfolder: it.subfolder || "" })),
        }),
      }
    );
  }

  async listWorkflows(): Promise<Workflow[]> {
    const data = await this.request<{ workflows: Workflow[] }>("/workflows");
    return data.workflows;
  }

  async getChatModels(): Promise<{ hf: string[]; gguf: string[] }> {
    return this.request<{ hf: string[]; gguf: string[] }>("/chat/models");
  }

  async getProviderModels(url: string): Promise<string[]> {
    const data = await this.request<{ models: string[] }>(
      `/chat/provider-models?url=${encodeURIComponent(url)}`
    );
    return data.models;
  }

  async getWorkflowRaw(id: string): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>(`/workflows/${id}/raw`);
  }

  async getWorkflowDoc(id: string, lang?: string): Promise<WorkflowDoc> {
    const qs = lang ? `?lang=${encodeURIComponent(lang)}` : "";
    return this.request<WorkflowDoc>(`/workflows/${encodeURIComponent(id)}/doc${qs}`);
  }

  async enhancePrompt(params: EnhancePromptParams, signal?: AbortSignal): Promise<EnhancePromptResult> {
    return this.request<EnhancePromptResult>("/prompt/enhance", {
      method: "POST",
      body: JSON.stringify(params),
      signal,
    });
  }

  async enhanceStoryboard(
    params: EnhanceStoryboardParams,
    signal?: AbortSignal,
  ): Promise<EnhanceStoryboardResult> {
    return this.request<EnhanceStoryboardResult>("/prompt/enhance-storyboard", {
      method: "POST",
      body: JSON.stringify(params),
      signal,
    });
  }

  inputUrl(filename: string): string {
    if (/^https?:\/\//i.test(filename)) return filename;
    return this.abs(`/outputs/${encodeURIComponent(filename)}?type=input`);
  }

  async translatePrompt(req: TranslateRequest, signal?: AbortSignal): Promise<TranslateResponse> {
    return this.request<TranslateResponse>("/translate", {
      method: "POST",
      body: JSON.stringify(req),
      signal,
    });
  }

  async listGeminiModels(apiKey?: string): Promise<{ models: GeminiModelOption[] }> {
    return this.request<{ models: GeminiModelOption[] }>("/translator/gemini-models", {
      method: "POST",
      body: JSON.stringify({ api_key: apiKey?.trim() || undefined }),
    });
  }

  async describeImage(req: DescribeImageRequest, signal?: AbortSignal): Promise<DescribeImageResponse> {
    return this.request<DescribeImageResponse>("/translator/describe-image", {
      method: "POST",
      body: JSON.stringify(req),
      signal,
    });
  }

  async chat(
    messages: ChatMessage[],
    options: ChatOptions = {},
    workflowId?: string,
    images: string[] = []
  ): Promise<ChatResult> {
    return this.request<ChatResult>("/chat", {
      method: "POST",
      body: JSON.stringify({
        backend: options.backend || "gguf",
        model: options.model || "",
        messages,
        workflow_id: workflowId,
        images,
        options: {
          max_tokens: options.max_tokens ?? 1024,
          temperature: options.temperature ?? 0.2,
          thinking: options.thinking ?? false,
        },
      }),
    });
  }

  async executeActions(
    workflowId: string,
    actions: Array<Record<string, unknown>>
  ): Promise<{ status: string; prompt_id?: string; outputs?: OutputFile[]; error?: string }> {
    const data = await this.request<{
      status: string;
      prompt_id?: string;
      outputs?: OutputFile[];
      error?: string;
    }>("/chat/actions", {
      method: "POST",
      body: JSON.stringify({ workflow_id: workflowId, actions }),
    });
    return { ...data, outputs: this.absOutputs(data.outputs) };
  }

  async executeWorkflow(
    workflowId: string,
    parameters: Record<string, unknown> = {},
    images: string[] = [],
    video?: string,
    repeatCount = 1,
    opts?: {
      audio?: string;
      mediaSlots?: Record<string, string[]>;
      promptTranslation?: PromptTranslation | null;
      livePreview?: boolean | null;
      seedModes?: Record<string, "auto" | "fixed">;
    }
  ): Promise<ExecuteResult> {
    const extra_data: Record<string, unknown> = {};
    if (opts?.seedModes && Object.keys(opts.seedModes).length > 0) {
      extra_data._seed_modes = opts.seedModes;
    }
    return this.request<ExecuteResult>("/execute", {
      method: "POST",
      body: JSON.stringify({
        workflow_id: workflowId,
        parameters,
        images,
        video: video ?? null,
        audio: opts?.audio ?? null,
        media_slots: opts?.mediaSlots ?? {},
        extra_data,
        repeat_count: Math.max(1, Math.min(500, Math.floor(repeatCount || 1))),
        prompt_translation: opts?.promptTranslation ?? null,
        live_preview: opts?.livePreview ?? null,
      }),
    });
  }

  async listBatches(opts: { status?: string; limit?: number } = {}): Promise<BatchListResponse> {
    const sp = new URLSearchParams();
    if (opts.status) sp.set("status", opts.status);
    if (opts.limit !== undefined) sp.set("limit", String(opts.limit));
    const qs = sp.toString() ? `?${sp.toString()}` : "";
    return this.request<BatchListResponse>(`/batches${qs}`);
  }

  async cancelBatch(batchId: string, cancelActive = false): Promise<BatchRecord> {
    const qs = cancelActive ? "?cancel_active=true" : "";
    return this.request<BatchRecord>(`/batches/${encodeURIComponent(batchId)}/cancel${qs}`, {
      method: "POST",
    });
  }

  async getExecutionStatus(
    promptId: string,
    clientId?: string
  ): Promise<ExecutionStatus> {
    const params = clientId ? `?client_id=${encodeURIComponent(clientId)}` : "";
    const data = await this.request<ExecutionStatus>(`/execute/${promptId}/status${params}`);
    return { ...data, outputs: this.absOutputs(data.outputs) };
  }

  private absJob(j: JobRecord): JobRecord {
    return {
      ...j,
      outputs: (j.outputs ?? []).map((o) => ({
        ...o,
        url: this.absMediaUrl(o.url, o.mtime),
        thumb: o.thumb ? this.absThumb(o.thumb, o.mtime) : o.thumb,
      })),
    };
  }

  async listJobs(opts: {
    status?: string;
    workflow_id?: string;
    q?: string;
    date_from?: number;
    date_to?: number;
    provider?: string;
    sort?: JobSort;
    limit?: number;
    offset?: number;
  } = {}): Promise<JobListResponse> {
    const sp = new URLSearchParams();
    if (opts.status) sp.set("status", opts.status);
    if (opts.workflow_id) sp.set("workflow_id", opts.workflow_id);
    if (opts.q) sp.set("q", opts.q);
    if (opts.date_from !== undefined) sp.set("date_from", String(opts.date_from));
    if (opts.date_to !== undefined) sp.set("date_to", String(opts.date_to));
    if (opts.provider) sp.set("provider", opts.provider);
    if (opts.sort) sp.set("sort", opts.sort);
    if (opts.limit !== undefined) sp.set("limit", String(opts.limit));
    if (opts.offset !== undefined) sp.set("offset", String(opts.offset));
    const qs = sp.toString() ? `?${sp.toString()}` : "";
    const data = await this.request<JobListResponse>(`/jobs${qs}`);
    const mapped = (data.jobs ?? []).map((j) => this.absJob(j));
    const effOffset = data.offset ?? opts.offset ?? 0;
    return {
      total: data.total,
      limit: data.limit ?? opts.limit,
      offset: effOffset,
      has_more: data.has_more ?? effOffset + mapped.length < data.total,
      jobs: mapped,
    };
  }

  async getJobsTimeline(opts: {
    status?: string;
    workflow_id?: string;
    q?: string;
    provider?: string;
    tz_offset_minutes?: number;
  } = {}): Promise<LibraryTimelineResponse> {
    const sp = new URLSearchParams();
    if (opts.status) sp.set("status", opts.status);
    if (opts.workflow_id) sp.set("workflow_id", opts.workflow_id);
    if (opts.q) sp.set("q", opts.q);
    if (opts.provider) sp.set("provider", opts.provider);
    if (opts.tz_offset_minutes !== undefined) sp.set("tz_offset_minutes", String(opts.tz_offset_minutes));
    const qs = sp.toString() ? `?${sp.toString()}` : "";
    return this.request<LibraryTimelineResponse>(`/jobs/timeline${qs}`);
  }

  async getJob(jobId: string): Promise<JobRecord> {
    const data = await this.request<JobRecord>(`/jobs/${encodeURIComponent(jobId)}`);
    return this.absJob(data);
  }

  async deleteJob(jobId: string, deleteFiles = false): Promise<void> {
    const qs = deleteFiles ? "?delete_files=true" : "";
    await this.request(`/jobs/${encodeURIComponent(jobId)}${qs}`, { method: "DELETE" });
  }

  async checkInputsExist(names: string[]): Promise<Record<string, boolean>> {
    const clean = names.filter(Boolean);
    if (!clean.length) return {};
    const sp = new URLSearchParams();
    for (const n of clean) sp.append("names", n);
    const data = await this.request<{ exists: Record<string, boolean> }>(`/inputs/exists?${sp.toString()}`);
    return data.exists ?? {};
  }

  async cancelExecution(promptId: string): Promise<void> {
    await this.request(`/execute/${promptId}/cancel`, { method: "POST" });
  }

  async uploadImage(file: File): Promise<{ filename: string; url: string }> {
    const form = new FormData();
    form.append("file", file);
    const response = await fetch(`${this.baseUrl}/upload`, {
      method: "POST",
      body: form,
    });
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`${response.status}: ${text}`);
    }
    const data = (await response.json()) as { filename: string; url: string };
    return { ...data, url: this.abs(data.url) };
  }

  async probeVideos(
    items: Array<{ filename: string; subfolder?: string; file_type?: "output" | "input" }>
  ): Promise<VideoProbeResponse> {
    return this.request<VideoProbeResponse>("/video-editor/probe", {
      method: "POST",
      body: JSON.stringify({
        items: items.map((it) => ({
          filename: it.filename,
          subfolder: it.subfolder || "",
          file_type: it.file_type || "output",
        })),
      }),
    });
  }

  async startVideoRender(req: VideoRenderRequest): Promise<VideoRenderStatus> {
    const data = await this.request<VideoRenderStatus>("/video-editor/render", {
      method: "POST",
      body: JSON.stringify(req),
    });
    return this.absRenderStatus(data);
  }

  async getVideoRenderStatus(renderId: string): Promise<VideoRenderStatus> {
    const data = await this.request<VideoRenderStatus>(
      `/video-editor/jobs/${encodeURIComponent(renderId)}`
    );
    return this.absRenderStatus(data);
  }

  async cancelVideoRender(renderId: string): Promise<VideoRenderStatus> {
    const data = await this.request<VideoRenderStatus>(
      `/video-editor/jobs/${encodeURIComponent(renderId)}/cancel`,
      { method: "POST" }
    );
    return this.absRenderStatus(data);
  }

  private absRenderStatus(status: VideoRenderStatus): VideoRenderStatus {
    return {
      ...status,
      output: status.output ? this.absOutputItem(status.output) : null,
      download_url: status.download_url ? this.abs(status.download_url) : null,
      project_download_url: status.project_download_url
        ? this.abs(status.project_download_url)
        : null,
    };
  }

  private absProjectSummary(summary: EditorProjectSummary): EditorProjectSummary {
    return {
      ...summary,
      thumbnail: summary.thumbnail ? this.absThumb(summary.thumbnail) ?? null : null,
    };
  }

  private absProjectLoad(res: EditorProjectLoadResponse): EditorProjectLoadResponse {
    return {
      ...res,
      resolved_sources: this.absOutputs(res.resolved_sources),
    };
  }

  async listEditorProjects(): Promise<EditorProjectListResponse> {
    const data = await this.request<EditorProjectListResponse>("/video-editor/projects");
    return {
      autosave: data.autosave ? this.absProjectSummary(data.autosave) : null,
      drafts: (data.drafts ?? []).map((d) => this.absProjectSummary(d)),
      output_projects: (data.output_projects ?? []).map((o) => this.absProjectSummary(o)),
    };
  }

  async saveEditorProject(
    name: string,
    project: EditorProjectPayload,
    projectId?: string | null
  ): Promise<EditorProjectSummary> {
    const data = await this.request<EditorProjectSummary>("/video-editor/projects", {
      method: "POST",
      body: JSON.stringify({
        project_id: projectId ?? null,
        name,
        project,
      }),
    });
    return this.absProjectSummary(data);
  }

  async saveEditorAutosave(project: EditorProjectPayload): Promise<EditorProjectSummary> {
    const data = await this.request<EditorProjectSummary>("/video-editor/autosave", {
      method: "PUT",
      body: JSON.stringify(project),
    });
    return this.absProjectSummary(data);
  }

  async clearEditorAutosave(): Promise<void> {
    await this.request("/video-editor/autosave", { method: "DELETE" });
  }

  async loadEditorProject(projectId: string): Promise<EditorProjectLoadResponse> {
    const data = await this.request<EditorProjectLoadResponse>(
      `/video-editor/projects/${encodeURIComponent(projectId)}`
    );
    return this.absProjectLoad(data);
  }

  async deleteEditorProject(projectId: string): Promise<void> {
    await this.request(`/video-editor/projects/${encodeURIComponent(projectId)}`, {
      method: "DELETE",
    });
  }

  async loadEditorProjectFromOutput(
    o: Pick<OutputFile, "filename" | "subfolder">
  ): Promise<EditorProjectLoadResponse> {
    const sp = new URLSearchParams({ filename: o.filename });
    if (o.subfolder) sp.set("subfolder", o.subfolder);
    const data = await this.request<EditorProjectLoadResponse>(
      `/video-editor/projects/from-output?${sp.toString()}`
    );
    return this.absProjectLoad(data);
  }

  async importEditorProject(
    rawProject: Record<string, unknown>
  ): Promise<EditorProjectLoadResponse> {
    const data = await this.request<EditorProjectLoadResponse>("/video-editor/projects/import", {
      method: "POST",
      body: JSON.stringify({ project: rawProject }),
    });
    return this.absProjectLoad(data);
  }

  outputProjectDownloadUrl(o: Pick<OutputFile, "filename" | "subfolder">): string {
    const sp = new URLSearchParams({ filename: o.filename });
    if (o.subfolder) sp.set("subfolder", o.subfolder);
    return this.abs(`/video-editor/projects/from-output/download?${sp.toString()}`);
  }

  getVideoFilmstripUrl(o: Pick<OutputFile, "filename" | "subfolder">, frames = 10): string {
    const sp = new URLSearchParams({
      filename: o.filename,
      frames: String(frames),
    });
    if (o.subfolder) sp.set("subfolder", o.subfolder);
    if (this.dataDirGeneration > 1) sp.set("g", String(this.dataDirGeneration));
    return this.abs(`/video-editor/filmstrip?${sp.toString()}`);
  }

  async extractVideoFrame(req: VideoExtractFrameRequest): Promise<VideoExtractFrameResponse> {
    const res = await this.request<VideoExtractFrameResponse>("/video-editor/extract-frame", {
      method: "POST",
      body: JSON.stringify(req),
    });
    return {
      ...res,
      url: this.abs(res.url),
      download_url: this.abs(res.download_url),
      output: res.output ? this.absOutputItem(res.output) : null,
    };
  }

  async getVideoEditorCapabilities(): Promise<EditorCapabilitiesResponse> {
    return this.request<EditorCapabilitiesResponse>("/video-editor/capabilities");
  }
}
