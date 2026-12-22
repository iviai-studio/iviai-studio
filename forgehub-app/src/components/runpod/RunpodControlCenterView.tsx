import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Cpu, Download, Globe, HardDrive, Pencil, Play, RefreshCw, RotateCw, Server, Square, Terminal, Trash2 } from "lucide-react";
import type {
  ForgeHubClient,
  RunpodDatacenterInfo,
  RunpodEndpoint,
  RunpodGlobalVolume,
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
  volumePricePerGbMonth,
  type ComputePreset,
} from "./CreateComputeModal";

interface Props {
  client: ForgeHubClient;
  activeEndpointId: string;
}

type SubTab = "compute" | "logs" | "volumes";

export default function RunpodControlCenterView({ client, activeEndpointId }: Props) {
  const t = useT();
  const [tab, setTab] = useState<SubTab>("compute");
  const [endpoints, setEndpoints] = useState<RunpodEndpoint[]>([]);
  const [volumes, setVolumes] = useState<RunpodVolume[]>([]);
  const [globalVolumes, setGlobalVolumes] = useState<RunpodGlobalVolume[]>([]);
  const [datacenters, setDatacenters] = useState<RunpodDatacenterInfo[]>([]);
  const [populateTasks, setPopulateTasks] = useState<RunpodPopulateTask[]>([]);
  const [logs, setLogs] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [volCreateMode, setVolCreateMode] = useState<"regional" | "global">("regional");
  const [volName, setVolName] = useState("");
  const [volSize, setVolSize] = useState("100");
  const [volDc, setVolDc] = useState("EU-RO-1");
  const [editingVolId, setEditingVolId] = useState<string | null>(null);
  const [editVolName, setEditVolName] = useState("");
  const [editVolSize, setEditVolSize] = useState("");
  const [editingGlobalId, setEditingGlobalId] = useState<string | null>(null);
  const [editGlobalName, setEditGlobalName] = useState("");
  const [editingEpId, setEditingEpId] = useState<string | null>(null);
  const [editEpName, setEditEpName] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [createPreset, setCreatePreset] = useState<ComputePreset>("pod_gpu");
  const [createVolumeId, setCreateVolumeId] = useState("");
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

  const refreshAll = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const [epRes, volRes, gVolRes, dcRes, popRes] = await Promise.all([
        client.getRunpodEndpoints({ includeStopped: true }),
        client.listRunpodVolumes().catch(() => ({ volumes: [] })),
        client.listRunpodGlobalVolumes().catch(() => ({ volumes: [] })),
        client.getRunpodDatacenters().catch(() => ({ dataCenters: [] })),
        client.getRunpodStoragePopulateStatus().catch(() => ({ tasks: [] })),
      ]);
      setEndpoints(epRes.endpoints);
      setVolumes(volRes.volumes);
      setGlobalVolumes(gVolRes.volumes);
      setDatacenters(dcRes.dataCenters);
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

  const hasActivePopulate = populateTasks.some((pt) =>
    ["booting", "populating", "terminating"].includes(pt.phase),
  );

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

  const selectedVolDcObj = useMemo(
    () => datacenters.find((d) => d.id === volDc) ?? datacenters[0] ?? null,
    [datacenters, volDc],
  );

  const openLogsFor = (targetId: string) => {
    stopLogStream();
    setLogTargetId(targetId);
    setLogs([]);
    setPrepStatus(null);
    setTab("logs");
    void loadLogs(targetId);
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

  const handleDeleteServerless = async (ep: RunpodEndpoint) => {
    const label = ep.name || ep.id;
    const typed = window.prompt(t.runpodDeleteServerlessConfirm.replace("{0}", label));
    if (typed !== label) return;
    setErr("");
    setMsg("");
    try {
      await client.deleteRunpodServerless(ep.id, typed);
      setMsg("Serverless deleted");
      await refreshAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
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
    if (!volName.trim()) return;
    setErr("");
    setMsg("");
    try {
      if (volCreateMode === "global") {
        await client.createRunpodGlobalVolume(volName.trim());
        setVolName("");
        setMsg("Global volume created");
        await refreshAll();
        return;
      }
      const sizeNum = parseInt(volSize, 10);
      if (!Number.isFinite(sizeNum) || sizeNum < 10) {
        setErr(t.runpodVolumeMinGbError);
        return;
      }
      const { tier } = volumePricePerGbMonth(selectedVolDcObj);
      await client.createRunpodVolume({
        name: volName.trim(),
        size_gb: sizeNum,
        datacenter_id: volDc.trim().toUpperCase() || "EU-RO-1",
        storage_tier: tier,
      });
      setVolName("");
      setMsg("Volume created");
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

  const handleDeleteGlobalVolume = async (gv: RunpodGlobalVolume) => {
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
          {(["compute", "logs", "volumes"] as SubTab[]).map((st) => (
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
                  : t.runpodCenterVolumes}
            </button>
          ))}
          <Button
            type="button"
            variant="primary"
            onClick={() => {
              setCreatePreset("pod_gpu");
              setCreateVolumeId("");
              setCreateOpen(true);
            }}
          >
            {t.runpodNewCompute}
          </Button>
          <Button type="button" variant="ghost" onClick={() => void refreshAll()} disabled={loading}>
            <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
          </Button>
        </div>
      </div>

      {(msg || err) && (
        <div className={`mx-5 mt-3 rounded-lg px-3 py-2 text-[11px] ${err ? "bg-danger/10 text-danger" : "bg-success/10 text-success"}`}>
          {err || msg}
        </div>
      )}

      {populateTasks.length > 0 && (
        <div className="mx-5 mt-3 space-y-2">
          {populateTasks.slice(0, 3).map((task) => {
            const active = ["booting", "populating", "terminating"].includes(task.phase);
            const total = task.prep?.total || 0;
            const done = (task.prep?.downloaded || 0) + (task.prep?.skipped || 0);
            const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
            return (
              <div
                key={task.podId}
                className="space-y-1.5 rounded-xl border border-accent/30 bg-accent/5 p-3 text-[11px]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Download size={13} className={active ? "animate-pulse text-accent" : "text-accent"} />
                    <span className="font-semibold text-text">{t.runpodPopulateMonitorTitle}</span>
                    <span className="font-mono text-[10px] text-muted">{task.podName}</span>
                    <Badge tone={task.phase === "failed" ? "muted" : "accent"}>{task.phase}</Badge>
                  </div>
                  {active && (
                    <Button
                      type="button"
                      variant="ghost"
                      className="text-danger hover:bg-danger/10"
                      onClick={() =>
                        void client
                          .cancelRunpodStoragePopulate(task.podId)
                          .then(() => refreshAll())
                          .catch((e) => setErr(e instanceof Error ? e.message : String(e)))
                      }
                    >
                      {t.runpodPopulateCancelBtn}
                    </Button>
                  )}
                </div>
                <div className="text-[10px] text-muted">
                  Profiles: <span className="font-mono">{task.profiles || "—"}</span>
                  {total > 0 ? ` · ${done}/${total} (${pct}%)` : ""}
                  {task.error ? ` · ${task.error}` : ""}
                </div>
                {total > 0 && (
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-border">
                    <div className="h-full bg-accent transition-all" style={{ width: `${pct}%` }} />
                  </div>
                )}
                {task.logs.length > 0 && (
                  <div className="truncate font-mono text-[10px] text-faint">
                    {task.logs[task.logs.length - 1]}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-5">
        {tab === "compute" && (
          <div className="grid gap-3 md:grid-cols-2">
            {endpoints.map((ep) => {
              const isPod = ep.kind === "pod";
              const isStopped = isPod && ep.status && ep.status !== "RUNNING";
              const isRenaming = editingEpId === ep.id;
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
                    <Badge tone={isStopped ? "muted" : "accent"}>{ep.status || ep.kind || "serverless"}</Badge>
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
                  <div className="text-[11px] text-muted">
                    {ep.gpus || "—"} {ep.costPerHr != null ? `· $${ep.costPerHr.toFixed(2)}/h` : ""}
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
                  {!isPod && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <Button type="button" variant="ghost" onClick={() => openLogsFor(ep.id)}>
                        <Terminal size={11} /> {t.runpodLogsOpenBtn}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() =>
                          void client
                            .purgeServerlessQueue(ep.id)
                            .then((r) => setMsg(`Purged ${r.removed} queued job(s)`))
                            .catch((e) => setErr(e instanceof Error ? e.message : String(e)))
                        }
                        className="text-danger hover:bg-danger/10"
                      >
                        {t.runpodPurgeQueue}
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
                  )}
                </div>
              );
            })}
          </div>
        )}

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

        {tab === "volumes" && (
          <div className="space-y-5">
            {/* Create Volume Card (Regional or Global) */}
            <div className="space-y-3 rounded-xl border border-border bg-panel p-4">
              <div className="inline-flex rounded-lg border border-border bg-bg-elev p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setVolCreateMode("regional")}
                  className={`flex items-center gap-1.5 rounded-md px-3 py-1 font-medium transition-colors ${
                    volCreateMode === "regional" ? "bg-accent text-white" : "text-muted hover:text-text"
                  }`}
                >
                  <HardDrive size={12} /> {t.runpodVolumeTypeRegional}
                </button>
                <button
                  type="button"
                  onClick={() => setVolCreateMode("global")}
                  className={`flex items-center gap-1.5 rounded-md px-3 py-1 font-medium transition-colors ${
                    volCreateMode === "global" ? "bg-accent text-white" : "text-muted hover:text-text"
                  }`}
                >
                  <Globe size={12} /> {t.runpodVolumeTypeGlobal}
                </button>
              </div>

              {volCreateMode === "regional" ? (
                <div className="grid gap-3 md:grid-cols-[1fr_340px]">
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <TextInput
                        value={volName}
                        onChange={(e) => setVolName(e.target.value)}
                        placeholder={t.runpodVolumeNamePlaceholder}
                        className="w-52"
                      />
                      <div className="flex flex-wrap items-center gap-1.5">
                        <TextInput
                          type="number"
                          min={10}
                          max={4096}
                          value={volSize}
                          onChange={(e) => setVolSize(e.target.value)}
                          className="w-24"
                        />
                        <span className="text-[11px] font-medium text-muted">GB (min 10 GB)</span>
                        {(() => {
                          const sz = Math.max(0, parseInt(volSize, 10) || 0);
                          const { rate } = volumePricePerGbMonth(selectedVolDcObj);
                          return (
                            <span className="rounded bg-bg-elev px-2 py-0.5 font-mono text-[10px] text-accent">
                              {t.runpodVolumeEstMonthly
                                .replace("{0}", (sz * rate).toFixed(2))
                                .replace("{1}", rate.toFixed(2))}
                            </span>
                          );
                        })()}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={volDc}
                        onChange={(e) => setVolDc(e.target.value)}
                        className="min-w-[260px] rounded-lg border border-border bg-bg-elev px-2.5 py-1.5 text-[11px] text-text outline-none focus:border-accent"
                      >
                        {(datacenters.length > 0
                          ? datacenters
                          : [{ id: "EU-RO-1", name: "EU-RO-1", region: "EUROPE", s3Supported: true, globalNetwork: true, networkVolumeTypes: [], networkVolumePrice: {}, gpuAvailability: [] }]
                        ).map((dc) => (
                          <option key={dc.id} value={dc.id}>
                            {dc.id} · {dc.region}
                            {isHighPerfDc(dc) ? ` · ⚡ ${t.runpodHighPerfBadge}` : ""}
                            {dc.s3Supported ? " · S3" : ""}
                            {dc.globalNetwork ? " · GlobalNet" : ""}
                          </option>
                        ))}
                      </select>
                      {isHighPerfDc(selectedVolDcObj) && (
                        <Badge tone="accent">⚡ {t.runpodHighPerfBadge}</Badge>
                      )}
                      {selectedVolDcObj?.s3Supported && <Badge tone="muted">S3</Badge>}
                      <Button type="button" variant="primary" onClick={() => void handleCreateVolume()}>
                        + {t.runpodNewVolumeBtn}
                      </Button>
                    </div>
                  </div>

                  <div className="flex max-h-52 flex-col rounded-lg border border-border bg-bg-elev/70 p-2.5">
                    <div className="mb-1.5 text-[10px] font-semibold text-text">
                      {t.runpodDatacenterGpuAvail.replace("{0}", volDc)}
                    </div>
                    <div className="flex-1 space-y-1 overflow-y-auto pr-1 text-[10px]">
                      {selectedVolDcObj?.gpuAvailability?.length ? (
                        selectedVolDcObj.gpuAvailability.slice(0, 25).map((g) => (
                          <div key={g.id} className="flex items-center justify-between gap-2">
                            <span className="min-w-0 flex-1 truncate text-muted">{g.displayName}</span>
                            <span className="shrink-0 font-mono text-[9px] text-faint">
                              {g.pricePerHr != null ? `$${g.pricePerHr.toFixed(2)}/h` : "—"}
                            </span>
                            <CapacityBars status={g.stockStatus} outLabel="N/A" />
                          </div>
                        ))
                      ) : (
                        <div className="text-faint">—</div>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="text-[11px] text-muted">{t.runpodGlobalVolumeHint}</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <TextInput
                      value={volName}
                      onChange={(e) => setVolName(e.target.value)}
                      placeholder={t.runpodGlobalVolumeNamePlaceholder}
                      className="w-64"
                    />
                    <Button type="button" variant="primary" onClick={() => void handleCreateVolume()}>
                      + {t.runpodVolumeTypeGlobal}
                    </Button>
                  </div>
                </div>
              )}
            </div>

            {/* Regional Network Volumes List */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[12px] font-semibold text-text">
                <HardDrive size={13} className="text-accent" />
                <span>{t.runpodVolumeTypeRegional}</span>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {volumes.map((v) => {
                  const dcCode = (v.dataCenterId || v.datacenter || "—").toUpperCase();
                  const dcInfo = datacenters.find((d) => d.id === dcCode) ?? null;
                  const { rate } = volumePricePerGbMonth(dcInfo);
                  const attached = endpoints
                    .filter((ep) => ep.networkVolumeId === v.id)
                    .map((ep) => ep.name || ep.id);
                  const isEditing = editingVolId === v.id;
                  return (
                    <div key={v.id} className="space-y-2 rounded-xl border border-border bg-panel p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2 text-[12px] font-semibold text-text">
                          <HardDrive size={13} className="shrink-0 text-accent" />
                          <span className="truncate">{v.name || v.id}</span>
                          {attached.length > 0 && (
                            <Badge tone="muted">
                              {t.runpodVolumeInUseBadge.replace("{0}", String(attached.length))}
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() => {
                              setCreatePreset("populate_storage");
                              setCreateVolumeId(v.id);
                              setCreateOpen(true);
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
                      <div className="text-[11px] text-muted">
                        {v.size != null ? `${v.size} GB` : "—"} · {dcCode}
                        {v.s3Supported ? " · S3" : ""}
                        {v.size != null ? ` · ~$${(v.size * rate).toFixed(2)}/mo` : ""}
                      </div>
                      <div className="font-mono text-[10px] text-faint">{v.id}</div>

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
            </div>

            {/* Global Volumes List */}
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
                <div className="grid gap-3 md:grid-cols-2">
                  {globalVolumes.map((gv) => {
                    const isEditing = editingGlobalId === gv.id;
                    return (
                      <div key={gv.id} className="space-y-2 rounded-xl border border-border bg-panel p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2 text-[12px] font-semibold text-text">
                            <Globe size={13} className="shrink-0 text-accent" />
                            <span className="truncate">{gv.name || gv.id}</span>
                          </div>
                          <div className="flex items-center gap-1">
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
                              onClick={() => void handleDeleteGlobalVolume(gv)}
                            >
                              <Trash2 size={11} /> {t.runpodVolumeDeleteBtn}
                            </Button>
                          </div>
                        </div>
                        <div className="font-mono text-[10px] text-faint">{gv.id}</div>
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
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <CreateComputeModal
        open={createOpen}
        client={client}
        volumes={volumes}
        datacenters={datacenters}
        initialPreset={createPreset}
        initialVolumeId={createVolumeId}
        onClose={() => setCreateOpen(false)}
        onCreated={() => void refreshAll()}
        onVolumeCreated={() => void refreshAll()}
      />
    </div>
  );
}
