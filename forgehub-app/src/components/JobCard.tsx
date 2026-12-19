import { Loader2 } from "lucide-react";
import type { JobProgress } from "../api";

interface Props {
  remoteState: string;
  elapsedS: number;
  cost?: number | null;
  progress?: JobProgress | null;
}

export default function JobCard({ remoteState, elapsedS, cost, progress }: Props) {
  const inProgress = remoteState === "IN_PROGRESS";
  const pct = progress?.progress_pct;
  const barWidth =
    pct != null
      ? `${Math.min(100, Math.max(0, pct))}%`
      : inProgress
        ? `${Math.min(95, (elapsedS / 180) * 100)}%`
        : "8%";

  const label = progress?.message
    ? `${progress.message}${pct != null ? ` (${pct}%)` : ""}`
    : inProgress
      ? `Generating — ${elapsedS}s`
      : `Queued / cold start — ${elapsedS}s`;

  const nodesHint =
    progress?.nodes_done != null && progress?.nodes_total != null
      ? `Nodes ${progress.nodes_done}/${progress.nodes_total}`
      : undefined;

  return (
    <div className="rounded-xl border border-border bg-panel p-4" title={nodesHint}>
      <div className="flex items-center gap-2 text-[13px] font-medium">
        <Loader2 size={14} className="animate-spin text-accent" />
        <span className="truncate">{label}</span>
        {cost != null && <span className="shrink-0"> — ~${cost.toFixed(3)}</span>}
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-bg">
        <div
          className="h-full rounded-full bg-accent transition-[width] duration-500 ease-out"
          style={{
            width: barWidth,
            animation: inProgress || pct != null ? "none" : "fh-pulse 1.6s ease-in-out infinite",
          }}
        />
      </div>
      <div className="mt-2 text-[11px] text-muted">
        {nodesHint
          ? `${nodesHint} · ${elapsedS}s`
          : inProgress
            ? "Worker active (bar estimates ~3 min)"
            : "Waiting for worker — first boot can take minutes"}
      </div>
    </div>
  );
}
