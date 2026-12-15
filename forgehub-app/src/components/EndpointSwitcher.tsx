import clsx from "clsx";
import { AlertTriangle, Check, ChevronsUpDown, RefreshCw, Settings } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ForgeHubClient, ForgeHubSettings, RunpodEndpoint } from "../api";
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
  compact?: boolean;
}

export default function EndpointSwitcher({
  client,
  endpointId,
  onEndpointChanged,
  onOpenRunpodSettings,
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
  const [error, setError] = useState("");
  const [metaMap, setMetaMap] = useState<Record<string, CachedEndpointMeta>>(loadCachedEndpointMeta);

  const normalizedCurrent = useMemo(() => normalizeEndpointId(endpointId), [endpointId]);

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
        const { endpoints: eps, warnings: warns } = await client.getRunpodEndpoints();
        if (reqId !== reqIdRef.current) return;
        setEndpoints(eps);
        setWarnings(warns ?? []);
        mergeEndpointsIntoCache(eps);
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
    [client, mergeEndpointsIntoCache],
  );

  // Resolve friendly name silently in background when an unknown endpointId is active.
  useEffect(() => {
    if (!normalizedCurrent) return;
    if (metaMap[normalizedCurrent]?.name) return;
    if (bgAttemptedIdRef.current === normalizedCurrent) return;
    bgAttemptedIdRef.current = normalizedCurrent;
    void refreshEndpoints({ silent: true });
  }, [normalizedCurrent, metaMap, refreshEndpoints]);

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
    const targetNorm = normalizeEndpointId(ep.id);
    if (targetNorm === normalizedCurrent) {
      setOpen(false);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const patch: Partial<ForgeHubSettings> = {
        runpod_endpoint_id: ep.id,
      };
      if (ep.networkVolumeId) {
        patch.runpod_s3_bucket = ep.networkVolumeId;
      }
      if (ep.datacenter) {
        patch.runpod_s3_datacenter = ep.datacenter.toLowerCase();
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
    const label = ep.name || ep.id;
    const details: string[] = [];
    if (ep.gpus) details.push(ep.gpus);
    if (!isPod && ep.workers != null) details.push(`max ${ep.workers}w`);

    return (
      <button
        key={ep.id}
        type="button"
        disabled={saving}
        onClick={() => void handleSelect(ep)}
        title={ep.id}
        className={clsx(
          "flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition-colors disabled:opacity-50",
          isSelected
            ? "bg-accent/15 text-text ring-1 ring-accent/50"
            : "text-muted hover:bg-panel-hover hover:text-text",
        )}
      >
        <span
          className={clsx(
            "mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full",
            isSelected ? "bg-success shadow-[0_0_6px_rgb(52_211_153/0.7)]" : "bg-faint/60",
          )}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="min-w-0 flex-1 truncate text-[12px] font-medium leading-tight text-text">
              {label}
            </span>
            {isPod && ep.port8000 === false && (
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
            endpointId
              ? "bg-success shadow-[0_0_8px_rgb(52_211_153/0.6)]"
              : "bg-danger shadow-[0_0_8px_rgb(255_92_108/0.6)]",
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
