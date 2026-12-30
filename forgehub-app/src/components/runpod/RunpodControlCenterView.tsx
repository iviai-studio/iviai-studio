import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, Copy, Cpu, Download, ExternalLink, Globe, HardDrive, Layers, PanelRightClose, PanelRightOpen, Pencil, Play, Plus, RefreshCw, RotateCw, Server, Settings, SlidersHorizontal, Square, Terminal, Trash2, Wallet } from "lucide-react";
import type {
  ForgeHubClient,
  RunPodBalanceInfo,
  RunpodBillingResponse,
  RunpodCpuTemplate,
  RunpodDatacenterInfo,
  RunpodEndpoint,
  RunpodGlobalVolume,
  RunpodHardwareCpu,
  RunpodPlatformHealth,
  RunpodPopulateTask,
  RunpodServerlessWorker,
  RunpodVolume,
} from "../../api";
import { useT } from "../../i18n";
import { Badge, Button, TextInput } from "../ui";
import CreateComputeModal, {
  CapacityBars,
  isHighPerfDc,
  parseEstimateGb,
  recommendedVolumeGb,
  volumePricePerGbMonth,
  type ComputePreset,
  type ManifestProfile,
} from "./CreateComputeModal";

interface Props {
  client: ForgeHubClient;
  activeEndpointId: string;
  settingsVersion?: number;
  onEndpointSelected?: (endpointId: string) => void;
  onOpenSettings?: () => void;
}

type SubTab = "compute" | "logs" | "volumes" | "billing";

function isoDateUtcOffset(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 86400 * 1000);
  return d.toISOString().slice(0, 10);
}

function formatUsdCell(val: number): string {
  if (!val || Math.abs(val) < 0.0005) return "$0";
  return `$${val.toFixed(3).replace(/0+$/, "").replace(/\.$/, "")}`;
}

function cheapestAvailableCpu(dc?: RunpodDatacenterInfo | null): RunpodHardwareCpu | null {
  const list = (dc?.cpuAvailability || []).filter((c) => c.available);
  if (list.length === 0) return null;
  return [...list].sort((a, b) => (a.pricePerHr ?? 9999) - (b.pricePerHr ?? 9999))[0] ?? null;
}

function cheapestAvailableGpu(dc?: RunpodDatacenterInfo | null) {
  const list = (dc?.gpuAvailability || []).filter((g) => g.available);
  if (list.length === 0) return null;
  return [...list].sort((a, b) => (a.pricePerHr ?? 9999) - (b.pricePerHr ?? 9999))[0] ?? null;
}

function cheapestGlobalCpu(datacenters: RunpodDatacenterInfo[]) {
  const list = datacenters.flatMap((dc) => (dc.cpuAvailability || []).filter((c) => c.available));
  if (list.length === 0) return null;
  return [...list].sort((a, b) => (a.pricePerHr ?? 9999) - (b.pricePerHr ?? 9999))[0] ?? null;
}

function cheapestGlobalGpu(datacenters: RunpodDatacenterInfo[]) {
  const list = datacenters.flatMap((dc) => (dc.gpuAvailability || []).filter((g) => g.available));
  if (list.length === 0) return null;
  return [...list].sort((a, b) => (a.pricePerHr ?? 9999) - (b.pricePerHr ?? 9999))[0] ?? null;
}

const DEFAULT_MANIFEST_ESTIMATES: ManifestProfile[] = [
  { name: "core", estimate: "16.79 GiB (18.03 GB)" },
  { name: "mmh3", estimate: "84.73 GiB (90.97 GB)" },
];

const GLOBAL_VOLUME_FREE_GB = 100;
const GLOBAL_VOLUME_RATE_PER_GB_MONTH = 0.09;

function effectiveGlobalVolumeGb(
  gv: RunpodGlobalVolume,
  manifests: ManifestProfile[],
): { gb: number; source: "api" | "measured" | "estimated" | "none" } {
  if (typeof gv.sizeBytes === "number" && gv.sizeBytes > 0) {
    return { gb: gv.sizeBytes / 1e9, source: "api" };
  }
  if (typeof gv.measuredBytes === "number" && gv.measuredBytes > 0) {
    return { gb: gv.measuredBytes / 1e9, source: "measured" };
  }
  if (gv.profiles && gv.profiles.length > 0) {
    const est = estimateProfilesGb(gv.profiles, manifests);
    if (est > 0) return { gb: est, source: "estimated" };
  }
  return { gb: 0, source: "none" };
}

function computeGlobalVolumesBilling(
  globalVolumes: RunpodGlobalVolume[],
  manifests: ManifestProfile[],
) {
  const entries = globalVolumes.map((gv) => ({
    id: gv.id,
    ...effectiveGlobalVolumeGb(gv, manifests),
  }));
  const totalGb = entries.reduce((s, e) => s + e.gb, 0);
  const billableTotalGb = Math.max(0, totalGb - GLOBAL_VOLUME_FREE_GB);
  const totalMonthlyUsd = billableTotalGb * GLOBAL_VOLUME_RATE_PER_GB_MONTH;
  const totalPerHr = totalMonthlyUsd / 730;

  const byId: Record<
    string,
    {
      gb: number;
      source: "api" | "measured" | "estimated" | "none";
      grossMonthlyUsd: number;
      billableGb: number;
      effectiveMonthlyUsd: number;
    }
  > = {};

  for (const e of entries) {
    const share = totalGb > 0 ? e.gb / totalGb : 0;
    const billableGb = entries.length === 1 ? billableTotalGb : billableTotalGb * share;
    byId[e.id] = {
      gb: e.gb,
      source: e.source,
      grossMonthlyUsd: e.gb * GLOBAL_VOLUME_RATE_PER_GB_MONTH,
      billableGb,
      effectiveMonthlyUsd: billableGb * GLOBAL_VOLUME_RATE_PER_GB_MONTH,
    };
  }

  return { totalGb, billableTotalGb, totalMonthlyUsd, totalPerHr, byId };
}

function estimateProfilesGb(profiles: string[], manifests: ManifestProfile[]): number {
  const list = manifests.length > 0 ? manifests : DEFAULT_MANIFEST_ESTIMATES;
  return list
    .filter((m) => profiles.includes(m.name))
    .reduce((acc, m) => acc + parseEstimateGb(m.estimate), 0);
}

function estimatePopulateMinutes(totalGb: number): number {
  const gb = Math.max(0, totalGb);
  if (gb <= 0) return 2;
  // ~1.5 min pod boot/setup + ~9 GB/min (~150 MB/s) effective sustained download/write throughput
  return Math.max(2, Math.round(1.5 + gb / 9));
}

function formatEstPopulateCost(pricePerHr: number | null | undefined, minutes: number): string {
  if (pricePerHr == null || !Number.isFinite(pricePerHr)) return "—";
  const cost = (pricePerHr * Math.max(1, minutes)) / 60;
  return cost < 0.01 ? cost.toFixed(3) : cost.toFixed(2);
}

function formatRunwayDuration(hours: number, daysShort: string, overYear: string): string {
  if (!Number.isFinite(hours) || hours <= 0) return "< 1h";
  if (hours < 1) return "< 1h";
  if (hours < 48) {
    const h = Math.floor(hours);
    const m = Math.round((hours - h) * 60);
    return m > 0 && h < 12 ? `~${h}h ${m}m` : `~${h}h`;
  }
  const days = hours / 24;
  if (days >= 365) return overYear;
  return `~${Math.floor(days)}${daysShort}`;
}

function suggestSequentialVolumeName(prefix: string, existingNames: string[]): string {
  const taken = new Set(existingNames.map((n) => n.trim().toLowerCase()).filter(Boolean));
  let idx = 1;
  while (taken.has(`${prefix.toLowerCase()}-${idx}`)) {
    idx += 1;
  }
  return `${prefix}-${idx}`;
}

function formatBillingDate(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function estimatePodSpend(ep: RunpodEndpoint): { elapsedLabel: string; spendUsd: number } | null {
  if (ep.kind !== "pod" || ep.costPerHr == null || ep.costPerHr <= 0) return null;
  let secs = typeof ep.uptimeSeconds === "number" && ep.uptimeSeconds > 0 ? ep.uptimeSeconds : 0;
  if (secs <= 0) {
    const refIso = ep.lastStartedAt || ep.createdAt;
    if (refIso) {
      const ts = Date.parse(refIso);
      if (Number.isFinite(ts) && ts > 0) {
        secs = Math.max(0, Math.floor((Date.now() - ts) / 1000));
      }
    }
  }
  if (secs <= 0) return null;
  const hrs = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  const elapsedLabel = hrs > 0 ? `${hrs}h ${mins}m` : `${Math.max(1, mins)}m`;
  return { elapsedLabel, spendUsd: (secs / 3600) * ep.costPerHr };
}

export default function RunpodControlCenterView({ client, activeEndpointId, settingsVersion = 0, onEndpointSelected, onOpenSettings }: Props) {
  const t = useT();
  const [tab, setTab] = useState<SubTab>("compute");
  const [endpoints, setEndpoints] = useState<RunpodEndpoint[]>([]);
  const [volumes, setVolumes] = useState<RunpodVolume[]>([]);
  const [globalVolumes, setGlobalVolumes] = useState<RunpodGlobalVolume[]>([]);
  const [datacenters, setDatacenters] = useState<RunpodDatacenterInfo[]>([]);
  const [rpBalance, setRpBalance] = useState<RunPodBalanceInfo | null>(null);
  const [balanceLoading, setBalanceLoading] = useState(false);
  const [populateTasks, setPopulateTasks] = useState<RunpodPopulateTask[]>([]);
  const [logs, setLogs] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [volCreateMode, setVolCreateMode] = useState<"regional" | "global">("regional");
  const [volListFilter, setVolListFilter] = useState<"all" | "global" | "regional">("all");
  const [computeListFilter, setComputeListFilter] = useState<"all" | "pod" | "serverless">("all");
  const [volName, setVolName] = useState("");
  const [volNameErr, setVolNameErr] = useState(false);
  const [volSize, setVolSize] = useState("130");
  const [volDc, setVolDc] = useState("EU-RO-1");
  const [volAvailTab, setVolAvailTab] = useState<"gpu" | "cpu">("gpu");
  const [volProfiles, setVolProfiles] = useState<string[]>(["core", "mmh3"]);
  const [volAutoPopulate, setVolAutoPopulate] = useState(true);
  const [controlDefaults, setControlDefaults] = useState<{
    containerDiskGb: number;
    minCuda: string;
    datacenter: string;
    modelProfiles: string[];
    svWorkersMax: number;
    svIdleTimeout: number;
    svExecTimeout: number;
    svFlashboot: boolean;
    lowBalanceWarnDays: number;
  }>({
    containerDiskGb: 15,
    minCuda: "13.0",
    datacenter: "EU-RO-1",
    modelProfiles: ["core", "mmh3"],
    svWorkersMax: 1,
    svIdleTimeout: 15,
    svExecTimeout: 600,
    svFlashboot: true,
    lowBalanceWarnDays: 7,
  });
  const defaultsInitRef = useRef(false);
  const [manifests, setManifests] = useState<ManifestProfile[]>([]);
  const [cpuTemplates, setCpuTemplates] = useState<RunpodCpuTemplate[]>([]);
  const [cpuFlavors, setCpuFlavors] = useState<RunpodHardwareCpu[]>([]);
  const [editingVolId, setEditingVolId] = useState<string | null>(null);
  const [editVolName, setEditVolName] = useState("");
  const [editVolSize, setEditVolSize] = useState("");
  const [populatingVolId, setPopulatingVolId] = useState<string | null>(null);
  const [popProfiles, setPopProfiles] = useState<string[]>(["core", "mmh3"]);
  const [popAutoTerminate, setPopAutoTerminate] = useState(true);
  const [popMissingOnly, setPopMissingOnly] = useState(true);
  const [popDryRun, setPopDryRun] = useState(false);
  const [popPruneModels, setPopPruneModels] = useState(false);
  const [popCleanCache, setPopCleanCache] = useState(false);
  const [popShowAdvanced, setPopShowAdvanced] = useState(false);
  const [popComputeMode, setPopComputeMode] = useState<"cpu" | "gpu">("cpu");
  const [popCpuId, setPopCpuId] = useState("cpu3c");
  const [popGpuId, setPopGpuId] = useState("");
  const [popImage, setPopImage] = useState("runpod/base:3.1.1-ubuntu2404");
  const [popStarting, setPopStarting] = useState(false);
  const [editingGlobalId, setEditingGlobalId] = useState<string | null>(null);
  const [editGlobalName, setEditGlobalName] = useState("");
  const [editingEpId, setEditingEpId] = useState<string | null>(null);
  const [editEpName, setEditEpName] = useState("");
  const [configuringSvId, setConfiguringSvId] = useState<string | null>(null);
  const [svCfgMin, setSvCfgMin] = useState("0");
  const [svCfgMax, setSvCfgMax] = useState("1");
  const [svCfgIdle, setSvCfgIdle] = useState("15");
  const [svCfgTimeout, setSvCfgTimeout] = useState("600");
  const [svCfgScalerType, setSvCfgScalerType] = useState<"QUEUE_DELAY" | "REQUEST_COUNT">("QUEUE_DELAY");
  const [svCfgScalerVal, setSvCfgScalerVal] = useState("4");
  const [svCfgSyncLocal, setSvCfgSyncLocal] = useState(true);
  const [svCfgSaving, setSvCfgSaving] = useState(false);
  const [svPurgingId, setSvPurgingId] = useState<string | null>(null);
  const [updatingModelsPodId, setUpdatingModelsPodId] = useState<string | null>(null);
  const [podModProfiles, setPodModProfiles] = useState<string[]>(["core"]);
  const [podModMissingOnly, setPodModMissingOnly] = useState(true);
  const [podModStarting, setPodModStarting] = useState(false);
  const [podModStatus, setPodModStatus] = useState<Record<string, Record<string, unknown>>>({});
  const [createPreset] = useState<ComputePreset>("pod_gpu");
  const [createVolumeId, setCreateVolumeId] = useState("");
  const [createResetSignal, setCreateResetSignal] = useState(0);
  const [returnToCreate, setReturnToCreate] = useState(false);
  const [recentlyCreatedVol, setRecentlyCreatedVol] = useState<{
    id: string;
    name: string;
    datacenter: string;
    profiles: string[];
    volumeType?: "network" | "global";
  } | null>(null);
  const [expandedTaskLogs, setExpandedTaskLogs] = useState<Record<string, boolean>>({});
  const [dismissedTaskIds, setDismissedTaskIds] = useState<string[]>([]);
  const [opsPanelOpen, setOpsPanelOpen] = useState(true);
  const [podHealthMap, setPodHealthMap] = useState<Record<string, RunpodPlatformHealth>>({});
  const prevPodReadyRef = useRef<Record<string, boolean>>({});
  const [billingStartDate, setBillingStartDate] = useState(() => isoDateUtcOffset(30));
  const [billingEndDate, setBillingEndDate] = useState(() => isoDateUtcOffset(0));
  const [billingBucket, setBillingBucket] = useState<"day" | "week" | "month">("day");
  const [billingData, setBillingData] = useState<RunpodBillingResponse | null>(null);
  const [billingLoading, setBillingLoading] = useState(false);
  const [billingErr, setBillingErr] = useState("");
  const [logTargetId, setLogTargetId] = useState(activeEndpointId);
  const [svWorkers, setSvWorkers] = useState<RunpodServerlessWorker[]>([]);
  const [selectedWorkerId, setSelectedWorkerId] = useState("");
  const [svHealth, setSvHealth] = useState<RunpodPlatformHealth | null>(null);
  const [logFilter, setLogFilter] = useState("");
  const [autoScroll, setAutoScroll] = useState(true);
  const [streamingLogs, setStreamingLogs] = useState(false);
  const logEsRef = useRef<EventSource | null>(null);
  const logPreRef = useRef<HTMLPreElement | null>(null);
  const [prepStatus, setPrepStatus] = useState<unknown>(null);

  const stopLogStream = useCallback(() => {
    logEsRef.current?.close();
    logEsRef.current = null;
    setStreamingLogs(false);
  }, []);

  useEffect(() => {
    return () => {
      logEsRef.current?.close();
      logEsRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!logTargetId && (activeEndpointId || endpoints.length > 0)) {
      setLogTargetId(activeEndpointId || endpoints[0]?.id || "");
    }
  }, [activeEndpointId, endpoints, logTargetId]);

  useEffect(() => {
    if (autoScroll && logPreRef.current) {
      logPreRef.current.scrollTop = logPreRef.current.scrollHeight;
    }
  }, [logs, autoScroll]);

  const logTargetIsPod = /^https?:\/\//i.test(logTargetId);
  const canStreamOrRefreshLogs = logTargetIsPod || Boolean(logTargetId && selectedWorkerId);

  const refreshServerlessContext = useCallback(
    async (targetId: string) => {
      if (!targetId || /^https?:\/\//i.test(targetId)) {
        setSvWorkers([]);
        setSelectedWorkerId("");
        setSvHealth(null);
        return;
      }
      const [hRes, wRes] = await Promise.all([
        client.getRunpodEndpointHealth(targetId, true).catch(() => null),
        client.listRunpodServerlessWorkers(targetId).catch(() => ({ workers: [] })),
      ]);
      setSvHealth(hRes);
      const list = wRes.workers || [];
      setSvWorkers(list);
      setSelectedWorkerId((prev) => (list.some((w) => w.id === prev) ? prev : list[0]?.id || ""));
    },
    [client],
  );

  const loadLogs = useCallback(
    async (overrideTarget?: string, overrideWorker?: string) => {
      const target = (overrideTarget ?? logTargetId).trim();
      if (!target) return;
      setErr("");
      try {
        if (/^https?:\/\//i.test(target)) {
          const res = await client.getPodLogs(target, 200);
          setLogs(res.lines || []);
          setPrepStatus(res.prep ?? null);
        } else {
          await refreshServerlessContext(target);
          const wid = (overrideWorker ?? selectedWorkerId).trim();
          if (!wid) {
            setLogs([]);
            setPrepStatus(null);
            return;
          }
          const res = await client.getRunpodServerlessWorkerLogs(target, wid, 200);
          setLogs(res.lines || []);
          setPrepStatus(null);
        }
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e));
      }
    },
    [client, logTargetId, selectedWorkerId, refreshServerlessContext],
  );

  const toggleLogStream = () => {
    if (streamingLogs) {
      stopLogStream();
      return;
    }
    const target = logTargetId.trim();
    if (!target) return;
    let streamUrl = "";
    if (/^https?:\/\//i.test(target)) {
      streamUrl = client.podLogsStreamUrl(target);
    } else if (selectedWorkerId) {
      streamUrl = client.serverlessWorkerLogsStreamUrl(target, selectedWorkerId);
    } else {
      return;
    }
    const es = new EventSource(streamUrl);
    es.addEventListener("log", (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data) as { line?: string };
        if (parsed.line) {
          setLogs((prev) => [...prev.slice(-499), parsed.line!]);
        }
      } catch {
        /* ignore */
      }
    });
    es.onerror = () => {
      stopLogStream();
    };
    logEsRef.current = es;
    setStreamingLogs(true);
  };

  const refreshBalance = useCallback(
    async (force = true) => {
      setBalanceLoading(true);
      try {
        const res = await client.getBalances(force, "runpod");
        if (res?.runpod) setRpBalance(res.runpod);
      } catch {
        // Keep previous balance on transient failure
      } finally {
        setBalanceLoading(false);
      }
    },
    [client],
  );

  const refreshAll = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const [epRes, volRes, gVolRes, dcRes, popRes, manRes, cpuTplRes, hwRes, balRes, settingsRes] = await Promise.all([
        client.getRunpodEndpoints({ includeStopped: true }),
        client.listRunpodVolumes().catch(() => ({ volumes: [] })),
        client.listRunpodGlobalVolumes().catch(() => ({ volumes: [] })),
        client.getRunpodDatacenters().catch(() => ({ dataCenters: [] })),
        client.getRunpodStoragePopulateStatus().catch(() => ({ tasks: [] })),
        client.getRunpodManifests().catch(() => ({ profiles: [] })),
        client.getRunpodCpuTemplates().catch(() => ({ templates: [] })),
        client.getRunpodHardwareCatalog("pod", "", false).catch(() => null),
        client.getBalances(false, "runpod").catch(() => null),
        client.getSettings().catch(() => null),
      ]);
      setEndpoints(epRes.endpoints);
      if (activeEndpointId.trim() && epRes.endpoints.length === 0) {
        void client.saveSettings({ runpod_endpoint_id: "" }).catch(() => {});
        onEndpointSelected?.("");
      }
      setVolumes(volRes.volumes);
      setGlobalVolumes(gVolRes.volumes);
      setDatacenters(dcRes.dataCenters);
      if (balRes?.runpod) setRpBalance(balRes.runpod);
      if (settingsRes) {
        const nextDefs = {
          containerDiskGb: settingsRes.runpod_default_container_disk_gb ?? 15,
          minCuda: settingsRes.runpod_default_min_cuda || "13.0",
          datacenter: settingsRes.runpod_default_datacenter || "EU-RO-1",
          modelProfiles:
            Array.isArray(settingsRes.runpod_default_model_profiles) &&
            settingsRes.runpod_default_model_profiles.length > 0
              ? settingsRes.runpod_default_model_profiles
              : ["core", "mmh3"],
          svWorkersMax: settingsRes.runpod_default_sv_workers_max ?? 1,
          svIdleTimeout: settingsRes.runpod_default_sv_idle_timeout ?? 15,
          svExecTimeout: settingsRes.runpod_default_sv_exec_timeout ?? 600,
          svFlashboot: settingsRes.runpod_default_sv_flashboot ?? true,
          lowBalanceWarnDays: settingsRes.runpod_low_balance_warn_days ?? 7,
        };
        setControlDefaults(nextDefs);
        if (!defaultsInitRef.current) {
          defaultsInitRef.current = true;
          setVolDc(nextDefs.datacenter);
          setVolProfiles(nextDefs.modelProfiles);
          const initEst = estimateProfilesGb(nextDefs.modelProfiles, manRes.profiles ?? []);
          setVolSize(String(recommendedVolumeGb(initEst)));
        }
      }
      if (manRes.profiles?.length) setManifests(manRes.profiles);
      if (cpuTplRes.templates?.length) {
        setCpuTemplates(cpuTplRes.templates);
        setPopImage((prev) =>
          cpuTplRes.templates.some((x) => x.image === prev) ? prev : cpuTplRes.templates[0].image,
        );
      }
      if (hwRes?.cpus?.length) {
        setCpuFlavors(hwRes.cpus);
        setPopCpuId((prev) => (hwRes.cpus.some((c) => c.id === prev) ? prev : hwRes.cpus[0].id));
      }
      setPopulateTasks(popRes.tasks);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [client]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (settingsVersion <= 0) return;
    defaultsInitRef.current = false;
    void refreshAll();
  }, [settingsVersion, refreshAll]);

  useEffect(() => {
    const suggested =
      volCreateMode === "global"
        ? suggestSequentialVolumeName("IVIai-global-vol", globalVolumes.map((g) => g.name || ""))
        : suggestSequentialVolumeName("IVIai-net-vol", volumes.map((v) => v.name || ""));
    setVolName((prev) => {
      const trimmed = prev.trim();
      if (!trimmed || /^IVIai-(net|global)-vol-\d+$/i.test(trimmed)) {
        return suggested;
      }
      return prev;
    });
  }, [volCreateMode, volumes, globalVolumes]);

  const hasActivePopulate = populateTasks.some((pt) =>
    ["booting", "populating", "terminating"].includes(pt.phase),
  );
  const prevActivePopRef = useRef(false);

  useEffect(() => {
    if (prevActivePopRef.current && !hasActivePopulate) {
      void refreshAll();
    }
    prevActivePopRef.current = hasActivePopulate;
  }, [hasActivePopulate, refreshAll]);

  useEffect(() => {
    if (!hasActivePopulate) return;
    const id = window.setInterval(() => {
      void client
        .getRunpodStoragePopulateStatus()
        .then((r) => setPopulateTasks(r.tasks))
        .catch(() => {});
    }, 4000);
    return () => window.clearInterval(id);
  }, [client, hasActivePopulate]);

  const visiblePopTasks = useMemo(
    () => populateTasks.filter((pt) => !dismissedTaskIds.includes(pt.podId)),
    [populateTasks, dismissedTaskIds],
  );

  const preparingPods = useMemo(() => {
    const knownPopIds = new Set(populateTasks.map((pt) => pt.podId));
    return endpoints.filter((ep) => {
      if (ep.kind !== "pod") return false;
      if ((ep.status || "").toUpperCase() !== "RUNNING") return false;
      if (ep.podId && knownPopIds.has(ep.podId)) return false;
      if ((ep.name || "").toLowerCase().startsWith("iviai-populate-")) return false;
      const st = podHealthMap[ep.id]?.comfyui;
      return st !== "ready" && st !== "failed";
    });
  }, [endpoints, populateTasks, podHealthMap]);

  const selectedVolDcObj = useMemo(
    () => datacenters.find((d) => d.id === volDc) ?? datacenters[0] ?? null,
    [datacenters, volDc],
  );

  const financeSummary = useMemo(() => {
    const balanceUsd =
      rpBalance?.available && rpBalance.balance_usd != null && Number.isFinite(rpBalance.balance_usd)
        ? rpBalance.balance_usd
        : null;

    let activePodsPerHr = 0;
    let runningPodsCount = 0;
    let serverlessFixedPerHr = 0;
    let serverlessMinWorkers = 0;
    for (const ep of endpoints) {
      if (ep.kind === "pod") {
        if ((ep.status || "").toUpperCase() === "RUNNING") {
          runningPodsCount += 1;
          if (typeof ep.costPerHr === "number" && ep.costPerHr > 0) {
            activePodsPerHr += ep.costPerHr;
          }
        }
      } else if (ep.kind === "serverless") {
        const wMin = ep.workersMin ?? 0;
        if (wMin > 0) {
          serverlessMinWorkers += wMin;
          if (typeof ep.costPerHr === "number" && ep.costPerHr > 0) {
            serverlessFixedPerHr += wMin * ep.costPerHr;
          }
        }
      }
    }

    let networkVolumesPerHr = 0;
    for (const v of volumes) {
      const sz = v.size ?? 0;
      if (sz <= 0) continue;
      const dcCode = (v.dataCenterId || v.datacenter || "").toUpperCase();
      const dcInfo = datacenters.find((d) => d.id === dcCode) ?? null;
      const { rate } = volumePricePerGbMonth(dcInfo);
      networkVolumesPerHr += (sz * rate) / 730;
    }

    const gvBilling = computeGlobalVolumesBilling(globalVolumes, manifests);
    let globalVolumesPerHr = gvBilling.totalPerHr;
    if (gvBilling.totalGb <= 0 && globalVolumes.length > 0 && billingData?.records?.length) {
      const recentGv = billingData.records.filter((r) => (r.globalVolumes ?? 0) > 0).slice(0, 7);
      if (recentGv.length > 0) {
        const avgDay = recentGv.reduce((s, r) => s + (r.globalVolumes ?? 0), 0) / recentGv.length;
        globalVolumesPerHr = avgDay / 24;
      }
    }

    const storagePerHr = networkVolumesPerHr + globalVolumesPerHr;
    const computedPerHr = activePodsPerHr + serverlessFixedPerHr + storagePerHr;
    const apiSpendPerHr =
      rpBalance?.spend_per_hr != null && Number.isFinite(rpBalance.spend_per_hr) && rpBalance.spend_per_hr > 0
        ? rpBalance.spend_per_hr
        : 0;
    const totalPerHr = Math.max(computedPerHr, apiSpendPerHr);
    const totalPerDay = totalPerHr * 24;
    const storagePerDay = storagePerHr * 24;
    const runwayHours = balanceUsd != null && totalPerHr > 0 ? balanceUsd / totalPerHr : null;
    const storageRunwayHours = balanceUsd != null && storagePerHr > 0 ? balanceUsd / storagePerHr : null;
    const isCritical = runwayHours != null && runwayHours < 24;
    const isLow = runwayHours != null && runwayHours < controlDefaults.lowBalanceWarnDays * 24;

    return {
      balanceUsd,
      activePodsPerHr,
      runningPodsCount,
      serverlessFixedPerHr,
      serverlessMinWorkers,
      networkVolumesPerHr,
      globalVolumesPerHr,
      storagePerHr,
      totalPerHr,
      totalPerDay,
      storagePerDay,
      runwayHours,
      storageRunwayHours,
      isCritical,
      isLow,
    };
  }, [rpBalance, endpoints, volumes, globalVolumes, datacenters, billingData, controlDefaults.lowBalanceWarnDays]);

  const openLogsFor = (targetId: string) => {
    stopLogStream();
    setLogTargetId(targetId);
    setLogs([]);
    setPrepStatus(null);
    setTab("logs");
    void loadLogs(targetId);
  };

  const pollableEndpoints = useMemo(
    () =>
      endpoints.filter(
        (ep) => ep.kind !== "pod" || !ep.status || ep.status === "RUNNING",
      ),
    [endpoints],
  );

  const pollRunningPodsHealth = useCallback(async () => {
    if (pollableEndpoints.length === 0) return;
    const entries = await Promise.all(
      pollableEndpoints.map(async (ep) => {
        try {
          const h = await client.getRunpodEndpointHealth(ep.id, false);
          return [ep.id, h, ep.name || ep.id, ep.kind === "pod"] as const;
        } catch {
          return [
            ep.id,
            {
              kind: ep.kind === "pod" ? "pod" : "serverless",
              endpointId: ep.id,
              reachable: false,
            } as RunpodPlatformHealth,
            ep.name || ep.id,
            ep.kind === "pod",
          ] as const;
        }
      }),
    );
    setPodHealthMap((prev) => {
      const next = { ...prev };
      for (const [id, h, label, isPod] of entries) {
        const isReady = isPod
          ? Boolean(h.reachable && h.comfyui === "ready")
          : Boolean(h.reachable && ((h.workers?.ready || 0) + (h.workers?.idle || 0) > 0));
        if (prevPodReadyRef.current[id] === false && isReady) {
          setMsg(`${isPod ? "Pod" : "Serverless"} "${label}" pronto para receber trabalhos!`);
        }
        prevPodReadyRef.current[id] = isReady;
        next[id] = h;
      }
      return next;
    });
  }, [client, pollableEndpoints]);

  const hasBootingPod = pollableEndpoints.some((ep) => {
    const h = podHealthMap[ep.id];
    if (ep.kind === "pod") {
      return !h || !h.reachable || h.comfyui === "booting";
    }
    return Boolean(h?.workers?.initializing && h.workers.initializing > 0);
  });

  useEffect(() => {
    if (tab !== "compute" || pollableEndpoints.length === 0) return;
    void pollRunningPodsHealth();
    const id = window.setInterval(
      () => void pollRunningPodsHealth(),
      hasBootingPod ? 5000 : 20000,
    );
    return () => window.clearInterval(id);
  }, [tab, pollableEndpoints.length, hasBootingPod, pollRunningPodsHealth]);

  const loadBilling = useCallback(
    async (
      start = billingStartDate,
      end = billingEndDate,
      bucket: "day" | "week" | "month" = billingBucket,
    ) => {
      setBillingLoading(true);
      setBillingErr("");
      try {
        const res = await client.getRunpodBilling({
          startTime: start,
          endTime: end,
          bucketSize: bucket,
        });
        setBillingData(res);
      } catch (e) {
        setBillingErr(e instanceof Error ? e.message : String(e));
      } finally {
        setBillingLoading(false);
      }
    },
    [client, billingStartDate, billingEndDate, billingBucket],
  );

  useEffect(() => {
    if (tab === "billing") {
      void loadBilling();
    }
  }, [tab, loadBilling]);

  const handleDownloadBillingCsv = () => {
    if (!billingData?.records?.length) return;
    const header = [
      "Start date (UTC)",
      "Total",
      "GPU cloud",
      "CPU cloud",
      "Endpoint",
      "Serverless",
      "Storage",
      "Global volumes",
      "Cluster",
    ];
    const rows = billingData.records.map((r) => [
      r.startTime,
      r.total.toFixed(4),
      r.gpuCloud.toFixed(4),
      r.cpuCloud.toFixed(4),
      r.endpoint.toFixed(4),
      r.serverless.toFixed(4),
      r.storage.toFixed(4),
      r.globalVolumes.toFixed(4),
      r.cluster.toFixed(4),
    ]);
    const csv = [header, ...rows].map((cols) => cols.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `runpod-billing-${billingStartDate}-to-${billingEndDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePodAction = async (podId: string, action: "start" | "stop" | "restart") => {
    setErr("");
    setMsg("");
    try {
      await client.podAction(podId, action);
      setMsg(`Pod ${action} OK`);
      await refreshAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const handleTerminatePod = async (ep: RunpodEndpoint) => {
    if (!ep.podId) return;
    const typed = window.prompt(`Type "${ep.name || ep.podId}" to confirm termination:`);
    if (typed !== (ep.name || ep.podId)) return;
    try {
      await client.terminateRunpodPod(ep.podId, typed);
      if (ep.id.trim().replace(/\/+$/, "") === activeEndpointId.trim().replace(/\/+$/, "")) {
        await client.saveSettings({ runpod_endpoint_id: "" }).catch(() => {});
        onEndpointSelected?.("");
      }
      setMsg("Pod terminated");
      await refreshAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const handleSaveEndpointRename = async (ep: RunpodEndpoint) => {
    const cleaned = editEpName.trim();
    if (!cleaned || cleaned === (ep.name || "")) {
      setEditingEpId(null);
      return;
    }
    setErr("");
    setMsg("");
    try {
      if (ep.kind === "pod" && ep.podId) {
        await client.updatePod(ep.podId, { name: cleaned });
      } else {
        await client.renameRunpodServerless(ep.id, cleaned);
      }
      setEditingEpId(null);
      setMsg("Renamed");
      await refreshAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const openServerlessConfig = (ep: RunpodEndpoint) => {
    if (configuringSvId === ep.id) {
      setConfiguringSvId(null);
      return;
    }
    setConfiguringSvId(ep.id);
    setEditingEpId(null);
    setSvCfgMin(String(ep.workersMin ?? 0));
    setSvCfgMax(String(ep.workers ?? 1));
    setSvCfgIdle(String(ep.idleTimeout ?? 15));
    const execSec = ep.executionTimeout != null ? Math.round(ep.executionTimeout / 1000) : 600;
    setSvCfgTimeout(String(execSec > 0 ? execSec : 600));
    const st = (ep.scalerType || "QUEUE_DELAY").toUpperCase() === "REQUEST_COUNT" ? "REQUEST_COUNT" : "QUEUE_DELAY";
    setSvCfgScalerType(st);
    setSvCfgScalerVal(String(ep.scalerValue ?? (st === "QUEUE_DELAY" ? 4 : 1)));
    setSvCfgSyncLocal(ep.id === activeEndpointId);
  };

  const handleApplyServerlessConfig = async (ep: RunpodEndpoint) => {
    setSvCfgSaving(true);
    setErr("");
    setMsg("");
    try {
      const wMin = Math.max(0, parseInt(svCfgMin, 10) || 0);
      const wMax = Math.max(1, Math.min(50, parseInt(svCfgMax, 10) || 1));
      const idle = Math.max(1, parseInt(svCfgIdle, 10) || 15);
      const execMs = Math.max(60, parseInt(svCfgTimeout, 10) || 600) * 1000;
      const scalerVal = Math.max(1, parseInt(svCfgScalerVal, 10) || (svCfgScalerType === "QUEUE_DELAY" ? 4 : 1));
      await client.updateServerlessConfig({
        endpoint_id: ep.id,
        workers_min: Math.min(wMin, wMax),
        workers_max: wMax,
        idle_timeout: idle,
        execution_timeout: execMs,
        scaler_type: svCfgScalerType,
        scaler_value: scalerVal,
      });
      if (ep.id === activeEndpointId && svCfgSyncLocal) {
        await client.saveSettings({ batch_concurrency: wMax });
      }
      setConfiguringSvId(null);
      setMsg(`Configuração aplicada em "${ep.name || ep.id}".`);
      await refreshAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSvCfgSaving(false);
    }
  };

  const handlePurgeServerlessQueue = async (ep: RunpodEndpoint) => {
    setSvPurgingId(ep.id);
    setErr("");
    setMsg("");
    try {
      const res = await client.purgeServerlessQueue(ep.id);
      setMsg(`Fila limpa em "${ep.name || ep.id}" (${res.removed ?? 0} removidos).`);
      await pollRunningPodsHealth();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSvPurgingId(null);
    }
  };

  const handleDeleteServerless = async (ep: RunpodEndpoint) => {
    const label = ep.name || ep.id;
    const typed = window.prompt(t.runpodDeleteServerlessConfirm.replace("{0}", label));
    if (typed !== label) return;
    setErr("");
    setMsg("");
    try {
      await client.deleteRunpodServerless(ep.id, typed);
      if (ep.id.trim().replace(/\/+$/, "") === activeEndpointId.trim().replace(/\/+$/, "")) {
        await client.saveSettings({ runpod_endpoint_id: "" }).catch(() => {});
        onEndpointSelected?.("");
      }
      setMsg("Serverless deleted");
      await refreshAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const handleTriggerPodModels = async (ep: RunpodEndpoint) => {
    if (podModProfiles.length === 0) return;
    const busyPop = populateTasks.some(
      (pt) => pt.podId === ep.podId && ["booting", "populating"].includes(pt.phase),
    );
    if (busyPop || podModStatus[ep.id]?.running === true) {
      setErr("Uma carga de modelos já está em andamento neste Pod. Aguarde a conclusão.");
      return;
    }
    setPodModStarting(true);
    setErr("");
    setMsg("");
    try {
      await client.triggerPodModelUpdate({
        endpoint_id: ep.id,
        profiles: podModProfiles.join(","),
        missing_only: podModMissingOnly,
      });
      setMsg(`Atualização de modelos (${podModProfiles.join(", ")}) iniciada em "${ep.name || ep.id}".`);
      const st = await client.getPodMaintenanceStatus(ep.id).catch(() => null);
      if (st) setPodModStatus((prev) => ({ ...prev, [ep.id]: st }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setPodModStarting(false);
    }
  };

  const handleFreeVram = async (epId: string) => {
    setErr("");
    setMsg("");
    try {
      await client.freePodVram(epId);
      setMsg("VRAM freed");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const handleCreateVolume = async () => {
    if (!volName.trim()) {
      setVolNameErr(true);
      setErr("Informe o nome do volume antes de criar.");
      return;
    }
    setVolNameErr(false);
    setErr("");
    setMsg("");
    try {
      if (volCreateMode === "global") {
        const createdName = volName.trim();
        const created = (await client.createRunpodGlobalVolume(createdName)) as { id?: string };
        setVolName("");
        setMsg(`Global volume "${createdName}" criado com sucesso.`);
        await refreshAll();
        if (created?.id && volAutoPopulate && volProfiles.length > 0) {
          await handleStartVolumePopulate(
            { id: created.id, name: createdName, volumeType: "global" },
            [...volProfiles],
          );
          if (returnToCreate) {
            setCreateVolumeId(`global:${created.id}`);
            setReturnToCreate(false);
            setTab("compute");
          }
        } else if (created?.id) {
          setRecentlyCreatedVol({
            id: created.id,
            name: createdName,
            datacenter: "",
            profiles: volProfiles.length > 0 ? [...volProfiles] : ["core", "mmh3"],
            volumeType: "global",
          });
        } else if (returnToCreate) {
          setReturnToCreate(false);
          setTab("compute");
        }
        return;
      }
      const sizeNum = parseInt(volSize, 10);
      if (!Number.isFinite(sizeNum) || sizeNum < 10) {
        setErr(t.runpodVolumeMinGbError);
        return;
      }
      const { tier } = volumePricePerGbMonth(selectedVolDcObj);
      const createdName = volName.trim();
      const createdDc = volDc.trim().toUpperCase() || "EU-RO-1";
      const created = (await client.createRunpodVolume({
        name: createdName,
        size_gb: sizeNum,
        datacenter_id: createdDc,
        storage_tier: tier,
      })) as { id?: string };
      setVolName("");
      setMsg(`Volume "${createdName}" criado com sucesso.`);
      await refreshAll();
      if (created?.id && volAutoPopulate && volProfiles.length > 0) {
        await handleStartVolumePopulate(
          { id: created.id, name: createdName, datacenter: createdDc },
          [...volProfiles],
        );
        if (returnToCreate) {
          setCreateVolumeId(created.id);
          setReturnToCreate(false);
          setTab("compute");
        }
      } else if (created?.id) {
        setRecentlyCreatedVol({
          id: created.id,
          name: createdName,
          datacenter: createdDc,
          profiles: volProfiles.length > 0 ? [...volProfiles] : ["core", "mmh3"],
        });
      } else if (returnToCreate) {
        setReturnToCreate(false);
        setTab("compute");
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const openPopulateForVolume = (
    v: { id: string; dataCenterId?: string; datacenter?: string; volumeType?: "network" | "global" },
    profilesOverride?: string[],
  ) => {
    const isGlobal = v.volumeType === "global";
    const dcCode = isGlobal ? "" : (v.dataCenterId || v.datacenter || "").toUpperCase();
    const dcInfo = dcCode ? datacenters.find((d) => d.id === dcCode) ?? null : null;
    const bestCpu = isGlobal ? cheapestGlobalCpu(datacenters) : cheapestAvailableCpu(dcInfo);
    const bestGpu = isGlobal ? cheapestGlobalGpu(datacenters) : cheapestAvailableGpu(dcInfo);
    const hasCpu = isGlobal ? Boolean(bestCpu || cpuFlavors.length > 0) : dcInfo ? dcInfo.hasCpu !== false : true;
    if (profilesOverride && profilesOverride.length > 0) {
      setPopProfiles(profilesOverride);
    }
    if (!hasCpu) {
      setPopComputeMode("gpu");
      setPopAutoTerminate(true);
    } else {
      setPopComputeMode("cpu");
    }
    if (bestCpu) {
      setPopCpuId(bestCpu.id);
    } else if (cpuFlavors.length > 0) {
      setPopCpuId(cpuFlavors[0].id);
    }
    setPopGpuId(bestGpu?.id || dcInfo?.gpuAvailability?.[0]?.id || "");
    setPopulatingVolId(v.id);
    setEditingVolId(null);
    setEditingGlobalId(null);
  };

  const handleStartVolumePopulate = async (
    v: { id: string; name?: string; dataCenterId?: string; datacenter?: string; volumeType?: "network" | "global" },
    profilesOverride?: string[],
  ) => {
    setPopStarting(true);
    setErr("");
    setMsg("");
    try {
      const isGlobal = v.volumeType === "global";
      const dc = isGlobal ? "" : (v.dataCenterId || v.datacenter || "").toUpperCase();
      const dcInfo = dc ? datacenters.find((d) => d.id === dc) ?? null : null;
      const isInline = populatingVolId === v.id;
      const useGpu = isInline ? popComputeMode === "gpu" : !isGlobal && dcInfo?.hasCpu === false;
      const targetProfiles = profilesOverride && profilesOverride.length > 0 ? profilesOverride : popProfiles;

      let computeSpec: Record<string, unknown>;
      if (useGpu) {
        const chosenGpu =
          (isInline && popGpuId ? dcInfo?.gpuAvailability?.find((g) => g.id === popGpuId) : null) ||
          (isGlobal ? cheapestGlobalGpu(datacenters) : cheapestAvailableGpu(dcInfo)) ||
          dcInfo?.gpuAvailability?.[0] ||
          null;
        const gpuId = (isInline && popGpuId) || chosenGpu?.id || "";
        if (!gpuId) {
          throw new Error(t.runpodPopulateNoGpuAvail);
        }
        computeSpec = {
          computeType: "GPU",
          gpu: { id: gpuId, count: 1 },
          disk: 10,
        };
      } else {
        const dcCpus = dcInfo?.cpuAvailability && dcInfo.cpuAvailability.length > 0 ? dcInfo.cpuAvailability : cpuFlavors;
        const cpuObj =
          (isInline ? dcCpus.find((c) => c.id === popCpuId) : null) ||
          (isGlobal ? cheapestGlobalCpu(datacenters) : cheapestAvailableCpu(dcInfo)) ||
          dcCpus.find((c) => c.id === popCpuId) ||
          dcCpus[0];
        computeSpec = {
          cpu: {
            id: cpuObj?.id || popCpuId || "cpu3c",
            vcpuCount: Math.max(2, cpuObj?.vcpuCount ?? 2),
          },
          disk: 10,
        };
      }

      const spec: Record<string, unknown> = {
        name: `IVIai-populate-${(v.name || v.id).slice(0, 24)}`,
        image: popImage || "runpod/base:3.1.1-ubuntu2404",
        ports: ["8000/http", "22/tcp"],
        ...computeSpec,
        mounts: isGlobal
          ? { global: [{ volumeId: v.id, path: "/workspace" }] }
          : { network: [{ volumeId: v.id, path: "/workspace" }] },
        ...(dc ? { dataCenterIds: [dc] } : {}),
        env: {
          MODEL_PROFILES: targetProfiles.length > 0 ? targetProfiles.join(",") : "core",
          VOLUME_READ_ONLY: "false",
          VOLUME_AUTOPOPULATE: "true",
        },
        maintenance: {
          missing_only: popMissingOnly,
          dry_run: popDryRun,
          prune_models: popPruneModels,
          clean_cache: popCleanCache,
        },
      };
      await client.startRunpodStoragePopulate(spec, popAutoTerminate);
      setPopulatingVolId(null);
      setMsg(`Carga iniciada para o volume "${v.name || v.id}".`);
      await refreshAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setPopStarting(false);
    }
  };

  const handleQuickExpandVolume = async (v: RunpodVolume, targetGb: number) => {
    setErr("");
    setMsg("");
    try {
      await client.updateRunpodVolume(v.id, { size_gb: targetGb });
      setMsg(`Volume "${v.name || v.id}" expandido para ${targetGb} GB.`);
      await refreshAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const handleSaveVolumeEdit = async (v: RunpodVolume) => {
    const curSize = v.size ?? 10;
    const newSize = parseInt(editVolSize, 10);
    if (!Number.isFinite(newSize) || newSize < curSize || newSize > 4096) {
      setErr(t.runpodVolumeExtendPrompt.replace("{0}", String(curSize)));
      return;
    }
    setErr("");
    setMsg("");
    try {
      const body: { name?: string; size_gb?: number } = {};
      if (editVolName.trim() && editVolName.trim() !== (v.name || "")) {
        body.name = editVolName.trim();
      }
      if (newSize > curSize) {
        body.size_gb = newSize;
      }
      if (!body.name && body.size_gb == null) {
        setEditingVolId(null);
        return;
      }
      await client.updateRunpodVolume(v.id, body);
      setEditingVolId(null);
      setMsg("Volume updated");
      await refreshAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const handleDeleteVolume = async (v: RunpodVolume, attachedNames: string[]) => {
    if (attachedNames.length > 0) {
      setErr(t.runpodVolumeInUseWarning.replace("{0}", attachedNames.join(", ")));
      return;
    }
    const label = v.name || v.id;
    const typed = window.prompt(t.runpodVolumeDeleteConfirm.replace("{0}", label));
    if (typed !== label) return;
    setErr("");
    setMsg("");
    try {
      await client.deleteRunpodVolume(v.id, typed);
      setMsg("Volume deleted");
      await refreshAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const handleSaveGlobalVolumeEdit = async (gv: RunpodGlobalVolume) => {
    if (!editGlobalName.trim() || editGlobalName.trim() === gv.name) {
      setEditingGlobalId(null);
      return;
    }
    setErr("");
    setMsg("");
    try {
      await client.updateRunpodGlobalVolume(gv.id, editGlobalName.trim());
      setEditingGlobalId(null);
      setMsg("Global volume renamed");
      await refreshAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const handleDeleteGlobalVolume = async (gv: RunpodGlobalVolume, attachedNames: string[]) => {
    if (attachedNames.length > 0) {
      setErr(t.runpodVolumeInUseWarning.replace("{0}", attachedNames.join(", ")));
      return;
    }
    const label = gv.name || gv.id;
    const typed = window.prompt(t.runpodVolumeDeleteConfirm.replace("{0}", label));
    if (typed !== label) return;
    setErr("");
    setMsg("");
    try {
      await client.deleteRunpodGlobalVolume(gv.id, typed);
      setMsg("Global volume deleted");
      await refreshAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="flex h-full flex-1 flex-col overflow-hidden bg-bg">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3">
        <div className="flex items-center gap-2">
          <Server size={16} className="text-accent" />
          <h1 className="text-[14px] font-semibold text-text">{t.modeRunpod}</h1>
        </div>
        <div className="flex items-center gap-1.5">
          {(["volumes", "compute", "logs", "billing"] as SubTab[]).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => {
                setTab(st);
                if (st === "logs") void loadLogs();
              }}
              className={`rounded-lg px-3 py-1.5 text-[11px] font-medium transition-colors ${
                tab === st
                  ? "bg-accent/15 text-accent-hover ring-1 ring-accent/40"
                  : "text-muted hover:bg-panel-hover hover:text-text"
              }`}
            >
              {st === "compute"
                ? t.runpodCenterCompute
                : st === "logs"
                  ? t.runpodCenterLogs
                  : st === "billing"
                    ? "Custos"
                    : t.runpodCenterVolumes}
            </button>
          ))}
          <Button type="button" variant="ghost" onClick={() => void refreshAll()} disabled={loading}>
            <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
          </Button>
          {(() => {
            const totalOps = visiblePopTasks.length + preparingPods.length;
            if (totalOps === 0) return null;
            return (
              <button
                type="button"
                onClick={() => setOpsPanelOpen((o) => !o)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                  opsPanelOpen
                    ? "border-accent/50 bg-accent/15 text-accent-hover"
                    : "border-border bg-bg-elev text-muted hover:text-text"
                }`}
                title={opsPanelOpen ? "Recolher painel de operações" : "Abrir painel de operações"}
              >
                {(hasActivePopulate || preparingPods.length > 0) && (
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
                )}
                <span>Operações ({totalOps})</span>
                {opsPanelOpen ? <PanelRightClose size={12} /> : <PanelRightOpen size={12} />}
              </button>
            );
          })()}
          {onOpenSettings && (
            <Button
              type="button"
              variant="ghost"
              onClick={onOpenSettings}
              title={t.settingsNavRunpodControl}
            >
              <Settings size={12} />
            </Button>
          )}
        </div>
      </div>

      {(() => {
        const {
          balanceUsd,
          activePodsPerHr,
          runningPodsCount,
          serverlessFixedPerHr,
          serverlessMinWorkers,
          networkVolumesPerHr,
          globalVolumesPerHr,
          storagePerHr,
          totalPerHr,
          totalPerDay,
          storagePerDay,
          runwayHours,
          storageRunwayHours,
          isCritical,
          isLow,
        } = financeSummary;
        const hasActiveCompute = activePodsPerHr + serverlessFixedPerHr > 0;
        const runwayLabel =
          runwayHours != null
            ? formatRunwayDuration(runwayHours, t.runpodFinDaysShort, t.runpodFinOverYear)
            : null;
        const storageRunwayLabel =
          storageRunwayHours != null
            ? formatRunwayDuration(storageRunwayHours, t.runpodFinDaysShort, t.runpodFinOverYear)
            : null;
        const breakdownLines = [
          `Pods (${runningPodsCount}): $${activePodsPerHr.toFixed(2)}/h`,
          `Serverless min (${serverlessMinWorkers}): $${serverlessFixedPerHr.toFixed(2)}/h`,
          `Network Volumes: $${(networkVolumesPerHr * 24).toFixed(2)}/d`,
          ...(globalVolumesPerHr > 0 ? [`Global Volumes: $${(globalVolumesPerHr * 24).toFixed(2)}/d`] : []),
          ...(storageRunwayLabel ? [`Storage-only runway: ${storageRunwayLabel} ($${storagePerDay.toFixed(2)}/d)`] : []),
        ].join(" · ");

        return (
          <div
            title={breakdownLines}
            className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-panel/40 px-5 py-2 text-[11px]"
          >
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5">
                <Wallet size={13} className="text-accent" />
                <span className="text-muted">{t.runpodFinBalanceLabel}:</span>
                <span className="font-mono font-semibold text-text">
                  {balanceUsd != null ? `$${balanceUsd.toFixed(2)}` : "—"}
                </span>
                <button
                  type="button"
                  onClick={() => void refreshBalance(true)}
                  disabled={balanceLoading}
                  className="rounded p-0.5 text-muted hover:bg-panel-hover hover:text-text disabled:opacity-50"
                  title="Refresh RunPod balance"
                >
                  <RefreshCw size={10} className={balanceLoading ? "animate-spin" : ""} />
                </button>
              </div>

              <span className="text-border">|</span>

              <div className="flex items-center gap-1.5">
                <span className="text-muted">{t.runpodFinBurnLabel}:</span>
                <span className="font-mono text-text">
                  {hasActiveCompute
                    ? `$${totalPerHr.toFixed(2)}/h`
                    : storagePerHr > 0
                      ? `$${totalPerDay.toFixed(2)}/${t.runpodFinDaysShort} (~$${(storagePerHr * 730).toFixed(2)}/m)`
                      : "$0.00"}
                </span>
              </div>

              {runwayLabel && (
                <>
                  <span className="text-border">|</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-muted">{t.runpodFinRunwayLabel}:</span>
                    {isCritical ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-danger/50 bg-danger/15 px-2 py-0.5 text-[10px] font-semibold text-danger">
                        <AlertTriangle size={10} />
                        {t.runpodFinRunwayCrit.replace("{0}", runwayLabel)}
                      </span>
                    ) : isLow ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                        <AlertTriangle size={10} />
                        {t.runpodFinRunwayWarn.replace("{0}", runwayLabel)}
                      </span>
                    ) : (
                      <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-300">
                        {runwayLabel}
                      </span>
                    )}
                    {hasActiveCompute && storageRunwayLabel && storageRunwayLabel !== runwayLabel && (
                      <span className="text-[10px] text-faint">
                        ({t.runpodFinStorageOnly.replace("{0}", storageRunwayLabel)})
                      </span>
                    )}
                  </div>
                </>
              )}
            </div>

            <a
              href="https://www.runpod.io/console/user/billing"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-md border border-border bg-bg-elev px-2 py-0.5 text-[10px] font-medium text-muted transition-colors hover:border-accent/50 hover:text-text"
            >
              <span>{t.runpodFinTopUpBtn}</span>
              <ExternalLink size={10} />
            </a>
          </div>
        );
      })()}

      {(msg || err) && (
        <div className={`mx-5 mt-3 rounded-lg px-3 py-2 text-[11px] ${err ? "bg-danger/10 text-danger" : "bg-success/10 text-success"}`}>
          {err || msg}
        </div>
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="min-w-0 flex-1 overflow-y-auto p-5">
        {(() => {
          const opsDrawerVisible = opsPanelOpen && (visiblePopTasks.length + preparingPods.length > 0);
          const podCount = endpoints.filter((ep) => ep.kind === "pod").length;
          const serverlessCount = endpoints.length - podCount;
          const filteredEndpoints =
            computeListFilter === "all"
              ? endpoints
              : computeListFilter === "pod"
                ? endpoints.filter((ep) => ep.kind === "pod")
                : endpoints.filter((ep) => ep.kind !== "pod");

          return (
            <div
              className={
                tab === "compute"
                  ? `grid items-start gap-5 ${
                      opsDrawerVisible
                        ? "xl:grid-cols-[520px_minmax(0,1fr)] 2xl:grid-cols-[580px_minmax(0,1fr)]"
                        : "lg:grid-cols-[540px_minmax(0,1fr)] xl:grid-cols-[620px_minmax(0,1fr)] 2xl:grid-cols-[680px_minmax(0,1fr)]"
                    }`
                  : "hidden"
              }
            >
              {/* Left Column: Create Pod / Serverless */}
              <CreateComputeModal
                active={tab === "compute"}
                client={client}
                volumes={volumes}
                globalVolumes={globalVolumes}
                manifests={manifests}
                controlDefaults={controlDefaults}
                existingNames={endpoints.map((e) => e.name || e.id)}
                initialPreset={createPreset}
                externalVolumeId={createVolumeId}
                resetSignal={createResetSignal}
                onCreated={async (createdEndpointId) => {
                  setReturnToCreate(false);
                  setCreateResetSignal((n) => n + 1);
                  if (createdEndpointId) {
                    try {
                      await client.saveSettings({ runpod_endpoint_id: createdEndpointId });
                      onEndpointSelected?.(createdEndpointId);
                    } catch {
                      /* ignore */
                    }
                  }
                  void refreshAll();
                }}
                onRequestCreateVolume={(profiles) => {
                  if (profiles.length > 0) setVolProfiles(profiles);
                  setVolCreateMode("regional");
                  setReturnToCreate(true);
                  setTab("volumes");
                }}
              />

              {/* Right Column: Active Pods & Serverless */}
              <div className="min-w-0 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-semibold text-text">Compute Ativo</span>
                    <Badge tone="muted">{endpoints.length}</Badge>
                  </div>
                  <div className="inline-flex rounded-lg border border-border bg-bg-elev p-0.5 text-[10.5px]">
                    <button
                      type="button"
                      onClick={() => setComputeListFilter("all")}
                      className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                        computeListFilter === "all" ? "bg-accent text-white" : "text-muted hover:text-text"
                      }`}
                    >
                      Todos ({endpoints.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setComputeListFilter("pod")}
                      className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                        computeListFilter === "pod" ? "bg-accent text-white" : "text-muted hover:text-text"
                      }`}
                    >
                      Pods ({podCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setComputeListFilter("serverless")}
                      className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                        computeListFilter === "serverless" ? "bg-accent text-white" : "text-muted hover:text-text"
                      }`}
                    >
                      Serverless ({serverlessCount})
                    </button>
                  </div>
                </div>

                {loading && endpoints.length === 0 ? (
                  <div className="flex items-center justify-center gap-2.5 rounded-xl border border-border bg-panel/60 p-8 text-[12px] text-muted">
                    <RefreshCw size={15} className="animate-spin text-accent" />
                    <span>Carregando Pods e Serverless da RunPod...</span>
                  </div>
                ) : filteredEndpoints.length === 0 ? (
                  <div className="rounded-xl border border-border bg-panel/50 p-4 text-[11px] text-muted">
                    {endpoints.length === 0
                      ? "Nenhum Pod ou Serverless em operação. Use o formulário ao lado para criar."
                      : computeListFilter === "pod"
                        ? "Nenhum Pod encontrado."
                        : "Nenhum Serverless encontrado."}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredEndpoints.map((ep) => {
              const isPod = ep.kind === "pod";
              const isStopped = isPod && ep.status && ep.status !== "RUNNING";
              const isRenaming = editingEpId === ep.id;
              const isActiveEp = ep.id === activeEndpointId;
              return (
                <div key={ep.id} className="space-y-2 rounded-xl border border-border bg-panel p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      {isPod ? <Server size={14} className="shrink-0 text-accent" /> : <Cpu size={14} className="shrink-0 text-accent" />}
                      <span className="truncate text-[13px] font-semibold text-text">{ep.name || ep.id}</span>
                      <button
                        type="button"
                        title={t.runpodVolumeRenameBtn}
                        onClick={() => {
                          setEditingEpId(isRenaming ? null : ep.id);
                          setEditEpName(ep.name || "");
                        }}
                        className="text-muted hover:text-text"
                      >
                        <Pencil size={11} />
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {isPod && !isStopped && (() => {
                        const h = podHealthMap[ep.id];
                        if (h?.reachable && h.comfyui === "ready") {
                          return (
                            <span
                              className="inline-flex items-center gap-1 rounded-full border border-success/40 bg-success/15 px-2 py-0.5 text-[10px] font-medium text-success"
                              title="ComfyUI pronto para receber trabalhos"
                            >
                              <span className="h-1.5 w-1.5 rounded-full bg-success" />
                              Pronto
                            </span>
                          );
                        }
                        if (h?.reachable && h.comfyui === "failed") {
                          return (
                            <span
                              className="inline-flex items-center gap-1 rounded-full border border-danger/40 bg-danger/15 px-2 py-0.5 text-[10px] font-medium text-danger"
                              title={h.comfyui_error || "Falha ao iniciar ComfyUI"}
                            >
                              <span className="h-1.5 w-1.5 rounded-full bg-danger" />
                              Erro ComfyUI
                            </span>
                          );
                        }
                        const activePop = populateTasks.find(
                          (pt) => pt.podId === ep.podId && ["booting", "populating"].includes(pt.phase),
                        );
                        if (activePop && (activePop.phase === "populating" || (activePop.prep?.total ?? 0) > 0)) {
                          const total = activePop.prep?.total || 0;
                          const done = (activePop.prep?.downloaded || 0) + (activePop.prep?.skipped || 0);
                          const pct =
                            typeof activePop.prep?.overall_pct === "number"
                              ? activePop.prep.overall_pct
                              : total > 0
                                ? Math.min(100, Math.round((done / total) * 100))
                                : 0;
                          return (
                            <span
                              className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-200"
                              title={
                                activePop.prep?.current_file
                                  ? `Baixando: ${activePop.prep.current_file}`
                                  : "Baixando modelos no Pod..."
                              }
                            >
                              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400" />
                              {total > 0 ? `Baixando modelos (${done}/${total} · ${pct}%)` : "Baixando modelos..."}
                            </span>
                          );
                        }
                        return (
                          <span
                            className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-200"
                            title={h?.reachable ? "Container online, carregando ComfyUI..." : "Aguardando boot do container..."}
                          >
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400" />
                            {h?.reachable ? "Carregando ComfyUI..." : "Iniciando..."}
                          </span>
                        );
                      })()}
                      {!isPod && (() => {
                        const h = podHealthMap[ep.id];
                        if (!h) return null;
                        if (!h.reachable) {
                          return (
                            <span
                              className="inline-flex items-center gap-1 rounded-full border border-danger/40 bg-danger/15 px-2 py-0.5 text-[10px] font-medium text-danger"
                              title={h.error || "Serverless indisponível"}
                            >
                              <span className="h-1.5 w-1.5 rounded-full bg-danger" />
                              Indisponível
                            </span>
                          );
                        }
                        const w = h.workers || {};
                        const readyCnt = (w.ready || 0) + (w.idle || 0);
                        const initCnt = w.initializing || 0;
                        const runCnt = w.running || 0;
                        if (initCnt > 0 && readyCnt === 0 && runCnt === 0) {
                          return (
                            <span
                              className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-200"
                              title="Baixando imagem / iniciando ComfyUI no worker"
                            >
                              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400" />
                              Carregando ({initCnt})...
                            </span>
                          );
                        }
                        if (runCnt > 0) {
                          return (
                            <span className="inline-flex items-center gap-1 rounded-full border border-success/40 bg-success/15 px-2 py-0.5 text-[10px] font-medium text-success">
                              <span className="h-1.5 w-1.5 rounded-full bg-success" />
                              Executando ({runCnt})
                            </span>
                          );
                        }
                        if (readyCnt > 0) {
                          return (
                            <span className="inline-flex items-center gap-1 rounded-full border border-success/40 bg-success/15 px-2 py-0.5 text-[10px] font-medium text-success">
                              <span className="h-1.5 w-1.5 rounded-full bg-success" />
                              Pronto ({readyCnt})
                            </span>
                          );
                        }
                        return (
                          <span
                            className="inline-flex items-center gap-1 rounded-full border border-border bg-bg-elev px-2 py-0.5 text-[10px] font-medium text-muted"
                            title="0 workers ativos (min=0) — inicia sob demanda"
                          >
                            <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
                            Standby (0)
                          </span>
                        );
                      })()}
                      {isActiveEp ? (
                        <Badge tone="accent">Ativo</Badge>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={async () => {
                            try {
                              await client.saveSettings({ runpod_endpoint_id: ep.id });
                              onEndpointSelected?.(ep.id);
                              setMsg(`Endpoint ativo alterado para "${ep.name || ep.id}".`);
                            } catch (e) {
                              setErr(e instanceof Error ? e.message : String(e));
                            }
                          }}
                        >
                          Usar
                        </Button>
                      )}
                      {isPod && !ep.networkVolumeId && !ep.globalVolumeId && (
                        <span className="inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                          {t.runpodEphemeralBadge}
                        </span>
                      )}
                      <Badge tone={isStopped ? "muted" : "accent"}>{ep.status || ep.kind || "serverless"}</Badge>
                    </div>
                  </div>
                  {isRenaming && (
                    <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-bg-elev p-2">
                      <TextInput
                        value={editEpName}
                        onChange={(e) => setEditEpName(e.target.value)}
                        className="flex-1"
                      />
                      <Button type="button" variant="ghost" onClick={() => setEditingEpId(null)}>
                        {t.cancel}
                      </Button>
                      <Button type="button" variant="primary" onClick={() => void handleSaveEndpointRename(ep)}>
                        {t.runpodVolumeSaveBtn}
                      </Button>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted">
                    <span>{ep.gpus || "—"}</span>
                    {ep.costPerHr != null && ep.costPerHr > 0 && (
                      <span className="font-mono text-text">· ${ep.costPerHr.toFixed(2)}/h</span>
                    )}
                    {isPod && !isStopped && (() => {
                      const est = estimatePodSpend(ep);
                      if (!est) return null;
                      return (
                        <span
                          className="rounded bg-bg-elev px-1.5 py-0.5 font-mono text-[10px] text-accent"
                          title="Estimativa baseada no tempo de atividade desde o último start/criação × taxa por hora"
                        >
                          ~${est.spendUsd.toFixed(2)} est. ({est.elapsedLabel})
                        </span>
                      );
                    })()}
                  </div>
                  <div className="truncate font-mono text-[10px] text-faint">{ep.id}</div>
                  {isPod && ep.podId && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {isStopped ? (
                        <Button type="button" variant="ghost" onClick={() => void handlePodAction(ep.podId!, "start")}>
                          <Play size={11} /> {t.runpodPodStart}
                        </Button>
                      ) : (
                        <>
                          <Button type="button" variant="ghost" onClick={() => void handlePodAction(ep.podId!, "stop")}>
                            <Square size={11} /> {t.runpodPodStop}
                          </Button>
                          <Button type="button" variant="ghost" onClick={() => void handlePodAction(ep.podId!, "restart")}>
                            <RotateCw size={11} /> {t.runpodPodRestart}
                          </Button>
                          <Button type="button" variant="ghost" onClick={() => void handleFreeVram(ep.id)}>
                            {t.runpodFreeVram}
                          </Button>
                          {!ep.networkVolumeId && !ep.globalVolumeId && (() => {
                            const busy =
                              populateTasks.some(
                                (pt) => pt.podId === ep.podId && ["booting", "populating"].includes(pt.phase),
                              ) || podModStatus[ep.id]?.running === true;
                            return (
                              <Button
                                type="button"
                                variant={updatingModelsPodId === ep.id ? "primary" : "ghost"}
                                disabled={busy}
                                title={busy ? "Aguarde a conclusão da carga de modelos em andamento neste Pod" : undefined}
                                onClick={() => {
                                  const next = updatingModelsPodId === ep.id ? null : ep.id;
                                  setUpdatingModelsPodId(next);
                                  if (next) {
                                    void client
                                      .getPodMaintenanceStatus(ep.id)
                                      .then((st) => setPodModStatus((prev) => ({ ...prev, [ep.id]: st })))
                                      .catch(() => {});
                                  }
                                }}
                              >
                                <Download size={11} /> + {t.runpodPodAddModelsBtn}
                              </Button>
                            );
                          })()}
                          <button
                            type="button"
                            onClick={() =>
                              void client
                                .updatePod(ep.podId!, { stop_at: new Date(Date.now() + 3600 * 1000).toISOString() })
                                .then(() => refreshAll())
                            }
                            className="rounded border border-border bg-panel px-1.5 py-0.5 text-[10px] text-muted hover:text-text"
                          >
                            +1h
                          </button>
                        </>
                      )}
                      <Button type="button" variant="ghost" onClick={() => openLogsFor(ep.id)}>
                        <Terminal size={11} /> {t.runpodLogsOpenBtn}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => void handleTerminatePod(ep)}
                        className="ml-auto text-danger hover:bg-danger/10"
                      >
                        <Trash2 size={11} /> {t.runpodTerminatePod}
                      </Button>
                    </div>
                  )}
                  {isPod && ep.podId && !isStopped && !ep.networkVolumeId && !ep.globalVolumeId && updatingModelsPodId === ep.id && (() => {
                    const estGb = estimateProfilesGb(podModProfiles, manifests);
                    const estMin = estimatePopulateMinutes(estGb);
                    const st = podModStatus[ep.id];
                    const isPodDownloading =
                      populateTasks.some(
                        (pt) => pt.podId === ep.podId && ["booting", "populating"].includes(pt.phase),
                      ) || st?.running === true;
                    return (
                      <div className="space-y-2 rounded-lg border border-amber-500/35 bg-bg-elev p-2.5 text-[11px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-text">
                            Baixar / atualizar modelos no Pod efêmero
                          </span>
                          <span className="font-mono text-[10px] text-muted">
                            ~{estGb.toFixed(1)} GB · ~{estMin} min
                            {ep.costPerHr ? ` (~$${formatEstPopulateCost(ep.costPerHr, estMin)})` : ""}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {(manifests.length > 0 ? manifests : DEFAULT_MANIFEST_ESTIMATES).map((prof) => {
                            const activeProf = podModProfiles.includes(prof.name);
                            return (
                              <button
                                key={prof.name}
                                type="button"
                                onClick={() =>
                                  setPodModProfiles((prev) =>
                                    prev.includes(prof.name)
                                      ? prev.filter((p) => p !== prof.name)
                                      : [...prev, prof.name],
                                  )
                                }
                                className={`rounded-md border px-2 py-0.5 text-[10px] transition-colors ${
                                  activeProf
                                    ? "border-accent bg-accent/15 text-text"
                                    : "border-border bg-panel text-muted hover:text-text"
                                }`}
                              >
                                <span className="font-mono font-semibold">{prof.name}</span>
                                {prof.estimate && (
                                  <span className="ml-1 text-[9px] text-faint">
                                    {prof.estimate.split("(")[0].trim()}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted">
                          <label className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={podModMissingOnly}
                              onChange={(e) => setPodModMissingOnly(e.target.checked)}
                            />
                            <span className="font-mono">--missing-only</span>
                          </label>
                          {st && typeof st.phase === "string" && (
                            <span className="font-mono text-[10px] text-accent">
                              Status: {st.phase}
                            </span>
                          )}
                        </div>
                        {isPodDownloading && (
                          <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[10px] text-amber-200">
                            Uma carga de modelos já está em andamento neste Pod. Aguarde a conclusão.
                          </div>
                        )}
                        <div className="flex justify-end gap-1.5">
                          <Button type="button" variant="ghost" onClick={() => setUpdatingModelsPodId(null)}>
                            {t.cancel}
                          </Button>
                          <Button
                            type="button"
                            variant="primary"
                            disabled={podModStarting || podModProfiles.length === 0 || isPodDownloading}
                            onClick={() => void handleTriggerPodModels(ep)}
                          >
                            <Download size={11} /> {t.runpodPodDownloadModelsBtn}
                          </Button>
                        </div>
                      </div>
                    );
                  })()}
                  {!isPod && (
                    <div className="space-y-2 pt-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          variant={configuringSvId === ep.id ? "primary" : "ghost"}
                          onClick={() => openServerlessConfig(ep)}
                        >
                          <SlidersHorizontal size={11} /> Configurar
                        </Button>
                        <Button type="button" variant="ghost" onClick={() => openLogsFor(ep.id)}>
                          <Terminal size={11} /> {t.runpodLogsOpenBtn}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => void handleDeleteServerless(ep)}
                          className="ml-auto text-danger hover:bg-danger/10"
                        >
                          <Trash2 size={11} /> {t.runpodVolumeDeleteBtn}
                        </Button>
                      </div>

                      {configuringSvId === ep.id && (() => {
                        const qCount = podHealthMap[ep.id]?.jobs?.inQueue ?? 0;
                        return (
                          <div className="space-y-2.5 rounded-lg border border-accent/40 bg-bg-elev p-3 text-[11px]">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-text">Configurar Serverless</span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSvCfgMin("0");
                                    setSvCfgMax("1");
                                    setSvCfgIdle("5");
                                    setSvCfgTimeout("600");
                                    setSvCfgScalerType("QUEUE_DELAY");
                                    setSvCfgScalerVal("4");
                                  }}
                                  className="rounded border border-border bg-panel px-2 py-0.5 text-[10px] text-muted hover:text-text"
                                >
                                  Econômico
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSvCfgMin("0");
                                    setSvCfgMax("2");
                                    setSvCfgIdle("60");
                                    setSvCfgTimeout("600");
                                    setSvCfgScalerType("QUEUE_DELAY");
                                    setSvCfgScalerVal("4");
                                  }}
                                  className="rounded border border-border bg-panel px-2 py-0.5 text-[10px] text-muted hover:text-text"
                                >
                                  Sessão Interativa
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSvCfgMin("0");
                                    setSvCfgMax("4");
                                    setSvCfgIdle("30");
                                    setSvCfgTimeout("1200");
                                    setSvCfgScalerType("REQUEST_COUNT");
                                    setSvCfgScalerVal("1");
                                  }}
                                  className="rounded border border-border bg-panel px-2 py-0.5 text-[10px] text-muted hover:text-text"
                                >
                                  Batch Turbo
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-3 gap-2">
                              <label className="block space-y-0.5">
                                <span className="text-[10px] text-muted">Workers mín</span>
                                <TextInput type="number" min={0} value={svCfgMin} onChange={(e) => setSvCfgMin(e.target.value)} className="w-full" />
                              </label>
                              <label className="block space-y-0.5">
                                <span className="text-[10px] text-muted">Workers máx</span>
                                <TextInput type="number" min={1} max={50} value={svCfgMax} onChange={(e) => setSvCfgMax(e.target.value)} className="w-full" />
                              </label>
                              <label className="block space-y-0.5">
                                <span className="text-[10px] text-muted">Idle timeout (s)</span>
                                <TextInput type="number" min={1} value={svCfgIdle} onChange={(e) => setSvCfgIdle(e.target.value)} className="w-full" />
                              </label>
                            </div>

                            <div className="grid grid-cols-3 gap-2">
                              <label className="block space-y-0.5">
                                <span className="text-[10px] text-muted">Timeout exec. (s)</span>
                                <TextInput type="number" min={60} max={86400} value={svCfgTimeout} onChange={(e) => setSvCfgTimeout(e.target.value)} className="w-full" />
                              </label>
                              <label className="block space-y-0.5">
                                <span className="text-[10px] text-muted">Tipo de scaler</span>
                                <select
                                  value={svCfgScalerType}
                                  onChange={(e) => {
                                    const next = e.target.value as "QUEUE_DELAY" | "REQUEST_COUNT";
                                    setSvCfgScalerType(next);
                                    setSvCfgScalerVal(next === "QUEUE_DELAY" ? "4" : "1");
                                  }}
                                  className="w-full rounded-lg border border-border bg-panel px-2 py-1.5 text-[11px] text-text outline-none"
                                >
                                  <option value="QUEUE_DELAY">QUEUE_DELAY</option>
                                  <option value="REQUEST_COUNT">REQUEST_COUNT</option>
                                </select>
                              </label>
                              <label className="block space-y-0.5">
                                <span className="text-[10px] text-muted">Valor do scaler</span>
                                <TextInput type="number" min={1} max={1000} value={svCfgScalerVal} onChange={(e) => setSvCfgScalerVal(e.target.value)} className="w-full" />
                              </label>
                            </div>

                            {isActiveEp && (
                              <label className="flex items-center gap-2 text-[10px] text-muted">
                                <input
                                  type="checkbox"
                                  checked={svCfgSyncLocal}
                                  onChange={(e) => setSvCfgSyncLocal(e.target.checked)}
                                />
                                <span>Também definir o máximo local de jobs simultâneos do IVIai Studio para este valor</span>
                              </label>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <Button
                                type="button"
                                variant="ghost"
                                className="text-danger hover:bg-danger/10"
                                disabled={svPurgingId === ep.id}
                                onClick={() => void handlePurgeServerlessQueue(ep)}
                              >
                                <Trash2 size={11} /> {svPurgingId === ep.id ? "Limpando..." : `Limpar fila (${qCount})`}
                              </Button>
                              <div className="flex items-center gap-1.5">
                                <Button type="button" variant="ghost" onClick={() => setConfiguringSvId(null)}>
                                  {t.cancel}
                                </Button>
                                <Button
                                  type="button"
                                  variant="primary"
                                  disabled={svCfgSaving}
                                  onClick={() => void handleApplyServerlessConfig(ep)}
                                >
                                  {svCfgSaving ? "Aplicando..." : "Aplicar config"}
                                </Button>
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {tab === "logs" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-panel p-3">
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <Terminal size={14} className="text-accent" />
                <span className="text-muted">{t.runpodLogsTargetLabel}:</span>
                <select
                  value={logTargetId}
                  onChange={(e) => {
                    stopLogStream();
                    const next = e.target.value;
                    setLogTargetId(next);
                    setLogs([]);
                    setPrepStatus(null);
                    void loadLogs(next);
                  }}
                  className="min-w-[220px] rounded-lg border border-border bg-bg-elev px-2.5 py-1 text-[11px] text-text outline-none focus:border-accent"
                >
                  <option value="">{t.runpodLogsNoTarget}</option>
                  {endpoints.map((ep) => (
                    <option key={ep.id} value={ep.id}>
                      [{ep.kind === "pod" ? "Pod" : "Serverless"}] {ep.name || ep.id}
                    </option>
                  ))}
                  {activeEndpointId && !endpoints.some((e) => e.id === activeEndpointId) && (
                    <option value={activeEndpointId}>{activeEndpointId}</option>
                  )}
                </select>

                {!logTargetIsPod && logTargetId && svWorkers.length > 0 && (
                  <>
                    <span className="text-muted">{t.runpodLogsWorkerLabel}:</span>
                    <select
                      value={selectedWorkerId}
                      onChange={(e) => {
                        stopLogStream();
                        const wid = e.target.value;
                        setSelectedWorkerId(wid);
                        void loadLogs(logTargetId, wid);
                      }}
                      className="rounded-lg border border-border bg-bg-elev px-2 py-1 font-mono text-[11px] text-text outline-none focus:border-accent"
                    >
                      {svWorkers.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.id} ({w.status}{w.gpuType ? ` · ${w.gpuType}` : ""})
                        </option>
                      ))}
                    </select>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <TextInput
                  value={logFilter}
                  onChange={(e) => setLogFilter(e.target.value)}
                  placeholder={t.runpodLogsFilterPlaceholder}
                  className="w-40 py-1 text-[11px]"
                />
                <label className="flex items-center gap-1 text-[11px] text-muted">
                  <input
                    type="checkbox"
                    checked={autoScroll}
                    onChange={(e) => setAutoScroll(e.target.checked)}
                  />
                  <span>{t.runpodLogsAutoScroll}</span>
                </label>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={!canStreamOrRefreshLogs}
                  onClick={toggleLogStream}
                >
                  {streamingLogs ? t.runpodLogsStopStream : t.runpodLiveStream}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={!logTargetId}
                  onClick={() => void loadLogs()}
                >
                  <RefreshCw size={12} /> {t.runpodLogsRefresh}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setLogs([])}>
                  {t.runpodLogsClear}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => void navigator.clipboard?.writeText(logs.join("\n"))}
                >
                  {t.runpodLogsCopy}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    const blob = new Blob([logs.join("\n")], { type: "text/plain" });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = "runpod.log";
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                >
                  {t.runpodLogsDownload}
                </Button>
              </div>
            </div>

            {!logTargetIsPod && logTargetId && svHealth && (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-panel/60 px-3 py-2 text-[11px] text-muted">
                <span>
                  Workers: <strong className="text-text">{svHealth.workers?.running ?? 0}</strong> running ·{" "}
                  <strong className="text-text">{svHealth.workers?.ready ?? 0}</strong> ready ·{" "}
                  <strong className="text-text">{svHealth.workers?.initializing ?? 0}</strong> init ·{" "}
                  <strong className="text-text">{svHealth.workers?.idle ?? 0}</strong> idle
                </span>
                <span>
                  Jobs: <strong className="text-text">{svHealth.jobs?.inQueue ?? 0}</strong> queued ·{" "}
                  <strong className="text-text">{svHealth.jobs?.inProgress ?? 0}</strong> active ·{" "}
                  <strong className="text-text">{svHealth.jobs?.completed ?? 0}</strong> done ·{" "}
                  <strong className="text-text">{svHealth.jobs?.failed ?? 0}</strong> failed
                </span>
              </div>
            )}

            {!logTargetIsPod && logTargetId && svWorkers.length === 0 && (
              <div className="rounded-lg border border-border bg-panel/40 px-3 py-2 text-[11px] text-muted">
                {t.runpodLogsNoWorkers}
              </div>
            )}

            {prepStatus != null && (
              <div className="rounded-lg border border-border bg-panel px-3 py-1.5 font-mono text-[10px] text-muted">
                PREP_STATUS: {JSON.stringify(prepStatus)}
              </div>
            )}

            <pre
              ref={logPreRef}
              className="max-h-[58vh] overflow-auto rounded-xl border border-border bg-black/60 p-3 font-mono text-[11px] leading-relaxed text-zinc-200"
            >
              {(() => {
                const filtered = logFilter.trim()
                  ? logs.filter((l) => l.toLowerCase().includes(logFilter.trim().toLowerCase()))
                  : logs;
                if (filtered.length === 0) return <span className="text-faint">{t.runpodLogsEmpty}</span>;
                return filtered.map((line, i) => {
                  const lower = line.toLowerCase();
                  const cls =
                    lower.includes("error") || lower.includes("traceback") || lower.includes("failed")
                      ? "text-danger"
                      : lower.includes("warn")
                        ? "text-amber-300"
                        : "text-zinc-200";
                  return (
                    <div key={i} className={cls}>
                      {line}
                    </div>
                  );
                });
              })()}
            </pre>
          </div>
        )}

        {tab === "billing" && (
          <div className="space-y-4">
            {/* Billing Explorer Header & Filters */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-panel p-4">
              <div>
                <h2 className="text-[14px] font-semibold text-text">Billing explorer</h2>
                <p className="text-[11px] text-muted">
                  Dados de faturamento têm atraso de ~1 hora. Períodos diários, semanais e mensais usam UTC.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <div className="inline-flex rounded-lg border border-border bg-bg-elev p-0.5 text-[10px]">
                  {([7, 30, 90] as const).map((days) => (
                    <button
                      key={days}
                      type="button"
                      onClick={() => {
                        const s = isoDateUtcOffset(days);
                        const e = isoDateUtcOffset(0);
                        setBillingStartDate(s);
                        setBillingEndDate(e);
                        void loadBilling(s, e, billingBucket);
                      }}
                      className="rounded-md px-2 py-1 text-muted hover:bg-panel-hover hover:text-text"
                    >
                      {days}d
                    </button>
                  ))}
                </div>
                <TextInput
                  type="date"
                  value={billingStartDate}
                  onChange={(e) => setBillingStartDate(e.target.value)}
                  className="w-36"
                />
                <span className="text-muted">→</span>
                <TextInput
                  type="date"
                  value={billingEndDate}
                  onChange={(e) => setBillingEndDate(e.target.value)}
                  className="w-36"
                />
                <select
                  value={billingBucket}
                  onChange={(e) => {
                    const b = e.target.value as "day" | "week" | "month";
                    setBillingBucket(b);
                    void loadBilling(billingStartDate, billingEndDate, b);
                  }}
                  className="rounded-lg border border-border bg-bg-elev px-2.5 py-1.5 text-[11px] text-text outline-none focus:border-accent"
                >
                  <option value="day">Daily</option>
                  <option value="week">Weekly</option>
                  <option value="month">Monthly</option>
                </select>
                <Button
                  type="button"
                  variant="primary"
                  disabled={billingLoading}
                  onClick={() => void loadBilling()}
                >
                  <RefreshCw size={11} className={billingLoading ? "animate-spin" : ""} /> Filtrar
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={!billingData?.records?.length}
                  onClick={handleDownloadBillingCsv}
                >
                  <Download size={11} /> Download CSV
                </Button>
              </div>
            </div>

            {billingErr && (
              <div className="rounded-lg bg-danger/10 px-3 py-2 text-[11px] text-danger">{billingErr}</div>
            )}

            {/* Totals Summary Strip */}
            {billingData?.totals && (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
                {(
                  [
                    ["Total", billingData.totals.total, true],
                    ["GPU cloud", billingData.totals.gpuCloud, false],
                    ["CPU cloud", billingData.totals.cpuCloud, false],
                    ["Endpoint", billingData.totals.endpoint, false],
                    ["Serverless", billingData.totals.serverless, false],
                    ["Storage", billingData.totals.storage, false],
                    ["Global volumes", billingData.totals.globalVolumes, false],
                    ["Cluster", billingData.totals.cluster, false],
                  ] as Array<[string, number, boolean]>
                ).map(([label, amount, highlight]) => (
                  <div
                    key={label}
                    className={`rounded-xl border px-3 py-2 ${
                      highlight ? "border-accent/40 bg-accent/10" : "border-border bg-panel"
                    }`}
                  >
                    <div className="text-[10px] text-muted">{label}</div>
                    <div className={`font-mono text-[13px] font-semibold ${highlight ? "text-accent" : "text-text"}`}>
                      {formatUsdCell(amount)}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Billing Table */}
            <div className="overflow-x-auto rounded-xl border border-border bg-panel">
              {billingLoading && !billingData ? (
                <div className="flex items-center justify-center gap-2 p-8 text-[12px] text-muted">
                  <RefreshCw size={14} className="animate-spin text-accent" />
                  <span>Carregando histórico de custos da RunPod...</span>
                </div>
              ) : !billingData?.records?.length ? (
                <div className="p-6 text-center text-[11px] text-muted">
                  Nenhum registro de faturamento encontrado no período selecionado.
                </div>
              ) : (
                <table className="w-full border-collapse text-left text-[11px]">
                  <thead>
                    <tr className="border-b border-border bg-bg-elev/60 text-[10px] font-medium text-muted">
                      <th className="px-3 py-2.5">Start date (UTC)</th>
                      <th className="px-3 py-2.5">Total</th>
                      <th className="px-3 py-2.5">GPU cloud</th>
                      <th className="px-3 py-2.5">CPU cloud</th>
                      <th className="px-3 py-2.5">Endpoint</th>
                      <th className="px-3 py-2.5">Serverless</th>
                      <th className="px-3 py-2.5">Storage</th>
                      <th className="px-3 py-2.5">Global volumes</th>
                      <th className="px-3 py-2.5">Cluster</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60 font-mono">
                    {billingData.records.map((row) => (
                      <tr key={row.startTime} className="hover:bg-panel-hover/60">
                        <td className="px-3 py-2 font-sans text-text">{formatBillingDate(row.startTime)}</td>
                        <td className="px-3 py-2 font-semibold text-text">{formatUsdCell(row.total)}</td>
                        <td className="px-3 py-2 text-muted">{formatUsdCell(row.gpuCloud)}</td>
                        <td className="px-3 py-2 text-muted">{formatUsdCell(row.cpuCloud)}</td>
                        <td className="px-3 py-2 text-muted">{formatUsdCell(row.endpoint)}</td>
                        <td className="px-3 py-2 text-muted">{formatUsdCell(row.serverless)}</td>
                        <td className="px-3 py-2 text-muted">{formatUsdCell(row.storage)}</td>
                        <td className="px-3 py-2 text-muted">{formatUsdCell(row.globalVolumes)}</td>
                        <td className="px-3 py-2 text-muted">{formatUsdCell(row.cluster)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {tab === "volumes" && (
          <div className="space-y-5">
            {returnToCreate && !recentlyCreatedVol && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent/40 bg-accent/10 px-4 py-2.5 text-[11px] text-text">
                <span>
                  Criando volume para o novo Pod/Serverless — ao criar, você voltará automaticamente com os dados preenchidos preservados.
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setReturnToCreate(false);
                    setTab("compute");
                  }}
                >
                  <ArrowLeft size={12} /> Voltar para Criar Compute
                </Button>
              </div>
            )}

            {recentlyCreatedVol && (() => {
              const isRecentGlobal = recentlyCreatedVol.volumeType === "global";
              const recentDcInfo = !isRecentGlobal && recentlyCreatedVol.datacenter
                ? datacenters.find((d) => d.id === recentlyCreatedVol.datacenter.toUpperCase()) ?? null
                : null;
              const recentNoCpu = !isRecentGlobal && recentDcInfo?.hasCpu === false;
              const recentGpu = recentNoCpu ? cheapestAvailableGpu(recentDcInfo) : null;
              const recentEstMin = estimatePopulateMinutes(estimateProfilesGb(recentlyCreatedVol.profiles, manifests));
              return (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-success/40 bg-success/10 px-4 py-3 text-[11px] text-text">
                <div className="space-y-0.5">
                  <div className="font-semibold">
                    {isRecentGlobal
                      ? <>Global Volume &ldquo;{recentlyCreatedVol.name}&rdquo; criado!</>
                      : <>Volume &ldquo;{recentlyCreatedVol.name}&rdquo; criado em {recentlyCreatedVol.datacenter}!</>}
                  </div>
                  <div className="text-[10px] text-muted">
                    {recentNoCpu ? (
                      <>
                        Deseja popular os perfis (<span className="font-mono">{recentlyCreatedVol.profiles.join(", ")}</span>) agora usando um Pod GPU de fallback auto-terminável
                        {recentGpu ? ` (${recentGpu.displayName} · $${(recentGpu.pricePerHr ?? 0).toFixed(2)}/h · ~$${formatEstPopulateCost(recentGpu.pricePerHr, recentEstMin)} / ~${recentEstMin} min)` : ""}?
                      </>
                    ) : (
                      <>
                        Deseja popular os perfis selecionados (<span className="font-mono">{recentlyCreatedVol.profiles.join(", ")}</span>) agora usando um Pod CPU auto-terminável (<span className="font-mono">update-models.sh</span>)?
                      </>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {returnToCreate ? (
                    <>
                      <Button
                        type="button"
                        variant="primary"
                        disabled={popStarting}
                        onClick={async () => {
                          const target = recentlyCreatedVol;
                          await handleStartVolumePopulate(
                            {
                              id: target.id,
                              name: target.name,
                              datacenter: target.datacenter,
                              volumeType: target.volumeType,
                            },
                            target.profiles,
                          );
                          setCreateVolumeId(isRecentGlobal ? `global:${target.id}` : target.id);
                          setRecentlyCreatedVol(null);
                          setReturnToCreate(false);
                          setTab("compute");
                        }}
                      >
                        <Download size={12} /> Popular em background e voltar
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => {
                          setCreateVolumeId(isRecentGlobal ? `global:${recentlyCreatedVol.id}` : recentlyCreatedVol.id);
                          setRecentlyCreatedVol(null);
                          setReturnToCreate(false);
                          setTab("compute");
                        }}
                      >
                        Voltar sem popular
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        type="button"
                        variant="primary"
                        onClick={() => {
                          openPopulateForVolume(
                            {
                              id: recentlyCreatedVol.id,
                              datacenter: recentlyCreatedVol.datacenter,
                              volumeType: recentlyCreatedVol.volumeType,
                            },
                            recentlyCreatedVol.profiles,
                          );
                          setRecentlyCreatedVol(null);
                        }}
                      >
                        <Download size={12} /> Popular agora
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => setRecentlyCreatedVol(null)}
                      >
                        Agora não
                      </Button>
                    </>
                  )}
                </div>
              </div>
              );
            })()}

            {/* 2-Column Layout: Left = Create Volume, Right = Active Volumes */}
            {(() => {
              const opsDrawerVisible = opsPanelOpen && (visiblePopTasks.length + preparingPods.length > 0);
              const isRegionalCreate = volCreateMode === "regional";
              const totalVolumesCount = volumes.length + globalVolumes.length;
              const showGlobalSection =
                volListFilter === "global" || (volListFilter === "all" && globalVolumes.length > 0);
              const showRegionalSection =
                volListFilter === "regional" || (volListFilter === "all" && volumes.length > 0);

              return (
                <div
                  className={`grid items-start gap-5 ${
                    opsDrawerVisible
                      ? isRegionalCreate
                        ? "xl:grid-cols-[360px_minmax(0,1fr)] 2xl:grid-cols-[655px_minmax(0,1fr)]"
                        : "xl:grid-cols-[360px_minmax(0,1fr)] 2xl:grid-cols-[400px_minmax(0,1fr)]"
                      : isRegionalCreate
                        ? "lg:grid-cols-[390px_minmax(0,1fr)] xl:grid-cols-[670px_minmax(0,1fr)] 2xl:grid-cols-[710px_minmax(0,1fr)]"
                        : "lg:grid-cols-[390px_minmax(0,1fr)] xl:grid-cols-[420px_minmax(0,1fr)]"
                  }`}
                >
                  {/* Left Column: Create Volume Card */}
                  <div className="min-w-0 space-y-3 rounded-xl border border-border bg-panel p-4 lg:sticky lg:top-0">
                    <div className="grid w-full grid-cols-2 rounded-lg border border-border bg-bg-elev p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setVolCreateMode("regional")}
                        className={`flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
                          volCreateMode === "regional" ? "bg-accent text-white" : "text-muted hover:text-text"
                        }`}
                      >
                        <HardDrive size={12} /> {t.runpodVolumeTypeRegional}
                      </button>
                      <button
                        type="button"
                        onClick={() => setVolCreateMode("global")}
                        className={`flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
                          volCreateMode === "global" ? "bg-accent text-white" : "text-muted hover:text-text"
                        }`}
                      >
                        <Globe size={12} /> {t.runpodVolumeTypeGlobal}
                      </button>
                    </div>

                    {volCreateMode === "regional" ? (
                      <div className="space-y-3">
                      <div
                        className={`grid items-stretch gap-3 ${
                          opsDrawerVisible
                            ? "2xl:grid-cols-[minmax(0,1fr)_300px]"
                            : "xl:grid-cols-[minmax(0,1fr)_310px] 2xl:grid-cols-[minmax(0,1fr)_330px]"
                        }`}
                      >
                      <div className="min-w-0 space-y-3">
                        <div className="space-y-1.5">
                          <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-2">
                            <div className="space-y-1">
                              <div className="text-[10px] font-medium text-muted">Nome</div>
                              <TextInput
                                value={volName}
                                onChange={(e) => {
                                  setVolName(e.target.value);
                                  if (volNameErr && e.target.value.trim()) setVolNameErr(false);
                                }}
                                placeholder={t.runpodVolumeNamePlaceholder}
                                className={`w-full ${volNameErr ? "border-danger ring-1 ring-danger/50" : ""}`}
                              />
                            </div>
                            <div className="space-y-1">
                              <div className="text-[10px] font-medium text-muted">Tamanho (GB)</div>
                              <TextInput
                                type="number"
                                min={10}
                                max={4096}
                                value={volSize}
                                onChange={(e) => setVolSize(e.target.value)}
                                className="w-full"
                              />
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                            <span className="text-muted">min 10 GB</span>
                            {(() => {
                              const sz = Math.max(0, parseInt(volSize, 10) || 0);
                              const { rate } = volumePricePerGbMonth(selectedVolDcObj);
                              return (
                                <span className="rounded bg-bg-elev px-2 py-0.5 font-mono text-accent">
                                  {t.runpodVolumeEstMonthly
                                    .replace("{0}", (sz * rate).toFixed(2))
                                    .replace("{1}", rate.toFixed(2))}
                                </span>
                              );
                            })()}
                          </div>
                        </div>

                    {/* Model profiles size estimator & auto-adjust */}
                    {(() => {
                      const availManifests =
                        manifests.length > 0
                          ? manifests
                          : [
                              { name: "core", estimate: "16.79 GiB (18.03 GB)" },
                              { name: "mmh3", estimate: "84.73 GiB (90.97 GB)" },
                            ];
                      const estGb = availManifests
                        .filter((m) => volProfiles.includes(m.name))
                        .reduce((acc, m) => acc + parseEstimateGb(m.estimate), 0);
                      const recGb = recommendedVolumeGb(estGb);
                      const curGb = parseInt(volSize, 10) || 0;
                      const tooSmall = estGb > 0 && curGb < recGb;
                      return (
                        <div className="space-y-1.5 rounded-lg border border-border/70 bg-bg-elev/50 p-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                            <span className="flex items-center gap-1 font-medium text-muted">
                              <Layers size={11} className="text-accent" />
                              Dimensionar e popular o disco pelos perfis (MODEL_PROFILES)
                            </span>
                            <span className={tooSmall ? "font-semibold text-amber-300" : "text-muted"}>
                              Estimado: ~{estGb.toFixed(1)} GB · Recomendado: {recGb} GB
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {availManifests.map((prof) => {
                              const activeProf = volProfiles.includes(prof.name);
                              return (
                                <button
                                  key={prof.name}
                                  type="button"
                                  onClick={() => {
                                    const next = volProfiles.includes(prof.name)
                                      ? volProfiles.filter((p) => p !== prof.name)
                                      : [...volProfiles, prof.name];
                                    setVolProfiles(next);
                                    const nextEst = estimateProfilesGb(next, availManifests);
                                    if (nextEst > 0) {
                                      setVolSize(String(recommendedVolumeGb(nextEst)));
                                    }
                                  }}
                                  className={`rounded-md border px-2 py-0.5 text-[10px] transition-colors ${
                                    activeProf
                                      ? "border-accent bg-accent/15 text-text"
                                      : "border-border bg-panel text-muted hover:text-text"
                                  }`}
                                >
                                  <span className="font-mono font-semibold">{prof.name}</span>
                                  {prof.estimate && (
                                    <span className="ml-1 text-[9px] text-faint">
                                      {prof.estimate.split("(")[0].trim()}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                          <label className="flex items-center gap-2 pt-0.5 text-[10px] text-text">
                            <input
                              type="checkbox"
                              checked={volAutoPopulate}
                              onChange={(e) => setVolAutoPopulate(e.target.checked)}
                            />
                            <span>Popular automaticamente após criar o volume</span>
                          </label>
                          {tooSmall && (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[10px] text-amber-200">
                              <span className="flex items-center gap-1.5">
                                <AlertTriangle size={12} className="shrink-0" />
                                Disco de {curGb} GB pode estourar na carga (~{estGb.toFixed(1)} GB + margem para arquivos temporários).
                              </span>
                              <button
                                type="button"
                                onClick={() => setVolSize(String(recGb))}
                                className="rounded bg-amber-500/20 px-2 py-0.5 font-semibold text-amber-100 hover:bg-amber-500/30"
                              >
                                Ajustar para {recGb} GB
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    <div className="space-y-2">
                      <select
                        value={volDc}
                        onChange={(e) => setVolDc(e.target.value)}
                        className="w-full rounded-lg border border-border bg-bg-elev px-2.5 py-1.5 text-[11px] text-text outline-none focus:border-accent"
                      >
                        {(datacenters.length > 0
                          ? datacenters
                          : [{ id: "EU-RO-1", name: "EU-RO-1", region: "EUROPE", s3Supported: true, globalNetwork: true, networkVolumeTypes: [], networkVolumePrice: {}, gpuAvailability: [], cpuAvailability: [], hasCpu: true }]
                        ).map((dc) => (
                          <option key={dc.id} value={dc.id}>
                            {dc.id} · {dc.region}
                            {isHighPerfDc(dc) ? ` · ⚡ ${t.runpodHighPerfBadge}` : ""}
                            {dc.s3Supported ? " · S3" : ""}
                            {dc.globalNetwork ? " · GlobalNet" : ""}
                            {dc.hasCpu === false ? ` · ${t.runpodNoCpuTag}` : ""}
                          </option>
                        ))}
                      </select>
                      {(isHighPerfDc(selectedVolDcObj) || selectedVolDcObj?.s3Supported || selectedVolDcObj?.hasCpu === false) && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isHighPerfDc(selectedVolDcObj) && (
                            <Badge tone="accent">⚡ {t.runpodHighPerfBadge}</Badge>
                          )}
                          {selectedVolDcObj?.s3Supported && <Badge tone="muted">S3</Badge>}
                          {selectedVolDcObj?.hasCpu === false && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                              <AlertTriangle size={10} /> {t.runpodNoCpuTag}
                            </span>
                          )}
                        </div>
                      )}
                      {selectedVolDcObj?.hasCpu === false && (() => {
                        const cheapestGpu = cheapestAvailableGpu(selectedVolDcObj);
                        const volEstGb = estimateProfilesGb(volProfiles, manifests);
                        const volEstMin = estimatePopulateMinutes(volEstGb);
                        return (
                          <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-[10px] text-amber-200">
                            <AlertTriangle size={13} className="mt-0.5 shrink-0 text-amber-300" />
                            <div className="space-y-0.5">
                              <div>{t.runpodDcNoCpuWarning.replace("{0}", volDc)}</div>
                              {cheapestGpu && cheapestGpu.pricePerHr != null && (
                                <div className="font-mono text-[9.5px] text-amber-100">
                                  {t.runpodDcNoCpuCheapestGpu
                                    .replace("{0}", cheapestGpu.displayName)
                                    .replace("{1}", cheapestGpu.pricePerHr.toFixed(2))
                                    .replace("{2}", formatEstPopulateCost(cheapestGpu.pricePerHr, volEstMin))
                                    .replace("{3}", String(volEstMin))}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    </div>

                    <div
                      className={`flex min-w-0 flex-col rounded-lg border border-border bg-bg-elev/70 p-2 max-h-56 ${
                        opsDrawerVisible ? "2xl:max-h-[430px]" : "xl:max-h-[430px]"
                      }`}
                    >
                    {(() => {
                      const gpuList = selectedVolDcObj?.gpuAvailability ?? [];
                      const cpuList = selectedVolDcObj?.cpuAvailability ?? [];
                      const gpuAvailCount = gpuList.filter((g) => g.available).length;
                      const cpuAvailCount = cpuList.filter((c) => c.available).length;
                      return (
                        <>
                          <div className="mb-1.5 flex items-center justify-between gap-1.5">
                            <span
                              className="truncate text-[10px] font-semibold text-text"
                              title={
                                volAvailTab === "gpu"
                                  ? t.runpodDatacenterGpuAvail.replace("{0}", volDc)
                                  : t.runpodDatacenterCpuAvail.replace("{0}", volDc)
                              }
                            >
                              {volDc}
                            </span>
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setVolAvailTab("gpu")}
                                className={`rounded px-1.5 py-0.5 text-[9.5px] font-semibold transition-colors ${
                                  volAvailTab === "gpu"
                                    ? "bg-accent text-white"
                                    : "bg-panel text-muted hover:text-text"
                                }`}
                              >
                                GPUs ({gpuAvailCount})
                              </button>
                              <button
                                type="button"
                                onClick={() => setVolAvailTab("cpu")}
                                className={`rounded px-1.5 py-0.5 text-[9.5px] font-semibold transition-colors ${
                                  volAvailTab === "cpu"
                                    ? "bg-accent text-white"
                                    : cpuAvailCount === 0
                                      ? "bg-amber-500/15 text-amber-300 hover:bg-amber-500/25"
                                      : "bg-panel text-muted hover:text-text"
                                }`}
                              >
                                CPUs ({cpuAvailCount})
                              </button>
                            </div>
                          </div>
                          <div className="flex-1 space-y-1 overflow-y-auto pr-1 text-[10px]">
                            {volAvailTab === "gpu" ? (
                              gpuList.length > 0 ? (
                                gpuList.slice(0, 25).map((g) => (
                                  <div key={g.id} className="flex items-center justify-between gap-1.5">
                                    <span className="min-w-0 flex-1 truncate text-muted" title={g.displayName}>{g.displayName}</span>
                                    <span className="w-8 shrink-0 text-right font-mono text-[9px] text-accent/90">
                                      {g.memoryInGb ? `${g.memoryInGb}G` : "—"}
                                    </span>
                                    <span className="w-11 shrink-0 text-right font-mono text-[9px] text-faint">
                                      {g.pricePerHr != null ? `$${g.pricePerHr.toFixed(2)}/h` : "—"}
                                    </span>
                                    <CapacityBars status={g.stockStatus} outLabel="N/A" />
                                  </div>
                                ))
                              ) : (
                                <div className="text-faint">—</div>
                              )
                            ) : cpuList.length > 0 ? (
                              cpuList.map((c) => (
                                <div key={c.id} className="flex items-center justify-between gap-1.5">
                                  <span className="min-w-0 flex-1 truncate text-muted">{c.displayName}</span>
                                  <span className="shrink-0 font-mono text-[9px] text-faint">
                                    {c.pricePerHr != null ? `$${c.pricePerHr.toFixed(2)}/h` : "—"}
                                  </span>
                                  <CapacityBars status={c.stockStatus} outLabel="N/A" />
                                </div>
                              ))
                            ) : (
                              <div className="text-faint">—</div>
                            )}
                          </div>
                        </>
                      );
                    })()}
                  </div>
                </div>
                <Button
                  type="button"
                  variant="primary"
                  className="w-full justify-center"
                  onClick={() => void handleCreateVolume()}
                >
                  + {t.runpodNewVolumeBtn}
                </Button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="text-[11px] text-muted">{t.runpodGlobalVolumeHint}</div>
                  <div className="space-y-1">
                    <div className="text-[10px] font-medium text-muted">Nome</div>
                    <TextInput
                      value={volName}
                      onChange={(e) => {
                        setVolName(e.target.value);
                        if (volNameErr && e.target.value.trim()) setVolNameErr(false);
                      }}
                      placeholder={t.runpodGlobalVolumeNamePlaceholder}
                      className={`w-full ${volNameErr ? "border-danger ring-1 ring-danger/50" : ""}`}
                    />
                  </div>
                  {(() => {
                    const availManifests =
                      manifests.length > 0
                        ? manifests
                        : [
                            { name: "core", estimate: "16.79 GiB (18.03 GB)" },
                            { name: "mmh3", estimate: "84.73 GiB (90.97 GB)" },
                          ];
                    const estGb = availManifests
                      .filter((m) => volProfiles.includes(m.name))
                      .reduce((acc, m) => acc + parseEstimateGb(m.estimate), 0);
                    return (
                      <div className="space-y-1.5 rounded-lg border border-border/70 bg-bg-elev/50 p-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
                          <span className="flex items-center gap-1 font-medium text-muted">
                            <Layers size={11} className="text-accent" />
                            Popular modelos (MODEL_PROFILES)
                          </span>
                          <span className="text-muted">
                            ~{estGb.toFixed(1)} GB · ~${(Math.max(0, estGb - GLOBAL_VOLUME_FREE_GB) * GLOBAL_VOLUME_RATE_PER_GB_MONTH).toFixed(2)}/mês
                          </span>
                        </div>
                        <div className="text-[9.5px] text-faint">
                          100 GB grátis, $0.09/GB excedente
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {availManifests.map((prof) => {
                            const activeProf = volProfiles.includes(prof.name);
                            return (
                              <button
                                key={prof.name}
                                type="button"
                                onClick={() =>
                                  setVolProfiles((prev) =>
                                    prev.includes(prof.name)
                                      ? prev.filter((p) => p !== prof.name)
                                      : [...prev, prof.name],
                                  )
                                }
                                className={`rounded-md border px-2 py-0.5 text-[10px] transition-colors ${
                                  activeProf
                                    ? "border-accent bg-accent/15 text-text"
                                    : "border-border bg-panel text-muted hover:text-text"
                                }`}
                              >
                                <span className="font-mono font-semibold">{prof.name}</span>
                                {prof.estimate && (
                                  <span className="ml-1 text-[9px] text-faint">
                                    {prof.estimate.split("(")[0].trim()}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                        <label className="flex items-center gap-2 pt-0.5 text-[10px] text-text">
                          <input
                            type="checkbox"
                            checked={volAutoPopulate}
                            onChange={(e) => setVolAutoPopulate(e.target.checked)}
                          />
                          <span>Popular automaticamente após criar o volume</span>
                        </label>
                      </div>
                    );
                  })()}
                  <Button
                    type="button"
                    variant="primary"
                    className="w-full justify-center"
                    onClick={() => void handleCreateVolume()}
                  >
                    + {t.runpodVolumeTypeGlobal}
                  </Button>
                </div>
              )}
            </div>

            {/* Right Column: Active Volumes */}
            <div className="min-w-0 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-semibold text-text">Volumes Ativos</span>
                  <Badge tone="muted">{totalVolumesCount}</Badge>
                </div>
                <div className="inline-flex rounded-lg border border-border bg-bg-elev p-0.5 text-[10.5px]">
                  <button
                    type="button"
                    onClick={() => setVolListFilter("all")}
                    className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                      volListFilter === "all" ? "bg-accent text-white" : "text-muted hover:text-text"
                    }`}
                  >
                    Todos ({totalVolumesCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setVolListFilter("global")}
                    className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                      volListFilter === "global" ? "bg-accent text-white" : "text-muted hover:text-text"
                    }`}
                  >
                    Globais ({globalVolumes.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setVolListFilter("regional")}
                    className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                      volListFilter === "regional" ? "bg-accent text-white" : "text-muted hover:text-text"
                    }`}
                  >
                    Regionais ({volumes.length})
                  </button>
                </div>
              </div>

              {volListFilter === "all" && totalVolumesCount === 0 && (
                <div className="rounded-xl border border-border bg-panel/50 p-4 text-[11px] text-muted">
                  Nenhum volume criado ainda. Use o formulário ao lado para criar um Volume Regional ou Global.
                </div>
              )}

            {/* Regional Network Volumes List */}
            {showRegionalSection && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[12px] font-semibold text-text">
                <HardDrive size={13} className="text-accent" />
                <span>{t.runpodVolumeTypeRegional}</span>
              </div>
              {volumes.length === 0 ? (
                <div className="rounded-xl border border-border bg-panel/50 p-3 text-[11px] text-muted">
                  Nenhum Network Volume regional criado.
                </div>
              ) : (
              <div className="space-y-3">
                {volumes.map((v) => {
                  const dcCode = (v.dataCenterId || v.datacenter || "—").toUpperCase();
                  const dcInfo = datacenters.find((d) => d.id === dcCode) ?? null;
                  const { rate, tier: fallbackTier } = volumePricePerGbMonth(dcInfo);
                  const tierLabel = (v.storageTier || fallbackTier || "STANDARD").toUpperCase().includes("HIGH")
                    ? "High-Perf"
                    : "Standard";
                  const attached = endpoints
                    .filter((ep) => ep.networkVolumeId === v.id)
                    .map((ep) => ep.name || ep.id);
                  const isEditing = editingVolId === v.id;
                  const isPopulating = populatingVolId === v.id;
                  const usedGb =
                    typeof v.measuredBytes === "number" && v.measuredBytes > 0
                      ? v.measuredBytes / 1e9
                      : v.profiles && v.profiles.length > 0
                        ? estimateProfilesGb(v.profiles, manifests)
                        : null;
                  const usedPct =
                    usedGb != null && v.size && v.size > 0
                      ? Math.min(100, Math.round((usedGb / v.size) * 100))
                      : null;
                  return (
                    <div key={v.id} className="space-y-2.5 rounded-xl border border-border bg-panel p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2 text-[12px] font-semibold text-text">
                          <HardDrive size={13} className="shrink-0 text-accent" />
                          <span className="truncate">{v.name || v.id}</span>
                          <Badge tone={tierLabel === "High-Perf" ? "accent" : "muted"}>
                            {tierLabel === "High-Perf" ? "⚡ High-Perf" : "Standard"}
                          </Badge>
                          {v.s3Supported && <Badge tone="muted">S3</Badge>}
                          {attached.length > 0 && (
                            <span title={attached.join(", ")}>
                              <Badge tone="muted">
                                {t.runpodVolumeInUseBadge.replace("{0}", String(attached.length))}
                              </Badge>
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() => {
                              setCreateVolumeId(v.id);
                              setTab("compute");
                            }}
                            title="Criar Pod ou Serverless com este volume"
                          >
                            <Plus size={11} /> Criar Pod
                          </Button>
                          <Button
                            type="button"
                            variant={isPopulating ? "primary" : "ghost"}
                            onClick={() => {
                              if (isPopulating) {
                                setPopulatingVolId(null);
                              } else {
                                openPopulateForVolume(v);
                              }
                            }}
                          >
                            <Download size={11} /> {t.runpodPopulateVolumeBtn}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() => {
                              setEditingVolId(isEditing ? null : v.id);
                              setEditVolName(v.name || "");
                              setEditVolSize(String(v.size ?? 100));
                            }}
                          >
                            <Pencil size={11} /> {t.runpodVolumeExtendBtn}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            className="text-danger hover:bg-danger/10"
                            onClick={() => void handleDeleteVolume(v, attached)}
                          >
                            <Trash2 size={11} /> {t.runpodVolumeDeleteBtn}
                          </Button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <div className="rounded-lg border border-border/70 bg-bg-elev/60 px-2.5 py-2">
                          <div className="text-[9.5px] text-faint">Capacidade</div>
                          <div className="font-mono text-[12px] font-semibold text-text">
                            {v.size != null ? `${v.size} GB` : "—"}
                          </div>
                          <div className="text-[9.5px] text-muted">
                            {usedGb != null
                              ? `${v.measuredBytes ? "Medido" : "Est."}: ${usedGb.toFixed(1)} GB (${usedPct ?? 0}%)`
                              : "Sem medição"}
                          </div>
                        </div>
                        <div className="rounded-lg border border-border/70 bg-bg-elev/60 px-2.5 py-2">
                          <div className="text-[9.5px] text-faint">Região / Objetos</div>
                          <div className="font-mono text-[12px] font-semibold text-text">{dcCode}</div>
                          <div className="text-[9.5px] text-muted">
                            {v.objectCount != null ? `${v.objectCount} objetos` : tierLabel}
                          </div>
                        </div>
                        <div className="rounded-lg border border-border/70 bg-bg-elev/60 px-2.5 py-2">
                          <div className="text-[9.5px] text-faint">Custo mensal</div>
                          <div className="font-mono text-[12px] font-semibold text-text">
                            {v.size != null ? `$${(v.size * rate).toFixed(2)}/mês` : "—"}
                          </div>
                          <div className="text-[9.5px] text-muted">
                            {v.billedMonthUsd != null
                              ? `Faturado mês: $${v.billedMonthUsd.toFixed(2)}`
                              : `$${rate.toFixed(2)}/GB·mês`}
                          </div>
                        </div>
                        <div className="rounded-lg border border-border/70 bg-bg-elev/60 px-2.5 py-2">
                          <div className="text-[9.5px] text-faint">Criado / Centro</div>
                          <div className="text-[11px] font-semibold text-text">
                            {v.createdAt ? formatBillingDate(v.createdAt) : "—"}
                          </div>
                          <div className="truncate text-[9.5px] text-muted">
                            {v.costCenter || (v.s3Supported ? "S3 compatível" : "POSIX")}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="text-faint">Modelos:</span>
                          {v.profiles && v.profiles.length > 0 ? (
                            v.profiles.map((p) => (
                              <Badge key={p} tone="accent">{p}</Badge>
                            ))
                          ) : (
                            <Badge tone="muted">Nenhum perfil registrado</Badge>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(v.id);
                            setMsg(`ID "${v.id}" copiado.`);
                          }}
                          className="inline-flex items-center gap-1 font-mono text-[10px] text-faint hover:text-text"
                          title="Copiar Volume ID"
                        >
                          <span>{v.id}</span>
                          <Copy size={10} />
                        </button>
                      </div>

                      {isPopulating && (() => {
                        const availManifests =
                          manifests.length > 0
                            ? manifests
                            : [
                                { name: "core", estimate: "16.79 GiB (18.03 GB)" },
                                { name: "mmh3", estimate: "84.73 GiB (90.97 GB)" },
                              ];
                        const estGb = availManifests
                          .filter((m) => popProfiles.includes(m.name))
                          .reduce((acc, m) => acc + parseEstimateGb(m.estimate), 0);
                        const recGb = recommendedVolumeGb(estGb);
                        const curGb = v.size ?? 0;
                        const exceeds = curGb > 0 && estGb > curGb;
                        const tight = curGb > 0 && !exceeds && curGb < recGb;
                        const dcHasCpu = dcInfo ? dcInfo.hasCpu !== false : true;
                        const dcCpuList =
                          dcInfo?.cpuAvailability && dcInfo.cpuAvailability.length > 0
                            ? dcInfo.cpuAvailability
                            : cpuFlavors;
                        const dcGpuList = [...(dcInfo?.gpuAvailability ?? [])].sort((a, b) => {
                          if (a.available !== b.available) return a.available ? -1 : 1;
                          return (a.pricePerHr ?? 9999) - (b.pricePerHr ?? 9999);
                        });
                        const selectedGpuObj =
                          dcGpuList.find((g) => g.id === popGpuId) ||
                          cheapestAvailableGpu(dcInfo) ||
                          dcGpuList[0] ||
                          null;
                        return (
                          <div className="space-y-2.5 rounded-lg border border-accent/40 bg-bg-elev p-3 text-[11px]">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-text">
                                {popComputeMode === "gpu"
                                  ? "Popular / Manter Storage (Pod GPU fallback auto-terminável)"
                                  : "Popular / Manter Storage (Pod CPU auto-terminável)"}
                              </span>
                              <span className={`font-mono text-[10px] ${exceeds ? "text-danger" : tight ? "text-amber-300" : "text-muted"}`}>
                                ~{estGb.toFixed(1)} GB / {curGb || "?"} GB (rec. {recGb} GB)
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="inline-flex rounded-lg border border-border bg-panel p-0.5 text-[10px]">
                                <button
                                  type="button"
                                  disabled={!dcHasCpu}
                                  onClick={() => setPopComputeMode("cpu")}
                                  className={`rounded-md px-2.5 py-0.5 font-semibold transition-colors ${
                                    popComputeMode === "cpu"
                                      ? "bg-accent text-white"
                                      : !dcHasCpu
                                        ? "cursor-not-allowed text-faint line-through"
                                        : "text-muted hover:text-text"
                                  }`}
                                >
                                  CPU {!dcHasCpu ? `(${t.runpodNoCpuTag})` : ""}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPopComputeMode("gpu");
                                    if (!popGpuId && selectedGpuObj) setPopGpuId(selectedGpuObj.id);
                                  }}
                                  className={`rounded-md px-2.5 py-0.5 font-semibold transition-colors ${
                                    popComputeMode === "gpu"
                                      ? "bg-amber-500/80 text-white"
                                      : "text-muted hover:text-text"
                                  }`}
                                >
                                  GPU (Fallback)
                                </button>
                              </div>
                              {popComputeMode === "gpu" && (
                                <select
                                  value={popGpuId || selectedGpuObj?.id || ""}
                                  onChange={(e) => setPopGpuId(e.target.value)}
                                  className="min-w-[220px] flex-1 rounded-lg border border-amber-500/40 bg-panel px-2 py-1 text-[10px] text-text outline-none"
                                >
                                  {dcGpuList.length > 0 ? (
                                    dcGpuList.map((g) => (
                                      <option key={g.id} value={g.id} disabled={!g.available}>
                                        {g.displayName}
                                        {g.pricePerHr != null ? ` · $${g.pricePerHr.toFixed(2)}/h` : ""}
                                        {!g.available ? " · N/A" : ` · ${g.stockStatus}`}
                                      </option>
                                    ))
                                  ) : (
                                    <option value="">{t.runpodPopulateNoGpuAvail}</option>
                                  )}
                                </select>
                              )}
                            </div>

                            {popComputeMode === "gpu" && selectedGpuObj && (() => {
                              const popEstMin = estimatePopulateMinutes(estGb);
                              return (
                                <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[10px] text-amber-200">
                                  <AlertTriangle size={12} className="mt-0.5 shrink-0 text-amber-300" />
                                  <span>
                                    {!dcHasCpu
                                      ? t.runpodPopulateGpuFallbackWarn
                                          .replace("{0}", dcCode)
                                          .replace("{1}", (selectedGpuObj.pricePerHr ?? 0).toFixed(2))
                                          .replace("{2}", formatEstPopulateCost(selectedGpuObj.pricePerHr, popEstMin))
                                          .replace("{3}", String(popEstMin))
                                      : t.runpodPopulateGpuCostWarn
                                          .replace("{0}", (selectedGpuObj.pricePerHr ?? 0).toFixed(2))
                                          .replace("{1}", formatEstPopulateCost(selectedGpuObj.pricePerHr, popEstMin))
                                          .replace("{2}", String(popEstMin))}
                                  </span>
                                </div>
                              );
                            })()}

                            <div className="flex flex-wrap gap-1.5">
                              {availManifests.map((prof) => {
                                const activeProf = popProfiles.includes(prof.name);
                                return (
                                  <button
                                    key={prof.name}
                                    type="button"
                                    onClick={() =>
                                      setPopProfiles((prev) =>
                                        prev.includes(prof.name)
                                          ? prev.filter((p) => p !== prof.name)
                                          : [...prev, prof.name],
                                      )
                                    }
                                    className={`rounded-md border px-2 py-0.5 text-[10px] transition-colors ${
                                      activeProf
                                        ? "border-accent bg-accent/15 text-text"
                                        : "border-border bg-panel text-muted hover:text-text"
                                    }`}
                                  >
                                    <span className="font-mono font-semibold">{prof.name}</span>
                                    {prof.estimate && (
                                      <span className="ml-1 text-[9px] text-faint">
                                        {prof.estimate.split("(")[0].trim()}
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>

                            {(exceeds || tight) && (
                              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[10px] text-amber-200">
                                <span className="flex items-center gap-1.5">
                                  <AlertTriangle size={12} className="shrink-0" />
                                  {exceeds
                                    ? `O volume (${curGb} GB) é menor que os perfis (~${estGb.toFixed(1)} GB).`
                                    : `Espaço justo (${curGb} GB vs recomendado ${recGb} GB com margem).`}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleQuickExpandVolume(v, recGb)}
                                  className="rounded bg-amber-500/20 px-2 py-0.5 font-semibold text-amber-100 hover:bg-amber-500/30"
                                >
                                  Expandir para {recGb} GB
                                </button>
                              </div>
                            )}

                            <div className="space-y-1.5 border-t border-border/60 pt-2">
                              <label className="flex items-center gap-2 text-muted">
                                <input
                                  type="checkbox"
                                  checked={popAutoTerminate}
                                  onChange={(e) => setPopAutoTerminate(e.target.checked)}
                                />
                                <span>{t.runpodAutoTerminateLabel}</span>
                              </label>
                              <div className="flex flex-wrap items-center gap-3 text-[10px] text-muted">
                                <label className="flex items-center gap-1">
                                  <input type="checkbox" checked={popMissingOnly} onChange={(e) => setPopMissingOnly(e.target.checked)} />
                                  <span className="font-mono">--missing-only</span>
                                </label>
                                <label className="flex items-center gap-1">
                                  <input type="checkbox" checked={popDryRun} onChange={(e) => setPopDryRun(e.target.checked)} />
                                  <span className="font-mono">--dry-run</span>
                                </label>
                                <label className="flex items-center gap-1">
                                  <input type="checkbox" checked={popPruneModels} onChange={(e) => setPopPruneModels(e.target.checked)} />
                                  <span className="font-mono">--prune-models</span>
                                </label>
                                <label className="flex items-center gap-1">
                                  <input type="checkbox" checked={popCleanCache} onChange={(e) => setPopCleanCache(e.target.checked)} />
                                  <span className="font-mono">--clean-cache</span>
                                </label>
                              </div>
                            </div>

                            <div className="border-t border-border/60 pt-1.5">
                              <button
                                type="button"
                                onClick={() => setPopShowAdvanced((s) => !s)}
                                className="text-[10px] text-accent hover:underline"
                              >
                                {popShowAdvanced ? "Ocultar avançado (CPU / Imagem)" : "Avançado (CPU / Imagem leve padrão)"}
                              </button>
                              {popShowAdvanced && (
                                <div className="mt-2 grid gap-2 md:grid-cols-2">
                                  {popComputeMode === "cpu" && (
                                    <select
                                      value={popCpuId}
                                      onChange={(e) => setPopCpuId(e.target.value)}
                                      className="w-full rounded-lg border border-border bg-panel px-2 py-1 text-[10px] text-text outline-none"
                                    >
                                      {(dcCpuList.length > 0
                                        ? dcCpuList
                                        : [{ id: "cpu3c", displayName: "CPU3 · Compute-Optimized ($0.030/vCPU·h)", available: true, stockStatus: "High" }]
                                      ).map((c) => (
                                        <option key={c.id} value={c.id} disabled={c.available === false}>
                                          {c.displayName}
                                          {c.available === false ? " · N/A" : ""}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                  <select
                                    value={popImage}
                                    onChange={(e) => setPopImage(e.target.value)}
                                    className="w-full rounded-lg border border-border bg-panel px-2 py-1 font-mono text-[10px] text-text outline-none"
                                  >
                                    {(cpuTemplates.length > 0
                                      ? cpuTemplates
                                      : [{ id: "u24", name: "Ubuntu 24.04", image: "runpod/base:3.1.1-ubuntu2404" }]
                                    ).map((tpl) => (
                                      <option key={tpl.id} value={tpl.image}>
                                        {tpl.name} · {tpl.image}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              )}
                            </div>

                            <div className="flex justify-end gap-1.5">
                              <Button type="button" variant="ghost" onClick={() => setPopulatingVolId(null)}>
                                {t.cancel}
                              </Button>
                              <Button
                                type="button"
                                variant="primary"
                                disabled={popStarting}
                                onClick={() => void handleStartVolumePopulate(v)}
                              >
                                {popStarting ? t.runpodCreatingAction : t.runpodStartPopulateAction}
                              </Button>
                            </div>
                          </div>
                        );
                      })()}

                      {isEditing && (
                        <div className="space-y-2 rounded-lg border border-border bg-bg-elev p-2.5 text-[11px]">
                          <div className="text-[10px] text-amber-300">{t.runpodVolumeExtendIrreversible}</div>
                          <div className="flex flex-wrap items-center gap-2">
                            <TextInput
                              value={editVolName}
                              onChange={(e) => setEditVolName(e.target.value)}
                              placeholder={t.runpodVolumeNamePlaceholder}
                              className="w-40"
                            />
                            <TextInput
                              type="number"
                              min={v.size ?? 10}
                              max={4096}
                              value={editVolSize}
                              onChange={(e) => setEditVolSize(e.target.value)}
                              className="w-24"
                            />
                            <span className="text-[10px] text-muted">GB</span>
                            <span className="font-mono text-[10px] text-accent">
                              ~${((parseInt(editVolSize, 10) || 0) * rate).toFixed(2)}/mo
                            </span>
                          </div>
                          <div className="flex justify-end gap-1.5">
                            <Button type="button" variant="ghost" onClick={() => setEditingVolId(null)}>
                              {t.cancel}
                            </Button>
                            <Button type="button" variant="primary" onClick={() => void handleSaveVolumeEdit(v)}>
                              {t.runpodVolumeSaveBtn}
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              )}
            </div>
            )}

            {/* Global Volumes List */}
            {showGlobalSection && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[12px] font-semibold text-text">
                <Globe size={13} className="text-accent" />
                <span>{t.runpodGlobalVolumesTitle}</span>
              </div>
              {globalVolumes.length === 0 ? (
                <div className="rounded-xl border border-border bg-panel/50 p-3 text-[11px] text-muted">
                  {t.runpodGlobalVolumeEmpty}
                </div>
              ) : (
                <div className="space-y-3">
                  {(() => {
                    const gvBilling = computeGlobalVolumesBilling(globalVolumes, manifests);
                    return globalVolumes.map((gv) => {
                      const isEditing = editingGlobalId === gv.id;
                      const isPopulating = populatingVolId === gv.id;
                      const attached = endpoints
                        .filter((ep) => ep.globalVolumeId === gv.id)
                        .map((ep) => ep.name || ep.id);
                      const info = gvBilling.byId[gv.id];
                      const storedLabel =
                        info && info.gb > 0
                          ? `${info.gb.toFixed(1)} GB`
                          : "—";
                      const storedSub =
                        info?.source === "api"
                          ? "API RunPod"
                          : info?.source === "measured"
                            ? `Medido${gv.measuredAt ? ` · ${formatBillingDate(gv.measuredAt)}` : ""}`
                            : info?.source === "estimated"
                              ? "Est. pelos perfis"
                              : "Repopule para medir";
                      const realCostLabel =
                        info && info.gb > 0
                          ? `$${info.effectiveMonthlyUsd.toFixed(2)}/mês`
                          : "—";
                      const realCostSub =
                        info && info.gb > 0
                          ? info.billableGb > 0
                            ? `${info.billableGb.toFixed(1)} GB fat. · bruto $${info.grossMonthlyUsd.toFixed(2)}`
                            : "Free tier (≤ 100 GB)"
                          : "100 GB grátis · $0.09/GB";
                      return (
                        <div key={gv.id} className="space-y-2.5 rounded-xl border border-border bg-panel p-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2 text-[12px] font-semibold text-text">
                              <Globe size={13} className="shrink-0 text-accent" />
                              <span className="truncate">{gv.name || gv.id}</span>
                              <Badge tone="muted">Global</Badge>
                              {attached.length > 0 && (
                                <span title={attached.join(", ")}>
                                  <Badge tone="muted">
                                    {t.runpodVolumeInUseBadge.replace("{0}", String(attached.length))}
                                  </Badge>
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                onClick={() => {
                                  setCreateVolumeId(`global:${gv.id}`);
                                  setTab("compute");
                                }}
                                title="Criar Pod com este Global Volume"
                              >
                                <Plus size={11} /> Criar Pod
                              </Button>
                              <Button
                                type="button"
                                variant={isPopulating ? "primary" : "ghost"}
                                onClick={() => {
                                  if (isPopulating) {
                                    setPopulatingVolId(null);
                                  } else {
                                    openPopulateForVolume(
                                      { id: gv.id, volumeType: "global" },
                                      gv.profiles && gv.profiles.length > 0 ? gv.profiles : undefined,
                                    );
                                  }
                                }}
                              >
                                <Download size={11} /> {t.runpodPopulateVolumeBtn}
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                onClick={() => {
                                  setEditingGlobalId(isEditing ? null : gv.id);
                                  setEditGlobalName(gv.name || "");
                                }}
                              >
                                <Pencil size={11} /> {t.runpodVolumeRenameBtn}
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                className="text-danger hover:bg-danger/10"
                                onClick={() => void handleDeleteGlobalVolume(gv, attached)}
                              >
                                <Trash2 size={11} /> {t.runpodVolumeDeleteBtn}
                              </Button>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            <div className="rounded-lg border border-border/70 bg-bg-elev/60 px-2.5 py-2">
                              <div className="text-[9.5px] text-faint">Dados armazenados</div>
                              <div className="font-mono text-[12px] font-semibold text-text">{storedLabel}</div>
                              <div className="text-[9.5px] text-muted">{storedSub}</div>
                            </div>
                            <div className="rounded-lg border border-border/70 bg-bg-elev/60 px-2.5 py-2">
                              <div className="text-[9.5px] text-faint">Objetos</div>
                              <div className="font-mono text-[12px] font-semibold text-text">
                                {gv.objectCount != null ? gv.objectCount.toLocaleString() : "—"}
                              </div>
                              <div className="text-[9.5px] text-muted">
                                {gv.objectCount != null ? "Arquivos no volume" : "Medido ao popular"}
                              </div>
                            </div>
                            <div className="rounded-lg border border-border/70 bg-bg-elev/60 px-2.5 py-2">
                              <div className="text-[9.5px] text-faint">Criado em</div>
                              <div className="text-[11px] font-semibold text-text">
                                {gv.createdAt ? formatBillingDate(gv.createdAt) : "—"}
                              </div>
                              <div className="text-[9.5px] text-muted">Multi-região</div>
                            </div>
                            <div className="rounded-lg border border-border/70 bg-bg-elev/60 px-2.5 py-2">
                              <div className="text-[9.5px] text-faint">Custo mensal real</div>
                              <div className="font-mono text-[12px] font-semibold text-text">{realCostLabel}</div>
                              <div className="text-[9.5px] text-muted">{realCostSub}</div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                            <div className="flex flex-wrap items-center gap-1">
                              <span className="text-faint">Modelos:</span>
                              {gv.profiles && gv.profiles.length > 0 ? (
                                gv.profiles.map((p) => (
                                  <Badge key={p} tone="accent">{p}</Badge>
                                ))
                              ) : (
                                <Badge tone="muted">Nenhum perfil registrado</Badge>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard?.writeText(gv.id);
                                setMsg(`ID "${gv.id}" copiado.`);
                              }}
                              className="inline-flex items-center gap-1 font-mono text-[10px] text-faint hover:text-text"
                              title="Copiar Volume ID"
                            >
                              <span>{gv.id}</span>
                              <Copy size={10} />
                            </button>
                          </div>

                        {isPopulating && (() => {
                          const availManifests =
                            manifests.length > 0
                              ? manifests
                              : [
                                  { name: "core", estimate: "16.79 GiB (18.03 GB)" },
                                  { name: "mmh3", estimate: "84.73 GiB (90.97 GB)" },
                                ];
                          const estGb = availManifests
                            .filter((m) => popProfiles.includes(m.name))
                            .reduce((acc, m) => acc + parseEstimateGb(m.estimate), 0);
                          const globalCpuList =
                            cpuFlavors.length > 0
                              ? cpuFlavors
                              : [{ id: "cpu3c", displayName: "CPU3 · Compute-Optimized ($0.030/vCPU·h)", available: true, stockStatus: "High" }];
                          const globalGpuList = [...datacenters.flatMap((d) => d.gpuAvailability || [])]
                            .filter((g, idx, arr) => arr.findIndex((x) => x.id === g.id) === idx)
                            .sort((a, b) => {
                              if (a.available !== b.available) return a.available ? -1 : 1;
                              return (a.pricePerHr ?? 9999) - (b.pricePerHr ?? 9999);
                            });
                          const selectedGpuObj =
                            globalGpuList.find((g) => g.id === popGpuId) ||
                            cheapestGlobalGpu(datacenters) ||
                            globalGpuList[0] ||
                            null;
                          return (
                            <div className="space-y-2.5 rounded-lg border border-accent/40 bg-bg-elev p-3 text-[11px]">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold text-text">
                                  {popComputeMode === "gpu"
                                    ? "Popular / Manter Global Storage (Pod GPU fallback auto-terminável)"
                                    : "Popular / Manter Global Storage (Pod CPU auto-terminável)"}
                                </span>
                                <span className="font-mono text-[10px] text-muted">
                                  ~{estGb.toFixed(1)} GB · ~${(Math.max(0, estGb - GLOBAL_VOLUME_FREE_GB) * GLOBAL_VOLUME_RATE_PER_GB_MONTH).toFixed(2)}/mês (100 GB grátis)
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="inline-flex rounded-lg border border-border bg-panel p-0.5 text-[10px]">
                                  <button
                                    type="button"
                                    onClick={() => setPopComputeMode("cpu")}
                                    className={`rounded-md px-2.5 py-0.5 font-semibold transition-colors ${
                                      popComputeMode === "cpu"
                                        ? "bg-accent text-white"
                                        : "text-muted hover:text-text"
                                    }`}
                                  >
                                    CPU
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPopComputeMode("gpu");
                                      if (!popGpuId && selectedGpuObj) setPopGpuId(selectedGpuObj.id);
                                    }}
                                    className={`rounded-md px-2.5 py-0.5 font-semibold transition-colors ${
                                      popComputeMode === "gpu"
                                        ? "bg-amber-500/80 text-white"
                                        : "text-muted hover:text-text"
                                    }`}
                                  >
                                    GPU (Fallback)
                                  </button>
                                </div>
                                {popComputeMode === "gpu" && (
                                  <select
                                    value={popGpuId || selectedGpuObj?.id || ""}
                                    onChange={(e) => setPopGpuId(e.target.value)}
                                    className="min-w-[220px] flex-1 rounded-lg border border-amber-500/40 bg-panel px-2 py-1 text-[10px] text-text outline-none"
                                  >
                                    {globalGpuList.length > 0 ? (
                                      globalGpuList.map((g) => (
                                        <option key={g.id} value={g.id} disabled={!g.available}>
                                          {g.displayName}
                                          {g.pricePerHr != null ? ` · $${g.pricePerHr.toFixed(2)}/h` : ""}
                                          {!g.available ? " · N/A" : ` · ${g.stockStatus}`}
                                        </option>
                                      ))
                                    ) : (
                                      <option value="">{t.runpodPopulateNoGpuAvail}</option>
                                    )}
                                  </select>
                                )}
                              </div>

                              {popComputeMode === "gpu" && selectedGpuObj && (() => {
                                const popEstMin = estimatePopulateMinutes(estGb);
                                return (
                                  <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[10px] text-amber-200">
                                    <AlertTriangle size={12} className="mt-0.5 shrink-0 text-amber-300" />
                                    <span>
                                      {t.runpodPopulateGpuCostWarn
                                        .replace("{0}", (selectedGpuObj.pricePerHr ?? 0).toFixed(2))
                                        .replace("{1}", formatEstPopulateCost(selectedGpuObj.pricePerHr, popEstMin))
                                        .replace("{2}", String(popEstMin))}
                                    </span>
                                  </div>
                                );
                              })()}

                              <div className="flex flex-wrap gap-1.5">
                                {availManifests.map((prof) => {
                                  const activeProf = popProfiles.includes(prof.name);
                                  return (
                                    <button
                                      key={prof.name}
                                      type="button"
                                      onClick={() =>
                                        setPopProfiles((prev) =>
                                          prev.includes(prof.name)
                                            ? prev.filter((p) => p !== prof.name)
                                            : [...prev, prof.name],
                                        )
                                      }
                                      className={`rounded-md border px-2 py-0.5 text-[10px] transition-colors ${
                                        activeProf
                                          ? "border-accent bg-accent/15 text-text"
                                          : "border-border bg-panel text-muted hover:text-text"
                                      }`}
                                    >
                                      <span className="font-mono font-semibold">{prof.name}</span>
                                      {prof.estimate && (
                                        <span className="ml-1 text-[9px] text-faint">
                                          {prof.estimate.split("(")[0].trim()}
                                        </span>
                                      )}
                                    </button>
                                  );
                                })}
                              </div>

                              <div className="space-y-1.5 border-t border-border/60 pt-2">
                                <label className="flex items-center gap-2 text-muted">
                                  <input
                                    type="checkbox"
                                    checked={popAutoTerminate}
                                    onChange={(e) => setPopAutoTerminate(e.target.checked)}
                                  />
                                  <span>{t.runpodAutoTerminateLabel}</span>
                                </label>
                                <div className="flex flex-wrap items-center gap-3 text-[10px] text-muted">
                                  <label className="flex items-center gap-1">
                                    <input type="checkbox" checked={popMissingOnly} onChange={(e) => setPopMissingOnly(e.target.checked)} />
                                    <span className="font-mono">--missing-only</span>
                                  </label>
                                  <label className="flex items-center gap-1">
                                    <input type="checkbox" checked={popDryRun} onChange={(e) => setPopDryRun(e.target.checked)} />
                                    <span className="font-mono">--dry-run</span>
                                  </label>
                                  <label className="flex items-center gap-1">
                                    <input type="checkbox" checked={popPruneModels} onChange={(e) => setPopPruneModels(e.target.checked)} />
                                    <span className="font-mono">--prune-models</span>
                                  </label>
                                  <label className="flex items-center gap-1">
                                    <input type="checkbox" checked={popCleanCache} onChange={(e) => setPopCleanCache(e.target.checked)} />
                                    <span className="font-mono">--clean-cache</span>
                                  </label>
                                </div>
                              </div>

                              <div className="border-t border-border/60 pt-1.5">
                                <button
                                  type="button"
                                  onClick={() => setPopShowAdvanced((s) => !s)}
                                  className="text-[10px] text-accent hover:underline"
                                >
                                  {popShowAdvanced ? "Ocultar avançado (CPU / Imagem)" : "Avançado (CPU / Imagem leve padrão)"}
                                </button>
                                {popShowAdvanced && (
                                  <div className="mt-2 grid gap-2 md:grid-cols-2">
                                    {popComputeMode === "cpu" && (
                                      <select
                                        value={popCpuId}
                                        onChange={(e) => setPopCpuId(e.target.value)}
                                        className="w-full rounded-lg border border-border bg-panel px-2 py-1 text-[10px] text-text outline-none"
                                      >
                                        {globalCpuList.map((c) => (
                                          <option key={c.id} value={c.id} disabled={c.available === false}>
                                            {c.displayName}
                                            {c.available === false ? " · N/A" : ""}
                                          </option>
                                        ))}
                                      </select>
                                    )}
                                    <select
                                      value={popImage}
                                      onChange={(e) => setPopImage(e.target.value)}
                                      className="w-full rounded-lg border border-border bg-panel px-2 py-1 font-mono text-[10px] text-text outline-none"
                                    >
                                      {(cpuTemplates.length > 0
                                        ? cpuTemplates
                                        : [{ id: "u24", name: "Ubuntu 24.04", image: "runpod/base:3.1.1-ubuntu2404" }]
                                      ).map((tpl) => (
                                        <option key={tpl.id} value={tpl.image}>
                                          {tpl.name} · {tpl.image}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                )}
                              </div>

                              <div className="flex justify-end gap-1.5">
                                <Button type="button" variant="ghost" onClick={() => setPopulatingVolId(null)}>
                                  {t.cancel}
                                </Button>
                                <Button
                                  type="button"
                                  variant="primary"
                                  disabled={popStarting}
                                  onClick={() => void handleStartVolumePopulate({ id: gv.id, name: gv.name, volumeType: "global" })}
                                >
                                  {popStarting ? t.runpodCreatingAction : t.runpodStartPopulateAction}
                                </Button>
                              </div>
                            </div>
                          );
                        })()}

                        {isEditing && (
                          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-bg-elev p-2">
                            <TextInput
                              value={editGlobalName}
                              onChange={(e) => setEditGlobalName(e.target.value)}
                              className="flex-1"
                            />
                            <Button type="button" variant="ghost" onClick={() => setEditingGlobalId(null)}>
                              {t.cancel}
                            </Button>
                            <Button
                              type="button"
                              variant="primary"
                              onClick={() => void handleSaveGlobalVolumeEdit(gv)}
                            >
                              {t.runpodVolumeSaveBtn}
                            </Button>
                          </div>
                        )}
                      </div>
                    );
                  });
                  })()}
                </div>
              )}
            </div>
            )}
            </div>
          </div>
              );
            })()}
          </div>
        )}
        </div>

        {(() => {
          const totalOps = visiblePopTasks.length + preparingPods.length;
          if (!opsPanelOpen || totalOps === 0) return null;

          return (
            <aside className="flex w-80 shrink-0 flex-col border-l border-border bg-bg-elev/40 xl:w-96 max-lg:fixed max-lg:inset-y-0 max-lg:right-0 max-lg:z-40 max-lg:bg-panel max-lg:shadow-2xl">
              <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
                <div className="flex items-center gap-2 text-[11px] font-semibold text-text">
                  <Download size={13} className={hasActivePopulate || preparingPods.length > 0 ? "animate-pulse text-accent" : "text-accent"} />
                  <span>Operações ({totalOps})</span>
                </div>
                <button
                  type="button"
                  onClick={() => setOpsPanelOpen(false)}
                  className="rounded p-1 text-muted hover:bg-panel-hover hover:text-text"
                  title="Recolher painel de operações"
                >
                  <PanelRightClose size={13} />
                </button>
              </div>

              <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
                {visiblePopTasks.map((task) => {
                  const active = ["booting", "populating", "terminating"].includes(task.phase);
                  const isFailed = task.phase === "failed";
                  const isPartial = task.phase === "partial";
                  const total = task.prep?.total || 0;
                  const dl = task.prep?.downloaded || 0;
                  const skip = task.prep?.skipped || 0;
                  const failCnt = task.prep?.failed || 0;
                  const done = dl + skip;
                  const pct =
                    typeof task.prep?.overall_pct === "number"
                      ? task.prep.overall_pct
                      : total > 0
                        ? Math.min(100, Math.round((done / total) * 100))
                        : 0;
                  const failedModels = task.prep?.failed_models || [];
                  const logsOpen = Boolean(expandedTaskLogs[task.podId]);
                  const cardCls = isFailed
                    ? "border-danger/40 bg-danger/10"
                    : isPartial
                      ? "border-amber-500/40 bg-amber-500/10"
                      : "border-accent/30 bg-panel";
                  const netTargetVol = task.networkVolumeId
                    ? volumes.find((v) => v.id === task.networkVolumeId) ?? null
                    : null;
                  const globalTargetVol = task.globalVolumeId
                    ? globalVolumes.find((gv) => gv.id === task.globalVolumeId) ?? null
                    : null;
                  const targetVol = netTargetVol
                    ? { ...netTargetVol, volumeType: "network" as const }
                    : globalTargetVol
                      ? { id: globalTargetVol.id, name: globalTargetVol.name, volumeType: "global" as const }
                      : null;

                  return (
                    <div key={task.podId} className={`space-y-2 rounded-xl border p-3 text-[11px] ${cardCls}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            {isFailed || isPartial ? (
                              <AlertTriangle size={12} className={isFailed ? "shrink-0 text-danger" : "shrink-0 text-amber-300"} />
                            ) : (
                              <Download size={12} className={active ? "shrink-0 animate-pulse text-accent" : "shrink-0 text-accent"} />
                            )}
                            <span className="truncate font-semibold text-text">{task.podName}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                            <Badge tone={isFailed || isPartial ? "muted" : "accent"}>{task.phase}</Badge>
                            <span className="truncate font-mono text-muted">{task.profiles || "—"}</span>
                          </div>
                        </div>
                        {active ? (
                          task.autoTerminate ? (
                            <Button
                              type="button"
                              variant="ghost"
                              className="shrink-0 text-danger hover:bg-danger/10"
                              onClick={() =>
                                void client
                                  .cancelRunpodStoragePopulate(task.podId)
                                  .then(() => refreshAll())
                                  .catch((e) => setErr(e instanceof Error ? e.message : String(e)))
                              }
                            >
                              {t.runpodPopulateCancelBtn}
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              variant="ghost"
                              className="shrink-0"
                              onClick={() =>
                                setDismissedTaskIds((prev) =>
                                  prev.includes(task.podId) ? prev : [...prev, task.podId],
                                )
                              }
                            >
                              Ocultar
                            </Button>
                          )
                        ) : (
                          <Button
                            type="button"
                            variant="ghost"
                            className="shrink-0"
                            onClick={() => {
                              setDismissedTaskIds((prev) =>
                                prev.includes(task.podId) ? prev : [...prev, task.podId],
                              );
                              setPopulateTasks((prev) => prev.filter((pt) => pt.podId !== task.podId));
                              setEndpoints((prev) => prev.filter((ep) => ep.podId !== task.podId));
                              void client.dismissRunpodStoragePopulate(task.podId).catch(() => {});
                            }}
                          >
                            Fechar
                          </Button>
                        )}
                      </div>

                      {total > 0 && (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10px] text-muted">
                            <span>
                              <strong>{done}/{total}</strong> ({pct}%)
                              {skip > 0 ? ` · ${skip} exist.` : ""}
                              {failCnt > 0 ? ` · ${failCnt} falha(s)` : ""}
                            </span>
                            {active && task.prep?.speed && (
                              <span className="font-mono text-accent">
                                {task.prep.speed}/s{task.prep.eta ? ` · ${task.prep.eta}` : ""}
                              </span>
                            )}
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-border">
                            <div
                              className={`h-full transition-all ${
                                isFailed ? "bg-danger" : isPartial ? "bg-amber-400" : "bg-accent"
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      )}

                      {active && task.prep?.current_file && (
                        <div className="truncate font-mono text-[10px] text-text" title={task.prep.current_file}>
                          {task.prep.resuming ? "Retomando" : "Baixando"}: {task.prep.current_file}
                          {task.prep.file_pct != null ? ` (${task.prep.file_pct}%)` : ""}
                        </div>
                      )}

                      {task.error && (
                        <div className={`rounded-lg px-2 py-1.5 text-[10px] ${isFailed ? "bg-danger/15 text-danger" : "bg-amber-500/15 text-amber-200"}`}>
                          <div className="font-semibold">{task.error}</div>
                          {failedModels.length > 0 && (
                            <ul className="mt-1 list-disc space-y-0.5 pl-4 font-mono text-[9.5px]">
                              {failedModels.map((fm, idx) => (
                                <li key={idx}>{fm}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5">
                        {!active && (isFailed || isPartial) && targetVol && (
                          <Button
                            type="button"
                            variant="primary"
                            disabled={popStarting}
                            onClick={() =>
                              void handleStartVolumePopulate(
                                targetVol,
                                (task.profiles || "core")
                                  .split(",")
                                  .map((p) => p.trim())
                                  .filter(Boolean),
                              )
                            }
                          >
                            <RotateCw size={11} /> Retomar faltantes
                          </Button>
                        )}
                        {task.logs.length > 0 && (
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() =>
                              setExpandedTaskLogs((prev) => ({
                                ...prev,
                                [task.podId]: !prev[task.podId],
                              }))
                            }
                          >
                            {logsOpen ? "Ocultar logs" : `Ver logs (${task.logs.length})`}
                          </Button>
                        )}
                      </div>

                      {!logsOpen && task.logs.length > 0 && !task.prep?.current_file && (
                        <div className="truncate font-mono text-[10px] text-faint">
                          {task.logs[task.logs.length - 1]}
                        </div>
                      )}

                      {logsOpen && task.logs.length > 0 && (
                        <pre className="max-h-48 overflow-y-auto rounded-lg border border-border bg-bg p-2 font-mono text-[10px] leading-relaxed text-zinc-200">
                          {task.logs.join("\n")}
                        </pre>
                      )}
                    </div>
                  );
                })}

                {preparingPods.map((ep) => {
                  const h = podHealthMap[ep.id];
                  return (
                    <div key={ep.id} className="space-y-1.5 rounded-xl border border-amber-500/35 bg-amber-500/5 p-3 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-amber-400" />
                          <span className="truncate font-semibold text-text">{ep.name || ep.id}</span>
                        </div>
                        <Button type="button" variant="ghost" onClick={() => openLogsFor(ep.id)}>
                          <Terminal size={11} /> {t.runpodLogsOpenBtn}
                        </Button>
                      </div>
                      <div className="text-[10px] text-amber-200">
                        {h?.reachable ? "Container online, carregando ComfyUI..." : "Aguardando boot do container..."}
                      </div>
                    </div>
                  );
                })}
              </div>
            </aside>
          );
        })()}
      </div>
    </div>
  );
}
