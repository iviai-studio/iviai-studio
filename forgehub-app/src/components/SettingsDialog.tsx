import {
  AlertTriangle,
  Check,
  Cloud,
  Copy,
  FolderOpen,
  HardDrive,
  Info,
  Languages,
  MessageSquare,
  RefreshCw,
  Settings,
  SlidersHorizontal,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import licenseText from "../../../LICENSE?raw";
import noticeText from "../../../NOTICE?raw";
import appPackage from "../../package.json";
import type {
  BrowserLaunchMode,
  DataDirSource,
  EnhancerEngine,
  ForgeHubClient,
  ForgeHubSettings,
  ForgehubBridge,
  GeminiModelOption,
  RemoteMediaCleanup,
  RunpodDatacenterInfo,
  RunpodEndpoint,
  RunpodRegistry,
  RunpodS3Mode,
  StorageCleanupSummary,
  TranslatorProvider,
  UpdateInfo,
} from "../api";
import { LANGUAGES, Language, format, useLang, useT } from "../i18n";
import {
  TRANSLATOR_LANGUAGES,
  getTranslatorLanguageLabel,
  resolveNativeLanguage,
} from "../utils/translatorLanguages";
import { formatBytes } from "./ActiveJobsBar";
import { GALLERY_PAGE_SIZES, GalleryPaginationMode } from "./OutputsGallery";
import RunpodConcurrencyCard from "./settings/RunpodConcurrencyCard";
import StorageCleanupModal from "./settings/StorageCleanupModal";
import { Badge, Button, Label, Select, TextInput, Toggle } from "./ui";

export type SettingsSection = "local" | "storage" | "about" | "runpod" | "runpod_control" | "comfy_cloud" | "llm";

const LLM_SERVICES = [
  { id: "openrouter", label: "OpenRouter", url: "https://openrouter.ai/api/v1" },
  { id: "openai", label: "OpenAI", url: "https://api.openai.com/v1" },
  { id: "groq", label: "Groq", url: "https://api.groq.com/openai/v1" },
  { id: "runpod-qwen3", label: "RunPod · Qwen3 32B", url: "https://api.runpod.ai/v2/qwen3-32b-awq/openai/v1", runpodKey: true },
  { id: "runpod-kimi", label: "RunPod · Moonshot Kimi", url: "https://api.runpod.ai/v2/moonshot-kimi/openai/v1", runpodKey: true },
  { id: "runpod-glm", label: "RunPod · GLM-5.3", url: "https://api.runpod.ai/v2/b1dd8hy2hqo1nb/openai/v1", runpodKey: true },
  { id: "ollama", label: "Ollama (local)", url: "http://127.0.0.1:11434/v1", noKey: true },
  { id: "lmstudio", label: "LM Studio (local)", url: "http://127.0.0.1:1234/v1", noKey: true },
  { id: "custom", label: "Custom (OpenAI-compatible)", url: "" },
];

const KEY_URLS: Record<string, string> = {
  openrouter: "https://openrouter.ai/settings/keys",
  openai: "https://platform.openai.com/api-keys",
  groq: "https://console.groq.com/keys",
};

interface SavedSnapshot {
  endpointId: string;
  comfyCloudBaseUrl: string;
  comfyCloudSendPartnerKey: boolean;
  comfyCloudRemoteCleanup: RemoteMediaCleanup;
  llmUrl: string;
  llmModel: string;
  enhancerDefaultEngine: EnhancerEngine;
  enhancerSendImages: boolean;
  s3Mode: RunpodS3Mode;
  s3Endpoint: string;
  s3Region: string;
  s3CleanupAfterDownload: boolean;
  s3Bucket: string;
  s3Datacenter: string;
  batchConcurrency: number;
  browserMode: BrowserLaunchMode;
  browserExecutable: string;
  browserArgs: string;
}

interface Props {
  client: ForgeHubClient;
  appVersion?: string;
  open: boolean;
  initialSection?: SettingsSection | null;
  onClose: () => void;
  availableUpdate?: UpdateInfo | null;
  autoUpdateCheck?: boolean;
  onAutoUpdateCheckChange?: (enabled: boolean) => void;
  onOpenUpdateModal?: (info: UpdateInfo) => void;
  onClearSkippedUpdate?: () => void;
  onSaved: (endpointId: string, settings?: ForgeHubSettings) => void;
  onDataDirChanged?: (settings: ForgeHubSettings) => void;
  onStorageCleaned?: (settings: ForgeHubSettings) => void;
  galleryMode: GalleryPaginationMode;
  onGalleryModeChange: (mode: GalleryPaginationMode) => void;
  galleryPageSize: number;
  onGalleryPageSizeChange: (size: number) => void;
  batchConfirmThreshold: number;
  onBatchConfirmThresholdChange: (threshold: number) => void;
  favoritesOnlyDefault: boolean;
  onFavoritesOnlyDefaultChange: (value: boolean) => void;
}

function extractApiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const body = raw.replace(/^\d+:\s*/, "");
  try {
    const parsed = JSON.parse(body);
    if (parsed && typeof parsed.detail === "string") return parsed.detail;
  } catch {
    /* plain text */
  }
  return body || raw;
}

function clampConcurrency(n: number): number {
  if (Number.isNaN(n)) return 1;
  return Math.max(1, Math.min(50, Math.floor(n)));
}

export default function SettingsDialog({
  client,
  appVersion,
  open,
  initialSection = null,
  onClose,
  availableUpdate = null,
  autoUpdateCheck = true,
  onAutoUpdateCheckChange,
  onOpenUpdateModal,
  onClearSkippedUpdate,
  onSaved,
  onDataDirChanged,
  onStorageCleaned,
  galleryMode,
  onGalleryModeChange,
  galleryPageSize,
  onGalleryPageSizeChange,
  batchConfirmThreshold,
  onBatchConfirmThresholdChange,
  favoritesOnlyDefault,
  onFavoritesOnlyDefaultChange,
}: Props) {
  const t = useT();
  const { lang, setLang } = useLang();
  const [activeSection, setActiveSection] = useState<SettingsSection>("local");
  const userSwitchedTabRef = useRef(false);
  const bgDetectReqRef = useRef(0);

  const [endpointId, setEndpointId] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [keySet, setKeySet] = useState(false);
  const [comfyCloudKey, setComfyCloudKey] = useState("");
  const [comfyCloudKeySet, setComfyCloudKeySet] = useState(false);
  const [comfyCloudBaseUrl, setComfyCloudBaseUrl] = useState("https://cloud.comfy.org");
  const [comfyCloudSendPartnerKey, setComfyCloudSendPartnerKey] = useState(false);
  const [comfyCloudRemoteCleanup, setComfyCloudRemoteCleanup] = useState<RemoteMediaCleanup>("off");
  const [comfyCloudTesting, setComfyCloudTesting] = useState(false);
  const [comfyCloudMsg, setComfyCloudMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [service, setService] = useState("openrouter");
  const [llmUrl, setLlmUrl] = useState("");
  const [llmModel, setLlmModel] = useState("");
  const [llmKey, setLlmKey] = useState("");
  const [llmKeySet, setLlmKeySet] = useState(false);
  const [enhancerDefaultEngine, setEnhancerDefaultEngine] = useState<EnhancerEngine>("qwenvl");
  const [enhancerSendImages, setEnhancerSendImages] = useState(true);
  const [translatorNativeLang, setTranslatorNativeLang] = useState("auto");
  const [translatorProvider, setTranslatorProvider] = useState<TranslatorProvider>("google_free");
  const [translatorGoogleCloudKey, setTranslatorGoogleCloudKey] = useState("");
  const [translatorGoogleCloudKeySet, setTranslatorGoogleCloudKeySet] = useState(false);
  const [translatorGeminiKey, setTranslatorGeminiKey] = useState("");
  const [translatorGeminiKeySet, setTranslatorGeminiKeySet] = useState(false);
  const [translatorGeminiModel, setTranslatorGeminiModel] = useState("gemini-2.5-flash");
  const [geminiModels, setGeminiModels] = useState<GeminiModelOption[]>([]);
  const [geminiModelsLoading, setGeminiModelsLoading] = useState(false);
  const [geminiModelsError, setGeminiModelsError] = useState("");
  const [geminiCustomModel, setGeminiCustomModel] = useState(false);

  const fetchGeminiModels = useCallback(async (keyOverride?: string) => {
    setGeminiModelsLoading(true);
    setGeminiModelsError("");
    try {
      const res = await client.listGeminiModels(keyOverride ?? translatorGeminiKey);
      setGeminiModels(res.models || []);
    } catch (e) {
      setGeminiModelsError(extractApiError(e));
    } finally {
      setGeminiModelsLoading(false);
    }
  }, [client, translatorGeminiKey]);

  useEffect(() => {
    if (open && translatorProvider === "gemini" && (translatorGeminiKey.trim() || translatorGeminiKeySet)) {
      void fetchGeminiModels();
    }
  }, [open, translatorProvider, translatorGeminiKeySet, fetchGeminiModels]);
  const [translatorGcloudChars, setTranslatorGcloudChars] = useState(0);
  const [osLocale, setOsLocale] = useState("");
  const [translatorTesting, setTranslatorTesting] = useState(false);
  const [translatorTestMsg, setTranslatorTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const [endpoints, setEndpoints] = useState<RunpodEndpoint[]>([]);
  const [detecting, setDetecting] = useState(false);
  const [detectMsg, setDetectMsg] = useState("");
  const [s3Mode, setS3Mode] = useState<RunpodS3Mode>("auto");
  const [s3Endpoint, setS3Endpoint] = useState("");
  const [s3Region, setS3Region] = useState("");
  const [s3CleanupAfterDownload, setS3CleanupAfterDownload] = useState(true);
  const [s3Volumes, setS3Volumes] = useState<Array<{ id: string; name?: string; datacenter?: string; size?: number; s3Supported?: boolean }>>([]);
  const [s3VolumesLoading, setS3VolumesLoading] = useState(false);
  const [s3Testing, setS3Testing] = useState(false);
  const [s3TestResult, setS3TestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [s3AccessId, setS3AccessId] = useState("");
  const [s3AccessSecret, setS3AccessSecret] = useState("");
  const [s3IdSet, setS3IdSet] = useState(false);
  const [s3SecretSet, setS3SecretSet] = useState(false);
  const [s3Bucket, setS3Bucket] = useState("");
  const [s3Datacenter, setS3Datacenter] = useState("");
  const [s3Detecting, setS3Detecting] = useState(false);
  const [s3DetectMsg, setS3DetectMsg] = useState("");

  const [batchConcurrency, setBatchConcurrency] = useState(1);
  const [batchConcurrencyInput, setBatchConcurrencyInput] = useState("1");
  const [browserMode, setBrowserMode] = useState<BrowserLaunchMode>("default");
  const [browserExecutable, setBrowserExecutable] = useState("");
  const [browserArgs, setBrowserArgs] = useState("");
  const [hfToken, setHfToken] = useState("");
  const [hfTokenSet, setHfTokenSet] = useState(false);
  const [clearHfToken, setClearHfToken] = useState(false);
  const [githubToken, setGithubToken] = useState("");
  const [githubTokenSet, setGithubTokenSet] = useState(false);
  const [clearGithubToken, setClearGithubToken] = useState(false);
  const [hfFastTransfer, setHfFastTransfer] = useState(true);
  const [runpodRegistryId, setRunpodRegistryId] = useState("");
  const [rpDefaultDiskGb, setRpDefaultDiskGb] = useState("15");
  const [rpDefaultMinCuda, setRpDefaultMinCuda] = useState("13.0");
  const [rpDefaultDc, setRpDefaultDc] = useState("EU-RO-1");
  const [rpDefaultProfiles, setRpDefaultProfiles] = useState<string[]>(["core", "mmh3"]);
  const [rpDefaultSvWorkersMax, setRpDefaultSvWorkersMax] = useState("1");
  const [rpDefaultSvIdle, setRpDefaultSvIdle] = useState("15");
  const [rpDefaultSvExecTimeout, setRpDefaultSvExecTimeout] = useState("600");
  const [rpDefaultSvFlashboot, setRpDefaultSvFlashboot] = useState(true);
  const [rpLowBalanceWarnDays, setRpLowBalanceWarnDays] = useState("7");
  const [rpDatacenters, setRpDatacenters] = useState<RunpodDatacenterInfo[]>([]);
  const [loadingDatacenters, setLoadingDatacenters] = useState(false);
  const [registries, setRegistries] = useState<RunpodRegistry[]>([]);
  const [loadingRegistries, setLoadingRegistries] = useState(false);
  const [remoteEndpointKind, setRemoteEndpointKind] = useState<"serverless" | "pod" | "">("");
  const [, setRemoteEndpointName] = useState("");
  const [detectedEndpointId, setDetectedEndpointId] = useState("");
  const [remoteWorkersMax, setRemoteWorkersMax] = useState<number | null>(null);
  const [remoteWorkersMin, setRemoteWorkersMin] = useState<number | null>(null);
  const [remoteWorkersInput, setRemoteWorkersInput] = useState("1");
  const [remoteWorkersMinInput, setRemoteWorkersMinInput] = useState("0");
  const [idleTimeoutInput, setIdleTimeoutInput] = useState("5");
  const [execTimeoutSecInput, setExecTimeoutSecInput] = useState("600");
  const [scalerTypeInput, setScalerTypeInput] = useState<"QUEUE_DELAY" | "REQUEST_COUNT">("QUEUE_DELAY");
  const [scalerValueInput, setScalerValueInput] = useState("4");
  const [inQueueCount, setInQueueCount] = useState<number | null>(null);
  const [purgingQueue, setPurgingQueue] = useState(false);
  const [podIdState, setPodIdState] = useState("");
  const [podStatusState, setPodStatusState] = useState("");
  const [podCostPerHr, setPodCostPerHr] = useState<number | null>(null);
  const [podStopAt, setPodStopAt] = useState<string | null>(null);
  const [actingPod, setActingPod] = useState(false);
  const [syncLocalOnRemoteApply, setSyncLocalOnRemoteApply] = useState(true);
  const [updatingRemoteWorkers, setUpdatingRemoteWorkers] = useState(false);
  const [workersMsg, setWorkersMsg] = useState("");
  const [workersErr, setWorkersErr] = useState("");

  const [savedSnapshot, setSavedSnapshot] = useState<SavedSnapshot>({
    endpointId: "",
    comfyCloudBaseUrl: "https://cloud.comfy.org",
    comfyCloudSendPartnerKey: false,
    comfyCloudRemoteCleanup: "off",
    llmUrl: "",
    llmModel: "",
    enhancerDefaultEngine: "qwenvl",
    enhancerSendImages: true,
    s3Mode: "auto",
    s3Endpoint: "",
    s3Region: "",
    s3CleanupAfterDownload: true,
    s3Bucket: "",
    s3Datacenter: "",
    batchConcurrency: 1,
    browserMode: "default",
    browserExecutable: "",
    browserArgs: "",
  });

  const [dataDirInfo, setDataDirInfo] = useState<{
    active: string;
    defaultDir: string;
    configured: string;
    cli: string;
    source: DataDirSource;
    fallback: boolean;
    requested: string;
    fallbackReason: string;
  } | null>(null);
  const [dataDirInput, setDataDirInput] = useState("");
  const [copySettings, setCopySettings] = useState(true);
  const [switchingDir, setSwitchingDir] = useState(false);
  const [dirError, setDirError] = useState("");
  const [dirSuccess, setDirSuccess] = useState("");

  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [cleanupLoading, setCleanupLoading] = useState(false);
  const [cleanupSummary, setCleanupSummary] = useState<StorageCleanupSummary | null>(null);
  const [cleanupKeepSettings, setCleanupKeepSettings] = useState(true);
  const [cleanupPreserveFavorites, setCleanupPreserveFavorites] = useState(true);
  const [cleanupConfirmText, setCleanupConfirmText] = useState("");
  const [cleanupRunning, setCleanupRunning] = useState(false);
  const [cleanupError, setCleanupError] = useState("");
  const [cleanupSuccess, setCleanupSuccess] = useState("");

  const bridge = (window as { forgehub?: ForgehubBridge }).forgehub;
  const [upd, setUpd] = useState<UpdateInfo | null>(null);
  useEffect(() => {
    if (open && !upd && availableUpdate) {
      setUpd(availableUpdate);
    }
  }, [open, upd, availableUpdate]);
  const [updChecking, setUpdChecking] = useState(false);
  const [legalDocTab, setLegalDocTab] = useState<"license" | "notice">("license");
  const [legalCopied, setLegalCopied] = useState(false);

  const selectSection = (sec: SettingsSection) => {
    userSwitchedTabRef.current = true;
    setActiveSection(sec);
  };

  const applyDetectedWorkers = (
    epId: string,
    kind: "serverless" | "pod" | "" | undefined,
    name: string | undefined,
    workers: number | null | undefined,
    workersMin: number | null | undefined
  ) => {
    setDetectedEndpointId(epId.trim().replace(/\/+$/, ""));
    setRemoteEndpointKind(kind || (/^https?:\/\//i.test(epId.trim()) ? "pod" : epId.trim() ? "serverless" : ""));
    setRemoteEndpointName(name || "");
    const maxW = typeof workers === "number" && Number.isFinite(workers) ? workers : null;
    const minW = typeof workersMin === "number" && Number.isFinite(workersMin) ? workersMin : null;
    setRemoteWorkersMax(maxW);
    setRemoteWorkersMin(minW);
    if (maxW !== null && maxW >= 1) {
      setRemoteWorkersInput(String(Math.min(50, maxW)));
    }
    setWorkersMsg("");
    setWorkersErr("");
  };

  const applyEndpointStorage = (ep: RunpodEndpoint) => {
    applyDetectedWorkers(ep.id, ep.kind, ep.name, ep.workers ?? null, ep.workersMin ?? null);
    if (s3Mode !== "auto") return;
    if (ep.networkVolumeId || ep.datacenter) {
      if (ep.networkVolumeId) setS3Bucket(ep.networkVolumeId);
      if (ep.datacenter) setS3Datacenter(ep.datacenter.toLowerCase());
      setS3DetectMsg(format(t.s3AutoFilled, ep.name || ep.id));
    } else {
      setS3DetectMsg(t.s3NoVolume);
    }
  };

  const detectStorage = async () => {
    const target = endpointId.trim();
    if (!target) return;
    setS3Detecting(true);
    setS3DetectMsg("");
    setWorkersErr("");
    try {
      const res = await client.detectRunpodStorage(target, apiKey || undefined);
      if (!res.found) {
        setS3DetectMsg(t.s3EndpointNotFound);
      } else {
        applyDetectedWorkers(
          res.endpointId || target,
          res.kind,
          res.endpointName,
          res.workers ?? null,
          res.workersMin ?? null
        );
        if (res.networkVolumeId || res.datacenter) {
          if (res.networkVolumeId) setS3Bucket(res.networkVolumeId);
          if (res.datacenter) setS3Datacenter(res.datacenter.toLowerCase());
          setS3DetectMsg(format(t.s3AutoFilled, res.endpointName || res.endpointId));
        } else {
          setS3DetectMsg(t.s3NoVolume);
        }
      }
    } catch (e) {
      setS3DetectMsg(String(e).replace(/^Error:\s*/, "").slice(0, 160));
    } finally {
      setS3Detecting(false);
    }
  };

  const detect = async (key = apiKey) => {
    setDetecting(true);
    setDetectMsg("");
    try {
      const { endpoints: eps, warnings } = await client.getRunpodEndpoints(key || undefined);
      setEndpoints(eps);
      const warnSuffix = warnings?.length ? ` (${warnings.join("; ").slice(0, 120)})` : "";
      if (eps.length === 0) {
        setDetectMsg(`${t.noEndpoints}${warnSuffix}`);
      } else if (eps.length === 1) {
        setEndpointId(eps[0].id);
        applyEndpointStorage(eps[0]);
        const tag = eps[0].kind === "pod" ? "[Pod] " : eps[0].kind === "serverless" ? "[Serverless] " : "";
        setDetectMsg(`Selected ${tag}${eps[0].name || eps[0].id}${warnSuffix}`);
      } else {
        const podsCount = eps.filter((e) => e.kind === "pod").length;
        const svCount = eps.filter((e) => e.kind !== "pod").length;
        setDetectMsg(`${eps.length} detected (${podsCount} Pod, ${svCount} Serverless) — pick one below${warnSuffix}`);
        const currentTarget = endpointId.trim().replace(/\/+$/, "");
        if (currentTarget) {
          const matched = eps.find((ep) => ep.id.replace(/\/+$/, "") === currentTarget);
          if (matched) {
            applyDetectedWorkers(
              matched.id,
              matched.kind,
              matched.name,
              matched.workers ?? null,
              matched.workersMin ?? null
            );
            if (!s3Bucket.trim() && !s3Datacenter.trim()) {
              applyEndpointStorage(matched);
            }
          }
        }
      }
    } catch (e) {
      setEndpoints([]);
      setDetectMsg(String(e).replace(/^Error:\s*/, "").slice(0, 160));
    } finally {
      setDetecting(false);
    }
  };

  const serviceUsesRunpodKey = (id = service) =>
    !!(LLM_SERVICES.find((s) => s.id === id) as { runpodKey?: boolean })?.runpodKey;
  const serviceNeedsKey = (id = service) => {
    const svc = LLM_SERVICES.find((s) => s.id === id);
    return !svc?.noKey && !(svc as { runpodKey?: boolean })?.runpodKey;
  };

  const fetchModels = async (url: string, hasKey = llmKeySet) => {
    if (!url || (serviceNeedsKey() && !hasKey)) {
      setModels([]);
      return;
    }
    setModelsLoading(true);
    try {
      setModels(await client.getProviderModels(url));
    } catch {
      setModels([]);
    } finally {
      setModelsLoading(false);
    }
  };

  const applyLoadedSettings = (s: ForgeHubSettings) => {
    setEndpointId(s.runpod_endpoint_id);
    setKeySet(s.runpod_api_key_set);
    setApiKey("");
    const loadedComfyUrl = (s.comfy_cloud_base_url || "https://cloud.comfy.org").trim();
    setComfyCloudKeySet(Boolean(s.comfy_cloud_api_key_set));
    setComfyCloudKey("");
    setComfyCloudBaseUrl(loadedComfyUrl);
    const loadedSendPartnerKey = Boolean(s.comfy_cloud_send_partner_key);
    setComfyCloudSendPartnerKey(loadedSendPartnerKey);
    const loadedRemoteCleanup: RemoteMediaCleanup =
      s.comfy_cloud_remote_cleanup === "outputs" || s.comfy_cloud_remote_cleanup === "all"
        ? s.comfy_cloud_remote_cleanup
        : "off";
    setComfyCloudRemoteCleanup(loadedRemoteCleanup);
    setComfyCloudMsg(null);
    const svc = LLM_SERVICES.find((x) => x.url === s.chat_llm_url);
    const defSvc = LLM_SERVICES.find((x) => x.id === "runpod-glm")!;
    const resolvedLlmUrl = s.chat_llm_url || defSvc.url;
    setService(svc?.id ?? (s.chat_llm_url ? "custom" : "runpod-glm"));
    setLlmUrl(resolvedLlmUrl);
    setLlmModel(s.chat_llm_model);
    setLlmKeySet(s.chat_llm_key_set);
    setLlmKey("");
    const loadedDefaultEngine: EnhancerEngine =
      s.enhancer_default_engine === "prompt_assist" ? "prompt_assist" : "qwenvl";
    const loadedSendImages = s.enhancer_send_images !== false;
    setEnhancerDefaultEngine(loadedDefaultEngine);
    setEnhancerSendImages(loadedSendImages);
    setTranslatorNativeLang(s.translator_native_lang || "auto");
    setTranslatorProvider((s.translator_provider as TranslatorProvider) || "google_free");
    setTranslatorGoogleCloudKeySet(Boolean(s.translator_google_cloud_key_set));
    setTranslatorGeminiKeySet(Boolean(s.translator_gemini_api_key_set));
    setTranslatorGeminiModel(s.translator_gemini_model || "gemini-2.5-flash");
    setTranslatorGcloudChars(Number(s.translator_gcloud_monthly_chars || 0));
    setTranslatorGoogleCloudKey("");
    setTranslatorGeminiKey("");
    setTranslatorTestMsg(null);
    setHfToken("");
    setHfTokenSet(Boolean(s.hf_token_set));
    setClearHfToken(false);
    setGithubToken("");
    setGithubTokenSet(Boolean(s.github_token_set));
    setClearGithubToken(false);
    setHfFastTransfer(s.hf_fast_transfer !== false);
    setRunpodRegistryId(s.runpod_registry_id ?? "");
    setRpDefaultDiskGb(String(s.runpod_default_container_disk_gb ?? 15));
    setRpDefaultMinCuda(s.runpod_default_min_cuda ?? "13.0");
    setRpDefaultDc(s.runpod_default_datacenter ?? "EU-RO-1");
    setRpDefaultProfiles(
      Array.isArray(s.runpod_default_model_profiles) && s.runpod_default_model_profiles.length > 0
        ? s.runpod_default_model_profiles
        : ["core", "mmh3"],
    );
    setRpDefaultSvWorkersMax(String(s.runpod_default_sv_workers_max ?? 1));
    setRpDefaultSvIdle(String(s.runpod_default_sv_idle_timeout ?? 15));
    setRpDefaultSvExecTimeout(String(s.runpod_default_sv_exec_timeout ?? 600));
    setRpDefaultSvFlashboot(s.runpod_default_sv_flashboot ?? true);
    setRpLowBalanceWarnDays(String(s.runpod_low_balance_warn_days ?? 7));
    const fhBridge = (window as unknown as { forgehub?: ForgehubBridge }).forgehub;
    if (fhBridge?.getSystemLocale) {
      fhBridge.getSystemLocale().then((loc: string) => setOsLocale(loc || "")).catch(() => {});
    } else if (typeof navigator !== "undefined") {
      setOsLocale(navigator.language || "");
    }
    setS3Mode(s.runpod_s3_mode ?? "auto");
    setS3Endpoint(s.runpod_s3_endpoint ?? "");
    setS3Region(s.runpod_s3_region ?? "");
    setS3CleanupAfterDownload(s.runpod_s3_cleanup_after_download ?? true);
    setS3TestResult(null);
    setS3IdSet(s.runpod_s3_access_id_set);
    setS3SecretSet(s.runpod_s3_access_secret_set);
    setS3Bucket(s.runpod_s3_bucket);
    setS3Datacenter(s.runpod_s3_datacenter);
    const loadedConc = clampConcurrency(Number(s.batch_concurrency ?? 1) || 1);
    setBatchConcurrency(loadedConc);
    setBatchConcurrencyInput(String(loadedConc));
    const loadedBrowserMode: BrowserLaunchMode =
      s.browser_mode === "app" || s.browser_mode === "custom" || s.browser_mode === "none"
        ? s.browser_mode
        : "default";
    const loadedBrowserExec = s.browser_executable ?? "";
    const loadedBrowserArgs = s.browser_args ?? "";
    setBrowserMode(loadedBrowserMode);
    setBrowserExecutable(loadedBrowserExec);
    setBrowserArgs(loadedBrowserArgs);
    setS3AccessId("");
    setS3AccessSecret("");
    setEndpoints([]);
    setDetectMsg("");
    setS3DetectMsg("");
    setWorkersMsg("");
    setWorkersErr("");
    setSavedSnapshot({
      endpointId: s.runpod_endpoint_id,
      comfyCloudBaseUrl: loadedComfyUrl,
      comfyCloudSendPartnerKey: loadedSendPartnerKey,
      comfyCloudRemoteCleanup: loadedRemoteCleanup,
      llmUrl: resolvedLlmUrl,
      llmModel: s.chat_llm_model,
      enhancerDefaultEngine: loadedDefaultEngine,
      enhancerSendImages: loadedSendImages,
      s3Mode: s.runpod_s3_mode ?? "auto",
      s3Endpoint: s.runpod_s3_endpoint ?? "",
      s3Region: s.runpod_s3_region ?? "",
      s3CleanupAfterDownload: s.runpod_s3_cleanup_after_download ?? true,
      s3Bucket: s.runpod_s3_bucket,
      s3Datacenter: s.runpod_s3_datacenter,
      batchConcurrency: loadedConc,
      browserMode: loadedBrowserMode,
      browserExecutable: loadedBrowserExec,
      browserArgs: loadedBrowserArgs,
    });

    const trimmedEp = (s.runpod_endpoint_id || "").trim();
    if (/^https?:\/\//i.test(trimmedEp)) {
      setDetectedEndpointId(trimmedEp.replace(/\/+$/, ""));
      setRemoteEndpointKind("pod");
      setRemoteEndpointName("");
      setRemoteWorkersMax(null);
      setRemoteWorkersMin(null);
    } else {
      setDetectedEndpointId("");
      setRemoteEndpointKind(trimmedEp ? "serverless" : "");
      setRemoteEndpointName("");
      setRemoteWorkersMax(null);
      setRemoteWorkersMin(null);
      setRemoteWorkersInput("1");
      if (s.runpod_api_key_set && trimmedEp) {
        const reqId = ++bgDetectReqRef.current;
        client
          .detectRunpodStorage(trimmedEp)
          .then((res) => {
            if (reqId !== bgDetectReqRef.current || !res.found) return;
            applyDetectedWorkers(
              res.endpointId || trimmedEp,
              res.kind,
              res.endpointName,
              res.workers ?? null,
              res.workersMin ?? null
            );
            if (res.workersMin != null) setRemoteWorkersMinInput(String(res.workersMin));
            if (res.idleTimeout != null) setIdleTimeoutInput(String(res.idleTimeout));
            if (res.executionTimeout != null) setExecTimeoutSecInput(String(Math.round(res.executionTimeout / 1000)));
            if (res.scalerType === "QUEUE_DELAY" || res.scalerType === "REQUEST_COUNT") {
              setScalerTypeInput(res.scalerType);
            }
            if (res.scalerValue != null) setScalerValueInput(String(res.scalerValue));
            if (res.podId) setPodIdState(res.podId);
            if (res.status) setPodStatusState(res.status);
            if (res.costPerHr !== undefined) setPodCostPerHr(res.costPerHr ?? null);
            if (res.stopAt !== undefined) setPodStopAt(res.stopAt ?? null);
          })
          .catch(() => {
            /* ignore background check failures */
          });
        client
          .getRunpodEndpointHealth(trimmedEp)
          .then((h) => {
            if (reqId === bgDetectReqRef.current && h.jobs?.inQueue != null) {
              setInQueueCount(h.jobs.inQueue);
            }
          })
          .catch(() => {});
      }
    }

    if (s.data_dir !== undefined) {
      const info = {
        active: s.data_dir || "",
        defaultDir: s.default_data_dir || "",
        configured: s.configured_data_dir || "",
        cli: s.cli_data_dir || "",
        source: (s.data_dir_source || "default") as DataDirSource,
        fallback: Boolean(s.data_dir_fallback),
        requested: s.data_dir_requested || "",
        fallbackReason: s.data_dir_fallback_reason || "",
      };
      setDataDirInfo(info);
      setDataDirInput(info.configured || info.active);
    }

    if (s.runpod_api_key_set && !s.runpod_endpoint_id) detect("");
    if (s.chat_llm_url && (s.chat_llm_key_set || !serviceNeedsKey(svc?.id ?? "custom"))) {
      fetchModels(s.chat_llm_url, s.chat_llm_key_set || !serviceNeedsKey(svc?.id ?? "custom"));
    } else if (!s.chat_llm_url && s.runpod_api_key_set) {
      fetchModels(defSvc.url, true);
    } else {
      setModels([]);
    }
  };

  const load = async () => {
    setDirError("");
    setDirSuccess("");
    setCleanupOpen(false);
    setCleanupError("");
    setCleanupSuccess("");
    setError("");
    try {
      const s = await client.getSettings();
      applyLoadedSettings(s);
      if (!initialSection && !userSwitchedTabRef.current && !s.runpod_api_key_set) {
        setActiveSection("runpod");
      }
    } catch {
      /* backend without /settings */
    }
  };

  const openCleanupModal = async () => {
    setCleanupOpen(true);
    setCleanupKeepSettings(true);
    setCleanupConfirmText("");
    setCleanupError("");
    setCleanupSuccess("");
    setCleanupLoading(true);
    setCleanupSummary(null);
    try {
      const sum = await client.getStorageCleanupSummary();
      setCleanupSummary(sum);
      setCleanupPreserveFavorites((sum.favorites?.items ?? 0) > 0);
    } catch (e) {
      setCleanupError(extractApiError(e));
    } finally {
      setCleanupLoading(false);
    }
  };

  const runStorageCleanup = async () => {
    if (cleanupConfirmText.trim() !== "YES") return;
    setCleanupRunning(true);
    setCleanupError("");
    try {
      const res = await client.cleanupStorage({
        confirm: "YES",
        keepSettings: cleanupKeepSettings,
        preserveFavorites: cleanupPreserveFavorites && (cleanupSummary?.favorites?.items ?? 0) > 0,
      });
      applyLoadedSettings(res.settings);
      onStorageCleaned?.(res.settings);
      setCleanupOpen(false);
      setCleanupConfirmText("");
      const fmtSize = res.deleted_bytes <= 0 ? "0 B" : formatBytes(res.deleted_bytes);
      const baseMsg = format(t.storageCleanupDone, res.deleted_files, fmtSize);
      const favMsg =
        res.preserve_favorites && (res.preserved_favorites ?? 0) > 0
          ? format(t.storageCleanupPreservedDone, res.preserved_favorites)
          : "";
      const warnMsg =
        res.skipped_errors.length > 0
          ? ` ${format(t.storageCleanupSkipped, res.skipped_errors.length)}`
          : "";
      setCleanupSuccess(`${baseMsg}${favMsg}${warnMsg}`);
    } catch (e) {
      setCleanupError(extractApiError(e));
    } finally {
      setCleanupRunning(false);
    }
  };

  const applyDataDir = async (targetPath: string) => {
    setSwitchingDir(true);
    setDirError("");
    setDirSuccess("");
    try {
      const s = await client.setDataDir(targetPath, { copySettings });
      applyLoadedSettings(s);
      setDirSuccess(t.dataDirChangedNotice);
      onDataDirChanged?.(s);
    } catch (e) {
      setDirError(extractApiError(e));
    } finally {
      setSwitchingDir(false);
    }
  };

  const applyRemoteWorkers = async () => {
    const target = endpointId.trim();
    const n = parseInt(remoteWorkersInput, 10);
    const nMin = parseInt(remoteWorkersMinInput, 10);
    const idleSec = parseInt(idleTimeoutInput, 10);
    const execSec = parseInt(execTimeoutSecInput, 10);
    const scalerVal = parseInt(scalerValueInput, 10);
    if (!target || Number.isNaN(n) || n < 0 || n > 50) return;

    setUpdatingRemoteWorkers(true);
    setWorkersMsg("");
    setWorkersErr("");
    try {
      const res = await client.updateServerlessConfig({
        endpoint_id: target,
        workers_min: Number.isNaN(nMin) ? undefined : nMin,
        workers_max: n,
        idle_timeout: Number.isNaN(idleSec) ? undefined : idleSec,
        execution_timeout: Number.isNaN(execSec) ? undefined : execSec * 1000,
        scaler_type: scalerTypeInput,
        scaler_value: Number.isNaN(scalerVal) ? undefined : scalerVal,
        api_key: apiKey || undefined,
      });
      if (res.workersMax != null) {
        setRemoteWorkersMax(res.workersMax);
        setRemoteWorkersInput(String(Math.min(50, res.workersMax)));
      }
      if (res.workersMin !== undefined) {
        setRemoteWorkersMin(res.workersMin ?? null);
        if (res.workersMin != null) setRemoteWorkersMinInput(String(res.workersMin));
      }
      if (res.idleTimeout != null) setIdleTimeoutInput(String(res.idleTimeout));
      if (res.executionTimeout != null) setExecTimeoutSecInput(String(Math.round(res.executionTimeout / 1000)));
      if (res.scalerType === "QUEUE_DELAY" || res.scalerType === "REQUEST_COUNT") {
        setScalerTypeInput(res.scalerType);
      }
      if (res.scalerValue != null) setScalerValueInput(String(res.scalerValue));

      if (syncLocalOnRemoteApply && res.workersMax != null && res.workersMax >= 1) {
        const nextConc = clampConcurrency(res.workersMax);
        setBatchConcurrency(nextConc);
        setBatchConcurrencyInput(String(nextConc));
        try {
          await client.saveSettings({ batch_concurrency: nextConc });
          setSavedSnapshot((prev) => ({ ...prev, batchConcurrency: nextConc }));
        } catch {
          /* user can still persist via Save */
        }
      }
      setWorkersMsg(t.runpodApplyConfigDone);
    } catch (e) {
      setWorkersErr(extractApiError(e));
    } finally {
      setUpdatingRemoteWorkers(false);
    }
  };

  const handlePurgeQueue = async () => {
    const target = endpointId.trim();
    if (!target || purgingQueue) return;
    setPurgingQueue(true);
    setWorkersMsg("");
    setWorkersErr("");
    try {
      const res = await client.purgeServerlessQueue(target, apiKey || undefined);
      setInQueueCount(0);
      setWorkersMsg(format(t.runpodPurgeQueueDone, res.removed));
    } catch (e) {
      setWorkersErr(extractApiError(e));
    } finally {
      setPurgingQueue(false);
    }
  };

  const handlePodActionInSettings = async (action: "start" | "stop" | "restart") => {
    const target = podIdState || endpointId.trim();
    if (!target || actingPod) return;
    setActingPod(true);
    setWorkersMsg("");
    setWorkersErr("");
    try {
      const res = await client.podAction(target, action, apiKey || undefined);
      if (res.status) setPodStatusState(res.status);
      setWorkersMsg(`${action}: ${res.status || "ok"}`);
    } catch (e) {
      setWorkersErr(extractApiError(e));
    } finally {
      setActingPod(false);
    }
  };

  const handlePodAutoStopInSettings = async (hoursFromNow: number | null) => {
    const target = podIdState || endpointId.trim();
    if (!target || actingPod) return;
    setActingPod(true);
    setWorkersMsg("");
    setWorkersErr("");
    try {
      const stopAt =
        hoursFromNow === null ? null : new Date(Date.now() + hoursFromNow * 3600 * 1000).toISOString();
      const res = await client.updatePod(target, { stop_at: stopAt, api_key: apiKey || undefined });
      setPodStopAt(res.stopAt ?? null);
      setWorkersMsg(res.stopAt ? `Auto-stop: ${res.stopAt}` : t.runpodPodClearAutoStop);
    } catch (e) {
      setWorkersErr(extractApiError(e));
    } finally {
      setActingPod(false);
    }
  };

  const onService = (id: string) => {
    setService(id);
    const svc = LLM_SERVICES.find((x) => x.id === id);
    if (svc?.url) {
      setLlmUrl(svc.url);
      fetchModels(svc.url, !serviceNeedsKey(id) || llmKeySet);
    } else {
      setModels([]);
    }
  };

  const handleEndpointIdEdit = (nextVal: string) => {
    const trimmed = nextVal.trim();
    setEndpointId(trimmed);
    const norm = trimmed.replace(/\/+$/, "");
    if (norm !== detectedEndpointId) {
      bgDetectReqRef.current += 1;
      setDetectedEndpointId("");
      setRemoteEndpointName("");
      setRemoteWorkersMax(null);
      setRemoteWorkersMin(null);
      setWorkersMsg("");
      setWorkersErr("");
      setRemoteEndpointKind(/^https?:\/\//i.test(trimmed) ? "pod" : trimmed ? "serverless" : "");
    }
  };

  const handleBatchConcurrencyInputChange = (raw: string) => {
    setBatchConcurrencyInput(raw);
    const n = parseInt(raw, 10);
    if (!Number.isNaN(n) && n >= 1 && n <= 50) {
      setBatchConcurrency(n);
    }
  };

  const handleBatchConcurrencyBlur = () => {
    const n = clampConcurrency(parseInt(batchConcurrencyInput, 10));
    setBatchConcurrency(n);
    setBatchConcurrencyInput(String(n));
  };

  const handleQuickSetBatchConcurrency = (val: number) => {
    const next = clampConcurrency(val);
    setBatchConcurrency(next);
    setBatchConcurrencyInput(String(next));
  };

  const handleRemoteWorkersBlur = () => {
    const n = clampConcurrency(parseInt(remoteWorkersInput, 10));
    setRemoteWorkersInput(String(n));
  };

  useEffect(() => {
    if (!open) return;
    userSwitchedTabRef.current = false;
    setActiveSection(initialSection || "local");
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialSection]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      if (cleanupOpen) {
        if (!cleanupRunning) setCleanupOpen(false);
      } else {
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, cleanupOpen, cleanupRunning, onClose]);

  const loadRegistries = useCallback(async () => {
    setLoadingRegistries(true);
    try {
      const res = await client.getRunpodRegistries();
      setRegistries(res.registries || []);
    } catch {
      setRegistries([]);
    } finally {
      setLoadingRegistries(false);
    }
  }, [client]);

  const loadDatacenters = useCallback(async () => {
    setLoadingDatacenters(true);
    try {
      const res = await client.getRunpodDatacenters();
      setRpDatacenters(res.dataCenters || []);
    } catch {
      // Keep existing list on transient error
    } finally {
      setLoadingDatacenters(false);
    }
  }, [client]);

  useEffect(() => {
    if (open && activeSection === "runpod_control" && (keySet || apiKey)) {
      void loadRegistries();
      if (rpDatacenters.length === 0) {
        void loadDatacenters();
      }
    }
  }, [open, activeSection, keySet, apiKey, loadRegistries, loadDatacenters, rpDatacenters.length]);

  if (!open) return null;

  const runpodDirty =
    endpointId !== savedSnapshot.endpointId ||
    s3Mode !== savedSnapshot.s3Mode ||
    s3Endpoint !== savedSnapshot.s3Endpoint ||
    s3Region !== savedSnapshot.s3Region ||
    s3CleanupAfterDownload !== savedSnapshot.s3CleanupAfterDownload ||
    s3Bucket !== savedSnapshot.s3Bucket ||
    s3Datacenter !== savedSnapshot.s3Datacenter ||
    batchConcurrency !== savedSnapshot.batchConcurrency ||
    Boolean(apiKey || s3AccessId || s3AccessSecret);

  const comfyCloudDirty =
    comfyCloudBaseUrl.trim() !== savedSnapshot.comfyCloudBaseUrl ||
    comfyCloudSendPartnerKey !== savedSnapshot.comfyCloudSendPartnerKey ||
    comfyCloudRemoteCleanup !== savedSnapshot.comfyCloudRemoteCleanup ||
    Boolean(comfyCloudKey);

  const llmDirty =
    llmUrl !== savedSnapshot.llmUrl ||
    llmModel !== savedSnapshot.llmModel ||
    enhancerDefaultEngine !== savedSnapshot.enhancerDefaultEngine ||
    enhancerSendImages !== savedSnapshot.enhancerSendImages ||
    Boolean(llmKey);

  const localDirty =
    browserMode !== savedSnapshot.browserMode ||
    browserExecutable.trim() !== savedSnapshot.browserExecutable ||
    browserArgs.trim() !== savedSnapshot.browserArgs;

  const hasPendingBackendChanges = runpodDirty || comfyCloudDirty || llmDirty || localDirty;

  const navGroups: Array<{
    title: string;
    items: Array<{
      id: SettingsSection;
      label: string;
      icon: JSX.Element;
      dotTone?: "warning" | "success" | "accent" | null;
    }>;
  }> = [
    {
      title: t.settingsGroupLocal,
      items: [
        {
          id: "local",
          label: t.settingsTabLocal,
          icon: <SlidersHorizontal size={14} />,
        },
        {
          id: "storage",
          label: t.settingsTabStorage,
          icon: <FolderOpen size={14} />,
          dotTone: dataDirInfo?.fallback ? "warning" : null,
        },
        {
          id: "about",
          label: t.settingsTabAbout,
          icon: <Info size={14} />,
        },
      ],
    },
    {
      title: t.settingsGroupRemote,
      items: [
        {
          id: "runpod",
          label: t.settingsTabRunpod,
          icon: <Zap size={14} />,
          dotTone: runpodDirty
            ? "accent"
            : !keySet
              ? "warning"
              : savedSnapshot.endpointId
                ? "success"
                : null,
        },
        {
          id: "runpod_control",
          label: t.settingsNavRunpodControl,
          icon: <SlidersHorizontal size={14} />,
        },
        {
          id: "comfy_cloud",
          label: t.settingsTabComfyCloud,
          icon: <Cloud size={14} />,
          dotTone: comfyCloudDirty
            ? "accent"
            : comfyCloudKeySet
              ? "success"
              : null,
        },
        {
          id: "llm",
          label: t.settingsTabLlm,
          icon: <MessageSquare size={14} />,
          dotTone: llmDirty ? "accent" : null,
        },
      ],
    },
  ];

  const dotClass = (tone: "warning" | "success" | "accent" | null | undefined) => {
    if (tone === "warning") return "bg-warning";
    if (tone === "success") return "bg-success";
    if (tone === "accent") return "bg-accent";
    return "";
  };

  const handleSave = async () => {
    setSaving(true);
    setError("");
    const safeConc = clampConcurrency(batchConcurrency);
    setBatchConcurrency(safeConc);
    setBatchConcurrencyInput(String(safeConc));
    try {
      const s = await client.saveSettings({
        runpod_endpoint_id: endpointId || undefined,
        runpod_api_key: apiKey || undefined,
        comfy_cloud_api_key: comfyCloudKey || undefined,
        comfy_cloud_base_url: comfyCloudBaseUrl.trim() || undefined,
        comfy_cloud_send_partner_key: comfyCloudSendPartnerKey,
        comfy_cloud_remote_cleanup: comfyCloudRemoteCleanup,
        chat_llm_url: llmUrl,
        chat_llm_model: llmModel,
        chat_llm_key: llmKey || undefined,
        enhancer_default_engine: enhancerDefaultEngine,
        enhancer_send_images: enhancerSendImages,
        translator_native_lang: translatorNativeLang,
        translator_provider: translatorProvider,
        translator_google_cloud_key: translatorGoogleCloudKey || undefined,
        translator_gemini_api_key: translatorGeminiKey || undefined,
        translator_gemini_model: translatorGeminiModel.trim() || "gemini-2.5-flash",
        runpod_s3_mode: s3Mode,
        runpod_s3_endpoint: s3Endpoint,
        runpod_s3_region: s3Region,
        runpod_s3_cleanup_after_download: s3CleanupAfterDownload,
        runpod_s3_access_id: s3AccessId || undefined,
        runpod_s3_access_secret: s3AccessSecret || undefined,
        runpod_s3_bucket: s3Bucket,
        runpod_s3_datacenter: s3Datacenter,
        batch_concurrency: safeConc,
        browser_mode: browserMode,
        browser_executable: browserExecutable.trim(),
        browser_args: browserArgs.trim(),
        hf_token: clearHfToken ? "" : hfToken.trim() || undefined,
        github_token: clearGithubToken ? "" : githubToken.trim() || undefined,
        hf_fast_transfer: hfFastTransfer,
        runpod_registry_id: runpodRegistryId.trim(),
        runpod_default_container_disk_gb: Math.max(5, Math.min(500, parseInt(rpDefaultDiskGb, 10) || 15)),
        runpod_default_min_cuda: rpDefaultMinCuda.trim() || "13.0",
        runpod_default_datacenter: rpDefaultDc.trim().toUpperCase() || "EU-RO-1",
        runpod_default_model_profiles: rpDefaultProfiles.length > 0 ? rpDefaultProfiles : ["core", "mmh3"],
        runpod_default_sv_workers_max: Math.max(1, Math.min(50, parseInt(rpDefaultSvWorkersMax, 10) || 1)),
        runpod_default_sv_idle_timeout: Math.max(1, Math.min(3600, parseInt(rpDefaultSvIdle, 10) || 15)),
        runpod_default_sv_exec_timeout: Math.max(60, Math.min(86400, parseInt(rpDefaultSvExecTimeout, 10) || 600)),
        runpod_default_sv_flashboot: rpDefaultSvFlashboot,
        runpod_low_balance_warn_days: Math.max(1, Math.min(90, parseInt(rpLowBalanceWarnDays, 10) || 7)),
      });
      setKeySet(s.runpod_api_key_set);
      setHfTokenSet(Boolean(s.hf_token_set));
      setHfToken("");
      setClearHfToken(false);
      setGithubTokenSet(Boolean(s.github_token_set));
      setGithubToken("");
      setClearGithubToken(false);
      setHfFastTransfer(s.hf_fast_transfer !== false);
      setRunpodRegistryId(s.runpod_registry_id ?? "");
      setComfyCloudKeySet(Boolean(s.comfy_cloud_api_key_set));
      setLlmKeySet(s.chat_llm_key_set);
      setTranslatorGoogleCloudKeySet(Boolean(s.translator_google_cloud_key_set));
      setTranslatorGeminiKeySet(Boolean(s.translator_gemini_api_key_set));
      setTranslatorGoogleCloudKey("");
      setTranslatorGeminiKey("");
      setS3Mode(s.runpod_s3_mode ?? "auto");
    setS3Endpoint(s.runpod_s3_endpoint ?? "");
    setS3Region(s.runpod_s3_region ?? "");
    setS3CleanupAfterDownload(s.runpod_s3_cleanup_after_download ?? true);
    setS3TestResult(null);
    setS3IdSet(s.runpod_s3_access_id_set);
      setS3SecretSet(s.runpod_s3_access_secret_set);
      setApiKey("");
      setComfyCloudKey("");
      setLlmKey("");
      setS3AccessId("");
      setS3AccessSecret("");
      const savedComfyUrl = (s.comfy_cloud_base_url || "https://cloud.comfy.org").trim();
      setComfyCloudBaseUrl(savedComfyUrl);
      const savedSendPartnerKey = Boolean(s.comfy_cloud_send_partner_key);
      setComfyCloudSendPartnerKey(savedSendPartnerKey);
      const savedRemoteCleanup: RemoteMediaCleanup =
        s.comfy_cloud_remote_cleanup === "outputs" || s.comfy_cloud_remote_cleanup === "all"
          ? s.comfy_cloud_remote_cleanup
          : "off";
      setComfyCloudRemoteCleanup(savedRemoteCleanup);
      const savedBrowserMode: BrowserLaunchMode =
        s.browser_mode === "app" || s.browser_mode === "custom" || s.browser_mode === "none"
          ? s.browser_mode
          : "default";
      const savedBrowserExec = s.browser_executable ?? "";
      const savedBrowserArgs = s.browser_args ?? "";
      setBrowserMode(savedBrowserMode);
      setBrowserExecutable(savedBrowserExec);
      setBrowserArgs(savedBrowserArgs);
      setSavedSnapshot({
        endpointId: s.runpod_endpoint_id,
        comfyCloudBaseUrl: savedComfyUrl,
        comfyCloudSendPartnerKey: savedSendPartnerKey,
        comfyCloudRemoteCleanup: savedRemoteCleanup,
        llmUrl,
        llmModel,
        enhancerDefaultEngine,
        enhancerSendImages,
        s3Mode: s.runpod_s3_mode ?? "auto",
        s3Endpoint: s.runpod_s3_endpoint ?? "",
        s3Region: s.runpod_s3_region ?? "",
        s3CleanupAfterDownload: s.runpod_s3_cleanup_after_download ?? true,
        s3Bucket: s.runpod_s3_bucket,
        s3Datacenter: s.runpod_s3_datacenter,
        batchConcurrency: clampConcurrency(Number(s.batch_concurrency ?? safeConc)),
        browserMode: savedBrowserMode,
        browserExecutable: savedBrowserExec,
        browserArgs: savedBrowserArgs,
      });
      onSaved(s.runpod_endpoint_id, s);
      onClose();
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        className="flex h-[min(88vh,690px)] w-[min(94vw,790px)] flex-col overflow-hidden rounded-2xl border border-border-strong bg-panel shadow-[var(--shadow-pop)]"
        style={{ animation: "fh-fade-up .2s ease-out" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Fixed Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-border bg-panel/90 px-5 py-3.5">
          <div className="flex items-center gap-2 text-[14px] font-bold tracking-tight">
            <Settings size={15} className="text-accent" /> {t.settings}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-muted transition-colors hover:bg-panel-hover hover:text-text"
          >
            <X size={16} />
          </button>
        </div>

        {/* Mobile / Narrow Grouped Tabs */}
        <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-border bg-bg-elev/50 px-4 py-2 md:hidden">
          {navGroups.map((grp, gi) => (
            <div key={grp.title} className="flex items-center gap-1">
              {gi > 0 && <span className="mx-1 h-4 w-px bg-border" />}
              {grp.items.map((item) => {
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectSection(item.id)}
                    className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                      active
                        ? "border-accent/60 bg-accent/15 text-accent-hover"
                        : "border-transparent text-muted hover:bg-panel-hover hover:text-text"
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                    {item.dotTone && (
                      <span className={`h-1.5 w-1.5 rounded-full ${dotClass(item.dotTone)}`} />
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        {/* Split Body */}
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Desktop Left Grouped Sidebar */}
          <aside className="hidden w-56 shrink-0 flex-col gap-4 overflow-y-auto border-r border-border bg-bg-elev/40 p-3.5 md:flex">
            {navGroups.map((grp, idx) => (
              <div key={grp.title} className={idx > 0 ? "border-t border-border/70 pt-3.5" : ""}>
                <div className="mb-1.5 px-2.5 text-[10px] font-bold uppercase tracking-[0.08em] text-faint">
                  {grp.title}
                </div>
                <div className="space-y-1">
                  {grp.items.map((item) => {
                    const active = activeSection === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => selectSection(item.id)}
                        className={`flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left text-[12px] font-medium transition-all ${
                          active
                            ? "border-accent/50 bg-accent/15 text-text shadow-[0_0_12px_rgb(124_92_255/0.12)]"
                            : "border-transparent text-muted hover:bg-panel-hover/70 hover:text-text"
                        }`}
                      >
                        <span className={active ? "text-accent" : "text-muted"}>{item.icon}</span>
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        {item.dotTone && (
                          <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass(item.dotTone)}`} />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </aside>

          {/* Right Content Area */}
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            {activeSection === "local" && (
              <div className="space-y-4">
                <div className={`space-y-3 rounded-xl border px-4 py-3 ${
                  upd && !upd.upToDate && !upd.noReleases && !upd.error
                    ? "border-accent/50 bg-accent/10"
                    : "border-border bg-bg-elev/40"
                }`}>
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                        {t.appUpdatesSection}
                        {upd && !upd.upToDate && !upd.noReleases && !upd.error && upd.latest && (
                          <span className="rounded-full bg-accent/20 px-2 py-0.5 text-[10px] font-bold text-accent-hover">
                            v{upd.latest}
                          </span>
                        )}
                      </div>
                      <div className="text-[12px] font-medium text-text">
                        IVIai Studio v{upd?.current ?? (appVersion || appPackage.version)}
                      </div>
                    </div>
                    <span className="flex items-center gap-2 text-[11px]">
                      {upd?.error && (
                        <span className="text-danger" title={upd.error}>
                          {t.updateFailed}
                          {upd.error !== "failed" ? ` (${upd.error})` : ""}
                        </span>
                      )}
                      {upd?.noReleases && (
                        <span className="text-muted">{format(t.updateNoReleases, upd.current)}</span>
                      )}
                      {upd?.upToDate && !upd?.noReleases && (
                        <span className="text-muted">{format(t.updateUpToDate, upd.current)}</span>
                      )}
                      {upd && !upd.upToDate && !upd.noReleases && !upd.error && (
                        <button
                          type="button"
                          onClick={() => {
                            if (onOpenUpdateModal) {
                              onOpenUpdateModal(upd);
                              return;
                            }
                            const url = upd.downloadUrl ?? upd.releaseUrl ?? "";
                            if (!url) return;
                            if (bridge?.openExternal) bridge.openExternal(url);
                            else window.open(url, "_blank", "noopener,noreferrer");
                          }}
                          className="rounded-lg bg-accent px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-accent-hover"
                        >
                          {upd.canSelfUpdate ? t.updateInstallNow : t.updateDownload}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          onClearSkippedUpdate?.();
                          setUpdChecking(true);
                          setUpd(null);
                          try {
                            setUpd(
                              bridge?.checkForUpdates
                                ? await bridge.checkForUpdates()
                                : await client.checkForUpdates(true)
                            );
                          } catch {
                            setUpd({ error: "failed" });
                          } finally {
                            setUpdChecking(false);
                          }
                        }}
                        disabled={updChecking}
                        className="flex items-center gap-1 font-semibold text-accent hover:underline disabled:opacity-50"
                      >
                        <RefreshCw size={10} className={updChecking ? "animate-spin" : ""} />
                        {t.updateCheck}
                      </button>
                    </span>
                  </div>
                  {onAutoUpdateCheckChange && (
                    <div className="flex items-center justify-between gap-4 border-t border-border/60 pt-2.5">
                      <div>
                        <div className="text-[12px] font-medium text-text">{t.updateAutoCheckLabel}</div>
                        <div className="text-[11px] text-faint">{t.updateAutoCheckDesc}</div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={autoUpdateCheck}
                        onClick={() => onAutoUpdateCheckChange(!autoUpdateCheck)}
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                          autoUpdateCheck ? "bg-accent" : "bg-border"
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                            autoUpdateCheck ? "translate-x-4" : "translate-x-1"
                          }`}
                        />
                      </button>
                    </div>
                  )}
                </div>
                <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-bg-elev/40 px-4 py-3">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                    {t.language}
                  </span>
                  <Select
                    value={lang}
                    onChange={(e) => setLang(e.target.value as Language)}
                    className="w-40 py-1.5 text-[12px]"
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.label}
                      </option>
                    ))}
                  </Select>
                </div>

                {/* Prompt Translator */}
                <div className="space-y-3 rounded-xl border border-border bg-bg-elev/40 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                      <Languages size={13} className="text-accent" />
                      {t.translatorSectionTitle}
                    </span>
                    <button
                      type="button"
                      disabled={translatorTesting}
                      onClick={async () => {
                        setTranslatorTesting(true);
                        setTranslatorTestMsg(null);
                        try {
                          const resolved = resolveNativeLanguage(translatorNativeLang, osLocale, lang);
                          const res = await client.translatePrompt({
                            text: "cinema lighting, golden hour",
                            source_lang: "en",
                            target_lang: resolved,
                            provider: translatorProvider,
                            api_key:
                              translatorProvider === "gemini"
                                ? translatorGeminiKey.trim() || undefined
                                : translatorProvider === "google_cloud"
                                  ? translatorGoogleCloudKey.trim() || undefined
                                  : undefined,
                            model:
                              translatorProvider === "gemini"
                                ? translatorGeminiModel.trim() || undefined
                                : undefined,
                          });
                          setTranslatorTestMsg({ ok: true, text: format(t.translatorTestOk, res.translated_text) });
                        } catch (e) {
                          setTranslatorTestMsg({ ok: false, text: extractApiError(e) });
                        } finally {
                          setTranslatorTesting(false);
                        }
                      }}
                      className="rounded-md border border-border bg-bg-elev px-2.5 py-1 text-[11px] font-medium text-muted transition-colors hover:border-accent/50 hover:text-text disabled:opacity-50"
                    >
                      {translatorTesting ? t.translatorTesting : t.translatorTestBtn}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[12px] text-muted">{t.translatorNativeLang}</span>
                    <Select
                      value={translatorNativeLang}
                      onChange={(e) => setTranslatorNativeLang(e.target.value)}
                      className="w-56 py-1.5 text-[12px]"
                    >
                      <option value="auto">
                        {format(
                          t.translatorNativeAuto,
                          getTranslatorLanguageLabel(resolveNativeLanguage("auto", osLocale, lang))
                        )}
                      </option>
                      {TRANSLATOR_LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.label}
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[12px] text-muted">{t.translatorProvider}</span>
                    <Select
                      value={translatorProvider}
                      onChange={(e) => setTranslatorProvider(e.target.value as TranslatorProvider)}
                      className="w-56 py-1.5 text-[12px]"
                    >
                      <option value="google_free">{t.translatorProviderGoogleFree}</option>
                      <option value="google_cloud">{t.translatorProviderGoogleCloud}</option>
                      <option value="gemini">{t.translatorProviderGemini}</option>
                      <option value="llm">{t.translatorProviderLlm}</option>
                    </Select>
                  </div>

                  {translatorProvider === "google_cloud" && (
                    <div className="space-y-2 rounded-lg border border-border/60 bg-bg/40 p-3">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-muted">{t.translatorGoogleCloudKey}</span>
                        <span className="font-mono text-[10px] text-faint">
                          {format(t.translatorGoogleCloudMonthlyChars, translatorGcloudChars.toLocaleString())}
                        </span>
                      </div>
                      <TextInput
                        type="password"
                        value={translatorGoogleCloudKey}
                        onChange={(e) => setTranslatorGoogleCloudKey(e.target.value)}
                        placeholder={translatorGoogleCloudKeySet ? "•••••••• (saved)" : "AIza..."}
                      />
                    </div>
                  )}

                  {translatorProvider === "gemini" && (
                    <div className="space-y-2 rounded-lg border border-border/60 bg-bg/40 p-3">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-muted">{t.translatorGeminiKey}</span>
                        <a
                          href="https://aistudio.google.com/apikey"
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => {
                            const openExt = (window as unknown as { forgehub?: ForgehubBridge }).forgehub?.openExternal;
                            if (openExt) {
                              e.preventDefault();
                              openExt("https://aistudio.google.com/apikey");
                            }
                          }}
                          className="text-[10px] text-accent hover:underline"
                        >
                          Google AI Studio ↗
                        </a>
                      </div>
                      <TextInput
                        type="password"
                        value={translatorGeminiKey}
                        onChange={(e) => setTranslatorGeminiKey(e.target.value)}
                        onBlur={() => {
                          if (translatorGeminiKey.trim()) {
                            void fetchGeminiModels(translatorGeminiKey);
                          }
                        }}
                        placeholder={translatorGeminiKeySet ? "•••••••• (saved)" : "AIza..."}
                      />
                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-muted">{t.translatorGeminiModel}</span>
                          <div className="flex items-center gap-1.5">
                            <Select
                              value={
                                geminiModels.length > 0 &&
                                !geminiCustomModel &&
                                geminiModels.some((m) => m.id === translatorGeminiModel)
                                  ? translatorGeminiModel
                                  : "__custom__"
                              }
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val === "__custom__") {
                                  setGeminiCustomModel(true);
                                } else {
                                  setGeminiCustomModel(false);
                                  setTranslatorGeminiModel(val);
                                }
                              }}
                              className="w-48 py-1 font-mono text-[11px]"
                            >
                              {geminiModels.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.id}
                                </option>
                              ))}
                              <option value="__custom__">{t.translatorGeminiModelCustom}</option>
                            </Select>
                            <button
                              type="button"
                              disabled={geminiModelsLoading || (!translatorGeminiKey.trim() && !translatorGeminiKeySet)}
                              onClick={() => void fetchGeminiModels()}
                              title={geminiModelsLoading ? t.translatorGeminiModelsLoading : t.translatorGeminiModelsRefresh}
                              className="flex h-7 w-7 items-center justify-center rounded-md border border-border bg-bg-elev text-muted transition-colors hover:border-accent/50 hover:text-text disabled:opacity-40"
                            >
                              <RefreshCw size={12} className={geminiModelsLoading ? "animate-spin" : ""} />
                            </button>
                          </div>
                        </div>
                        {(geminiCustomModel ||
                          geminiModels.length === 0 ||
                          !geminiModels.some((m) => m.id === translatorGeminiModel)) && (
                          <div className="flex justify-end">
                            <TextInput
                              value={translatorGeminiModel}
                              onChange={(e) => setTranslatorGeminiModel(e.target.value)}
                              placeholder="gemini-2.5-flash"
                              className="w-56 font-mono text-[11px]"
                            />
                          </div>
                        )}
                        {geminiModelsError && (
                          <div className="text-right text-[10px] text-amber-300">{geminiModelsError}</div>
                        )}
                      </div>
                    </div>
                  )}

                  {translatorProvider === "llm" && (
                    <div className="flex items-center justify-between rounded-lg border border-border/60 bg-bg/40 px-3 py-2 text-[11px]">
                      <span className={llmUrl.trim() ? "text-emerald-400" : "text-amber-400"}>
                        {llmUrl.trim() ? `${t.translatorLlmStatusOk} (${llmModel || "default"})` : t.translatorLlmStatusMissing}
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveSection("llm")}
                        className="text-accent hover:underline"
                      >
                        {t.translatorOpenLlmSettings}
                      </button>
                    </div>
                  )}

                  {translatorTestMsg && (
                    <div
                      className={`rounded-lg border px-3 py-1.5 text-[11px] ${
                        translatorTestMsg.ok
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                          : "border-danger/30 bg-danger/10 text-danger"
                      }`}
                    >
                      {translatorTestMsg.text}
                    </div>
                  )}
                </div>

                <div className="space-y-2.5 rounded-xl border border-border bg-bg-elev/40 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                      {t.galleryModeLabel}
                    </span>
                    <Select
                      value={galleryMode}
                      onChange={(e) => onGalleryModeChange(e.target.value as GalleryPaginationMode)}
                      className="w-44 py-1.5 text-[12px]"
                    >
                      <option value="continuous">{t.galleryModeContinuous}</option>
                      <option value="paged">{t.galleryModePaged}</option>
                    </Select>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[12px] text-muted">{t.galleryPageSize}</span>
                    <Select
                      value={String(galleryPageSize)}
                      onChange={(e) => onGalleryPageSizeChange(Number(e.target.value))}
                      className="w-28 py-1.5 font-mono text-[12px]"
                    >
                      {GALLERY_PAGE_SIZES.map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>

                <div className="space-y-2.5 rounded-xl border border-border bg-bg-elev/40 p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                    {t.workflowsSection}
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[12px] text-text">{t.favoritesOnlyDefaultLabel}</div>
                      <div className="text-[10px] text-faint">{t.favoritesOnlyDefaultHint}</div>
                    </div>
                    <Toggle checked={favoritesOnlyDefault} onChange={onFavoritesOnlyDefaultChange} />
                  </div>
                </div>

                <div className="space-y-2.5 rounded-xl border border-border bg-bg-elev/40 p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                    {t.batchConfirmSection}
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[12px] text-text">{t.batchConfirmLabel}</div>
                      <div className="text-[10px] text-faint">{t.batchConfirmHint}</div>
                    </div>
                    <TextInput
                      type="number"
                      min={0}
                      max={500}
                      value={String(batchConfirmThreshold)}
                      onChange={(e) => {
                        const raw = parseInt(e.target.value, 10);
                        if (Number.isNaN(raw)) {
                          onBatchConfirmThresholdChange(0);
                        } else {
                          onBatchConfirmThresholdChange(Math.max(0, Math.min(500, raw)));
                        }
                      }}
                      className="w-28 py-1.5 text-right font-mono text-[12px]"
                    />
                  </div>
                </div>

                <div className="space-y-3 rounded-xl border border-border bg-bg-elev/40 px-4 py-3">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                      Browser Launcher
                    </div>
                    <div className="text-[11px] text-faint">
                      Controls which browser opens when starting the standalone executable.
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {(
                      [
                        { id: "default", label: "System default" },
                        { id: "app", label: "App window" },
                        { id: "custom", label: "Custom" },
                        { id: "none", label: "Headless" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setBrowserMode(opt.id)}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                          browserMode === opt.id
                            ? "border-accent/60 bg-accent/15 text-accent-hover"
                            : "border-border bg-panel text-muted hover:text-text"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {browserMode === "custom" && (
                    <div className="space-y-2.5 pt-1">
                      <div>
                        <Label>Browser executable</Label>
                        <TextInput
                          value={browserExecutable}
                          onChange={(e) => setBrowserExecutable(e.target.value)}
                          placeholder="C:\Program Files\Google\Chrome\Application\chrome.exe"
                          className="font-mono text-[12px]"
                        />
                      </div>
                      <div>
                        <Label>Command-line arguments</Label>
                        <TextInput
                          value={browserArgs}
                          onChange={(e) => setBrowserArgs(e.target.value)}
                          placeholder='--profile-directory="Profile 2" --incognito {url}'
                          className="font-mono text-[12px]"
                        />
                        <div className="mt-1 text-[10px] text-faint">
                          Use <code className="text-muted">{"{url}"}</code> where the studio URL should be inserted (appended automatically if omitted).
                        </div>
                      </div>
                    </div>
                  )}
                </div>

              </div>
            )}

            {activeSection === "about" && (
              <div className="space-y-4">
                <div className="space-y-2 rounded-xl border border-border bg-bg-elev/40 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                        {t.aboutSectionTitle}
                      </div>
                      <div className="mt-0.5 text-[14px] font-bold text-text">
                        IVIai Studio <span className="font-mono text-[12px] font-medium text-accent">v{appVersion || appPackage.version}</span>
                      </div>
                    </div>
                    <Badge tone="accent">BSL 1.1 → Apache 2.0</Badge>
                  </div>
                  <p className="text-[12px] text-muted leading-relaxed">
                    {t.aboutLicenseSummary}
                  </p>
                  <div className="space-y-1 pt-1 text-[11px] text-faint">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span>© 2026 Marcos C. Monteiro / IVIai Studio Contributors</span>
                      <span>•</span>
                      <a
                        href={appPackage.homepage}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => {
                          if (bridge?.openExternal) {
                            e.preventDefault();
                            bridge.openExternal(appPackage.homepage);
                          }
                        }}
                        className="text-accent hover:underline"
                      >
                        {appPackage.homepage}
                      </a>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span>{t.aboutDerivedFrom}</span>
                      <span>•</span>
                      <a
                        href="https://github.com/huchukato/ForgeHub"
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => {
                          if (bridge?.openExternal) {
                            e.preventDefault();
                            bridge.openExternal("https://github.com/huchukato/ForgeHub");
                          }
                        }}
                        className="text-accent hover:underline"
                      >
                        https://github.com/huchukato/ForgeHub
                      </a>
                    </div>
                  </div>
                </div>

                <div className="overflow-hidden rounded-xl border border-border bg-bg-elev/40">
                  <div className="flex items-center justify-between border-b border-border px-3 py-2">
                    <div className="inline-flex rounded-lg border border-border bg-panel p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setLegalDocTab("license")}
                        className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                          legalDocTab === "license"
                            ? "bg-accent/20 text-accent-hover"
                            : "text-muted hover:text-text"
                        }`}
                      >
                        {t.aboutLicenseTab}
                      </button>
                      <button
                        type="button"
                        onClick={() => setLegalDocTab("notice")}
                        className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                          legalDocTab === "notice"
                            ? "bg-accent/20 text-accent-hover"
                            : "text-muted hover:text-text"
                        }`}
                      >
                        {t.aboutNoticeTab}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const raw = legalDocTab === "license" ? licenseText : noticeText;
                        navigator.clipboard?.writeText(raw).then(() => {
                          setLegalCopied(true);
                          setTimeout(() => setLegalCopied(false), 1800);
                        }).catch(() => {});
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] font-medium text-muted transition-colors hover:border-border-strong hover:text-text"
                    >
                      {legalCopied ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                      <span>{legalCopied ? t.aboutCopied : t.aboutCopy}</span>
                    </button>
                  </div>
                  <pre className="max-h-[340px] overflow-auto whitespace-pre-wrap break-words p-3.5 font-mono text-[11px] leading-relaxed text-muted select-text">
                    {legalDocTab === "license" ? licenseText : noticeText}
                  </pre>
                </div>
              </div>
            )}

            {activeSection === "storage" && (
              <div className="space-y-4">
                {dataDirInfo && (
                  <div className="space-y-3 rounded-xl border border-border bg-bg-elev/40 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                        <FolderOpen size={13} className="text-accent" />
                        {t.dataDirSection}
                      </div>
                      <Badge
                        tone={
                          dataDirInfo.source === "fallback"
                            ? "warning"
                            : dataDirInfo.source === "default"
                              ? "muted"
                              : "accent"
                        }
                      >
                        {dataDirInfo.source === "fallback"
                          ? t.dataDirSourceFallback
                          : dataDirInfo.source === "cli"
                            ? t.dataDirSourceCli
                            : dataDirInfo.source === "env"
                              ? t.dataDirSourceEnv
                              : dataDirInfo.source === "config"
                                ? t.dataDirSourceCustom
                                : t.dataDirSourceDefault}
                      </Badge>
                    </div>

                    <div>
                      <div className="mb-1 text-[10px] uppercase tracking-[0.06em] text-faint">
                        {t.dataDirActive}
                      </div>
                      <div className="select-all break-all rounded-md border border-border bg-bg px-2.5 py-1.5 font-mono text-[11px] text-text">
                        {dataDirInfo.active}
                      </div>
                    </div>

                    {dataDirInfo.fallback && (
                      <div className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-2.5 py-2 text-[11px] text-warning">
                        <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                        <div className="min-w-0 space-y-0.5">
                          <div className="break-all">
                            {format(t.dataDirFallbackBanner, dataDirInfo.requested, dataDirInfo.active)}
                          </div>
                          {dataDirInfo.fallbackReason && (
                            <div className="text-[10px] opacity-85">
                              {format(t.dataDirFallbackReason, dataDirInfo.fallbackReason)}
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {dataDirInfo.source === "cli" && (
                      <div className="rounded-md border border-accent/30 bg-accent/10 px-2.5 py-1.5 text-[10px] text-muted">
                        {t.dataDirCliHint}
                      </div>
                    )}

                    <div>
                      <Label>{t.dataDirInputLabel}</Label>
                      <div className="flex gap-2">
                        <TextInput
                          value={dataDirInput}
                          onChange={(e) => setDataDirInput(e.target.value)}
                          placeholder={t.dataDirPlaceholder}
                          className="font-mono text-[12px]"
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          disabled={switchingDir}
                          onClick={async () => {
                            const res = bridge?.selectDirectory
                              ? await bridge.selectDirectory(dataDirInput || dataDirInfo.active)
                              : await client.selectDirectory(dataDirInput || dataDirInfo.active);
                            if (!res.canceled && res.path) setDataDirInput(res.path);
                          }}
                          className="shrink-0 px-3 py-1.5 text-[12px]"
                        >
                          {t.dataDirBrowse}
                        </Button>
                      </div>
                    </div>

                    <label className="flex cursor-pointer items-start gap-2 text-[11px] text-muted">
                      <input
                        type="checkbox"
                        checked={copySettings}
                        onChange={(e) => setCopySettings(e.target.checked)}
                        className="mt-0.5 accent-[var(--color-accent)]"
                      />
                      <span>
                        <span className="block text-text">{t.dataDirCopySettings}</span>
                        <span className="block text-[10px] text-faint">{t.dataDirCopySettingsHint}</span>
                      </span>
                    </label>

                    {dirError && (
                      <div className="rounded-md bg-danger/10 px-2.5 py-1.5 text-[11px] text-danger">
                        {dirError}
                      </div>
                    )}
                    {dirSuccess && (
                      <div className="rounded-md bg-success/10 px-2.5 py-1.5 text-[11px] text-success">
                        {dirSuccess}
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-0.5">
                      {(dataDirInfo.source !== "default" || Boolean(dataDirInfo.configured)) && (
                        <Button
                          type="button"
                          variant="ghost"
                          disabled={switchingDir}
                          onClick={() => void applyDataDir("")}
                          className="px-3 py-1.5 text-[11px]"
                        >
                          {t.dataDirResetDefault}
                        </Button>
                      )}
                      <Button
                        type="button"
                        disabled={switchingDir || !dataDirInput.trim()}
                        onClick={() => void applyDataDir(dataDirInput.trim())}
                        className="px-3 py-1.5 text-[11px]"
                      >
                        {switchingDir ? t.dataDirApplying : t.dataDirApply}
                      </Button>
                    </div>
                  </div>
                )}

                <div className="space-y-2.5 rounded-xl border border-danger/30 bg-danger/5 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[12px] font-semibold text-text">
                        {t.storageCleanupTitle}
                      </div>
                      <div className="mt-0.5 text-[11px] text-muted">
                        {t.storageCleanupPreservedHint}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="danger"
                      disabled={switchingDir}
                      onClick={() => void openCleanupModal()}
                      className="flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-[11px]"
                    >
                      <Trash2 size={12} />
                      {t.storageCleanupButton}
                    </Button>
                  </div>
                  {cleanupSuccess && (
                    <div className="rounded-md bg-success/10 px-2.5 py-1.5 text-[11px] text-success">
                      {cleanupSuccess}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeSection === "runpod" && (
              <div className="space-y-4">
                {/* Connection & Endpoint */}
                <div className="space-y-3 rounded-xl border border-border bg-bg-elev/40 p-4">
                  <div className="flex items-center justify-between gap-2 border-b border-border pb-2.5">
                    <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
                      <span className="flex h-5 w-5 items-center justify-center rounded-md border border-accent/40 bg-accent/15 text-accent">
                        <Zap size={11} />
                      </span>
                      {t.runpodServerless}
                    </div>
                    <Badge tone={keySet || apiKey ? "success" : "warning"}>
                      {keySet || apiKey ? t.settingsStatusConfigured : t.settingsStatusKeyMissing}
                    </Badge>
                  </div>

                  <div>
                    <Label>
                      {t.apiKey} {keySet && <span className="normal-case text-accent">{t.apiKeySet}</span>}
                    </Label>
                    <TextInput
                      type="password"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value.trim())}
                      placeholder="rpa_…"
                      className="mb-1 font-mono"
                    />
                    <div className="text-[11px]">
                      <a
                        href="https://console.runpod.io/user/credentials"
                        target="_blank"
                        rel="noreferrer"
                        className="text-accent hover:underline"
                      >
                        {t.getApiKey}
                      </a>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <Label>{t.endpointId}</Label>
                      <button
                        type="button"
                        onClick={() => void detect()}
                        disabled={detecting}
                        className="flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline disabled:opacity-50"
                      >
                        <RefreshCw size={10} className={detecting ? "animate-spin" : ""} />
                        {detecting ? t.detecting : t.detect}
                      </button>
                    </div>
                    {endpoints.length > 1 &&
                      (() => {
                        const podEps = endpoints.filter((ep) => ep.kind === "pod");
                        const svEps = endpoints.filter((ep) => ep.kind !== "pod");
                        const renderOption = (ep: RunpodEndpoint) => (
                          <option key={ep.id} value={ep.id}>
                            {ep.kind === "pod" ? "[Pod] " : "[Serverless] "}
                            {ep.name || ep.id}
                            {ep.gpus ? ` · ${ep.gpus}` : ""}
                            {ep.kind === "serverless" && ep.workers != null
                              ? ` · max ${ep.workers}w`
                              : ""}
                            {ep.kind === "pod" && ep.port8000 === false ? " (no :8000)" : ""}
                            {` (${ep.id})`}
                          </option>
                        );
                        return (
                          <Select
                            value={endpointId}
                            onChange={(e) => {
                              const nextId = e.target.value;
                              setEndpointId(nextId);
                              const picked = endpoints.find((ep) => ep.id === nextId);
                              if (picked) applyEndpointStorage(picked);
                            }}
                            className="mb-2 font-mono"
                          >
                            <option value="">{t.pickEndpoint}</option>
                            {podEps.length > 0 && (
                              <optgroup label={`Pods (${podEps.length})`}>
                                {podEps.map(renderOption)}
                              </optgroup>
                            )}
                            {svEps.length > 0 && (
                              <optgroup label={`Serverless (${svEps.length})`}>
                                {svEps.map(renderOption)}
                              </optgroup>
                            )}
                          </Select>
                        );
                      })()}
                    <TextInput
                      value={endpointId}
                      onChange={(e) => handleEndpointIdEdit(e.target.value)}
                      placeholder="2zehy6ujr6peku or https://<pod-id>-8000.proxy.runpod.net"
                      className="font-mono"
                    />
                    {detectMsg && <div className="mt-1.5 text-[10px] text-muted">{detectMsg}</div>}
                  </div>
                </div>

                {/* Concurrency & RunPod Workers (Level 2) */}
                <RunpodConcurrencyCard
                  endpointId={endpointId}
                  endpointKind={remoteEndpointKind}
                  hasApiKey={Boolean(keySet || apiKey)}
                  remoteWorkersMax={remoteWorkersMax}
                  remoteWorkersMin={remoteWorkersMin}
                  refreshingEndpoint={s3Detecting}
                  onRefreshEndpoint={() => void detectStorage()}
                  batchConcurrency={batchConcurrency}
                  batchConcurrencyInput={batchConcurrencyInput}
                  onBatchConcurrencyInputChange={handleBatchConcurrencyInputChange}
                  onBatchConcurrencyBlur={handleBatchConcurrencyBlur}
                  onQuickSetBatchConcurrency={handleQuickSetBatchConcurrency}
                  remoteWorkersInput={remoteWorkersInput}
                  onRemoteWorkersInputChange={setRemoteWorkersInput}
                  onRemoteWorkersBlur={handleRemoteWorkersBlur}
                  remoteWorkersMinInput={remoteWorkersMinInput}
                  onRemoteWorkersMinInputChange={setRemoteWorkersMinInput}
                  idleTimeoutInput={idleTimeoutInput}
                  onIdleTimeoutInputChange={setIdleTimeoutInput}
                  execTimeoutSecInput={execTimeoutSecInput}
                  onExecTimeoutSecInputChange={setExecTimeoutSecInput}
                  scalerTypeInput={scalerTypeInput}
                  onScalerTypeInputChange={setScalerTypeInput}
                  scalerValueInput={scalerValueInput}
                  onScalerValueInputChange={setScalerValueInput}
                  inQueueCount={inQueueCount}
                  purgingQueue={purgingQueue}
                  onPurgeQueue={() => void handlePurgeQueue()}
                  podStatus={podStatusState}
                  podCostPerHr={podCostPerHr}
                  podStopAt={podStopAt}
                  actingPod={actingPod}
                  onPodAction={(action) => void handlePodActionInSettings(action)}
                  onPodAutoStop={(hours) => void handlePodAutoStopInSettings(hours)}
                  syncLocalOnRemoteApply={syncLocalOnRemoteApply}
                  onSyncLocalOnRemoteApplyChange={setSyncLocalOnRemoteApply}
                  updatingRemoteWorkers={updatingRemoteWorkers}
                  onApplyRemoteWorkers={() => void applyRemoteWorkers()}
                  workersMsg={workersMsg}
                  workersErr={workersErr}
                />

                {/* S3 Storage */}
                <div className="space-y-3 rounded-xl border border-border bg-bg-elev/40 p-4">
                  <div className="flex items-center gap-2 border-b border-border pb-2.5 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
                    <span className="flex h-5 w-5 items-center justify-center rounded-md border border-accent/40 bg-accent/15 text-accent">
                      <HardDrive size={11} />
                    </span>
                    {t.s3Section}
                  </div>
                  <div className="text-[11px] text-muted">
                    {t.s3Hint}{" "}
                    <a
                      href="https://console.runpod.io/user/credentials?tab=s3-api-key"
                      target="_blank"
                      rel="noreferrer"
                      className="text-accent hover:underline"
                    >
                      {t.getApiKey}
                    </a>
                  </div>

                  <div>
                    <Label>{t.s3ModeLabel}</Label>
                    <Select
                      value={s3Mode}
                      onChange={(e) => {
                        const next = e.target.value as RunpodS3Mode;
                        setS3Mode(next);
                        setS3TestResult(null);
                        if (next === "runpod_volume" && s3Volumes.length === 0 && !s3VolumesLoading) {
                          setS3VolumesLoading(true);
                          void client
                            .listNetworkVolumes()
                            .then((res) => setS3Volumes(res.volumes ?? []))
                            .catch(() => {})
                            .finally(() => setS3VolumesLoading(false));
                        }
                      }}
                    >
                      <option value="auto">{t.s3ModeAuto}</option>
                      <option value="runpod_volume">{t.s3ModeRunpodVolume}</option>
                      <option value="cloudflare_r2">{t.s3ModeCloudflareR2}</option>
                      <option value="off">{t.s3ModeOff}</option>
                    </Select>
                  </div>

                  {s3Mode === "off" ? (
                    <div className="rounded-md border border-border bg-bg/60 px-2.5 py-2 text-[11px] text-muted">
                      {t.s3OffHint}
                    </div>
                  ) : (
                    <>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <Label>
                            {t.s3AccessId}{" "}
                            {s3IdSet && <span className="normal-case text-accent">{t.apiKeySet}</span>}
                          </Label>
                          <TextInput
                            type="password"
                            value={s3AccessId}
                            onChange={(e) => setS3AccessId(e.target.value.trim())}
                            placeholder="user_…"
                            className="font-mono"
                          />
                        </div>
                        <div>
                          <Label>
                            {t.s3AccessSecret}{" "}
                            {s3SecretSet && <span className="normal-case text-accent">{t.apiKeySet}</span>}
                          </Label>
                          <TextInput
                            type="password"
                            value={s3AccessSecret}
                            onChange={(e) => setS3AccessSecret(e.target.value.trim())}
                            placeholder="rps_…"
                            className="font-mono"
                          />
                        </div>
                      </div>

                      {s3Mode === "runpod_volume" && (
                        <div>
                          <div className="flex items-center justify-between">
                            <Label>{t.s3DedicatedVolumePick}</Label>
                            <button
                              type="button"
                              onClick={() => {
                                setS3VolumesLoading(true);
                                void client
                                  .listNetworkVolumes()
                                  .then((res) => setS3Volumes(res.volumes ?? []))
                                  .catch(() => {})
                                  .finally(() => setS3VolumesLoading(false));
                              }}
                              disabled={s3VolumesLoading}
                              className="flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline disabled:opacity-50"
                            >
                              <RefreshCw size={10} className={s3VolumesLoading ? "animate-spin" : ""} />
                              {t.s3RefreshVolumes}
                            </button>
                          </div>
                          {s3Volumes.filter((v) => v.s3Supported !== false).length > 0 ? (
                            <Select
                              value={s3Bucket}
                              onChange={(e) => {
                                const vid = e.target.value;
                                setS3Bucket(vid);
                                const picked = s3Volumes.find((v) => v.id === vid);
                                if (picked?.datacenter) {
                                  setS3Datacenter(picked.datacenter.toLowerCase());
                                }
                                setS3TestResult(null);
                              }}
                              className="font-mono"
                            >
                              <option value="">{t.s3DedicatedVolumePick}</option>
                              {s3Volumes
                                .filter((v) => v.s3Supported !== false)
                                .map((v) => (
                                  <option key={v.id} value={v.id}>
                                    {(v.name || v.id) +
                                      (v.size ? ` · ${v.size} GB` : "") +
                                      (v.datacenter ? ` · ${v.datacenter}` : "") +
                                      ` (${v.id})`}
                                  </option>
                                ))}
                            </Select>
                          ) : (
                            <div className="text-[11px] text-muted">
                              {s3VolumesLoading ? t.s3Detecting : t.s3NoS3Volumes}
                            </div>
                          )}
                        </div>
                      )}

                      {s3Mode === "cloudflare_r2" ? (
                        <div className="space-y-3">
                          <div>
                            <Label>{t.s3EndpointUrl}</Label>
                            <TextInput
                              value={s3Endpoint}
                              onChange={(e) => setS3Endpoint(e.target.value.trim())}
                              placeholder="https://<account-id>.r2.cloudflarestorage.com"
                              className="font-mono"
                            />
                          </div>
                          <div className="grid gap-3 sm:grid-cols-2">
                            <div>
                              <Label>{t.s3BucketName}</Label>
                              <TextInput
                                value={s3Bucket}
                                onChange={(e) => setS3Bucket(e.target.value.trim())}
                                placeholder="forgehub-outputs"
                                className="font-mono"
                              />
                            </div>
                            <div>
                              <Label>{t.s3Region}</Label>
                              <TextInput
                                value={s3Region}
                                onChange={(e) => setS3Region(e.target.value.trim())}
                                placeholder="auto"
                                className="font-mono"
                              />
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <div className="flex items-center justify-between">
                              <Label>{t.s3Volume}</Label>
                              {s3Mode === "auto" && (
                                <button
                                  type="button"
                                  onClick={() => void detectStorage()}
                                  disabled={s3Detecting || !endpointId.trim()}
                                  className="flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline disabled:opacity-50"
                                >
                                  <RefreshCw size={10} className={s3Detecting ? "animate-spin" : ""} />
                                  {s3Detecting ? t.s3Detecting : t.s3Detect}
                                </button>
                              )}
                            </div>
                            <TextInput
                              value={s3Bucket}
                              onChange={(e) => setS3Bucket(e.target.value.trim())}
                              placeholder="tm2zlohk8s"
                              className="font-mono"
                            />
                          </div>
                          <div>
                            <Label>{t.s3Datacenter}</Label>
                            <TextInput
                              value={s3Datacenter}
                              onChange={(e) => setS3Datacenter(e.target.value.trim().toLowerCase())}
                              placeholder="us-ne-1"
                              className="font-mono"
                            />
                          </div>
                        </div>
                      )}

                      {s3Mode === "auto" && s3DetectMsg && (
                        <div className="text-[10px] text-muted">{s3DetectMsg}</div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <label className="flex cursor-pointer items-center gap-2 text-[11px] text-text">
                          <input
                            type="checkbox"
                            checked={s3CleanupAfterDownload}
                            onChange={(e) => setS3CleanupAfterDownload(e.target.checked)}
                            className="accent-[var(--color-accent)]"
                          />
                          {t.s3CleanupAfterDownload}
                        </label>
                        <Button
                          type="button"
                          variant="ghost"
                          disabled={s3Testing}
                          onClick={async () => {
                            setS3Testing(true);
                            setS3TestResult(null);
                            try {
                              const res = await client.testS3Connection({
                                mode: s3Mode,
                                endpoint: s3Endpoint,
                                bucket: s3Bucket,
                                datacenter: s3Datacenter,
                                region: s3Region,
                                access_id: s3AccessId || undefined,
                                access_secret: s3AccessSecret || undefined,
                              });
                              setS3TestResult({
                                ok: Boolean(res.ok),
                                msg: res.ok
                                  ? `${t.s3TestOk} (${res.status ?? 200})`
                                  : res.error || `HTTP ${res.status ?? "error"}`,
                              });
                            } catch (err) {
                              setS3TestResult({
                                ok: false,
                                msg: String(err).replace(/^Error:\s*/, "").slice(0, 160),
                              });
                            } finally {
                              setS3Testing(false);
                            }
                          }}
                          className="px-2.5 py-1 text-[11px]"
                        >
                          {s3Testing ? t.s3Testing : t.s3TestConnection}
                        </Button>
                      </div>
                      {s3TestResult && (
                        <div
                          className={`rounded-md px-2.5 py-1.5 text-[11px] ${
                            s3TestResult.ok ? "bg-success/10 text-success" : "bg-danger/10 text-danger"
                          }`}
                        >
                          {s3TestResult.msg}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}

            {activeSection === "runpod_control" && (
              <div className="space-y-4">
                <div className="space-y-3 rounded-xl border border-border bg-bg-elev/40 p-4">
                  <div className="flex items-center gap-2 border-b border-border pb-2.5 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
                    <span className="flex h-5 w-5 items-center justify-center rounded-md border border-accent/40 bg-accent/15 text-accent">
                      <HardDrive size={11} />
                    </span>
                    Padrões de Pods e Volumes
                  </div>
                  <div className="grid gap-3 md:grid-cols-3">
                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-muted">Container Disk padrão (GB)</span>
                      <TextInput
                        type="number"
                        min={5}
                        max={500}
                        value={rpDefaultDiskGb}
                        onChange={(e) => setRpDefaultDiskGb(e.target.value)}
                        className="w-full"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-muted">CUDA mínimo padrão</span>
                      <TextInput
                        value={rpDefaultMinCuda}
                        onChange={(e) => setRpDefaultMinCuda(e.target.value)}
                        placeholder="13.0"
                        className="w-full font-mono text-[11px]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="flex items-center justify-between text-[11px] font-medium text-muted">
                        <span>Datacenter padrão (Volumes)</span>
                        <button
                          type="button"
                          onClick={() => void loadDatacenters()}
                          disabled={loadingDatacenters || !(keySet || apiKey)}
                          className="text-accent hover:underline disabled:opacity-50"
                          title="Atualizar datacenters RunPod"
                        >
                          <RefreshCw size={10} className={loadingDatacenters ? "animate-spin" : ""} />
                        </button>
                      </span>
                      <Select
                        value={rpDefaultDc}
                        onChange={(e) => setRpDefaultDc(e.target.value)}
                        className="w-full font-mono text-[11px]"
                      >
                        {!rpDatacenters.some((d) => d.id === rpDefaultDc) && (
                          <option value={rpDefaultDc}>{rpDefaultDc}</option>
                        )}
                        {rpDatacenters.map((dc) => (
                          <option key={dc.id} value={dc.id}>
                            {dc.id} · {dc.region}
                            {dc.hasCpu === false ? " · Sem CPU" : ""}
                            {dc.s3Supported ? " · S3" : ""}
                          </option>
                        ))}
                      </Select>
                    </label>
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-muted">Perfis padrão (MODEL_PROFILES)</div>
                    <div className="flex flex-wrap gap-1.5">
                      {["core", "krea2", "ltx25", "mmh3", "pimpmypony", "qwen21"].map((prof) => {
                        const activeProf = rpDefaultProfiles.includes(prof);
                        return (
                          <button
                            key={prof}
                            type="button"
                            onClick={() =>
                              setRpDefaultProfiles((prev) =>
                                prev.includes(prof)
                                  ? prev.length > 1
                                    ? prev.filter((p) => p !== prof)
                                    : prev
                                  : [...prev, prof],
                              )
                            }
                            className={`rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                              activeProf
                                ? "border-accent bg-accent/15 text-text"
                                : "border-border bg-panel text-muted hover:text-text"
                            }`}
                          >
                            {prof}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="space-y-3 rounded-xl border border-border bg-bg-elev/40 p-4">
                  <div className="flex items-center gap-2 border-b border-border pb-2.5 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
                    <span className="flex h-5 w-5 items-center justify-center rounded-md border border-accent/40 bg-accent/15 text-accent">
                      <SlidersHorizontal size={11} />
                    </span>
                    Padrões de Serverless &amp; Alertas Financeiros
                  </div>
                  <div className="grid gap-3 md:grid-cols-4">
                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-muted">Workers máx. padrão</span>
                      <TextInput
                        type="number"
                        min={1}
                        max={50}
                        value={rpDefaultSvWorkersMax}
                        onChange={(e) => setRpDefaultSvWorkersMax(e.target.value)}
                        className="w-full"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-muted">Idle timeout (s)</span>
                      <TextInput
                        type="number"
                        min={1}
                        max={3600}
                        value={rpDefaultSvIdle}
                        onChange={(e) => setRpDefaultSvIdle(e.target.value)}
                        className="w-full"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-muted">Timeout exec. (s)</span>
                      <TextInput
                        type="number"
                        min={60}
                        max={86400}
                        value={rpDefaultSvExecTimeout}
                        onChange={(e) => setRpDefaultSvExecTimeout(e.target.value)}
                        className="w-full"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-muted">Aviso saldo baixo (dias)</span>
                      <TextInput
                        type="number"
                        min={1}
                        max={90}
                        value={rpLowBalanceWarnDays}
                        onChange={(e) => setRpLowBalanceWarnDays(e.target.value)}
                        className="w-full"
                      />
                    </label>
                  </div>
                  <div className="flex items-center justify-between rounded-lg border border-border bg-panel/50 px-3 py-2">
                    <div>
                      <div className="text-[11px] font-medium text-text">FlashBoot ativado por padrão</div>
                      <div className="text-[10px] text-muted">
                        Pré-seleciona FlashBoot ao criar novos endpoints Serverless.
                      </div>
                    </div>
                    <Toggle checked={rpDefaultSvFlashboot} onChange={setRpDefaultSvFlashboot} />
                  </div>
                </div>

                {/* Tokens & Aceleração de Download (Modelos / Docker) */}
                <div className="space-y-3 rounded-xl border border-border bg-bg-elev/40 p-4">
                  <div className="flex items-center justify-between border-b border-border pb-2.5">
                    <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
                      <span className="flex h-5 w-5 items-center justify-center rounded-md border border-accent/40 bg-accent/15 text-accent">
                        <Zap size={11} />
                      </span>
                      Tokens &amp; Aceleração de Download (Modelos / Docker)
                    </div>
                  </div>
                  <p className="text-[11px] text-muted">
                    Tokens dedicados (read-only) evitam rate-limit ao baixar modelos do Hugging Face, scripts/manifests do GitHub e imagens no Docker Hub. Injetados automaticamente ao criar Pods.
                  </p>

                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label>Hugging Face Token (HF_TOKEN)</Label>
                        <div className="flex items-center gap-1.5">
                          <Badge tone={hfTokenSet && !clearHfToken ? "accent" : "muted"}>
                            {hfTokenSet && !clearHfToken ? "Configurado" : "Não configurado"}
                          </Badge>
                          {(hfTokenSet || hfToken) && (
                            <button
                              type="button"
                              onClick={() => {
                                setHfToken("");
                                setClearHfToken(true);
                              }}
                              className="text-[10px] text-muted hover:text-text"
                            >
                              Limpar
                            </button>
                          )}
                        </div>
                      </div>
                      <TextInput
                        type="password"
                        value={hfToken}
                        onChange={(e) => {
                          setHfToken(e.target.value);
                          setClearHfToken(false);
                        }}
                        placeholder={hfTokenSet && !clearHfToken ? "•••••••• (salvo)" : "hf_..."}
                        className="w-full font-mono text-[11px]"
                      />
                      <a
                        href="https://huggingface.co/settings/tokens"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block text-[10px] text-accent hover:underline"
                      >
                        Gerar token read-only no Hugging Face ↗
                      </a>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label>GitHub Token (GITHUB_TOKEN)</Label>
                        <div className="flex items-center gap-1.5">
                          <Badge tone={githubTokenSet && !clearGithubToken ? "accent" : "muted"}>
                            {githubTokenSet && !clearGithubToken ? "Configurado" : "Não configurado"}
                          </Badge>
                          {(githubTokenSet || githubToken) && (
                            <button
                              type="button"
                              onClick={() => {
                                setGithubToken("");
                                setClearGithubToken(true);
                              }}
                              className="text-[10px] text-muted hover:text-text"
                            >
                              Limpar
                            </button>
                          )}
                        </div>
                      </div>
                      <TextInput
                        type="password"
                        value={githubToken}
                        onChange={(e) => {
                          setGithubToken(e.target.value);
                          setClearGithubToken(false);
                        }}
                        placeholder={githubTokenSet && !clearGithubToken ? "•••••••• (salvo)" : "ghp_... / github_pat_..."}
                        className="w-full font-mono text-[11px]"
                      />
                      <a
                        href="https://github.com/settings/tokens"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block text-[10px] text-accent hover:underline"
                      >
                        Gerar token read-only no GitHub ↗
                      </a>
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-lg border border-border bg-panel/50 px-3 py-2">
                    <div>
                      <div className="text-[11px] font-medium text-text">
                        Aceleração HF Transfer (<code className="text-[10px]">HF_HUB_ENABLE_HF_TRANSFER=1</code>)
                      </div>
                      <div className="text-[10px] text-muted">
                        Ativa downloads paralelos em alta velocidade via Rust e desabilita Xet (<code className="text-[10px]">HF_HUB_DISABLE_XET=1</code>).
                      </div>
                    </div>
                    <Toggle checked={hfFastTransfer} onChange={setHfFastTransfer} />
                  </div>

                  <div className="space-y-1.5 border-t border-border/60 pt-2.5">
                    <div className="flex items-center justify-between">
                      <Label>Avançado · Credencial de Registry RunPod (Docker Hub Pull)</Label>
                      <button
                        type="button"
                        onClick={() => void loadRegistries()}
                        disabled={loadingRegistries || !(keySet || apiKey)}
                        className="flex items-center gap-1 text-[10px] text-accent hover:underline disabled:opacity-50"
                      >
                        <RefreshCw size={10} className={loadingRegistries ? "animate-spin" : ""} />
                        Atualizar
                      </button>
                    </div>
                    <div className="grid gap-2 md:grid-cols-[1fr_220px]">
                      <Select
                        value={runpodRegistryId}
                        onChange={(e) => setRunpodRegistryId(e.target.value)}
                      >
                        <option value="">Nenhuma (pull anônimo no Docker Hub)</option>
                        {registries.map((reg) => (
                          <option key={reg.id} value={reg.id}>
                            {reg.name} ({reg.id})
                          </option>
                        ))}
                      </Select>
                      <TextInput
                        value={runpodRegistryId}
                        onChange={(e) => setRunpodRegistryId(e.target.value)}
                        placeholder="Registry ID (opcional)"
                        className="font-mono text-[11px]"
                      />
                    </div>
                    <div className="text-[10px] text-muted">
                      Evita o limite de pull anônimo do Docker Hub ao iniciar Pods/Serverless. Cadastre sua credencial Docker Hub em{" "}
                      <a
                        href="https://console.runpod.io/user/settings"
                        target="_blank"
                        rel="noreferrer"
                        className="text-accent hover:underline"
                      >
                        RunPod Container Registry Auth ↗
                      </a>
                      .
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeSection === "comfy_cloud" && (
              <div className="space-y-4">
                <div className="space-y-3 rounded-xl border border-border bg-bg-elev/40 p-4">
                  <div className="flex items-center justify-between gap-2 border-b border-border pb-2.5">
                    <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
                      <span className="flex h-5 w-5 items-center justify-center rounded-md border border-accent/40 bg-accent/15 text-accent">
                        <Cloud size={11} />
                      </span>
                      {t.comfyCloudTitle}
                    </div>
                    <Badge tone={comfyCloudKeySet || comfyCloudKey ? "success" : "warning"}>
                      {comfyCloudKeySet || comfyCloudKey ? t.settingsStatusConfigured : t.settingsStatusKeyMissing}
                    </Badge>
                  </div>

                  <div>
                    <Label>
                      {t.apiKey}{" "}
                      {comfyCloudKeySet && <span className="normal-case text-accent">{t.apiKeySet}</span>}
                    </Label>
                    <TextInput
                      type="password"
                      value={comfyCloudKey}
                      onChange={(e) => {
                        setComfyCloudKey(e.target.value.trim());
                        setComfyCloudMsg(null);
                      }}
                      placeholder="comfyui_…"
                      className="mb-1 font-mono"
                    />
                    <div className="text-[11px]">
                      <a
                        href="https://platform.comfy.org/profile/api-keys"
                        target="_blank"
                        rel="noreferrer"
                        className="text-accent hover:underline"
                      >
                        {t.comfyCloudGetKey}
                      </a>
                    </div>
                  </div>

                  <div>
                    <Label>{t.comfyCloudBaseUrl}</Label>
                    <TextInput
                      value={comfyCloudBaseUrl}
                      onChange={(e) => {
                        setComfyCloudBaseUrl(e.target.value);
                        setComfyCloudMsg(null);
                      }}
                      placeholder="https://cloud.comfy.org"
                      className="font-mono"
                    />
                    <div className="mt-1 text-[10.5px] text-faint">{t.comfyCloudBaseUrlHint}</div>
                  </div>

                  <div className="rounded-lg border border-border bg-bg/50 p-3">
                    <label className="flex cursor-pointer items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={comfyCloudSendPartnerKey}
                        onChange={(e) => setComfyCloudSendPartnerKey(e.target.checked)}
                        className="mt-0.5 h-3.5 w-3.5 rounded border-border accent-accent"
                      />
                      <span className="space-y-0.5">
                        <span className="block text-[12px] font-medium text-text">
                          {t.comfyCloudSendPartnerKey}
                        </span>
                        <span className="block text-[10.5px] leading-relaxed text-faint">
                          {t.comfyCloudSendPartnerKeyHint}
                        </span>
                      </span>
                    </label>
                    {comfyCloudSendPartnerKey &&
                      comfyCloudBaseUrl.trim().replace(/\/+$/, "") !== "https://cloud.comfy.org" && (
                        <div className="mt-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-300">
                          {t.comfyCloudCustomHostKeyWarning}
                        </div>
                      )}
                    <div className="mt-3 space-y-1">
                      <label className="block text-[12px] font-medium text-text">
                        {t.comfyCloudRemoteCleanup}
                      </label>
                      <select
                        value={comfyCloudRemoteCleanup}
                        onChange={(e) => setComfyCloudRemoteCleanup(e.target.value as RemoteMediaCleanup)}
                        className="w-full rounded-lg border border-border bg-bg-elev px-2.5 py-1.5 text-[12px] text-text outline-none focus:border-accent/70"
                      >
                        <option value="off">{t.remoteCleanupOff}</option>
                        <option value="outputs">{t.remoteCleanupOutputs}</option>
                        <option value="all">{t.remoteCleanupAll}</option>
                      </select>
                      <p className="text-[10.5px] leading-relaxed text-faint">
                        {t.comfyCloudRemoteCleanupHint}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <Button
                      variant="ghost"
                      disabled={comfyCloudTesting || (!comfyCloudKey && !comfyCloudKeySet)}
                      onClick={async () => {
                        setComfyCloudTesting(true);
                        setComfyCloudMsg(null);
                        try {
                          const res = await client.testComfyCloud({
                            api_key: comfyCloudKey || undefined,
                            base_url: comfyCloudBaseUrl.trim() || undefined,
                          });
                          const emailOrId =
                            (res.user?.email as string) ||
                            (res.user?.name as string) ||
                            (res.user?.id as string) ||
                            res.base_url;
                          setComfyCloudMsg({
                            ok: true,
                            text: `${t.comfyCloudConnected}: ${emailOrId}`,
                          });
                        } catch (err) {
                          setComfyCloudMsg({
                            ok: false,
                            text: extractApiError(err),
                          });
                        } finally {
                          setComfyCloudTesting(false);
                        }
                      }}
                    >
                      <RefreshCw size={12} className={comfyCloudTesting ? "animate-spin" : ""} />
                      {comfyCloudTesting ? t.comfyCloudTesting : t.comfyCloudTestConn}
                    </Button>
                    {comfyCloudMsg && (
                      <span
                        className={`text-[11px] ${
                          comfyCloudMsg.ok ? "text-success" : "text-danger"
                        }`}
                      >
                        {comfyCloudMsg.text}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {activeSection === "llm" && (
              <div className="space-y-3 rounded-xl border border-border bg-bg-elev/40 p-4">
                <div className="flex items-center gap-2 border-b border-border pb-2.5 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
                  <span className="flex h-5 w-5 items-center justify-center rounded-md border border-accent/40 bg-accent/15 text-accent">
                    <MessageSquare size={11} />
                  </span>
                  {t.promptAssist} (LLM)
                </div>

                <div>
                  <Label>{t.service}</Label>
                  <Select value={service} onChange={(e) => onService(e.target.value)}>
                    {LLM_SERVICES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </Select>
                </div>

                {service === "custom" && (
                  <div>
                    <Label>{t.openaiCompat}</Label>
                    <TextInput
                      value={llmUrl}
                      onChange={(e) => setLlmUrl(e.target.value.trim())}
                      onBlur={() => void fetchModels(llmUrl)}
                      placeholder="https://your-provider.com/v1"
                      className="font-mono"
                    />
                  </div>
                )}

                <div>
                  <Label>
                    {t.model}
                    {modelsLoading && <RefreshCw size={10} className="ml-1 inline animate-spin" />}
                  </Label>
                  {models.length > 0 ? (
                    <>
                      <Select
                        value={models.includes(llmModel) ? llmModel : llmModel ? "__custom__" : ""}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v === "__custom__") {
                            setLlmModel("");
                          } else {
                            setLlmModel(v);
                          }
                        }}
                        className="font-mono"
                      >
                        <option value="">{t.selectModel}</option>
                        {models.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                        <option value="__custom__">{t.customModel}</option>
                      </Select>
                      {(llmModel === "" || !models.includes(llmModel)) && (
                        <TextInput
                          value={llmModel}
                          onChange={(e) => setLlmModel(e.target.value)}
                          placeholder="e.g. my-model:latest"
                          className="mt-2 font-mono"
                        />
                      )}
                    </>
                  ) : (
                    <TextInput
                      value={llmModel}
                      onChange={(e) => setLlmModel(e.target.value)}
                      placeholder="openrouter/free"
                      className="font-mono"
                    />
                  )}
                  {serviceUsesRunpodKey() && (
                    <div className="mt-1.5 text-[10px] text-muted">{t.runpodKeyHint}</div>
                  )}
                  {!llmKeySet && serviceNeedsKey() && (
                    <div className="mt-1.5 text-[10px] text-muted">{t.saveKeyHint}</div>
                  )}
                </div>

                <div>
                  <Label>
                    {t.apiKey}{" "}
                    {llmKeySet && <span className="normal-case text-accent">{t.apiKeySet}</span>}
                  </Label>
                  <TextInput
                    type="password"
                    value={llmKey}
                    onChange={(e) => setLlmKey(e.target.value.trim())}
                    placeholder="sk-or-…"
                    className="mb-1 font-mono"
                  />
                  {KEY_URLS[service] && (
                    <div className="text-[11px]">
                      <a
                        href={KEY_URLS[service]}
                        target="_blank"
                        rel="noreferrer"
                        className="text-accent hover:underline"
                      >
                        {t.getApiKey}
                      </a>
                    </div>
                  )}
                </div>

                <div className="space-y-3 border-t border-border pt-3">
                  <div>
                    <Label>{t.enhancerDefaultEngine}</Label>
                    <Select
                      value={enhancerDefaultEngine}
                      onChange={(e) =>
                        setEnhancerDefaultEngine(
                          e.target.value === "prompt_assist" ? "prompt_assist" : "qwenvl"
                        )
                      }
                    >
                      <option value="qwenvl">{t.enhancerModeQwenvl}</option>
                      <option value="prompt_assist">{t.enhancerModeLlm}</option>
                    </Select>
                    <div className="mt-1 text-[10px] text-muted">{t.enhancerDefaultEngineHint}</div>
                  </div>

                  <div className="flex items-start justify-between gap-3 rounded-lg border border-border bg-bg-elev/40 px-3 py-2.5">
                    <div>
                      <div className="text-[12px] font-medium text-text">{t.enhancerSendImages}</div>
                      <div className="mt-0.5 text-[10px] text-muted">{t.enhancerSendImagesHint}</div>
                    </div>
                    <Toggle checked={enhancerSendImages} onChange={setEnhancerSendImages} />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Fixed Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border bg-panel/90 px-5 py-3">
          <div className="min-w-0 flex-1 text-[11px]">
            {error ? (
              <span className="text-danger">{error}</span>
            ) : hasPendingBackendChanges ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-warning">
                <span className="h-2 w-2 rounded-full bg-warning" />
                {t.settingsUnsavedChanges}
              </span>
            ) : (
              <span className="text-faint">{t.settingsLocalAutoSaved}</span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              {hasPendingBackendChanges ? t.cancel : t.close}
            </Button>
            <Button type="button" disabled={saving} onClick={() => void handleSave()}>
              {saving ? t.saving : t.save}
            </Button>
          </div>
        </div>
      </div>

      <StorageCleanupModal
        open={cleanupOpen}
        loading={cleanupLoading}
        running={cleanupRunning}
        summary={cleanupSummary}
        keepSettings={cleanupKeepSettings}
        onKeepSettingsChange={setCleanupKeepSettings}
        preserveFavorites={cleanupPreserveFavorites}
        onPreserveFavoritesChange={setCleanupPreserveFavorites}
        confirmText={cleanupConfirmText}
        onConfirmTextChange={setCleanupConfirmText}
        error={cleanupError}
        onClose={() => setCleanupOpen(false)}
        onConfirm={() => void runStorageCleanup()}
      />
    </div>
  );
}
