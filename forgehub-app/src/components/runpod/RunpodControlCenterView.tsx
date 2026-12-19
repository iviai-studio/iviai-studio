import { useCallback, useEffect, useRef, useState } from "react";
import { Cpu, HardDrive, Play, RefreshCw, RotateCw, Server, Square, Terminal, Trash2 } from "lucide-react";
import type { ForgeHubClient, RunpodEndpoint } from "../../api";
import { useT } from "../../i18n";
import { Badge, Button, TextInput } from "../ui";
import CreatePodModal from "./CreatePodModal";
import CreateServerlessModal from "./CreateServerlessModal";

interface Props {
  client: ForgeHubClient;
  activeEndpointId: string;
}

type SubTab = "compute" | "logs" | "volumes";

export default function RunpodControlCenterView({ client, activeEndpointId }: Props) {
  const t = useT();
  const [tab, setTab] = useState<SubTab>("compute");
  const [endpoints, setEndpoints] = useState<RunpodEndpoint[]>([]);
  const [volumes, setVolumes] = useState<Array<{ id: string; name: string; datacenter?: string; dataCenterId?: string; size?: number; storageTier?: string }>>([]);
  const [logs, setLogs] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [volName, setVolName] = useState("");
  const [volSize, setVolSize] = useState("100");
  const [volDc, setVolDc] = useState("EU-RO-1");
  const [createPodOpen, setCreatePodOpen] = useState(false);
  const [createPodCpu, setCreatePodCpu] = useState(false);
  const [createServerlessOpen, setCreateServerlessOpen] = useState(false);
  const [logFilter, setLogFilter] = useState("");
  const [streamingLogs, setStreamingLogs] = useState(false);
  const logEsRef = useRef<EventSource | null>(null);
  const [updProfiles, setUpdProfiles] = useState("core,mmh3");
  const [updMissingOnly, setUpdMissingOnly] = useState(true);
  const [updDryRun, setUpdDryRun] = useState(false);
  const [updPruneModels, setUpdPruneModels] = useState(false);
  const [updCleanCache, setUpdCleanCache] = useState(false);
  const [prepStatus, setPrepStatus] = useState<unknown>(null);

  useEffect(() => {
    return () => {
      logEsRef.current?.close();
      logEsRef.current = null;
    };
  }, []);

  const toggleLogStream = () => {
    if (streamingLogs) {
      logEsRef.current?.close();
      logEsRef.current = null;
      setStreamingLogs(false);
      return;
    }
    if (!/^https?:\/\//i.test(activeEndpointId)) return;
    const es = new EventSource(client.podLogsStreamUrl(activeEndpointId));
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
      es.close();
      logEsRef.current = null;
      setStreamingLogs(false);
    };
    logEsRef.current = es;
    setStreamingLogs(true);
  };

  const handleUpdateModels = async () => {
    if (!/^https?:\/\//i.test(activeEndpointId)) return;
    setErr("");
    setMsg("");
    try {
      await client.triggerPodModelUpdate({
        endpoint_id: activeEndpointId,
        profiles: updProfiles,
        missing_only: updMissingOnly,
        dry_run: updDryRun,
        prune_models: updPruneModels,
        clean_cache: updCleanCache,
      });
      setMsg("Model update started");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const refreshAll = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const [epRes, volRes] = await Promise.all([
        client.getRunpodEndpoints({ includeStopped: true }),
        client.listRunpodVolumes().catch(() => ({ volumes: [] })),
      ]);
      setEndpoints(epRes.endpoints);
      setVolumes(volRes.volumes);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [client]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const loadLogs = async () => {
    if (!/^https?:\/\//i.test(activeEndpointId)) return;
    setErr("");
    try {
      const res = await client.getPodLogs(activeEndpointId, 200);
      setLogs(res.lines || []);
      setPrepStatus(res.prep ?? null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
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
    try {
      await client.createRunpodVolume({
        name: volName.trim(),
        size_gb: parseInt(volSize, 10) || 100,
        datacenter_id: volDc.trim() || "EU-RO-1",
      });
      setVolName("");
      setMsg("Volume created");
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
            variant="ghost"
            onClick={() => {
              setCreatePodCpu(false);
              setCreatePodOpen(true);
            }}
          >
            {t.runpodNewPod}
          </Button>
          <Button type="button" variant="ghost" onClick={() => setCreateServerlessOpen(true)}>
            {t.runpodNewServerless}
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

      <div className="flex-1 overflow-y-auto p-5">
        {tab === "compute" && (
          <div className="grid gap-3 md:grid-cols-2">
            {endpoints.map((ep) => {
              const isPod = ep.kind === "pod";
              const isStopped = isPod && ep.status && ep.status !== "RUNNING";
              return (
                <div key={ep.id} className="space-y-2 rounded-xl border border-border bg-panel p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      {isPod ? <Server size={14} className="text-accent" /> : <Cpu size={14} className="text-accent" />}
                      <span className="truncate text-[13px] font-semibold text-text">{ep.name || ep.id}</span>
                    </div>
                    <Badge tone={isStopped ? "muted" : "accent"}>{ep.status || ep.kind || "serverless"}</Badge>
                  </div>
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
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {tab === "logs" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[12px] text-muted">
                <Terminal size={14} />
                <span>{activeEndpointId || "No active Pod"}</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <TextInput
                  value={logFilter}
                  onChange={(e) => setLogFilter(e.target.value)}
                  placeholder="Filter logs..."
                  className="w-40 py-1 text-[11px]"
                />
                <Button type="button" variant="ghost" onClick={toggleLogStream}>
                  {streamingLogs ? "Stop stream" : t.runpodLiveStream}
                </Button>
                <Button type="button" variant="ghost" onClick={() => void loadLogs()}>
                  <RefreshCw size={12} /> Refresh
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => void navigator.clipboard?.writeText(logs.join("\n"))}
                >
                  Copy
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    const blob = new Blob([logs.join("\n")], { type: "text/plain" });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = "comfy.log";
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                >
                  Download
                </Button>
              </div>
            </div>
            {prepStatus != null && (
              <div className="rounded-lg border border-border bg-panel px-3 py-1.5 font-mono text-[10px] text-muted">
                PREP_STATUS: {JSON.stringify(prepStatus)}
              </div>
            )}
            <pre className="max-h-[45vh] overflow-auto rounded-xl border border-border bg-black/60 p-3 font-mono text-[11px] leading-relaxed text-zinc-200">
              {(() => {
                const filtered = logFilter.trim()
                  ? logs.filter((l) => l.toLowerCase().includes(logFilter.trim().toLowerCase()))
                  : logs;
                return filtered.length > 0 ? filtered.join("\n") : "No logs loaded.";
              })()}
            </pre>

            <div className="space-y-2 rounded-xl border border-border bg-panel p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-text">{t.runpodUpdateModels}</span>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setCreatePodCpu(true);
                    setCreatePodOpen(true);
                  }}
                >
                  {t.runpodCpuMaintPod}
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted">
                <TextInput
                  value={updProfiles}
                  onChange={(e) => setUpdProfiles(e.target.value)}
                  placeholder="core,mmh3"
                  className="w-40 py-1 font-mono text-[11px]"
                />
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={updMissingOnly} onChange={(e) => setUpdMissingOnly(e.target.checked)} />
                  <span>--missing-only</span>
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={updDryRun} onChange={(e) => setUpdDryRun(e.target.checked)} />
                  <span>--dry-run</span>
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={updPruneModels} onChange={(e) => setUpdPruneModels(e.target.checked)} />
                  <span>--prune-models</span>
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={updCleanCache} onChange={(e) => setUpdCleanCache(e.target.checked)} />
                  <span>--clean-cache</span>
                </label>
                <Button type="button" variant="primary" onClick={() => void handleUpdateModels()}>
                  {t.runpodUpdateModels}
                </Button>
              </div>
            </div>
          </div>
        )}

        {tab === "volumes" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-panel p-3">
              <TextInput value={volName} onChange={(e) => setVolName(e.target.value)} placeholder="Volume name" className="w-44" />
              <TextInput type="number" value={volSize} onChange={(e) => setVolSize(e.target.value)} placeholder="GB" className="w-24" />
              <TextInput value={volDc} onChange={(e) => setVolDc(e.target.value)} placeholder="EU-RO-1" className="w-28" />
              <Button type="button" variant="primary" onClick={() => void handleCreateVolume()}>
                + Create Volume
              </Button>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {volumes.map((v) => (
                <div key={v.id} className="rounded-xl border border-border bg-panel p-3">
                  <div className="flex items-center gap-2 text-[12px] font-semibold text-text">
                    <HardDrive size={13} className="text-accent" />
                    <span>{v.name || v.id}</span>
                  </div>
                  <div className="mt-1 text-[11px] text-muted">
                    {v.size != null ? `${v.size} GB` : "—"} · {v.dataCenterId || v.datacenter || "—"}
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-faint">{v.id}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <CreatePodModal
        open={createPodOpen}
        client={client}
        defaultCpuMaintenance={createPodCpu}
        onClose={() => setCreatePodOpen(false)}
        onCreated={() => void refreshAll()}
      />
      <CreateServerlessModal
        open={createServerlessOpen}
        client={client}
        onClose={() => setCreateServerlessOpen(false)}
        onCreated={() => void refreshAll()}
      />
    </div>
  );
}
