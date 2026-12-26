import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import type { JobRecord } from "../api";
import { useT } from "../i18n";
import { formatDurationMs } from "./ActiveJobsBar";

export interface JobTimingBreakdown {
  batchWaitMs: number | null;
  queueMs: number | null;
  execMs: number | null;
  downloadMs: number | null;
  totalMs: number | null;
}

const ACTIVE_JOB_STATUSES = new Set(["queued", "in_progress", "downloading"]);

export function computeJobTimings(job: JobRecord, nowMs?: number): JobTimingBreakdown {
  const batchWaitMs =
    job.batch_wait_ms != null && job.batch_wait_ms >= 0 ? job.batch_wait_ms : null;
  const queueMs = job.delay_ms != null && job.delay_ms >= 0 ? job.delay_ms : null;
  let execMs = job.execution_ms != null && job.execution_ms >= 0 ? job.execution_ms : null;
  const downloadMs =
    job.download_ms != null && job.download_ms > 0 ? job.download_ms : null;

  const isActive = ACTIVE_JOB_STATUSES.has(job.status);
  const startedMs = (job.started_at ?? job.created_at) * 1000;
  const liveWallMs =
    isActive && nowMs != null && startedMs > 0 ? Math.max(0, nowMs - startedMs) : null;

  if (liveWallMs != null && job.status === "in_progress") {
    const liveExec = Math.max(0, liveWallMs - (queueMs ?? 0));
    execMs = execMs != null ? Math.max(execMs, liveExec) : liveExec;
  }

  const hasRemoteTiming =
    queueMs != null || execMs != null || (job.elapsed_ms != null && job.elapsed_ms >= 0);

  let totalMs: number | null = null;
  if (hasRemoteTiming) {
    const remoteBase =
      job.elapsed_ms != null && job.elapsed_ms >= 0
        ? Math.max(job.elapsed_ms, (queueMs ?? 0) + (execMs ?? 0))
        : (queueMs ?? 0) + (execMs ?? 0);
    totalMs = (batchWaitMs ?? 0) + remoteBase + (downloadMs ?? 0);
  } else if (
    job.finished_at != null &&
    job.started_at != null &&
    job.finished_at > job.started_at
  ) {
    // Wall-clock fallback already includes download time.
    totalMs = (batchWaitMs ?? 0) + Math.round((job.finished_at - job.started_at) * 1000);
  } else if (batchWaitMs != null || downloadMs != null) {
    totalMs = (batchWaitMs ?? 0) + (downloadMs ?? 0);
  }

  if (liveWallMs != null) {
    const liveTotal = (batchWaitMs ?? 0) + liveWallMs;
    totalMs = totalMs != null ? Math.max(totalMs, liveTotal) : liveTotal;
  }

  return { batchWaitMs, queueMs, execMs, downloadMs, totalMs };
}

export default function JobTimingMetrics({ job }: { job: JobRecord }) {
  const t = useT();
  const isActive = ACTIVE_JOB_STATUSES.has(job.status);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!isActive) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isActive, job.job_id]);

  const { batchWaitMs, queueMs, execMs, downloadMs, totalMs } = computeJobTimings(
    job,
    isActive ? nowMs : undefined
  );

  const parts: Array<{ key: string; label: string; value: number | null; strong?: boolean }> = [];
  if (batchWaitMs != null) {
    parts.push({ key: "batch", label: t.batchQueueTime, value: batchWaitMs });
  }
  if (queueMs != null) {
    parts.push({ key: "queue", label: t.queueTime, value: queueMs });
  }
  if (execMs != null) {
    parts.push({ key: "exec", label: t.execTime, value: execMs });
  }
  if (downloadMs != null) {
    parts.push({ key: "dl", label: t.downloadTime, value: downloadMs });
  }
  parts.push({ key: "total", label: t.totalTime, value: totalMs, strong: true });

  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono tabular-nums">
      <Clock size={10} className="shrink-0 text-faint" />
      {parts.map((part, idx) => (
        <span key={part.key} className="inline-flex items-center gap-1">
          {idx > 0 && <span className="text-faint/70">·</span>}
          <span className="text-muted">{part.label}:</span>{" "}
          <strong className={part.strong ? "text-text" : "font-medium text-text/85"}>
            {formatDurationMs(part.value)}
          </strong>
        </span>
      ))}
    </span>
  );
}
