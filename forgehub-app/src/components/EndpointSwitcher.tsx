import clsx from "clsx";
import { AlertTriangle, Check, ChevronsUpDown, ExternalLink, Play, RefreshCw, RotateCw, Settings, Square, Terminal, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ForgeHubClient, ForgeHubSettings, PodActionType, RunpodEndpoint, RunpodPlatformHealth } from "../api";
import { useT } from "../i18n";

const ENDPOINT_META_STORAGE_KEY = "forgehub.endpointNames";

interface CachedEndpointMeta {
  name: string;
  kind?: "pod" | "serverless";
}

function normalizeEndpointId(id: string): string {
  return (id || "").trim().replace(/\/+$/, "");
}

function inferKind(id: string): "pod" | "serverless" | "" {
  const trimmed = normalizeEndpointId(id);
  if (!trimmed) return "";
  return /^https?:\/\//i.test(trimmed) ? "pod" : "serverless";
}

function loadCachedEndpointMeta(): Record<string, CachedEndpointMeta> {
  try {
    const raw = localStorage.getItem(ENDPOINT_META_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, CachedEndpointMeta> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== "object") continue;
      const entry = value as Partial<CachedEndpointMeta>;
      if (typeof entry.name === "string" && entry.name.trim()) {
        out[normalizeEndpointId(key)] = {
          name: entry.name.trim(),
          kind: entry.kind === "pod" || entry.kind === "serverless" ? entry.kind : undefined,
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

function saveCachedEndpointMeta(map: Record<string, CachedEndpointMeta>): void {
  try {
    localStorage.setItem(ENDPOINT_META_STORAGE_KEY, JSON.stringify(map));
  } catch {
    /* ignore storage quota / privacy errors */
  }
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
  return (body || raw).replace(/^Error:\s*/, "").slice(0, 180);
}

interface Props {
  client: ForgeHubClient;
  endpointId: string;
  onEndpointChanged: (endpointId: string, settings?: ForgeHubSettings) => void;
  onOpenRunpodSettings: () => void;
  onOpenRunpodCenter?: () => void;
  onActivePodCostChange?: (costPerHr: number | null) => void;
  compact?: boolean;
}

export default function EndpointSwitcher({
  client,
  endpointId,
  onEndpointChanged,
  onOpenRunpodSettings,
  onOpenRunpodCenter,
  onActivePodCostChange,
  compact = false,
}: Props) {
  const t = useT();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const reqIdRef = useRef(0);
  const bgAttemptedIdRef = useRef<string>("");

  const [open, setOpen] = useState(false);
  const [endpoints, setEndpoints] = useState<RunpodEndpoint[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actingPodId, setActingPodId] = useState<string>("");
  const [error, setError] = useState("");
  const [health, setHealth] = useState<RunpodPlatformHealth | null>(null);
  const [metaMap, setMetaMap] = useState<Record<string, CachedEndpointMeta>>(loadCachedEndpointMeta);

  const normalizedCurrent = useMemo(() => normalizeEndpointId(endpointId), [endpointId]);

  useEffect(() => {
    if (!onActivePodCostChange) return;
    const active = endpoints.find((ep) => normalizeEndpointId(ep.id) === normalizedCurrent);
    const cost = active && active.kind === "pod" && typeof active.costPerHr === "number" && active.costPerHr > 0
      ? active.costPerHr
      : null;
    onActivePodCostChange(cost);
  }, [endpoints, normalizedCurrent, onActivePodCostChange]);

  const handleFreeVram = useCallback(
    async (podUrl: string, podId: string) => {
      setActingPodId(podId);
      setError("");
      try {
        await client.freePodVram(podUrl);
        if (normalizeEndpointId(podUrl) === normalizedCurrent) {
          const nextHealth = await client.getRunpodEndpointHealth(podUrl, true).catch(() => null);
          if (nextHealth) setHealth(nextHealth);
        }
      } catch (e) {
        setError(extractApiError(e));
      } finally {
        setActingPodId("");
      }
    },
    [client, normalizedCurrent],
  );

  const mergeEndpointsIntoCache = useCallback((eps: RunpodEndpoint[]) => {
    if (eps.length === 0) return;
    setMetaMap((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const ep of eps) {
        const key = normalizeEndpointId(ep.id);
        const name = (ep.name || "").trim();
        if (!key || !name) continue;
        const kind = ep.kind === "pod" || ep.kind === "serverless" ? ep.kind : inferKind(key) || undefined;
        const existing = next[key];
        if (!existing || existing.name !== name || existing.kind !== kind) {
          next[key] = { name, kind };
          changed = true;
        }
      }
      if (changed) saveCachedEndpointMeta(next);
      return changed ? next : prev;
    });
  }, []);

  const refreshEndpoints = useCallback(
    async (opts?: { silent?: boolean }) => {
      const silent = Boolean(opts?.silent);
      const reqId = ++reqIdRef.current;
      if (!silent) {
        setLoading(true);
        setError("");
      }
      try {
        const { endpoints: eps, warnings: warns } = await client.getRunpodEndpoints({ includeStopped: true });
        if (reqId !== reqIdRef.current) return;
        setEndpoints(eps);
        setWarnings(warns ?? []);
        mergeEndpointsIntoCache(eps);
        if (
          normalizedCurrent &&
          (warns ?? []).length === 0 &&
          !eps.some((e) => normalizeEndpointId(e.id) === normalizedCurrent)
        ) {
          void client.saveSettings({ runpod_endpoint_id: "" }).catch(() => {});
          onEndpointChanged("");
        }
      } catch (err) {
        if (reqId !== reqIdRef.current) return;
        if (!silent) {
          setEndpoints([]);
          setWarnings([]);
          setError(extractApiError(err));
        }
      } finally {
        if (!silent && reqId === reqIdRef.current) {
          setLoading(false);
        }
      }
    },
    [client, mergeEndpointsIntoCache, normalizedCurrent, onEndpointChanged],
  );

  // Poll endpoint health every 15s while tab is visible.
  useEffect(() => {
    if (!normalizedCurrent) {
      setHealth(null);
      return;
    }
    let cancelled = false;
    const poll = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await client.getRunpodEndpointHealth(normalizedCurrent);
        if (!cancelled) setHealth(res);
      } catch {
        /* ignore transient poll errors */
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 15000);
    const onVis = () => {
      if (document.visibilityState === "visible") void poll();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [client, normalizedCurrent]);

  // Verify active endpoint against live RunPod list on startup/change.
  useEffect(() => {
    if (!normalizedCurrent) return;
    if (bgAttemptedIdRef.current === normalizedCurrent) return;
    bgAttemptedIdRef.current = normalizedCurrent;
    void refreshEndpoints({ silent: true });
  }, [normalizedCurrent, refreshEndpoints]);

  // Close popover on outside click or Escape key.
  useEffect(() => {
    if (!open) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const handleToggle = () => {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    void refreshEndpoints();
  };

  const handleSelect = async (ep: RunpodEndpoint) => {
    if (saving) return;
    const isPod = ep.kind === "pod";
    const isStopped = isPod && ep.status && ep.status !== "RUNNING";
    if (isStopped) return;
    const targetNorm = normalizeEndpointId(ep.id);
    if (targetNorm === normalizedCurrent) {
      setOpen(false);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const curSettings = await client.getSettings().catch(() => null);
      const s3Mode = curSettings?.runpod_s3_mode ?? "auto";
      const patch: Partial<ForgeHubSettings> = {
        runpod_endpoint_id: ep.id,
      };
      if (s3Mode === "auto") {
        if (ep.networkVolumeId) {
          patch.runpod_s3_bucket = ep.networkVolumeId;
        }
        if (ep.datacenter) {
          patch.runpod_s3_datacenter = ep.datacenter.toLowerCase();
        }
      }
      const saved = await client.saveSettings(patch);
      mergeEndpointsIntoCache([ep]);
      onEndpointChanged(saved.runpod_endpoint_id, saved);
      setOpen(false);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handlePodAction = async (podId: string, action: PodActionType) => {
    if (!podId || actingPodId) return;
    setActingPodId(podId);
    setError("");
    try {
      await client.podAction(podId, action);
      await refreshEndpoints({ silent: true });
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setActingPodId("");
    }
  };

  const handlePodAutoStop = async (podId: string, hoursFromNow: number | null) => {
    if (!podId || actingPodId) return;
    setActingPodId(podId);
    setError("");
    try {
      const stopAt =
        hoursFromNow === null
          ? null
          : new Date(Date.now() + hoursFromNow * 3600 * 1000).toISOString();
      await client.updatePod(podId, { stop_at: stopAt });
      await refreshEndpoints({ silent: true });
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setActingPodId("");
    }
  };

  const currentMeta = normalizedCurrent ? metaMap[normalizedCurrent] : undefined;
  const currentKind = currentMeta?.kind || inferKind(normalizedCurrent);
  const displayName = currentMeta?.name || endpointId || t.endpointNotSet;
  const hasFriendlyName = Boolean(currentMeta?.name);

  const podEndpoints = useMemo(() => endpoints.filter((ep) => ep.kind === "pod"), [endpoints]);
  const serverlessEndpoints = useMemo(() => endpoints.filter((ep) => ep.kind !== "pod"), [endpoints]);
  const currentInList = useMemo(
    () => Boolean(normalizedCurrent) && endpoints.some((ep) => normalizeEndpointId(ep.id) === normalizedCurrent),
    [endpoints, normalizedCurrent],
  );

  const renderEndpointItem = (ep: RunpodEndpoint) => {
    const isSelected = normalizeEndpointId(ep.id) === normalizedCurrent;
    const isPod = ep.kind === "pod";
    const isStopped = isPod && Boolean(ep.status && ep.status !== "RUNNING");
    const podId = ep.podId || "";
    const label = ep.name || ep.id;
    const details: string[] = [];
    if (ep.gpus) details.push(ep.gpus);
    if (isPod) {
      if (ep.costPerHr != null) details.push(`$${ep.costPerHr.toFixed(2)}/h`);
      if (ep.status) details.push(ep.status);
    } else {
      if (ep.workers != null) {
        details.push(ep.workersMin != null ? `${ep.workersMin}-${ep.workers}w` : `max ${ep.workers}w`);
      }
      if (ep.idleTimeout != null) details.push(`${ep.idleTimeout}s`);
      if (isSelected && health?.kind === "serverless" && health.reachable && health.jobs?.inQueue != null) {
        details.push(`Q${health.jobs.inQueue}`);
      }
    }

    return (
      <div
        key={ep.id}
        className={clsx(
          "rounded-lg px-2.5 py-2 transition-colors",
          isSelected
            ? "bg-accent/15 text-text ring-1 ring-accent/50"
            : isStopped
              ? "bg-panel/30 text-faint"
              : "text-muted hover:bg-panel-hover hover:text-text",
        )}
      >
        <button
          type="button"
          disabled={saving || isStopped}
          onClick={() => void handleSelect(ep)}
          title={isStopped ? t.runpodPodStoppedHint : ep.id}
          className="flex w-full items-start gap-2 text-left disabled:cursor-not-allowed disabled:opacity-65"
        >
          <span
            className={clsx(
              "mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full",
              isSelected
                ? "bg-success shadow-[0_0_6px_rgb(52_211_153/0.7)]"
                : isStopped
                  ? "bg-danger/70"
                  : "bg-faint/60",
            )}
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="min-w-0 flex-1 truncate text-[12px] font-medium leading-tight text-text">
                {label}
              </span>
              {isPod && ep.port8000 === false && !isStopped && (
                <span className="shrink-0 rounded border border-amber-400/35 bg-amber-400/10 px-1 py-0.2 text-[9px] font-semibold text-amber-300">
                  no :8000
                </span>
              )}
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-faint">
              {details.length > 0 && <span className="truncate">{details.join(" · ")}</span>}
              {details.length > 0 && <span className="shrink-0 opacity-50">•</span>}
              <span className="truncate font-mono opacity-80">{ep.id}</span>
            </div>
          </div>
          {isSelected && <Check size={13} className="mt-0.5 shrink-0 text-accent" />}
        </button>

        {isPod && podId && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1 pl-3.5">
            {isStopped ? (
              <button
                type="button"
                disabled={actingPodId === podId}
                onClick={() => void handlePodAction(podId, "start")}
                className="inline-flex items-center gap-1 rounded border border-success/40 bg-success/10 px-1.5 py-0.5 text-[9px] font-semibold text-success hover:bg-success/20 disabled:opacity-50"
              >
                <Play size={9} />
                {t.runpodPodStart}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={actingPodId === podId}
                  onClick={() => void handlePodAction(podId, "stop")}
                  className="inline-flex items-center gap-1 rounded border border-danger/40 bg-danger/10 px-1.5 py-0.5 text-[9px] font-semibold text-danger hover:bg-danger/20 disabled:opacity-50"
                >
                  <Square size={9} />
                  {t.runpodPodStop}
                </button>
                <button
                  type="button"
                  disabled={actingPodId === podId}
                  onClick={() => void handlePodAction(podId, "restart")}
                  className="inline-flex items-center gap-1 rounded border border-border bg-panel px-1.5 py-0.5 text-[9px] font-semibold text-muted hover:text-text disabled:opacity-50"
                >
                  <RotateCw size={9} />
                  {t.runpodPodRestart}
                </button>
                <button
                  type="button"
                  disabled={actingPodId === podId}
                  onClick={() => void handlePodAutoStop(podId, 1)}
                  className="rounded border border-border bg-panel px-1.5 py-0.5 text-[9px] text-muted hover:text-text disabled:opacity-50"
                >
                  +1h
                </button>
                <button
                  type="button"
                  disabled={actingPodId === podId}
                  onClick={() => void handlePodAutoStop(podId, 2)}
                  className="rounded border border-border bg-panel px-1.5 py-0.5 text-[9px] text-muted hover:text-text disabled:opacity-50"
                >
                  +2h
                </button>
                {ep.stopAt && (
                  <button
                    type="button"
                    disabled={actingPodId === podId}
                    onClick={() => void handlePodAutoStop(podId, null)}
                    className="rounded border border-amber-400/40 bg-amber-400/10 px-1.5 py-0.5 text-[9px] text-amber-300 hover:bg-amber-400/20 disabled:opacity-50"
                  >
                    {t.runpodPodClearAutoStop}
                  </button>
                )}
                <button
                  type="button"
                  disabled={actingPodId === podId}
                  onClick={() => void handleFreeVram(ep.id, podId)}
                  className="inline-flex items-center gap-0.5 rounded border border-border bg-panel px-1.5 py-0.5 text-[9px] text-muted hover:text-text disabled:opacity-50"
                >
                  <Trash2 size={8} />
                  {t.runpodFreeVram}
                </button>
                <a
                  href={`https://${podId}-8188.proxy.runpod.net`}
                  target="_blank"
                  rel="noreferrer"
                  className="ml-auto inline-flex items-center gap-0.5 text-[9px] text-accent hover:underline"
                >
                  <span>{t.runpodOpenComfyUi}</span>
                  <ExternalLink size={8} />
                </a>
              </>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div ref={containerRef} className="relative">
      {open && (
        <div
          role="listbox"
          aria-label={t.switchEndpoint}
          className="absolute bottom-full left-0 z-50 mb-2 w-[320px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-border-strong bg-bg-elev shadow-[0_12px_36px_rgb(0_0_0/0.55)] backdrop-blur-md"
        >
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <span className="text-[11px] font-semibold tracking-wide text-text">
              {t.switchEndpoint}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void refreshEndpoints()}
                disabled={loading || saving}
                title={t.refreshEndpoints}
                aria-label={t.refreshEndpoints}
                className="flex items-center gap-1 rounded-md px-1.5 py-1 text-[10px] font-medium text-muted transition-colors hover:bg-panel-hover hover:text-text disabled:opacity-50"
              >
                <RefreshCw size={11} className={loading ? "animate-spin" : ""} />
                <span>{t.refreshEndpoints}</span>
              </button>
              {onOpenRunpodCenter && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenRunpodCenter();
                  }}
                  title={t.modeRunpod}
                  aria-label={t.modeRunpod}
                  className="rounded-md p-1 text-muted transition-colors hover:bg-panel-hover hover:text-text"
                >
                  <Terminal size={12} />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenRunpodSettings();
                }}
                title={t.openRunpodSettings}
                aria-label={t.openRunpodSettings}
                className="rounded-md p-1 text-muted transition-colors hover:bg-panel-hover hover:text-text"
              >
                <Settings size={12} />
              </button>
            </div>
          </div>

          <div className="max-h-[300px] overflow-y-auto p-2">
            {loading && endpoints.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-6 text-[11px] text-muted">
                <RefreshCw size={13} className="animate-spin text-accent" />
                <span>{t.detecting}</span>
              </div>
            ) : error ? (
              <div className="space-y-2 rounded-lg border border-danger/30 bg-danger/10 p-2.5 text-[11px] text-danger">
                <div className="flex items-start gap-1.5">
                  <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                  <span className="break-words">{error}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenRunpodSettings();
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-panel px-2 py-1 text-[10px] font-semibold text-text transition-colors hover:border-accent/50 hover:text-accent"
                >
                  <Settings size={10} />
                  <span>{t.openRunpodSettings}</span>
                </button>
              </div>
            ) : endpoints.length === 0 ? (
              <div className="space-y-2 py-5 text-center text-[11px] text-faint">
                <div>{t.noEndpoints}</div>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenRunpodSettings();
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-panel px-2.5 py-1 text-[10px] font-semibold text-text transition-colors hover:border-accent/50 hover:text-accent"
                >
                  <Settings size={10} />
                  <span>{t.openRunpodSettings}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {podEndpoints.length > 0 && (
                  <div className="space-y-0.5">
                    <div className="px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-faint">
                      Pods ({podEndpoints.length})
                    </div>
                    {podEndpoints.map(renderEndpointItem)}
                  </div>
                )}
                {serverlessEndpoints.length > 0 && (
                  <div className="space-y-0.5">
                    <div className="px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-faint">
                      Serverless ({serverlessEndpoints.length})
                    </div>
                    {serverlessEndpoints.map(renderEndpointItem)}
                  </div>
                )}
                {normalizedCurrent && !currentInList && (
                  <div
                    title={endpointId}
                    className="rounded-lg border border-border bg-panel/60 px-2.5 py-1.5 text-[10px] text-faint"
                  >
                    <div>{t.endpointNotInList}</div>
                    <div className="mt-0.5 truncate font-mono text-muted">{endpointId}</div>
                  </div>
                )}
              </div>
            )}
          </div>

          {warnings.length > 0 && (
            <div className="border-t border-border bg-panel/50 px-3 py-1.5 text-[10px] text-amber-300/90">
              {warnings.join("; ").slice(0, 160)}
            </div>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={open}
        aria-haspopup="listbox"
        title={endpointId || t.endpointNotSet}
        className={clsx(
          compact
            ? "group flex h-5 max-w-[320px] items-center gap-1.5 rounded px-2 py-0 text-left text-[11px] transition-colors"
            : "group flex w-full items-center gap-2 rounded-lg border bg-panel px-3 py-2 text-left text-[11px] transition-colors",
          compact
            ? open
              ? "bg-panel-hover text-text"
              : "bg-transparent hover:bg-panel-hover"
            : open
              ? "border-accent/60 bg-panel-hover"
              : "border-border hover:border-accent/50 hover:bg-panel-hover",
        )}
      >
        <span
          className={clsx(
            "h-1.5 w-1.5 shrink-0 rounded-full",
            !endpointId
              ? "bg-danger shadow-[0_0_8px_rgb(255_92_108/0.6)]"
              : health?.reachable === false
                ? "bg-danger shadow-[0_0_8px_rgb(255_92_108/0.6)]"
                : (health?.workers?.throttled ?? 0) > 0
                  ? "bg-danger shadow-[0_0_8px_rgb(255_92_108/0.6)]"
                  : (health?.workers?.initializing ?? 0) > 0
                    ? "bg-amber-400 shadow-[0_0_8px_rgb(251_191_36/0.6)]"
                    : "bg-success shadow-[0_0_8px_rgb(52_211_153/0.6)]",
          )}
        />
        <span className="shrink-0 text-faint">
          {currentKind || "endpoint"}
        </span>
        <span
          className={clsx(
            "min-w-0 flex-1 truncate",
            hasFriendlyName ? "font-medium text-text" : "font-mono text-muted",
          )}
        >
          {displayName}
        </span>
        {health && health.kind === "serverless" && health.reachable && (
          <span className="hidden shrink-0 font-mono text-[10px] text-faint sm:inline">
            {(health.workers?.ready ?? 0) + (health.workers?.idle ?? 0)}/{health.workers?.running ?? 0}/Q{health.jobs?.inQueue ?? 0}
          </span>
        )}
        {health && health.kind === "pod" && health.reachable && (() => {
          const activePod = endpoints.find((ep) => normalizeEndpointId(ep.id) === normalizedCurrent);
          return activePod?.stopAt ? (
            <span
              title={`Auto-stop: ${activePod.stopAt}`}
              className="hidden shrink-0 rounded bg-amber-400/15 px-1 py-0.2 font-mono text-[9px] text-amber-300 sm:inline"
            >
              auto-stop
            </span>
          ) : null;
        })()}
        {health && health.kind === "pod" && health.reachable && health.system?.vram_total_mb && health.system?.vram_free_mb != null && (() => {
          const totalGb = health.system.vram_total_mb / 1024;
          const usedGb = (health.system.vram_total_mb - health.system.vram_free_mb) / 1024;
          const pct = (usedGb / totalGb) * 100;
          return (
            <span
              title={health.system.gpu_name || "Pod VRAM"}
              className={clsx(
                "hidden shrink-0 font-mono text-[10px] sm:inline",
                pct > 95 ? "text-danger" : pct > 85 ? "text-amber-300" : "text-faint",
              )}
            >
              VRAM {usedGb.toFixed(1)}/{totalGb.toFixed(0)}G
            </span>
          );
        })()}
        {loading || saving ? (
          <RefreshCw size={11} className="shrink-0 animate-spin text-accent" />
        ) : (
          <ChevronsUpDown
            size={12}
            className="shrink-0 text-faint transition-colors group-hover:text-muted"
          />
        )}
      </button>
    </div>
  );
}
