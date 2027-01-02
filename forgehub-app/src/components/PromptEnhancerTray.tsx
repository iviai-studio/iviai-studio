import { AlertTriangle, Check, Eye, EyeOff, Loader2, Plus, RotateCcw, Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { EnhancerEntry } from "../hooks/usePromptEnhancer";
import { format, useT } from "../i18n";
import { TextArea } from "./ui";

interface Props {
  entry: EnhancerEntry | undefined;
  elapsedSec: number;
  currentText: string;
  onCancel: () => void;
  onApply: (finalText: string) => void;
  onAppend: (finalText: string) => void;
  onRetry: () => void;
  onDiscard: () => void;
  onRestoreOriginal: () => void;
}

export default function PromptEnhancerTray({
  entry,
  elapsedSec,
  currentText,
  onCancel,
  onApply,
  onAppend,
  onRetry,
  onDiscard,
  onRestoreOriginal,
}: Props) {
  const t = useT();
  const [draftSuggestion, setDraftSuggestion] = useState("");
  const [showOriginalInTray, setShowOriginalInTray] = useState(false);
  const [showAppliedOriginal, setShowAppliedOriginal] = useState(false);

  useEffect(() => {
    if (entry?.status === "ready") {
      setDraftSuggestion(entry.enhancedText ?? "");
      setShowOriginalInTray(false);
    }
  }, [entry?.requestId, entry?.status, entry?.enhancedText]);

  if (!entry) return null;

  if (entry.status === "running") {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 text-[11px] text-accent-hover">
        <span className="flex items-center gap-2">
          <Loader2 size={13} className="animate-spin shrink-0 text-accent" />
          <span>{format(t.enhancerRunningStatus, elapsedSec)}</span>
        </span>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1 rounded-md border border-border bg-bg-elev/80 px-2 py-0.5 text-[10.5px] font-medium text-muted transition-colors hover:border-danger/50 hover:text-danger"
        >
          <X size={11} />
          {t.enhancerCancel}
        </button>
      </div>
    );
  }

  if (entry.status === "error") {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-[11px] text-danger">
        <span className="min-w-0 flex-1 break-words">{entry.error}</span>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-bg-elev px-2 py-0.5 text-[10.5px] font-medium text-text hover:border-accent/50"
          >
            <RotateCcw size={10} />
            {t.enhancerRetryBtn}
          </button>
          <button
            type="button"
            onClick={onDiscard}
            className="rounded p-1 text-muted hover:text-text"
            title={t.enhancerDiscardBtn}
          >
            <X size={12} />
          </button>
        </div>
      </div>
    );
  }

  if (entry.status === "ready") {
    const hasConflict = currentText.trim() !== entry.snapshotText.trim();
    return (
      <div className="space-y-2 rounded-xl border border-accent/50 bg-bg-elev/70 p-3 shadow-[0_4px_20px_rgb(124_92_255/0.12)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-accent-hover">
            <Sparkles size={12} className="text-accent" />
            {t.enhancerReadyTitle}
            {entry.elapsedSec ? (
              <span className="font-mono text-[10px] font-normal text-faint">({entry.elapsedSec}s)</span>
            ) : null}
          </span>
          <button
            type="button"
            onClick={() => setShowOriginalInTray((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-panel px-2 py-0.5 text-[10px] font-medium text-muted hover:border-border-strong hover:text-text"
          >
            {showOriginalInTray ? <EyeOff size={10} /> : <Eye size={10} />}
            {showOriginalInTray ? t.enhancerHideOriginalBtn : t.enhancerViewOriginalBtn}
          </button>
        </div>

        {hasConflict && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-400/40 bg-amber-400/10 px-2.5 py-1.5 text-[11px] text-amber-200">
            <AlertTriangle size={12} className="shrink-0 text-amber-300" />
            <span>{t.enhancerConflictWarning}</span>
          </div>
        )}

        {showOriginalInTray && (
          <div className="space-y-1">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-faint">
              {t.enhancerOriginalLabel}
            </div>
            <div className="max-h-28 overflow-y-auto whitespace-pre-wrap rounded-lg border border-border bg-bg/70 px-2.5 py-1.5 text-[11.5px] leading-relaxed text-muted">
              {entry.snapshotText}
            </div>
          </div>
        )}

        <div className="space-y-1">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
            {t.enhancerSuggestedLabel}
          </div>
          <TextArea
            value={draftSuggestion}
            onChange={(e) => setDraftSuggestion(e.target.value)}
            className="min-h-[76px] text-[12px]"
          />
        </div>

        {entry.warning && (
          <div className="rounded-md border border-border bg-panel/70 px-2 py-1 text-[10.5px] text-muted">
            {entry.warning}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={onDiscard}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-panel px-2.5 py-1 text-[11px] font-medium text-muted hover:border-border-strong hover:text-text"
          >
            <X size={11} />
            {t.enhancerDiscardBtn}
          </button>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-panel px-2.5 py-1 text-[11px] font-medium text-muted hover:border-border-strong hover:text-text"
          >
            <RotateCcw size={11} />
            {t.enhancerRetryBtn}
          </button>
          <button
            type="button"
            onClick={() => onAppend(draftSuggestion.trim())}
            disabled={!draftSuggestion.trim()}
            className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent/10 px-2.5 py-1 text-[11px] font-medium text-accent-hover hover:bg-accent/20 disabled:opacity-40"
          >
            <Plus size={11} />
            {t.enhancerAppendBtn}
          </button>
          <button
            type="button"
            onClick={() => onApply(draftSuggestion.trim())}
            disabled={!draftSuggestion.trim()}
            className="inline-flex items-center gap-1 rounded-md border border-accent/60 bg-accent px-3 py-1 text-[11px] font-semibold text-white shadow-sm hover:brightness-110 disabled:opacity-40"
          >
            <Check size={11} />
            {t.enhancerApplyBtn}
          </button>
        </div>
      </div>
    );
  }

  // Idle with post-apply original memory
  if (entry.appliedOriginal !== undefined && entry.appliedOriginal !== currentText) {
    return (
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2 text-[10.5px]">
          <button
            type="button"
            onClick={onRestoreOriginal}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-bg-elev/70 px-2 py-0.5 font-medium text-muted transition-colors hover:border-accent/50 hover:text-accent-hover"
          >
            <RotateCcw size={10} />
            {t.enhancerRestoreOriginalBtn}
          </button>
          <button
            type="button"
            onClick={() => setShowAppliedOriginal((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-faint transition-colors hover:text-muted"
          >
            {showAppliedOriginal ? <EyeOff size={10} /> : <Eye size={10} />}
            {showAppliedOriginal ? t.enhancerHideOriginalBtn : t.enhancerViewOriginalBtn}
          </button>
        </div>
        {showAppliedOriginal && (
          <div className="space-y-1 rounded-lg border border-border/70 bg-bg-elev/40 px-2.5 py-2">
            <div className="text-[9.5px] font-semibold uppercase tracking-wider text-faint">
              {t.enhancerRestoredOriginalLabel}
            </div>
            <div className="max-h-24 overflow-y-auto whitespace-pre-wrap text-[11px] leading-relaxed text-muted">
              {entry.appliedOriginal}
            </div>
          </div>
        )}
      </div>
    );
  }

  return null;
}
