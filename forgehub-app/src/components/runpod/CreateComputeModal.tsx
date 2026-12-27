import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowLeft, Cpu, HardDrive, Info, Plus, RefreshCw, Server, Sparkles } from "lucide-react";
import type {
  ForgeHubClient,
  RunpodCpuTemplate,
  RunpodDatacenterInfo,
  RunpodDockerTag,
  RunpodGlobalVolume,
  RunpodHardwareCatalog,
  RunpodServerlessPool,
  RunpodVolume,
} from "../../api";
import { useT } from "../../i18n";
import { Badge, Button, TextInput } from "../ui";

export type ComputeServiceType = "pod" | "serverless";
export type ComputePreset = "pod_gpu" | "pod_cpu" | "populate_storage" | "serverless";
type WorkerPriority = "availability" | "least_vram" | "most_vram" | "lowest_cost";
type GenFilter = "latest" | "previous" | "all";

export interface ManifestProfile {
  name: string;
  estimate: string;
}

export interface RunpodControlDefaults {
  containerDiskGb?: number;
  minCuda?: string;
  datacenter?: string;
  modelProfiles?: string[];
  svWorkersMax?: number;
  svIdleTimeout?: number;
  svExecTimeout?: number;
  svFlashboot?: boolean;
}

interface Props {
  active: boolean;
  client: ForgeHubClient;
  volumes: RunpodVolume[];
  globalVolumes?: RunpodGlobalVolume[];
  manifests: ManifestProfile[];
  controlDefaults?: RunpodControlDefaults;
  existingNames?: string[];
  initialPreset?: ComputePreset;
  externalVolumeId?: string;
  resetSignal?: number;
  onCancel: () => void;
  onCreated: (createdEndpointId?: string) => void;
  onRequestCreateVolume: (selectedProfiles: string[]) => void;
}

const STOCK_RANK: Record<string, number> = { high: 3, medium: 2, low: 1, none: 0 };
const SERVER_VER_TAG_RE = /^(?:iviai-server-)?v(\d+(?:\.\d+)*)(?:-build\.(\d+))?$/i;

function parseVerTuple(ver: string, build?: string): number[] {
  const parts = ver.split(".").map((n) => parseInt(n, 10) || 0);
  // Stable releases (no -build.N) rank slightly higher than pre-release build tags of the same base version
  parts.push(build ? 0 : 1, build ? parseInt(build, 10) || 0 : 0);
  return parts;
}

function compareVerDesc(a: number[], b: number[]): number {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const diff = (b[i] ?? 0) - (a[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function pickPreferredServerTag(tags: RunpodDockerTag[]): RunpodDockerTag | null {
  if (!tags.length) return null;
  const versioned = tags
    .map((t) => ({ tag: t, m: t.tag.match(SERVER_VER_TAG_RE) }))
    .filter((x): x is { tag: RunpodDockerTag; m: RegExpMatchArray } => Boolean(x.m));
  if (versioned.length > 0) {
    versioned.sort((a, b) => compareVerDesc(parseVerTuple(a.m[1], a.m[2]), parseVerTuple(b.m[1], b.m[2])));
    return versioned[0].tag;
  }
  // Avoid floating `latest` if any immutable tag (e.g. sha-*) exists
  const nonLatest = tags.find((t) => t.tag.toLowerCase() !== "latest");
  return nonLatest ?? tags[0];
}

export function suggestUniqueName(baseName: string, existingNames: string[] = []): string {
  const taken = new Set(existingNames.map((n) => n.trim().toLowerCase()).filter(Boolean));
  if (!taken.has(baseName.toLowerCase())) return baseName;
  let seq = 2;
  while (taken.has(`${baseName}-${seq}`.toLowerCase())) {
    seq += 1;
  }
  return `${baseName}-${seq}`;
}

export function suggestSequentialName(prefix: string, existingNames: string[] = []): string {
  const taken = new Set(existingNames.map((n) => n.trim().toLowerCase()).filter(Boolean));
  let seq = 1;
  while (taken.has(`${prefix}-${String(seq).padStart(2, "0")}`.toLowerCase())) {
    seq += 1;
  }
  return `${prefix}-${String(seq).padStart(2, "0")}`;
}

export function parseEstimateGb(estimate: string): number {
  const gbMatch = estimate.match(/([\d.]+)\s*GB/i);
  if (gbMatch) return parseFloat(gbMatch[1]) || 0;
  const gibMatch = estimate.match(/([\d.]+)\s*GiB/i);
  if (gibMatch) return (parseFloat(gibMatch[1]) || 0) * 1.07374;
  return 0;
}

export function recommendedVolumeGb(estimatedGb: number): number {
  if (!Number.isFinite(estimatedGb) || estimatedGb <= 0) return 100;
  const withMargin = estimatedGb + Math.max(10, estimatedGb * 0.15);
  return Math.min(4096, Math.max(10, Math.ceil(withMargin / 10) * 10));
}

export function estimatePopulateMinutes(totalGb: number): number {
  const gb = Math.max(0, totalGb);
  if (gb <= 0) return 2;
  // ~1.5 min pod boot/setup + ~9 GB/min (~150 MB/s) effective sustained download/write throughput
  return Math.max(2, Math.round(1.5 + gb / 9));
}

export function formatEstPopulateCost(pricePerHr: number | null | undefined, minutes: number): string {
  if (pricePerHr == null || !Number.isFinite(pricePerHr)) return "—";
  const cost = (pricePerHr * Math.max(1, minutes)) / 60;
  return cost < 0.01 ? cost.toFixed(3) : cost.toFixed(2);
}

function formatBytesGiB(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  return `${(bytes / (1024 ** 3)).toFixed(1)} GiB`;
}

export function isHighPerfDc(dc?: RunpodDatacenterInfo | null): boolean {
  return Boolean(dc?.networkVolumeTypes?.includes("HIGH_PERFORMANCE"));
}

export function volumePricePerGbMonth(
  dc?: RunpodDatacenterInfo | null,
): { rate: number; tier: "HIGH_PERFORMANCE" | "STANDARD" } {
  const prices = dc?.networkVolumePrice ?? {};
  const hasStd = dc?.networkVolumeTypes?.includes("STANDARD");
  const hasHp = dc?.networkVolumeTypes?.includes("HIGH_PERFORMANCE");
  if (hasHp && !hasStd) {
    return { rate: prices.highPerformancePerGbMonth ?? 0.14, tier: "HIGH_PERFORMANCE" };
  }
  if (typeof prices.standardPerGbMonth === "number") {
    return { rate: prices.standardPerGbMonth, tier: "STANDARD" };
  }
  if (typeof prices.highPerformancePerGbMonth === "number") {
    return { rate: prices.highPerformancePerGbMonth, tier: "HIGH_PERFORMANCE" };
  }
  return { rate: 0.07, tier: "STANDARD" };
}

export function CapacityBars({ status, outLabel }: { status: string; outLabel: string }) {
  const rank = STOCK_RANK[status.toLowerCase()] ?? 0;
  if (rank === 0) {
    return (
      <span className="rounded border border-border bg-bg px-1.5 py-0.5 text-[9px] text-faint">
        {outLabel}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1" title={status}>
      <span className="inline-flex gap-0.5">
        {[1, 2, 3].map((lvl) => (
          <span
            key={lvl}
            className={`h-1.5 w-3 rounded-sm ${lvl <= rank ? "bg-accent" : "bg-border"}`}
          />
        ))}
      </span>
      <span className="w-10 text-right text-[9px] text-muted">{status}</span>
    </span>
  );
}

export default function CreateComputeModal({
  active,
  client,
  volumes,
  globalVolumes = [],
  manifests = [],
  controlDefaults,
  existingNames = [],
  initialPreset = "pod_gpu",
  externalVolumeId = "",
  resetSignal = 0,
  onCancel,
  onCreated,
  onRequestCreateVolume,
}: Props) {
  const t = useT();
  const [serviceType, setServiceType] = useState<ComputeServiceType>("pod");
  const [computeMode, setComputeMode] = useState<"gpu" | "cpu">("gpu");
  const [name, setName] = useState("IVIai-gpu-pod");

  // Docker Hub tags + RunPod official CPU templates
  const [dockerTags, setDockerTags] = useState<RunpodDockerTag[]>([]);
  const [cpuTemplates, setCpuTemplates] = useState<RunpodCpuTemplate[]>([]);
  const [loadingTags, setLoadingTags] = useState(false);
  const [useCustomImage, setUseCustomImage] = useState(false);
  const [selectedImage, setSelectedImage] = useState("");
  const [customImage, setCustomImage] = useState("");

  const defaultDiskGb = controlDefaults?.containerDiskGb ?? 15;
  const defaultMinCuda = controlDefaults?.minCuda || "13.0";
  const defaultProfiles =
    controlDefaults?.modelProfiles && controlDefaults.modelProfiles.length > 0
      ? controlDefaults.modelProfiles
      : ["core", "mmh3"];

  // Volume selection (creation is delegated to Volumes & Storage tab)
  const [selectedVolumeId, setSelectedVolumeId] = useState("");
  const [userChoseEphemeral, setUserChoseEphemeral] = useState(false);
  const [ephemeralProfiles, setEphemeralProfiles] = useState<string[]>(defaultProfiles);
  const [ephemeralVolGb, setEphemeralVolGb] = useState("130");

  // Hardware catalog
  const [catalog, setCatalog] = useState<RunpodHardwareCatalog | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [selectedGpuId, setSelectedGpuId] = useState("");
  const [selectedPools, setSelectedPools] = useState<string[]>(["ADA_48_PRO"]);
  const [genFilter, setGenFilter] = useState<GenFilter>("latest");
  const [workerPriority, setWorkerPriority] = useState<WorkerPriority>("availability");
  const [selectedCpuId, setSelectedCpuId] = useState("cpu3c");
  const [gpuCount, setGpuCount] = useState("1");

  // Pod-specific
  const [portsText, setPortsText] = useState("8000/http, 8188/http, 22/tcp");
  const [containerDiskGb, setContainerDiskGb] = useState(String(defaultDiskGb));
  const [minCudaVersion, setMinCudaVersion] = useState(defaultMinCuda);
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Serverless-specific
  const [workersMin, setWorkersMin] = useState("0");
  const [workersMax, setWorkersMax] = useState(String(controlDefaults?.svWorkersMax ?? 1));
  const [idleTimeout, setIdleTimeout] = useState(String(controlDefaults?.svIdleTimeout ?? 15));
  const [execTimeoutSec, setExecTimeoutSec] = useState(String(controlDefaults?.svExecTimeout ?? 600));
  const [flashboot, setFlashboot] = useState(controlDefaults?.svFlashboot ?? true);
  const [scalerType, setScalerType] = useState<"QUEUE_DELAY" | "REQUEST_COUNT">("QUEUE_DELAY");
  const [scalerValue, setScalerValue] = useState("4");

  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  const applyPreset = useCallback(
    (preset: ComputePreset) => {
      if (preset === "pod_cpu") {
        setServiceType("pod");
        setComputeMode("cpu");
        setName(suggestUniqueName("IVIai-cpu-maintenance", existingNames));
        setContainerDiskGb("10");
        setMinCudaVersion(defaultMinCuda);
        setEphemeralProfiles(defaultProfiles);
      } else if (preset === "serverless") {
        setServiceType("serverless");
        setComputeMode("gpu");
        setName(suggestSequentialName("IVIai-gpu-serverless", existingNames));
        setWorkersMin("0");
        setWorkersMax(String(controlDefaults?.svWorkersMax ?? 1));
        setIdleTimeout(String(controlDefaults?.svIdleTimeout ?? 15));
        setExecTimeoutSec(String(controlDefaults?.svExecTimeout ?? 600));
        setScalerType("QUEUE_DELAY");
        setScalerValue("4");
        setFlashboot(controlDefaults?.svFlashboot ?? true);
        setMinCudaVersion(defaultMinCuda);
      } else {
        setServiceType("pod");
        setComputeMode("gpu");
        setName(suggestUniqueName("IVIai-gpu-pod", existingNames));
        setContainerDiskGb(String(defaultDiskGb));
        setMinCudaVersion(defaultMinCuda);
        setEphemeralProfiles(defaultProfiles);
        setWorkersMin("0");
        setWorkersMax(String(controlDefaults?.svWorkersMax ?? 1));
        setIdleTimeout(String(controlDefaults?.svIdleTimeout ?? 15));
        setExecTimeoutSec(String(controlDefaults?.svExecTimeout ?? 600));
        setFlashboot(controlDefaults?.svFlashboot ?? true);
      }
    },
    [existingNames, controlDefaults, defaultDiskGb, defaultMinCuda, defaultProfiles],
  );

  // Sync defaults when Settings are saved while the create tab is inactive
  useEffect(() => {
    if (!active) {
      setContainerDiskGb(String(defaultDiskGb));
      setMinCudaVersion(defaultMinCuda);
      setEphemeralProfiles(defaultProfiles);
      setWorkersMax(String(controlDefaults?.svWorkersMax ?? 1));
      setIdleTimeout(String(controlDefaults?.svIdleTimeout ?? 15));
      setExecTimeoutSec(String(controlDefaults?.svExecTimeout ?? 600));
      setFlashboot(controlDefaults?.svFlashboot ?? true);
    }
  }, [active, controlDefaults, defaultDiskGb, defaultMinCuda, defaultProfiles]);

  // Reset draft only when resetSignal increments (new session / cancel / created)
  useEffect(() => {
    setErr("");
    applyPreset(initialPreset);
    if (volumes.length > 0) {
      setSelectedVolumeId(volumes[0].id);
    } else {
      setSelectedVolumeId("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetSignal]);

  // Apply newly created volume returned from the Volumes tab without resetting other draft fields
  useEffect(() => {
    if (externalVolumeId) {
      setSelectedVolumeId(externalVolumeId);
    }
  }, [externalVolumeId]);

  const loadTags = useCallback(
    async (force = false) => {
      setLoadingTags(true);
      try {
        const [tagsRes, cpuTplRes] = await Promise.allSettled([
          client.getRunpodDockerTags(force),
          client.getRunpodCpuTemplates(force),
        ]);
        const tags = tagsRes.status === "fulfilled" ? tagsRes.value.tags || [] : [];
        const cpuTpls = cpuTplRes.status === "fulfilled" ? cpuTplRes.value.templates || [] : [];
        setDockerTags(tags);
        setCpuTemplates(cpuTpls);
        const preferredTag = pickPreferredServerTag(tags);
        if (preferredTag) {
          setSelectedImage((prev) =>
            prev && (tags.some((t) => t.image === prev) || cpuTpls.some((c) => c.image === prev))
              ? prev
              : preferredTag.image,
          );
          setUseCustomImage(false);
        } else if (cpuTpls.length > 0) {
          setSelectedImage(cpuTpls[0].image);
          setUseCustomImage(false);
        }
      } catch {
        setUseCustomImage(true);
      } finally {
        setLoadingTags(false);
      }
    },
    [client],
  );

  useEffect(() => {
    if (!active) return;
    if (dockerTags.length === 0 && cpuTemplates.length === 0) {
      void loadTags(false);
    }
  }, [active, dockerTags.length, cpuTemplates.length, loadTags]);

  const isCpuPodMode = serviceType === "pod" && computeMode === "cpu";

  useEffect(() => {
    if (!active || useCustomImage) return;
    if (isCpuPodMode && cpuTemplates.length > 0) {
      if (!selectedImage || selectedImage.includes("iviai-server")) {
        setSelectedImage(cpuTemplates[0].image);
      }
    } else if (!isCpuPodMode && dockerTags.length > 0) {
      const preferred = pickPreferredServerTag(dockerTags) ?? dockerTags[0];
      if (!selectedImage || cpuTemplates.some((c) => c.image === selectedImage)) {
        setSelectedImage(preferred.image);
      }
    }
  }, [active, isCpuPodMode, cpuTemplates, dockerTags, selectedImage, useCustomImage]);

  const isGlobalVolumeSelected = selectedVolumeId.startsWith("global:");
  const rawGlobalVolumeId = isGlobalVolumeSelected ? selectedVolumeId.slice("global:".length) : "";
  const selectedVolume = useMemo(
    () => (isGlobalVolumeSelected ? null : volumes.find((v) => v.id === selectedVolumeId) ?? null),
    [volumes, selectedVolumeId, isGlobalVolumeSelected],
  );
  const selectedGlobalVolume = useMemo(
    () => (isGlobalVolumeSelected ? globalVolumes.find((g) => g.id === rawGlobalVolumeId) ?? null : null),
    [globalVolumes, rawGlobalVolumeId, isGlobalVolumeSelected],
  );
  const volumeDatacenter = isGlobalVolumeSelected
    ? ""
    : (selectedVolume?.dataCenterId || selectedVolume?.datacenter || "").toUpperCase();

  const loadHardware = useCallback(
    async (force = false) => {
      setLoadingCatalog(true);
      try {
        const res = await client.getRunpodHardwareCatalog(serviceType, volumeDatacenter, force);
        setCatalog(res);
        if (serviceType === "pod" && res.gpus.length > 0) {
          const firstAvail = res.gpus.find((g) => g.available) ?? res.gpus[0];
          setSelectedGpuId((prev) => (res.gpus.some((g) => g.id === prev) ? prev : firstAvail.id));
        }
        if (res.cpus.length > 0) {
          setSelectedCpuId((prev) => (res.cpus.some((c) => c.id === prev) ? prev : res.cpus[0].id));
        }
      } catch {
        setCatalog(null);
      } finally {
        setLoadingCatalog(false);
      }
    },
    [client, serviceType, volumeDatacenter],
  );

  useEffect(() => {
    if (!active) return;
    void loadHardware(false);
  }, [active, loadHardware]);

  const selectedGpuObj = useMemo(
    () => catalog?.gpus.find((g) => g.id === selectedGpuId) ?? null,
    [catalog, selectedGpuId],
  );

  const selectedCpuObj = useMemo(
    () => catalog?.cpus.find((c) => c.id === selectedCpuId) ?? null,
    [catalog, selectedCpuId],
  );

  const visibleServerlessPools = useMemo(() => {
    const pools = catalog?.serverlessPools ?? [];
    if (genFilter === "all") return pools;
    return pools.filter((p) => p.generation === genFilter);
  }, [catalog, genFilter]);

  const orderedSelectedPools = useMemo(() => {
    const allPools = catalog?.serverlessPools ?? [];
    const map = new Map<string, RunpodServerlessPool>(allPools.map((p) => [p.id, p]));
    const list = [...selectedPools];
    list.sort((a, b) => {
      const pa = map.get(a);
      const pb = map.get(b);
      if (!pa || !pb) return 0;
      if (workerPriority === "least_vram") return (pa.memoryInGb ?? 9999) - (pb.memoryInGb ?? 9999);
      if (workerPriority === "most_vram") return (pb.memoryInGb ?? 0) - (pa.memoryInGb ?? 0);
      if (workerPriority === "lowest_cost") return (pa.pricePerHr ?? 9999) - (pb.pricePerHr ?? 9999);
      return (STOCK_RANK[pb.stockStatus.toLowerCase()] ?? 0) - (STOCK_RANK[pa.stockStatus.toLowerCase()] ?? 0);
    });
    return list;
  }, [catalog, selectedPools, workerPriority]);

  const effectiveImage = useCustomImage ? customImage.trim() : selectedImage.trim();

  const togglePool = (poolId: string) => {
    setSelectedPools((prev) =>
      prev.includes(poolId)
        ? prev.length > 1
          ? prev.filter((p) => p !== poolId)
          : prev
        : [...prev, poolId],
    );
  };

  useEffect(() => {
    if (serviceType === "serverless") {
      if (!selectedVolumeId) {
        if (volumes[0]?.id) setSelectedVolumeId(volumes[0].id);
        else if (globalVolumes[0]?.id) setSelectedVolumeId(`global:${globalVolumes[0].id}`);
      }
      return;
    }
    if (serviceType === "pod" && !selectedVolumeId && !userChoseEphemeral && !externalVolumeId) {
      if (volumes[0]?.id) setSelectedVolumeId(volumes[0].id);
      else if (globalVolumes[0]?.id) setSelectedVolumeId(`global:${globalVolumes[0].id}`);
    }
  }, [serviceType, volumes, globalVolumes, selectedVolumeId, userChoseEphemeral, externalVolumeId]);

  const isEphemeralPod = serviceType === "pod" && !selectedVolumeId;
  const isGlobalStagePod =
    serviceType === "pod" &&
    computeMode === "gpu" &&
    isGlobalVolumeSelected &&
    Boolean(rawGlobalVolumeId);
  const serverlessMissingVolume = serviceType === "serverless" && !selectedVolumeId;

  const availManifests = useMemo(
    () =>
      manifests.length > 0
        ? manifests
        : [
            { name: "core", estimate: "16.79 GiB (18.03 GB)" },
            { name: "mmh3", estimate: "84.73 GiB (90.97 GB)" },
          ],
    [manifests],
  );
  const ephemeralEstGb = useMemo(
    () =>
      availManifests
        .filter((m) => ephemeralProfiles.includes(m.name))
        .reduce((acc, m) => acc + parseEstimateGb(m.estimate), 0),
    [availManifests, ephemeralProfiles],
  );
  const ephemeralRecGb = recommendedVolumeGb(ephemeralEstGb);

  const handleSubmit = async () => {
    if (!effectiveImage) {
      setErr(t.runpodImageRequiredError);
      return;
    }
    if (serverlessMissingVolume) {
      setErr(t.runpodServerlessVolumeRequired);
      return;
    }
    if ((isEphemeralPod || isGlobalStagePod) && ephemeralProfiles.length === 0) {
      setErr(t.runpodEphemeralProfileRequired);
      return;
    }
    setSaving(true);
    setErr("");
    try {
      const volumeProfiles = selectedVolume?.profiles || [];
      const prepTimeoutSec = Math.min(
        7200,
        Math.max(3600, estimatePopulateMinutes(ephemeralEstGb) * 60 * 3),
      );
      const env: Record<string, string> = isEphemeralPod
        ? {
            VOLUME_READ_ONLY: "false",
            VOLUME_AUTOPOPULATE: "true",
            MODEL_PROFILES: ephemeralProfiles.join(","),
            COMFY_PREP_TIMEOUT_S: String(prepTimeoutSec),
          }
        : isGlobalStagePod
          ? {
              VOLUME_READ_ONLY: "true",
              VOLUME_AUTOPOPULATE: "false",
              GLOBAL_STAGE_LOCAL: "true",
              GLOBAL_VOL_ROOT: "/mnt/global-volume",
              LOCAL_MODELS_DIR: "/opt/local-models",
              MODEL_PROFILES: ephemeralProfiles.join(","),
              STAGE_WORKERS: "8",
              COMFY_PREP_TIMEOUT_S: String(
                Math.min(3600, Math.max(900, Math.ceil(ephemeralEstGb * 15))),
              ),
            }
          : {
              VOLUME_READ_ONLY: "true",
              VOLUME_AUTOPOPULATE: "false",
              ...(volumeProfiles.length > 0 ? { MODEL_PROFILES: volumeProfiles.join(",") } : {}),
            };

      if (serviceType === "pod") {
        const ports = portsText
          .split(",")
          .map((p) => p.trim())
          .filter(Boolean);
        const ephSize = Math.max(10, parseInt(ephemeralVolGb, 10) || ephemeralRecGb);
        const baseDisk = Math.max(
          1,
          parseInt(containerDiskGb, 10) || (computeMode === "cpu" ? 10 : defaultDiskGb),
        );
        const stageDiskGb = Math.max(baseDisk, Math.ceil(ephemeralEstGb) + 25);
        const spec: Record<string, unknown> = {
          name:
            name.trim() ||
            (computeMode === "cpu" ? "IVIai-cpu-maintenance" : "IVIai-gpu-pod"),
          image: effectiveImage,
          disk:
            isEphemeralPod && computeMode === "cpu"
              ? Math.max(ephSize, baseDisk)
              : isGlobalStagePod
                ? stageDiskGb
                : baseDisk,
          ports: ports.length > 0 ? ports : ["8000/http", "8188/http", "22/tcp"],
          env,
        };
        if (computeMode === "cpu") {
          spec.cpu = {
            id: selectedCpuId || "cpu3c",
            vcpuCount: Math.max(2, selectedCpuObj?.vcpuCount ?? 2),
          };
        } else {
          const cudaFloor = minCudaVersion.trim();
          spec.gpu = {
            id: selectedGpuId || "NVIDIA RTX A6000",
            count: Math.max(1, parseInt(gpuCount, 10) || 1),
            ...(cudaFloor && /^\d+\.\d+$/.test(cudaFloor) ? { minCudaVersion: cudaFloor } : {}),
          };
        }
        if (isGlobalVolumeSelected && rawGlobalVolumeId) {
          spec.mounts = {
            global: [
              {
                volumeId: rawGlobalVolumeId,
                path: isGlobalStagePod ? "/mnt/global-volume" : "/workspace",
              },
            ],
          };
        } else if (selectedVolumeId) {
          spec.mounts = {
            network: [{ volumeId: selectedVolumeId, path: "/workspace" }],
          };
          if (volumeDatacenter) spec.dataCenterIds = [volumeDatacenter];
        } else if (isEphemeralPod && computeMode === "gpu") {
          spec.mounts = {
            persistent: { size: ephSize, path: "/workspace" },
          };
        }
        const created = (await client.createRunpodPod(spec)) as { id?: string };
        const createdEp = created?.id ? `https://${created.id}-8000.proxy.runpod.net` : undefined;
        onCreated(createdEp);
        return;
      } else {
        const timeoutS = Math.max(60, parseInt(execTimeoutSec, 10) || 600);
        const scalerVal = Math.max(1, parseInt(scalerValue, 10) || (scalerType === "QUEUE_DELAY" ? 4 : 1));
        const spec: Record<string, unknown> = {
          name: name.trim() || suggestSequentialName("IVIai-gpu-serverless", existingNames),
          image: effectiveImage,
          type: "QUEUE",
          timeout: timeoutS * 1000,
          workers: {
            min: Math.max(0, parseInt(workersMin, 10) || 0),
            max: Math.max(1, parseInt(workersMax, 10) || 1),
            idleTimeout: Math.max(1, parseInt(idleTimeout, 10) || 15),
          },
          scaling: {
            type: scalerType,
            ...(scalerType === "QUEUE_DELAY" ? { queueDelay: scalerVal } : { requestCount: scalerVal }),
          },
          flashboot: flashboot ? "FLASHBOOT" : "OFF",
          env,
        };
        if (computeMode === "cpu") {
          spec.cpu = [{ id: selectedCpuId || "cpu3c", vcpuCount: Math.max(2, selectedCpuObj?.vcpuCount ?? 4) }];
        } else {
          const cudaFloor = minCudaVersion.trim();
          spec.gpu = {
            pools: orderedSelectedPools.length > 0 ? orderedSelectedPools : ["ADA_48_PRO"],
            count: Math.max(1, parseInt(gpuCount, 10) || 1),
            ...(cudaFloor && /^\d+\.\d+$/.test(cudaFloor) ? { minCudaVersion: cudaFloor } : {}),
          };
        }
        if (isGlobalVolumeSelected && rawGlobalVolumeId) {
          spec.mounts = {
            global: [{ volumeId: rawGlobalVolumeId }],
          };
        } else if (selectedVolumeId) {
          spec.networkVolumes = [selectedVolumeId];
          if (volumeDatacenter) spec.dataCenterIds = [volumeDatacenter];
        }
        const created = (await client.createRunpodServerless(spec)) as { id?: string };
        onCreated(created?.id || undefined);
        return;
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const modalTitle =
    serviceType === "pod" ? t.runpodModalCreatePod : t.runpodModalCreateServerless;

  const parsedGpuCount = Math.max(1, parseInt(gpuCount, 10) || 1);
  const perGpuMem = selectedGpuObj?.memoryInGb ?? null;
  const totalVramLabel =
    perGpuMem != null
      ? parsedGpuCount > 1
        ? ` · ${parsedGpuCount * perGpuMem} GB VRAM total`
        : ` · ${perGpuMem} GB VRAM`
      : "";
  const hardwareSummary =
    computeMode === "cpu"
      ? selectedCpuObj?.displayName || selectedCpuId
      : serviceType === "pod"
        ? `${parsedGpuCount > 1 ? `${parsedGpuCount}× ` : ""}${selectedGpuObj?.displayName || selectedGpuId || "GPU"}${totalVramLabel}${
            selectedGpuObj?.pricePerHr != null
              ? ` ($${(selectedGpuObj.pricePerHr * parsedGpuCount).toFixed(2)}/hr)`
              : ""
          }`
        : orderedSelectedPools.join(" → ");

  return (
    <div className={active ? "mx-auto w-full max-w-5xl space-y-4 text-[11px]" : "hidden"}>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-panel px-4 py-3">
        <div className="flex items-center gap-2.5">
          <Button type="button" variant="ghost" onClick={onCancel}>
            <ArrowLeft size={13} /> Voltar
          </Button>
          <Sparkles size={15} className="text-accent" />
          <h2 className="text-[14px] font-semibold text-text">{modalTitle}</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-border bg-bg-elev p-1">
            <button
              type="button"
              onClick={() => {
                setServiceType("pod");
                if (!name.trim() || name.toLowerCase().startsWith("iviai-gpu-serverless")) {
                  setName(suggestUniqueName("IVIai-gpu-pod", existingNames));
                }
              }}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1 text-[11px] font-medium transition-colors ${
                serviceType === "pod"
                  ? "bg-accent text-white shadow-sm"
                  : "text-muted hover:text-text"
              }`}
            >
              <Server size={13} /> Pod
            </button>
            <button
              type="button"
              onClick={() => {
                setServiceType("serverless");
                if (!name.trim() || name.toLowerCase().startsWith("iviai-gpu-pod") || name.toLowerCase().startsWith("iviai-cpu-")) {
                  setName(suggestSequentialName("IVIai-gpu-serverless", existingNames));
                }
              }}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1 text-[11px] font-medium transition-colors ${
                serviceType === "serverless"
                  ? "bg-accent text-white shadow-sm"
                  : "text-muted hover:text-text"
              }`}
            >
              <Cpu size={13} /> Serverless
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-faint">{t.runpodPresetsLabel}</span>
            {(
              [
                ["pod_gpu", t.runpodPresetPodGpu],
                ["serverless", t.runpodPresetServerless],
              ] as Array<[ComputePreset, string]>
            ).map(([presetKey, label]) => (
              <button
                key={presetKey}
                type="button"
                onClick={() => applyPreset(presetKey)}
                className="rounded-lg border border-border bg-bg-elev px-2.5 py-1 text-[10px] text-muted transition-colors hover:border-accent/50 hover:text-text"
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Responsive 2-column body */}
      <div className="grid gap-4 xl:grid-cols-[1fr_310px]">
        {/* Left: Form */}
        <div className="space-y-4">
          {/* Name & Docker Image */}
          <div className="grid gap-3 rounded-xl border border-border bg-panel p-4 md:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-muted">{t.runpodNameLabel}</span>
              <TextInput value={name} onChange={(e) => setName(e.target.value)} className="w-full" />
            </label>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-muted">{t.runpodDockerImageLabel}</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setUseCustomImage((v) => !v)}
                    className="text-[10px] text-accent hover:underline"
                  >
                    {useCustomImage ? t.runpodDockerListToggle : t.runpodDockerCustomToggle}
                  </button>
                  {!useCustomImage && (
                    <button
                      type="button"
                      onClick={() => void loadTags(true)}
                      className="text-muted hover:text-text"
                    >
                      <RefreshCw size={11} className={loadingTags ? "animate-spin" : ""} />
                    </button>
                  )}
                </div>
              </div>
              {useCustomImage ? (
                <TextInput
                  value={customImage}
                  onChange={(e) => setCustomImage(e.target.value)}
                  className="w-full font-mono text-[11px]"
                  placeholder="marcoscmonteiro/iviai-server:..."
                />
              ) : (
                <select
                  value={selectedImage}
                  onChange={(e) => setSelectedImage(e.target.value)}
                  className="w-full rounded-lg border border-border bg-bg-elev px-2.5 py-1.5 font-mono text-[11px] text-text outline-none focus:border-accent"
                >
                  {dockerTags.length === 0 && cpuTemplates.length === 0 ? (
                    <option value={selectedImage}>
                      {loadingTags ? t.runpodDockerLoading : selectedImage}
                    </option>
                  ) : isCpuPodMode ? (
                    <>
                      {cpuTemplates.length > 0 && (
                        <optgroup label="RunPod CPU (Oficial / Leve)">
                          {cpuTemplates.map((tpl) => (
                            <option key={tpl.id} value={tpl.image}>
                              {tpl.name} · {tpl.image}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {dockerTags.length > 0 && (
                        <optgroup label="IVIai Server (Docker Hub)">
                          {dockerTags.map((tag) => (
                            <option key={tag.tag} value={tag.image}>
                              {tag.tag} {tag.sizeBytes ? `(${formatBytesGiB(tag.sizeBytes)})` : ""}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </>
                  ) : (
                    <>
                      {dockerTags.map((tag) => (
                        <option key={tag.tag} value={tag.image}>
                          {tag.tag} {tag.sizeBytes ? `(${formatBytesGiB(tag.sizeBytes)})` : ""}
                        </option>
                      ))}
                      {cpuTemplates.length > 0 && (
                        <optgroup label="RunPod CPU (Oficial / Leve)">
                          {cpuTemplates.map((tpl) => (
                            <option key={tpl.id} value={tpl.image}>
                              {tpl.name} · {tpl.image}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </>
                  )}
                </select>
              )}
            </div>
          </div>

          {/* Storage / Network Volume (delegates creation to Volumes tab preserving draft) */}
          <div className="space-y-2 rounded-xl border border-border bg-panel p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-medium text-text">
                <HardDrive size={13} className="text-accent" />
                <span>{t.runpodVolumeSection}</span>
              </div>
              <button
                type="button"
                onClick={() => onRequestCreateVolume(selectedVolume?.profiles || [])}
                className="flex items-center gap-1 text-[11px] font-medium text-accent hover:underline"
              >
                <Plus size={11} /> {t.runpodNewVolumeBtn} (em Volumes e Storage)
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedVolumeId}
                onChange={(e) => {
                  const val = e.target.value;
                  setUserChoseEphemeral(val === "");
                  setSelectedVolumeId(val);
                }}
                className="min-w-[240px] flex-1 rounded-lg border border-border bg-bg-elev px-2.5 py-1.5 text-[11px] text-text outline-none focus:border-accent"
              >
                {serviceType === "pod" && <option value="">{t.runpodNoVolumeOption}</option>}
                {volumes.length > 0 && (
                  <optgroup label="Network Volumes (Regional · Alta velocidade)">
                    {volumes.map((v) => {
                      const dc = (v.dataCenterId || v.datacenter || "—").toUpperCase();
                      return (
                        <option key={v.id} value={v.id}>
                          {v.name || v.id} ({v.size != null ? `${v.size} GB` : "?"} · {dc})
                        </option>
                      );
                    })}
                  </optgroup>
                )}
                {globalVolumes.length > 0 && (
                  <optgroup label="Global Volumes (Multi-região · Menor velocidade)">
                    {globalVolumes.map((gv) => (
                      <option key={`global:${gv.id}`} value={`global:${gv.id}`}>
                        🌐 {gv.name || gv.id} (Global)
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              {selectedVolume && (
                <div className="flex items-center gap-1.5">
                  <Badge tone="accent">{volumeDatacenter || "—"}</Badge>
                  {selectedVolume.s3Supported && <Badge tone="muted">S3</Badge>}
                </div>
              )}
              {selectedGlobalVolume && <Badge tone="muted">Global</Badge>}
            </div>
            {isGlobalVolumeSelected && !isGlobalStagePod && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[10px] text-amber-200">
                <AlertTriangle size={13} className="mt-0.5 shrink-0 text-amber-300" />
                <span>
                  <strong>Global Volume selecionado:</strong> a taxa de transferência é menor do que em um Network Volume regional, podendo causar lentidão na inicialização (cold start) e no carregamento de modelos grandes.
                </span>
              </div>
            )}
            {serverlessMissingVolume ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2.5 text-[10px] text-danger">
                <div className="flex items-start gap-2">
                  <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                  <span>{t.runpodServerlessVolumeRequired}</span>
                </div>
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => onRequestCreateVolume([])}
                >
                  <Plus size={11} /> {t.runpodCreateVolumeNowBtn}
                </Button>
              </div>
            ) : isEphemeralPod || isGlobalStagePod ? (
              <div
                className={`space-y-2.5 rounded-lg border p-3 ${
                  isGlobalStagePod
                    ? "border-border bg-panel/40"
                    : "border-amber-500/35 bg-amber-500/5"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                  <span className="font-semibold text-text">
                    {isGlobalStagePod
                      ? "MODEL_PROFILES (Global → NVMe local)"
                      : "MODEL_PROFILES (Pod efêmero · VOLUME_READ_ONLY=false)"}
                  </span>
                  <span className="font-mono text-muted">
                    ~{ephemeralEstGb.toFixed(1)} GB · Rec.: {isGlobalStagePod ? Math.ceil(ephemeralEstGb) + 25 : ephemeralRecGb} GB
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {availManifests.map((prof) => {
                    const activeProf = ephemeralProfiles.includes(prof.name);
                    return (
                      <button
                        key={prof.name}
                        type="button"
                        onClick={() => {
                          const next = ephemeralProfiles.includes(prof.name)
                            ? ephemeralProfiles.filter((p) => p !== prof.name)
                            : [...ephemeralProfiles, prof.name];
                          setEphemeralProfiles(next);
                          const nextEst = availManifests
                            .filter((m) => next.includes(m.name))
                            .reduce((acc, m) => acc + parseEstimateGb(m.estimate), 0);
                          if (nextEst > 0) {
                            if (isGlobalStagePod) {
                              setContainerDiskGb(String(Math.ceil(nextEst) + 25));
                            } else {
                              const nextRec = String(recommendedVolumeGb(nextEst));
                              if (computeMode === "gpu") setEphemeralVolGb(nextRec);
                              else setContainerDiskGb(nextRec);
                            }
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
                {isGlobalStagePod ? (
                  (() => {
                    const stageRecGb = Math.ceil(ephemeralEstGb) + 25;
                    const gpuPrice = selectedGpuObj?.pricePerHr;
                    const estSec = Math.round((ephemeralEstGb * 1024) / 220);
                    const estMin = Math.max(1, Math.round(estSec / 60));
                    const estCost = formatEstPopulateCost(gpuPrice, estSec / 60);
                    return (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/70 bg-bg/40 px-2.5 py-2 text-[10px] text-muted">
                        <div className="flex items-start gap-2">
                          <Info size={13} className="mt-0.5 shrink-0 text-accent/80" />
                          <span>
                            Stage automático no boot: ~{ephemeralEstGb.toFixed(1)} GB copiados em paralelo de{" "}
                            <code className="text-[9px]">/mnt/global-volume</code> para o Container Disk ({containerDiskGb} GB em{" "}
                            <code className="text-[9px]">/opt/local-models</code>) (~{estMin} min · ~${estCost}), descartados ao parar/terminar o Pod.
                          </span>
                        </div>
                        {(parseInt(containerDiskGb, 10) || 0) < stageRecGb && (
                          <button
                            type="button"
                            onClick={() => setContainerDiskGb(String(stageRecGb))}
                            className="rounded border border-border bg-panel px-2 py-0.5 font-semibold text-text hover:border-accent/60"
                          >
                            Ajustar Container Disk para {stageRecGb} GB
                          </button>
                        )}
                      </div>
                    );
                  })()
                ) : computeMode === "gpu" ? (
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                      <label className="flex items-center gap-2 font-medium text-text">
                        <span>Pod Volume (/workspace, GB):</span>
                        <TextInput
                          type="number"
                          min={10}
                          max={4096}
                          value={ephemeralVolGb}
                          onChange={(e) => setEphemeralVolGb(e.target.value)}
                          className="w-20"
                        />
                      </label>
                      {(parseInt(ephemeralVolGb, 10) || 0) < ephemeralRecGb && (
                        <button
                          type="button"
                          onClick={() => setEphemeralVolGb(String(ephemeralRecGb))}
                          className="rounded bg-amber-500/20 px-2 py-0.5 font-semibold text-amber-100 hover:bg-amber-500/30"
                        >
                          Ajustar para {ephemeralRecGb} GB
                        </button>
                      )}
                    </div>
                    <div className="text-[9.5px] text-faint">
                      Armazena os modelos; sobrevive a Parar/Iniciar e é apagado ao Terminar (~$0.10/GB·mês).
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                    <span className="text-muted">
                      Pods CPU usam o Container Disk ({containerDiskGb} GB) para <span className="font-mono">/workspace</span>.
                    </span>
                    {(parseInt(containerDiskGb, 10) || 0) < ephemeralRecGb && (
                      <button
                        type="button"
                        onClick={() => setContainerDiskGb(String(ephemeralRecGb))}
                        className="rounded bg-amber-500/20 px-2 py-0.5 font-semibold text-amber-100 hover:bg-amber-500/30"
                      >
                        Ajustar Container Disk para {ephemeralRecGb} GB
                      </button>
                    )}
                  </div>
                )}
                {!isGlobalStagePod && (() => {
                  const gpuPrice = computeMode === "gpu" ? selectedGpuObj?.pricePerHr : selectedCpuObj?.pricePerHr;
                  const estMin = estimatePopulateMinutes(ephemeralEstGb);
                  return (
                    <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[10px] text-amber-200">
                      <AlertTriangle size={12} className="mt-0.5 shrink-0 text-amber-300" />
                      <span>
                        {t.runpodEphemeralPodWarn
                          .replace("{0}", ephemeralEstGb.toFixed(1))
                          .replace("{1}", String(estMin))
                          .replace("{2}", formatEstPopulateCost(gpuPrice, estMin))}
                      </span>
                    </div>
                  );
                })()}
              </div>
            ) : (
              <>
                <div className="text-[10px] text-faint">
                  O volume é montado em modo somente leitura (<code className="text-[9px]">VOLUME_READ_ONLY=true</code>). Para carregar ou atualizar modelos, use <strong>Volumes e Storage → Popular</strong> (Pod CPU).
                </div>
                {selectedVolume?.profiles && selectedVolume.profiles.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[10px]">
                    <span className="text-muted">Perfis registrados neste volume:</span>
                    {selectedVolume.profiles.map((p) => (
                      <Badge key={p} tone="accent">{p}</Badge>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Compute Type & Region-Aware Hardware */}
          <div className="space-y-2.5 rounded-xl border border-border bg-panel p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-medium text-text">{t.runpodHardwareLabel}</span>
                <div className="inline-flex rounded-lg border border-border bg-bg-elev p-0.5">
                  <button
                    type="button"
                    onClick={() => setComputeMode("gpu")}
                    className={`rounded-md px-2.5 py-0.5 text-[10px] font-medium ${
                      computeMode === "gpu" ? "bg-accent/20 text-accent" : "text-muted hover:text-text"
                    }`}
                  >
                    GPU
                  </button>
                  <button
                    type="button"
                    onClick={() => setComputeMode("cpu")}
                    className={`rounded-md px-2.5 py-0.5 text-[10px] font-medium ${
                      computeMode === "cpu" ? "bg-accent/20 text-accent" : "text-muted hover:text-text"
                    }`}
                  >
                    CPU
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-2 text-[10px] text-muted">
                <span>
                  {volumeDatacenter
                    ? t.runpodAvailInRegion.replace("{0}", volumeDatacenter)
                    : t.runpodAvailGlobal}
                </span>
                <button
                  type="button"
                  onClick={() => void loadHardware(true)}
                  className="text-muted hover:text-text"
                >
                  <RefreshCw size={11} className={loadingCatalog ? "animate-spin" : ""} />
                </button>
              </div>
            </div>

            {computeMode === "gpu" && serviceType === "pod" && (
              <div className="grid gap-2 md:grid-cols-[1fr_84px]">
                <select
                  value={selectedGpuId}
                  onChange={(e) => setSelectedGpuId(e.target.value)}
                  className="w-full rounded-lg border border-border bg-bg-elev px-2.5 py-1.5 text-[11px] text-text outline-none focus:border-accent"
                >
                  {!catalog?.gpus?.length ? (
                    <option value={selectedGpuId || "NVIDIA RTX A6000"}>
                      {loadingCatalog ? t.runpodLoadingHardware : "NVIDIA RTX A6000"}
                    </option>
                  ) : (
                    catalog.gpus.map((g) => (
                      <option key={g.id} value={g.id} disabled={!g.available}>
                        {g.displayName}
                        {g.memoryInGb ? ` · ${g.memoryInGb} GB` : ""}
                        {g.pricePerHr != null ? ` · $${g.pricePerHr.toFixed(2)}/hr` : ""}
                        {` · ${g.available ? g.stockStatus : t.runpodUnavailable}`}
                      </option>
                    ))
                  )}
                </select>
                <TextInput
                  type="number"
                  min={1}
                  max={8}
                  value={gpuCount}
                  onChange={(e) => setGpuCount(e.target.value)}
                  className="w-full"
                />
              </div>
            )}

            {computeMode === "gpu" && serviceType === "serverless" && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-lg border border-border bg-bg-elev p-0.5 text-[10px]">
                    {(
                      [
                        ["latest", t.runpodGenLatest],
                        ["previous", t.runpodGenPrevious],
                        ["all", t.runpodGenAll],
                      ] as Array<[GenFilter, string]>
                    ).map(([gk, glabel]) => (
                      <button
                        key={gk}
                        type="button"
                        onClick={() => setGenFilter(gk)}
                        className={`rounded-md px-2.5 py-1 transition-colors ${
                          genFilter === gk ? "bg-accent/20 text-accent" : "text-muted hover:text-text"
                        }`}
                      >
                        {glabel}
                      </button>
                    ))}
                  </div>

                  <label className="flex items-center gap-1.5 text-[10px] text-muted">
                    <span>{t.runpodWorkerPriority}:</span>
                    <select
                      value={workerPriority}
                      onChange={(e) => setWorkerPriority(e.target.value as WorkerPriority)}
                      className="rounded-lg border border-border bg-bg-elev px-2 py-1 text-[10px] text-text outline-none"
                    >
                      <option value="availability">{t.runpodPriorityAvailability}</option>
                      <option value="least_vram">{t.runpodPriorityLeastVram}</option>
                      <option value="most_vram">{t.runpodPriorityMostVram}</option>
                      <option value="lowest_cost">{t.runpodPriorityLowestCost}</option>
                    </select>
                  </label>
                </div>

                <div className="max-h-56 space-y-1 overflow-y-auto pr-1">
                  {visibleServerlessPools.map((pool) => {
                    const activePool = selectedPools.includes(pool.id);
                    return (
                      <label
                        key={pool.id}
                        className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 transition-colors ${
                          activePool
                            ? "border-accent bg-accent/10 text-text"
                            : "border-border bg-bg-elev text-muted hover:border-border-strong hover:text-text"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <input
                            type="checkbox"
                            checked={activePool}
                            onChange={() => togglePool(pool.id)}
                          />
                          <span className="font-semibold text-text">{pool.displayName}</span>
                          <span className="rounded bg-panel px-1.5 py-0.5 text-[9px] text-muted">
                            {pool.gpuCount} GPU{pool.gpuCount > 1 ? "s" : ""}
                          </span>
                          <span className="truncate text-[10px] text-faint" title={pool.gpuNames.join(", ")}>
                            {pool.gpuNames.join(", ")}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-3">
                          <CapacityBars status={pool.stockStatus} outLabel={t.runpodOutOfCapacity} />
                          <span className="w-16 text-right font-mono text-[11px] text-text">
                            {pool.pricePerHr != null ? `$${pool.pricePerHr.toFixed(2)}/hr` : "—"}
                          </span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {computeMode === "cpu" && (
              <select
                value={selectedCpuId}
                onChange={(e) => setSelectedCpuId(e.target.value)}
                className="w-full rounded-lg border border-border bg-bg-elev px-2.5 py-1.5 text-[11px] text-text outline-none focus:border-accent"
              >
                {(catalog?.cpus?.length
                  ? catalog.cpus
                  : [{ id: "cpu3c", displayName: "CPU3 · Compute-Optimized (2 GB/vCPU · $0.030/vCPU·h)" }]
                ).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.displayName}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Conditional Service Fields */}
          {serviceType === "pod" ? (
            <div className="space-y-2.5 rounded-xl border border-border bg-panel p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2">
                  <span className="text-[11px] font-medium text-text">Container Disk (/, GB)</span>
                  <TextInput
                    type="number"
                    min={1}
                    max={500}
                    value={containerDiskGb}
                    onChange={(e) => setContainerDiskGb(e.target.value)}
                    className="w-24"
                  />
                  <span className="text-[10px] text-faint">
                    sistema/temporários (padrão {computeMode === "cpu" ? 10 : defaultDiskGb} GB; apagado ao Parar)
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="text-[10px] text-accent hover:underline"
                >
                  {showAdvanced ? t.runpodHidePorts : `${t.runpodShowPorts} / Avançado`}
                </button>
              </div>
              {showAdvanced && (
                <div className="space-y-2.5 border-t border-border/60 pt-2">
                  <div className="grid gap-2 md:grid-cols-[1fr_140px]">
                    <label className="block space-y-1">
                      <span className="text-muted">{t.runpodExposedPorts}</span>
                      <TextInput
                        value={portsText}
                        onChange={(e) => setPortsText(e.target.value)}
                        className="w-full font-mono"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-muted">CUDA mínimo</span>
                      <TextInput
                        value={minCudaVersion}
                        onChange={(e) => setMinCudaVersion(e.target.value)}
                        placeholder="13.0"
                        className="w-full font-mono"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-border bg-panel p-4">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] text-faint">Perfis rápidos:</span>
                <button
                  type="button"
                  onClick={() => {
                    setWorkersMin("0");
                    setWorkersMax("1");
                    setIdleTimeout("5");
                    setExecTimeoutSec("600");
                    setScalerType("QUEUE_DELAY");
                    setScalerValue("4");
                  }}
                  className="rounded-md border border-border bg-bg-elev px-2 py-0.5 text-[10px] text-muted hover:border-accent/50 hover:text-text"
                >
                  Econômico
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWorkersMin("0");
                    setWorkersMax("2");
                    setIdleTimeout("60");
                    setExecTimeoutSec("600");
                    setScalerType("QUEUE_DELAY");
                    setScalerValue("4");
                  }}
                  className="rounded-md border border-border bg-bg-elev px-2 py-0.5 text-[10px] text-muted hover:border-accent/50 hover:text-text"
                >
                  Sessão Interativa
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWorkersMin("0");
                    setWorkersMax("4");
                    setIdleTimeout("30");
                    setExecTimeoutSec("1200");
                    setScalerType("REQUEST_COUNT");
                    setScalerValue("1");
                  }}
                  className="rounded-md border border-border bg-bg-elev px-2 py-0.5 text-[10px] text-muted hover:border-accent/50 hover:text-text"
                >
                  Batch Turbo
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <label className="block space-y-1">
                  <span className="text-muted">{t.runpodWorkersMinLabel}</span>
                  <TextInput type="number" min={0} value={workersMin} onChange={(e) => setWorkersMin(e.target.value)} className="w-full" />
                </label>
                <label className="block space-y-1">
                  <span className="text-muted">{t.runpodWorkersMaxLabel}</span>
                  <TextInput type="number" min={1} value={workersMax} onChange={(e) => setWorkersMax(e.target.value)} className="w-full" />
                </label>
                <label className="block space-y-1">
                  <span className="text-muted">{t.runpodIdleTimeoutLabel}</span>
                  <TextInput type="number" min={1} value={idleTimeout} onChange={(e) => setIdleTimeout(e.target.value)} className="w-full" />
                </label>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <label className="block space-y-1">
                  <span className="text-muted">Timeout exec. (s)</span>
                  <TextInput type="number" min={60} max={86400} value={execTimeoutSec} onChange={(e) => setExecTimeoutSec(e.target.value)} className="w-full" />
                </label>
                <label className="block space-y-1">
                  <span className="text-muted">Tipo de scaler</span>
                  <select
                    value={scalerType}
                    onChange={(e) => {
                      const next = e.target.value as "QUEUE_DELAY" | "REQUEST_COUNT";
                      setScalerType(next);
                      setScalerValue(next === "QUEUE_DELAY" ? "4" : "1");
                    }}
                    className="w-full rounded-lg border border-border bg-bg-elev px-2 py-1.5 text-[11px] text-text outline-none focus:border-accent"
                  >
                    <option value="QUEUE_DELAY">QUEUE_DELAY</option>
                    <option value="REQUEST_COUNT">REQUEST_COUNT</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-muted">Valor do scaler</span>
                  <TextInput type="number" min={1} max={1000} value={scalerValue} onChange={(e) => setScalerValue(e.target.value)} className="w-full" />
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="flex items-center gap-2 text-muted">
                  <input type="checkbox" checked={flashboot} onChange={(e) => setFlashboot(e.target.checked)} />
                  <span>{t.runpodEnableFlashboot}</span>
                </label>
                <label className="flex items-center gap-1 text-[10px] text-muted">
                  <span>CUDA mín.:</span>
                  <TextInput
                    value={minCudaVersion}
                    onChange={(e) => setMinCudaVersion(e.target.value)}
                    placeholder="13.0"
                    className="w-16 font-mono text-[10px]"
                  />
                </label>
              </div>
            </div>
          )}
        </div>

        {/* Right: Sticky Summary + Actions */}
        <div className="space-y-3 rounded-xl border border-border bg-panel p-4 xl:sticky xl:top-4 xl:self-start">
          <div className="border-b border-border pb-2 text-[12px] font-semibold text-text">
            Resumo da Configuração
          </div>

          <div className="space-y-2 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted">Tipo</span>
              <span className="font-medium text-text">
                {serviceType === "pod" ? "Pod" : "Serverless"} ({computeMode.toUpperCase()})
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted">Nome</span>
              <span className="truncate font-mono text-[10px] text-text">{name.trim() || "—"}</span>
            </div>
            <div className="space-y-0.5">
              <span className="text-muted">Hardware</span>
              <div className="rounded bg-bg-elev px-2 py-1 text-[10px] text-text">{hardwareSummary}</div>
            </div>
            {computeMode === "gpu" && minCudaVersion.trim() && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted">CUDA mínimo</span>
                <span className="font-mono text-[10px] text-accent">≥ {minCudaVersion.trim()}</span>
              </div>
            )}
            <div className="space-y-0.5">
              <span className="text-muted">Volume</span>
              <div className="rounded bg-bg-elev px-2 py-1 text-[10px] text-text">
                {selectedGlobalVolume
                  ? `🌐 ${selectedGlobalVolume.name || selectedGlobalVolume.id} (Global)`
                  : selectedVolume
                    ? `${selectedVolume.name || selectedVolume.id} (${selectedVolume.size ?? "?"} GB · ${volumeDatacenter || "—"})`
                    : isEphemeralPod
                      ? computeMode === "gpu"
                        ? `Pod Volume (${ephemeralVolGb} GB · R/W)`
                        : `Container Disk (${containerDiskGb} GB · R/W)`
                      : "—"}
              </div>
            </div>
            {isEphemeralPod && ephemeralProfiles.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-muted">MODEL_PROFILES</span>
                <span className="font-mono text-[10px] text-amber-300">
                  {ephemeralProfiles.join(", ")}
                </span>
              </div>
            )}
            {!isEphemeralPod && selectedVolume?.profiles && selectedVolume.profiles.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-muted">Perfis no volume</span>
                <span className="font-mono text-[10px] text-accent">
                  {selectedVolume.profiles.join(", ")}
                </span>
              </div>
            )}
          </div>

          {err && <div className="rounded-lg bg-danger/10 px-3 py-2 text-[11px] text-danger">{err}</div>}

          <div className="flex flex-col gap-2 pt-2">
            <Button
              type="button"
              variant="primary"
              disabled={saving || serverlessMissingVolume || (isEphemeralPod && ephemeralProfiles.length === 0)}
              onClick={() => void handleSubmit()}
              className="w-full justify-center"
            >
              {saving ? t.runpodCreatingAction : t.runpodCreateAction}
            </Button>
            <Button type="button" variant="ghost" onClick={onCancel} className="w-full justify-center">
              {t.cancel}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
