import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Cpu, HardDrive, Layers, Plus, RefreshCw, Server, Sparkles } from "lucide-react";
import type {
  ForgeHubClient,
  RunpodCpuTemplate,
  RunpodDatacenterInfo,
  RunpodDockerTag,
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

interface Props {
  active: boolean;
  client: ForgeHubClient;
  volumes: RunpodVolume[];
  manifests: ManifestProfile[];
  initialPreset?: ComputePreset;
  externalVolumeId?: string;
  resetSignal?: number;
  onCancel: () => void;
  onCreated: () => void;
  onRequestCreateVolume: (selectedProfiles: string[]) => void;
}

const STOCK_RANK: Record<string, number> = { high: 3, medium: 2, low: 1, none: 0 };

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
  manifests,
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
  const [autoPopulate, setAutoPopulate] = useState(false);
  const [name, setName] = useState("iviai-gpu-pod");

  // Docker Hub tags + RunPod official CPU templates
  const [dockerTags, setDockerTags] = useState<RunpodDockerTag[]>([]);
  const [cpuTemplates, setCpuTemplates] = useState<RunpodCpuTemplate[]>([]);
  const [loadingTags, setLoadingTags] = useState(false);
  const [useCustomImage, setUseCustomImage] = useState(false);
  const [selectedImage, setSelectedImage] = useState("marcoscmonteiro/iviai-server:latest");
  const [customImage, setCustomImage] = useState("marcoscmonteiro/iviai-server:latest");

  // Volume selection (creation is delegated to Volumes & Storage tab)
  const [selectedVolumeId, setSelectedVolumeId] = useState("");

  // Hardware catalog
  const [catalog, setCatalog] = useState<RunpodHardwareCatalog | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [selectedGpuId, setSelectedGpuId] = useState("");
  const [selectedPools, setSelectedPools] = useState<string[]>(["ADA_48_PRO"]);
  const [genFilter, setGenFilter] = useState<GenFilter>("latest");
  const [workerPriority, setWorkerPriority] = useState<WorkerPriority>("availability");
  const [selectedCpuId, setSelectedCpuId] = useState("cpu3c");
  const [gpuCount, setGpuCount] = useState("1");

  // Profiles
  const [selectedProfiles, setSelectedProfiles] = useState<string[]>(["core", "mmh3"]);

  // Pod-specific
  const [readOnly, setReadOnly] = useState(true);
  const [portsText, setPortsText] = useState("8000/http, 8188/http, 22/tcp");
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Serverless-specific
  const [workersMin, setWorkersMin] = useState("0");
  const [workersMax, setWorkersMax] = useState("2");
  const [idleTimeout, setIdleTimeout] = useState("15");
  const [flashboot, setFlashboot] = useState(true);
  const [scalerType, setScalerType] = useState<"QUEUE_DELAY" | "REQUEST_COUNT">("QUEUE_DELAY");

  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  const applyPreset = useCallback((preset: ComputePreset) => {
    if (preset === "pod_cpu") {
      setServiceType("pod");
      setComputeMode("cpu");
      setAutoPopulate(false);
      setName("iviai-cpu-maintenance");
      setReadOnly(false);
    } else if (preset === "serverless") {
      setServiceType("serverless");
      setComputeMode("gpu");
      setAutoPopulate(false);
      setName("iviai-serverless");
      setReadOnly(true);
      setWorkersMin("0");
      setWorkersMax("2");
      setIdleTimeout("15");
      setFlashboot(true);
    } else {
      setServiceType("pod");
      setComputeMode("gpu");
      setAutoPopulate(false);
      setName("iviai-gpu-pod");
      setReadOnly(true);
    }
  }, []);

  // Reset draft only when resetSignal increments (new session / cancel / created)
  useEffect(() => {
    setErr("");
    applyPreset(initialPreset);
    setSelectedProfiles(["core", "mmh3"]);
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
        if (tags.length > 0) {
          setSelectedImage((prev) =>
            prev && (tags.some((t) => t.image === prev) || cpuTpls.some((c) => c.image === prev))
              ? prev
              : tags[0].image,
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
      if (!selectedImage || cpuTemplates.some((c) => c.image === selectedImage)) {
        setSelectedImage(dockerTags[0].image);
      }
    }
  }, [active, isCpuPodMode, cpuTemplates, dockerTags, selectedImage, useCustomImage]);

  const selectedVolume = useMemo(
    () => volumes.find((v) => v.id === selectedVolumeId) ?? null,
    [volumes, selectedVolumeId],
  );
  const volumeDatacenter = (selectedVolume?.dataCenterId || selectedVolume?.datacenter || "").toUpperCase();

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

  const totalProfilesGb = useMemo(() => {
    return manifests
      .filter((m) => selectedProfiles.includes(m.name))
      .reduce((acc, m) => acc + parseEstimateGb(m.estimate), 0);
  }, [manifests, selectedProfiles]);

  const recommendedGb = useMemo(() => recommendedVolumeGb(totalProfilesGb), [totalProfilesGb]);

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

  const toggleProfile = (profileName: string) => {
    setSelectedProfiles((prev) =>
      prev.includes(profileName) ? prev.filter((p) => p !== profileName) : [...prev, profileName],
    );
  };

  const togglePool = (poolId: string) => {
    setSelectedPools((prev) =>
      prev.includes(poolId)
        ? prev.length > 1
          ? prev.filter((p) => p !== poolId)
          : prev
        : [...prev, poolId],
    );
  };

  const handleSubmit = async () => {
    if (!effectiveImage) {
      setErr(t.runpodImageRequiredError);
      return;
    }
    setSaving(true);
    setErr("");
    try {
      const env: Record<string, string> = {
        MODEL_PROFILES: selectedProfiles.length > 0 ? selectedProfiles.join(",") : "core",
        VOLUME_READ_ONLY: readOnly ? "true" : "false",
      };
      if (serviceType === "pod" && autoPopulate) {
        env.VOLUME_AUTOPOPULATE = "true";
      }

      if (serviceType === "pod") {
        const ports = portsText
          .split(",")
          .map((p) => p.trim())
          .filter(Boolean);
        const spec: Record<string, unknown> = {
          name:
            name.trim() ||
            (computeMode === "cpu" ? "iviai-cpu-maintenance" : "iviai-gpu-pod"),
          image: effectiveImage,
          ports: ports.length > 0 ? ports : ["8000/http", "8188/http", "22/tcp"],
          env,
        };
        if (computeMode === "cpu") {
          spec.cpu = {
            id: selectedCpuId || "cpu3c",
            vcpuCount: Math.max(2, selectedCpuObj?.vcpuCount ?? 2),
          };
        } else {
          spec.gpu = {
            id: selectedGpuId || "NVIDIA RTX A6000",
            count: Math.max(1, parseInt(gpuCount, 10) || 1),
          };
        }
        if (selectedVolumeId) {
          spec.mounts = {
            network: [{ volumeId: selectedVolumeId, path: "/runpod-volume" }],
          };
          if (volumeDatacenter) spec.dataCenterIds = [volumeDatacenter];
        }
        await client.createRunpodPod(spec);
      } else {
        const spec: Record<string, unknown> = {
          name: name.trim() || "iviai-serverless",
          image: effectiveImage,
          type: "QUEUE",
          workers: {
            min: Math.max(0, parseInt(workersMin, 10) || 0),
            max: Math.max(1, parseInt(workersMax, 10) || 1),
            idleTimeout: Math.max(1, parseInt(idleTimeout, 10) || 15),
          },
          scaling: {
            type: scalerType,
            ...(scalerType === "QUEUE_DELAY" ? { queueDelay: 4 } : { requestCount: 1 }),
          },
          flashboot: flashboot ? "ON" : "OFF",
          env,
        };
        if (computeMode === "cpu") {
          spec.cpu = [{ id: selectedCpuId || "cpu3c", vcpuCount: Math.max(2, selectedCpuObj?.vcpuCount ?? 4) }];
        } else {
          spec.gpu = {
            pools: orderedSelectedPools.length > 0 ? orderedSelectedPools : ["ADA_48_PRO"],
            count: Math.max(1, parseInt(gpuCount, 10) || 1),
          };
        }
        if (selectedVolumeId) {
          spec.networkVolumes = [selectedVolumeId];
          if (volumeDatacenter) spec.dataCenterIds = [volumeDatacenter];
        }
        await client.createRunpodServerless(spec);
      }

      onCreated();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const volumeExceeds =
    selectedVolume?.size != null && totalProfilesGb > 0 && totalProfilesGb > selectedVolume.size;

  const modalTitle =
    serviceType === "pod" ? t.runpodModalCreatePod : t.runpodModalCreateServerless;

  const hardwareSummary =
    computeMode === "cpu"
      ? selectedCpuObj?.displayName || selectedCpuId
      : serviceType === "pod"
        ? `${selectedGpuObj?.displayName || selectedGpuId || "GPU"}${
            selectedGpuObj?.pricePerHr != null ? ` ($${selectedGpuObj.pricePerHr.toFixed(2)}/hr)` : ""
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
              onClick={() => setServiceType("pod")}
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
                setReadOnly(true);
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
                        <optgroup label="IVIAI Server (Docker Hub)">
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
                onClick={() => onRequestCreateVolume(selectedProfiles)}
                className="flex items-center gap-1 text-[11px] font-medium text-accent hover:underline"
              >
                <Plus size={11} /> {t.runpodNewVolumeBtn} (em Volumes e Storage)
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedVolumeId}
                onChange={(e) => setSelectedVolumeId(e.target.value)}
                className="min-w-[240px] flex-1 rounded-lg border border-border bg-bg-elev px-2.5 py-1.5 text-[11px] text-text outline-none focus:border-accent"
              >
                <option value="">{t.runpodNoVolumeOption}</option>
                {volumes.map((v) => {
                  const dc = (v.dataCenterId || v.datacenter || "—").toUpperCase();
                  return (
                    <option key={v.id} value={v.id}>
                      {v.name || v.id} ({v.size != null ? `${v.size} GB` : "?"} · {dc})
                    </option>
                  );
                })}
              </select>
              {selectedVolume && (
                <div className="flex items-center gap-1.5">
                  <Badge tone="accent">{volumeDatacenter || "—"}</Badge>
                  {selectedVolume.s3Supported && <Badge tone="muted">S3</Badge>}
                </div>
              )}
            </div>
            <div className="text-[10px] text-faint">
              Precisa de um volume novo ou popular modelos? Clique em &ldquo;+ {t.runpodNewVolumeBtn}&rdquo; — seus dados preenchidos aqui serão preservados ao retornar.
            </div>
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
            <div className="space-y-2 rounded-xl border border-border bg-panel p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-muted">
                  <input
                    type="checkbox"
                    checked={readOnly}
                    onChange={(e) => {
                      setReadOnly(e.target.checked);
                      if (e.target.checked) setAutoPopulate(false);
                    }}
                  />
                  <span>{t.runpodReadOnlyLabel}</span>
                </label>
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="text-[10px] text-accent hover:underline"
                >
                  {showAdvanced ? t.runpodHidePorts : t.runpodShowPorts}
                </button>
              </div>
              {!readOnly && (
                <label className="flex items-center gap-2 text-muted">
                  <input
                    type="checkbox"
                    checked={autoPopulate}
                    onChange={(e) => setAutoPopulate(e.target.checked)}
                  />
                  <span>{t.runpodAutoPopulateLabel}</span>
                </label>
              )}
              {showAdvanced && (
                <label className="block space-y-1">
                  <span className="text-muted">{t.runpodExposedPorts}</span>
                  <TextInput
                    value={portsText}
                    onChange={(e) => setPortsText(e.target.value)}
                    className="w-full font-mono"
                  />
                </label>
              )}
            </div>
          ) : (
            <div className="space-y-2 rounded-xl border border-border bg-panel p-4">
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
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="flex items-center gap-2 text-muted">
                  <input type="checkbox" checked={flashboot} onChange={(e) => setFlashboot(e.target.checked)} />
                  <span>{t.runpodEnableFlashboot}</span>
                </label>
                <select
                  value={scalerType}
                  onChange={(e) => setScalerType(e.target.value as "QUEUE_DELAY" | "REQUEST_COUNT")}
                  className="rounded-lg border border-border bg-bg-elev px-2 py-1 text-[10px] text-text outline-none"
                >
                  <option value="QUEUE_DELAY">Scaler: QUEUE_DELAY</option>
                  <option value="REQUEST_COUNT">Scaler: REQUEST_COUNT</option>
                </select>
              </div>
            </div>
          )}

          {/* MODEL_PROFILES multi-select */}
          <div className="space-y-2 rounded-xl border border-border bg-panel p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-medium text-text">
                <Layers size={13} className="text-accent" />
                <span>{t.runpodProfilesSection}</span>
              </div>
              <span className={`text-[10px] font-medium ${volumeExceeds ? "text-danger" : "text-muted"}`}>
                {t.runpodEstimatedLabel} {totalProfilesGb.toFixed(1)} GB
                {selectedVolume?.size != null ? ` / ${selectedVolume.size} GB` : ""}
                {volumeExceeds ? ` ${t.runpodExceedsVolume}` : ""}
              </span>
            </div>

            <div className="text-[10px] text-faint">
              {serviceType === "serverless"
                ? t.runpodProfilesServerlessHint
                : t.runpodProfilesPodHint}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(manifests.length > 0
                ? manifests
                : [
                    { name: "core", estimate: "16.79 GiB (18.03 GB)" },
                    { name: "mmh3", estimate: "84.73 GiB (90.97 GB)" },
                  ]
              ).map((prof) => {
                const activeProf = selectedProfiles.includes(prof.name);
                return (
                  <button
                    key={prof.name}
                    type="button"
                    onClick={() => toggleProfile(prof.name)}
                    className={`rounded-lg border px-2.5 py-1 text-left transition-colors ${
                      activeProf
                        ? "border-accent bg-accent/15 text-text"
                        : "border-border bg-bg-elev text-muted hover:text-text"
                    }`}
                  >
                    <span className="font-mono text-[11px] font-semibold">{prof.name}</span>
                    {prof.estimate && (
                      <span className="ml-1.5 text-[10px] text-faint">
                        {prof.estimate.split("(")[0].trim()}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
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
            <div className="space-y-0.5">
              <span className="text-muted">Volume</span>
              <div className="rounded bg-bg-elev px-2 py-1 text-[10px] text-text">
                {selectedVolume
                  ? `${selectedVolume.name || selectedVolume.id} (${selectedVolume.size ?? "?"} GB · ${volumeDatacenter || "—"})`
                  : t.runpodNoVolumeOption}
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted">Perfis estimados</span>
              <span className={`font-mono text-[10px] ${volumeExceeds ? "text-danger" : "text-accent"}`}>
                ~{totalProfilesGb.toFixed(1)} GB (rec. {recommendedGb} GB)
              </span>
            </div>
          </div>

          {volumeExceeds && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-[10px] text-amber-200">
              O volume selecionado ({selectedVolume?.size} GB) é menor que os perfis estimados (~{totalProfilesGb.toFixed(1)} GB). Expanda ou crie um volume com pelo menos <strong>{recommendedGb} GB</strong> em Volumes e Storage.
            </div>
          )}

          {err && <div className="rounded-lg bg-danger/10 px-3 py-2 text-[11px] text-danger">{err}</div>}

          <div className="flex flex-col gap-2 pt-2">
            <Button type="button" variant="primary" disabled={saving} onClick={() => void handleSubmit()} className="w-full justify-center">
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
