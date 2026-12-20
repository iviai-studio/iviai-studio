import { useRef } from "react";
import { Download, Square, X } from "lucide-react";
import type { ForgeHubClient, JobProgress } from "../api";
import { useT } from "../i18n";
import { Button } from "./ui";

interface Props {
  open: boolean;
  jobId: string;
  client: ForgeHubClient;
  progress?: JobProgress | null;
  texts?: Record<string, string>;
  onClose: () => void;
  onCancelJob: (jobId: string) => void;
}

export default function LivePreviewModal({
  open,
  jobId,
  client,
  progress,
  texts,
  onClose,
  onCancelJob,
}: Props) {
  const t = useT();
  const previewVideoTimeRef = useRef(0);
  const previewVideoMutedRef = useRef(true);
  const previewVideoJobIdRef = useRef<string | null>(null);
  if (!open) return null;

  const preview = progress?.preview;
  const src = preview?.seq ? client.previewUrl(jobId, preview.seq, false) : "";
  const downloadHref = preview?.seq ? client.previewUrl(jobId, preview.seq, true) : "";
  const pct = progress?.progress_pct;
  const mergedTexts = { ...(progress?.early_texts || {}), ...(texts || {}) };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border-strong bg-bg-elev shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-text">{t.livePreviewTitle}</div>
            {progress?.message && (
              <div className="truncate text-[11px] text-muted">{progress.message}</div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted hover:bg-panel-hover hover:text-text"
          >
            <X size={16} />
          </button>
        </div>

        {pct != null && (
          <div className="h-1 w-full bg-bg">
            <div
              className="h-full bg-accent transition-[width] duration-300"
              style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
            />
          </div>
        )}

        <div className="flex h-[55vh] min-h-[320px] items-center justify-center bg-black/40 p-4">
          {!src ? (
            <div className="text-[12px] text-muted">{t.livePreviewEmpty}</div>
          ) : preview?.media_type === "video" ? (
            <video
              key={preview.seq}
              src={src}
              controls
              autoPlay
              loop
              muted
              playsInline
              onTimeUpdate={(e) => {
                previewVideoJobIdRef.current = jobId;
                previewVideoTimeRef.current = e.currentTarget.currentTime;
              }}
              onVolumeChange={(e) => {
                previewVideoMutedRef.current = e.currentTarget.muted;
              }}
              onLoadedMetadata={(e) => {
                const el = e.currentTarget;
                el.muted = previewVideoMutedRef.current;
                if (previewVideoJobIdRef.current !== jobId) {
                  previewVideoJobIdRef.current = jobId;
                  previewVideoTimeRef.current = 0;
                  return;
                }
                const saved = previewVideoTimeRef.current;
                if (saved > 0 && Number.isFinite(el.duration) && saved < el.duration - 0.3) {
                  el.currentTime = saved;
                }
              }}
              className="h-full w-full rounded-lg object-contain"
            />
          ) : (
            <img
              src={src}
              alt={t.livePreviewTitle}
              className="h-full w-full rounded-lg object-contain"
            />
          )}
        </div>

        {Object.keys(mergedTexts).length > 0 && (
          <div className="max-h-28 overflow-y-auto border-t border-border bg-panel/60 px-4 py-2 text-[11px] text-muted">
            {Object.entries(mergedTexts).map(([k, v]) => (
              <div key={k} className="truncate">
                <span className="font-semibold text-text">{k}:</span> {v}
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3">
          {downloadHref ? (
            <a
              href={downloadHref}
              download
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-panel px-3 py-1.5 text-[11px] font-medium text-text hover:bg-panel-hover"
            >
              <Download size={13} />
              {t.livePreviewDownload}
            </a>
          ) : (
            <span />
          )}

          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              onCancelJob(jobId);
              onClose();
            }}
            className="border-danger/50 bg-danger/15 px-3 py-1.5 text-[11px] font-semibold text-danger hover:bg-danger/25"
          >
            <Square size={12} />
            {t.livePreviewAbort}
          </Button>
        </div>
      </div>
    </div>
  );
}
