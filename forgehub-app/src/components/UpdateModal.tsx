import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AlertTriangle, Download, ExternalLink, RefreshCw, ShieldCheck, X } from "lucide-react";

import { ForgehubBridge, ForgeHubClient, UpdateDownloadStatus, UpdateInfo } from "../api";
import { useT } from "../i18n";

interface Props {
  client: ForgeHubClient;
  update: UpdateInfo;
  hasActiveJobs: boolean;
  onClose: () => void;
  onIgnoreVersion: (version: string) => void;
}

export function UpdateModal({ client, update, hasActiveJobs, onClose, onIgnoreVersion }: Props) {
  const t = useT();
  const bridge = (window as { forgehub?: ForgehubBridge }).forgehub;

  const [status, setStatus] = useState<UpdateDownloadStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const appliedRef = useRef(false);

  const openExternal = (url?: string) => {
    if (!url) return;
    if (bridge?.openExternal) bridge.openExternal(url);
    else window.open(url, "_blank", "noopener,noreferrer");
  };

  useEffect(() => {
    if (!busy) return;
    let cancelled = false;
    const id = window.setInterval(async () => {
      try {
        const s = await client.getUpdateStatus();
        if (cancelled) return;
        setStatus(s);
        if (s.state === "ready" && !appliedRef.current) {
          appliedRef.current = true;
          const res = await client.applyUpdate();
          if (!res.ok) {
            setErr(res.error || "Failed to apply update");
            setBusy(false);
          } else {
            setRestarting(true);
          }
        } else if (s.state === "error") {
          setErr(s.error || "Update download failed");
          setBusy(false);
        }
      } catch {
        /* ignore transient poll error */
      }
    }, 400);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [busy, client]);

  useEffect(() => {
    if (!restarting) return;
    let cancelled = false;
    let sawDown = false;
    const startedAt = Date.now();
    const timer = window.setInterval(async () => {
      if (cancelled) return;
      try {
        const info = await client.checkForUpdates(false);
        if (cancelled) return;
        if (info.current === update.latest || (sawDown && info.current) || Date.now() - startedAt > 4000) {
          window.location.reload();
        }
      } catch {
        sawDown = true;
      }
    }, 1000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [restarting, client, update.latest]);

  const handleInstallNow = async () => {
    setErr(null);
    setBusy(true);
    appliedRef.current = false;
    try {
      const res = await client.startUpdateDownload();
      if (!res.ok) {
        setErr(res.error || "Failed to start update");
        setBusy(false);
        return;
      }
      if (res.status) setStatus(res.status);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to start update");
      setBusy(false);
    }
  };

  const pct = status ? Math.round((status.progress || 0) * 100) : 0;
  const stateLabel =
    status?.state === "verifying"
      ? t.updateVerifying
      : status?.state === "applying" || status?.state === "ready"
        ? t.updateRestarting
        : t.updateDownloading;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-bg-elev shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent/15 text-accent">
              <Download size={16} />
            </span>
            <div>
              <h2 className="text-[14px] font-bold text-text">
                IVIai Studio v{update.latest}
              </h2>
              <div className="text-[11px] text-muted">
                v{update.current} → v{update.latest}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-lg p-1.5 text-muted transition-colors hover:bg-bg hover:text-text disabled:opacity-40"
          >
            <X size={16} />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {hasActiveJobs && (
            <div className="flex items-start gap-2.5 rounded-xl border border-warning/40 bg-warning/10 p-3 text-[12px] text-warning">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <span>{t.updateActiveJobsWarning}</span>
            </div>
          )}

          {busy && status && (
            <div className="space-y-2 rounded-xl border border-border bg-bg/60 p-3.5">
              <div className="flex items-center justify-between text-[12px] font-medium text-text">
                <span className="flex items-center gap-2">
                  {status.state === "verifying" ? (
                    <ShieldCheck size={14} className="text-accent" />
                  ) : (
                    <RefreshCw size={14} className="animate-spin text-accent" />
                  )}
                  {stateLabel}
                </span>
                <span className="font-mono text-[11px] text-muted">{pct}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-border">
                <div
                  className="h-full bg-accent transition-all duration-200"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          )}

          {err && (
            <div className="rounded-xl border border-danger/40 bg-danger/10 p-3 text-[12px] text-danger">
              {err}
            </div>
          )}

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
              {t.updateWhatsNew}
            </div>
            <div className="prose prose-invert max-h-64 overflow-y-auto rounded-xl border border-border bg-bg/50 p-3.5 text-[12px] leading-relaxed text-text">
              {update.notes?.trim() ? (
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{update.notes}</ReactMarkdown>
              ) : (
                <p className="text-muted">{t.updateNoNotes}</p>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3.5">
          <div className="flex items-center gap-2">
            {update.latest && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  onIgnoreVersion(update.latest!);
                  onClose();
                }}
                className="rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-muted transition-colors hover:bg-bg hover:text-text disabled:opacity-40"
              >
                {t.updateIgnoreVersion}
              </button>
            )}
            <button
              type="button"
              onClick={() => openExternal(update.downloadUrl ?? update.releaseUrl)}
              className="flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-[11px] font-medium text-muted transition-colors hover:text-text"
            >
              <ExternalLink size={12} />
              {t.updateManualDownload}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="rounded-lg border border-border px-3 py-1.5 text-[12px] font-medium text-muted transition-colors hover:text-text disabled:opacity-40"
            >
              {t.updateLater}
            </button>
            {update.canSelfUpdate ? (
              <button
                type="button"
                disabled={busy}
                onClick={handleInstallNow}
                className="flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-accent-hover disabled:opacity-50"
              >
                <Download size={13} />
                {t.updateInstallNow}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openExternal(update.downloadUrl ?? update.releaseUrl)}
                className="flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-accent-hover"
              >
                <ExternalLink size={13} />
                {t.updateDownload}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
