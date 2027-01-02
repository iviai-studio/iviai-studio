import { resolveJobSeedValue } from "../utils/seedUtils";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  EyeOff,
  HardDrive,
  History,
  Loader2,
  Maximize2,
  Minimize2,
  Music,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { extractJobPrompts } from "../paramRoles";
import type {
  ForgeHubClient,
  JobOutput,
  JobRecord,
  JobSort,
  LibraryTimelineResponse,
  OutputFile,
  Workflow,
} from "../api";
import { format, useT } from "../i18n";
import { getBrowserTzOffsetMinutes, localDayEndTs, localDayStartTs } from "../utils/libraryDates";
import { formatBytes } from "./ActiveJobsBar";
import DateTimelineBar from "./DateTimelineBar";
import JobTimingMetrics from "./JobTimingMetrics";
import type { GalleryPaginationMode } from "./OutputsGallery";
import OutputThumb, { isAudioFile, isVideoFile } from "./OutputThumb";

interface Props {
  client: ForgeHubClient;
  workflows: Workflow[];
  paginationMode?: GalleryPaginationMode;
  pageSize?: number;
  mediaHidden?: boolean;
  onImportJob: (job: JobRecord) => void;
  onPreviewOutput: (output: OutputFile, jobOutputs: OutputFile[], job: JobRecord) => void;
  onCancelJob: (jobId: string) => Promise<void>;
  onCollapseToCompact: () => void;
  refreshToken: number;
  externalQuery?: { q: string; seq: number } | null;
  activeJobsBar?: React.ReactNode;
  activeJobs?: JobRecord[];
  focusJob?: { jobId: string; seq: number } | null;
}

const STATUS_TABS = ["all", "active", "success", "error", "cancelled"] as const;

function formatDate(ts: number): string {
  try {
    return new Date(ts * 1000).toLocaleString(undefined, {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return "";
  }
}

export default function JobsHistoryView({
  client,
  workflows,
  paginationMode = "continuous",
  pageSize = 100,
  mediaHidden = false,
  onImportJob,
  onPreviewOutput,
  onCancelJob,
  onCollapseToCompact,
  refreshToken,
  externalQuery = null,
  activeJobsBar,
  activeJobs = [],
  focusJob = null,
}: Props) {
  const t = useT();
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_TABS)[number]>("all");
  const [workflowFilter, setWorkflowFilter] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<JobSort>("newest");
  const [dateFromYmd, setDateFromYmd] = useState<string | undefined>(undefined);
  const [dateToYmd, setDateToYmd] = useState<string | undefined>(undefined);
  const [timeline, setTimeline] = useState<LibraryTimelineResponse | null>(null);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [jobs, setJobs] = useState<JobRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [selectedOutputIdx, setSelectedOutputIdx] = useState(0);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const reqIdRef = useRef(0);
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const previewVideoTimeRef = useRef(0);
  const previewVideoMutedRef = useRef(true);
  const previewVideoJobIdRef = useRef<string | null>(null);

  const copyText = (key: string, text: string) => {
    if (!text) return;
    navigator.clipboard
      ?.writeText(text)
      .then(() => {
        setCopiedKey(key);
        window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
      })
      .catch(() => {});
  };

  useEffect(() => {
    setPage(0);
  }, [statusFilter, workflowFilter, query, dateFromYmd, dateToYmd, sort, paginationMode, pageSize]);

  const fetchPage = useCallback(
    async (targetPage: number, append: boolean) => {
      const reqId = ++reqIdRef.current;
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const offset = targetPage * pageSize;
        const res = await client.listJobs({
          status: statusFilter === "all" ? undefined : statusFilter,
          workflow_id: workflowFilter || undefined,
          q: query.trim() || undefined,
          date_from: dateFromYmd ? localDayStartTs(dateFromYmd) : undefined,
          date_to: dateToYmd ? localDayEndTs(dateToYmd) : undefined,
          sort,
          limit: pageSize,
          offset,
        });
        if (reqId !== reqIdRef.current) return;

        if (!append && paginationMode === "paged" && targetPage > 0 && res.jobs.length === 0 && res.total > 0) {
          const lastPage = Math.max(0, Math.ceil(res.total / pageSize) - 1);
          setPage(lastPage);
          return;
        }

        setTotal(res.total);
        setHasMore(Boolean(res.has_more));
        if (append) {
          setJobs((prev) => {
            const seen = new Set(prev.map((j) => j.job_id));
            return [...prev, ...res.jobs.filter((j) => !seen.has(j.job_id))];
          });
        } else {
          setJobs(res.jobs);
        }
      } catch {
        /* ignore transient fetch failures */
      } finally {
        if (reqId === reqIdRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [client, statusFilter, workflowFilter, query, dateFromYmd, dateToYmd, sort, pageSize, paginationMode],
  );

  const load = useCallback(() => {
    return fetchPage(paginationMode === "paged" ? page : 0, false);
  }, [fetchPage, paginationMode, page]);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      if (paginationMode === "paged") {
        void fetchPage(page, false);
      } else {
        void fetchPage(0, false);
      }
    }, query ? 200 : 0);
    return () => window.clearTimeout(handle);
  }, [fetchPage, refreshToken, query, paginationMode, page]);

  useEffect(() => {
    let cancelled = false;
    const handle = window.setTimeout(() => {
      setTimelineLoading(true);
      client
        .getJobsTimeline({
          status: statusFilter === "all" ? undefined : statusFilter,
          workflow_id: workflowFilter || undefined,
          q: query.trim() || undefined,
          tz_offset_minutes: getBrowserTzOffsetMinutes(),
        })
        .then((res) => {
          if (!cancelled) setTimeline(res);
        })
        .catch(() => {
          /* ignore transient timeline errors */
        })
        .finally(() => {
          if (!cancelled) setTimelineLoading(false);
        });
    }, query ? 250 : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [client, statusFilter, workflowFilter, query, refreshToken]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(page, totalPages - 1);
  const remaining = Math.max(0, total - jobs.length);
  const rangeStart = total === 0 ? 0 : paginationMode === "paged" ? currentPage * pageSize + 1 : 1;
  const rangeEnd = paginationMode === "paged" ? currentPage * pageSize + jobs.length : jobs.length;

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore) return;
    const reqId = ++reqIdRef.current;
    setLoadingMore(true);
    try {
      const res = await client.listJobs({
        status: statusFilter === "all" ? undefined : statusFilter,
        workflow_id: workflowFilter || undefined,
        q: query.trim() || undefined,
        date_from: dateFromYmd ? localDayStartTs(dateFromYmd) : undefined,
        date_to: dateToYmd ? localDayEndTs(dateToYmd) : undefined,
        sort,
        limit: pageSize,
        offset: jobs.length,
      });
      if (reqId !== reqIdRef.current) return;
      setTotal(res.total);
      setHasMore(Boolean(res.has_more));
      setJobs((prev) => {
        const seen = new Set(prev.map((j) => j.job_id));
        return [...prev, ...res.jobs.filter((j) => !seen.has(j.job_id))];
      });
    } catch {
      /* ignore transient fetch failures */
    } finally {
      if (reqId === reqIdRef.current) setLoadingMore(false);
    }
  };

  const goToPage = (nextPage: number) => {
    const clamped = Math.max(0, Math.min(nextPage, totalPages - 1));
    setPage(clamped);
    listScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  };

  useEffect(() => {
    if (!externalQuery) return;
    setStatusFilter("all");
    setWorkflowFilter("");
    setQuery(externalQuery.q);
  }, [externalQuery]);

  useEffect(() => {
    if (jobs.length === 0) {
      setSelectedJobId(null);
      return;
    }
    if (!selectedJobId || !jobs.some((j) => j.job_id === selectedJobId)) {
      setSelectedJobId(jobs[0].job_id);
      setSelectedOutputIdx(0);
    }
  }, [jobs, selectedJobId]);

  const activeJobsById = useMemo(() => {
    const m = new Map<string, JobRecord>();
    for (const j of activeJobs) m.set(j.job_id, j);
    return m;
  }, [activeJobs]);

  useEffect(() => {
    if (!focusJob?.jobId) return;
    setSelectedJobId(focusJob.jobId);
    setSelectedOutputIdx(0);
  }, [focusJob]);

  const selectedJob = useMemo(
    () => {
      const base = jobs.find((j) => j.job_id === selectedJobId) ?? null;
      if (!base) return null;
      return activeJobsById.get(base.job_id) ?? base;
    },
    [jobs, selectedJobId, activeJobsById],
  );

  useEffect(() => {
    setSelectedOutputIdx(0);
  }, [selectedJobId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (jobs.length === 0) return;
      e.preventDefault();
      const idx = jobs.findIndex((j) => j.job_id === selectedJobId);
      const delta = e.key === "ArrowDown" ? 1 : -1;
      const nextIdx =
        idx < 0 ? 0 : Math.max(0, Math.min(jobs.length - 1, idx + delta));
      setSelectedJobId(jobs[nextIdx].job_id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [jobs, selectedJobId]);

  const tabLabel = (tab: (typeof STATUS_TABS)[number]) => {
    switch (tab) {
      case "all":
        return t.jobsAll;
      case "active":
        return t.jobsActive;
      case "success":
        return t.jobsSuccess;
      case "error":
        return t.jobsError;
      case "cancelled":
        return t.jobsCancelled;
    }
  };

  const renderStatusBadge = (job: JobRecord) => {
    switch (job.status) {
      case "success":
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
            <CheckCircle2 size={11} />
            {t.jobsSuccess}
          </span>
        );
      case "error":
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-danger/15 px-2 py-0.5 text-[10px] font-semibold text-danger">
            <AlertCircle size={11} />
            {t.jobsError}
          </span>
        );
      case "cancelled":
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
            <XCircle size={11} />
            {t.jobsCancelled}
          </span>
        );
      case "downloading":
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
            <Download size={11} className="animate-bounce" />
            {t.jobsDownloading}
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-accent/20 px-2 py-0.5 text-[10px] font-semibold text-accent-hover">
            <Loader2 size={11} className="animate-spin" />
            {job.status === "in_progress" ? t.jobsGenerating : t.jobsQueued}
          </span>
        );
    }
  };

  const statusDotClass = (status: JobRecord["status"]) => {
    switch (status) {
      case "success":
        return "bg-emerald-400";
      case "error":
        return "bg-danger";
      case "cancelled":
        return "bg-amber-400";
      default:
        return "bg-accent animate-pulse";
    }
  };

  const handleDelete = async (job: JobRecord) => {
    setBusyId(job.job_id);
    try {
      await client.deleteJob(job.job_id, false);
      setJobs((prev) => prev.filter((j) => j.job_id !== job.job_id));
      setTotal((n) => Math.max(0, n - 1));
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (job: JobRecord) => {
    setBusyId(job.job_id);
    try {
      await onCancelJob(job.job_id);
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const openLightboxFor = (out: JobOutput, job: JobRecord) => {
    if (out.exists === false) return;
    const valid = job.outputs.filter((o) => o.exists !== false);
    onPreviewOutput(out, valid.length ? valid : [out], job);
  };

  const activeOutput: JobOutput | null =
    selectedJob && selectedJob.outputs.length > 0
      ? selectedJob.outputs[Math.min(selectedOutputIdx, selectedJob.outputs.length - 1)]
      : null;

  const isSelectedActive =
    selectedJob !== null &&
    (selectedJob.status === "queued" ||
      selectedJob.status === "in_progress" ||
      selectedJob.status === "downloading");

  const { rawPrompt, expandedPrompt, promptKey } = extractJobPrompts(selectedJob);
  const paramEntries = selectedJob
    ? Object.entries(selectedJob.parameters || {}).filter(
        ([k, v]) => k !== "prompt" && k !== promptKey && v !== undefined && v !== null && v !== "",
      )
    : [];
  const dlBytes = selectedJob
    ? selectedJob.total_download_bytes > 0
      ? selectedJob.total_download_bytes
      : selectedJob.bytes_downloaded > 0
      ? selectedJob.bytes_downloaded
      : null
    : null;

  return (
    <div className="flex min-w-0 flex-1 overflow-hidden">
      {/* Left Pane: Filters & Job List */}
      <aside className="flex w-[360px] shrink-0 flex-col border-r border-border bg-bg-elev/70 xl:w-[400px]">
        <div className="flex h-[52px] shrink-0 items-center justify-between border-b border-border px-4">
          <div className="flex items-center gap-2">
            <History size={15} className="text-accent" />
            <h1 className="text-[13px] font-bold uppercase tracking-[0.08em] text-text">
              {t.jobsHistory}
            </h1>
            <span className="rounded-md border border-border bg-panel px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-muted">
              {total > 0 && rangeEnd > 0 ? `${rangeStart}–${rangeEnd} / ${total}` : total}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void load()}
              title="Refresh"
              className="rounded-lg border border-border p-1.5 text-muted transition-colors hover:border-border-strong hover:text-text"
            >
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
            </button>
            <button
              type="button"
              onClick={onCollapseToCompact}
              title={t.collapseToCompact}
              aria-label={t.collapseToCompact}
              className="rounded-lg border border-border p-1.5 text-muted transition-colors hover:border-border-strong hover:text-text"
            >
              <Minimize2 size={13} />
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="space-y-2 border-b border-border bg-panel/40 px-3 py-2.5">
          <div className="relative">
            <Search size={12} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.jobsSearch}
              className="w-full rounded-md border border-border bg-bg-elev py-1.5 pl-8 pr-7 text-[11px] text-text placeholder:text-faint outline-none focus:border-accent"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-text"
              >
                <X size={12} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                  statusFilter === tab
                    ? "border-accent/60 bg-accent/15 text-accent-hover"
                    : "border-border bg-bg-elev text-muted hover:border-border-strong hover:text-text"
                }`}
              >
                {tabLabel(tab)}
              </button>
            ))}
          </div>

          <div className="flex gap-1.5">
            <select
              value={workflowFilter}
              onChange={(e) => setWorkflowFilter(e.target.value)}
              className="min-w-0 flex-1 rounded-md border border-border bg-bg-elev px-2 py-1 text-[11px] text-text outline-none focus:border-accent"
            >
              <option value="">
                {t.jobsAll} ({workflows.length})
              </option>
              {workflows.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as JobSort)}
              aria-label="Sort jobs"
              className="shrink-0 rounded-md border border-border bg-bg-elev px-2 py-1 text-[11px] text-text outline-none focus:border-accent"
            >
              <option value="newest">Newest</option>
              <option value="oldest">Oldest</option>
              <option value="cost_desc">Highest cost</option>
              <option value="duration_desc">Longest</option>
            </select>
          </div>
        </div>

        <DateTimelineBar
          timeline={timeline}
          loading={timelineLoading}
          activeFromYmd={dateFromYmd}
          activeToYmd={dateToYmd}
          hasActiveDateFilter={Boolean(dateFromYmd || dateToYmd)}
          onSelectRange={(from, to) => {
            setDateFromYmd(from);
            setDateToYmd(to);
          }}
          onClearDate={() => {
            setDateFromYmd(undefined);
            setDateToYmd(undefined);
          }}
        />

        {/* Compact Job List */}
        <div ref={listScrollRef} className="flex-1 space-y-1.5 overflow-y-auto p-2">
          {loading && jobs.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-14 text-[12px] text-muted">
              <Loader2 size={14} className="animate-spin" />
              {t.historyLoading}
            </div>
          ) : jobs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border py-14 text-center text-[11px] text-faint">
              {t.jobsEmpty}
            </div>
          ) : (
            jobs.map((job) => {
              const isSelected = job.job_id === selectedJobId;
              const thumb = job.outputs[0];
              const { rawPrompt: jobRawPrompt, expandedPrompt: jobExpPrompt } = extractJobPrompts(job);
              const snippet = jobRawPrompt || jobExpPrompt;
              return (
                <button
                  key={job.job_id}
                  type="button"
                  onClick={() => setSelectedJobId(job.job_id)}
                  className={`flex w-full items-center gap-2.5 rounded-xl border p-2 text-left transition-all ${
                    isSelected
                      ? "border-accent/60 bg-accent/14 ring-1 ring-accent/40"
                      : "border-border/70 bg-panel/50 hover:border-border-strong hover:bg-panel-hover"
                  }`}
                >
                  <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-border bg-bg">
                    {mediaHidden ? (
                      <div className="flex h-full w-full items-center justify-center text-faint">
                        <EyeOff size={14} />
                      </div>
                    ) : thumb && thumb.exists !== false ? (
                      <OutputThumb output={thumb} compact />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <span className={`h-2.5 w-2.5 rounded-full ${statusDotClass(job.status)}`} />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusDotClass(job.status)}`} />
                      <span className="truncate text-[11.5px] font-semibold text-text">
                        {job.workflow_name || job.workflow_id}
                      </span>
                      {job.outputs.length > 1 && (
                        <span className="ml-auto shrink-0 rounded bg-bg-elev px-1 font-mono text-[9px] text-muted">
                          ×{job.outputs.length}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 truncate text-[10.5px] text-muted">
                      {snippet || job.error || job.job_id}
                    </div>
                    <div className="mt-0.5 font-mono text-[9.5px] text-faint">
                      {formatDate(job.created_at)}
                    </div>
                  </div>
                </button>
              );
            })
          )}
          {paginationMode === "continuous" && hasMore && (
            <div className="pt-2 pb-1 text-center">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void handleLoadMore()}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-panel px-3 py-1.5 text-[11px] font-medium text-muted transition-colors hover:border-accent/50 hover:text-text disabled:opacity-50"
              >
                {loadingMore && <Loader2 size={12} className="animate-spin" />}
                {format(t.loadMore, remaining)}
              </button>
            </div>
          )}
        </div>
        {paginationMode === "paged" && total > pageSize && (
          <div className="flex items-center justify-between gap-2 border-t border-border bg-panel/60 px-3 py-2 text-[11px] text-muted">
            <button
              type="button"
              disabled={currentPage <= 0 || loading}
              onClick={() => goToPage(currentPage - 1)}
              className="flex items-center gap-1 rounded-md border border-border px-2 py-1 font-medium transition-colors hover:border-border-strong hover:text-text disabled:opacity-40"
            >
              <ChevronLeft size={12} />
              {t.prevPage}
            </button>
            <span className="font-mono text-[10px] tabular-nums">
              {format(t.pageOf, currentPage + 1, totalPages)}
            </span>
            <button
              type="button"
              disabled={currentPage >= totalPages - 1 || loading}
              onClick={() => goToPage(currentPage + 1)}
              className="flex items-center gap-1 rounded-md border border-border px-2 py-1 font-medium transition-colors hover:border-border-strong hover:text-text disabled:opacity-40"
            >
              {t.nextPage}
              <ChevronRight size={12} />
            </button>
          </div>
        )}
      </aside>

      {/* Center Stage: Media Preview */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-bg/40">
        <header className="flex h-[52px] shrink-0 items-center justify-between gap-3 border-b border-border bg-panel/70 px-5 backdrop-blur-md">
          {selectedJob ? (
            <>
              <div className="flex min-w-0 items-center gap-2.5">
                {renderStatusBadge(selectedJob)}
                <span className="truncate text-[13px] font-bold text-text">
                  {selectedJob.workflow_name || selectedJob.workflow_id}
                </span>
                {selectedJob.batch_index != null && selectedJob.batch_total != null && (
                  <span className="rounded border border-accent/35 bg-accent/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-accent-hover">
                    #{selectedJob.batch_index}/{selectedJob.batch_total}
                  </span>
                )}
                <span className="hidden font-mono text-[11px] text-faint md:inline">
                  {formatDate(selectedJob.created_at)}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {activeOutput && activeOutput.exists !== false && !mediaHidden && (
                  <>
                    <button
                      type="button"
                      onClick={() => openLightboxFor(activeOutput, selectedJob)}
                      title="Lightbox"
                      className="inline-flex items-center gap-1 rounded-lg border border-border bg-panel px-2.5 py-1.5 text-[11px] font-medium text-muted transition-colors hover:border-border-strong hover:text-text"
                    >
                      <Maximize2 size={13} />
                    </button>
                    <a
                      href={activeOutput.url}
                      download={activeOutput.filename}
                      title={t.download}
                      className="inline-flex items-center gap-1 rounded-lg border border-border bg-panel px-2.5 py-1.5 text-[11px] font-medium text-muted transition-colors hover:border-border-strong hover:text-text"
                    >
                      <Download size={13} />
                    </a>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => onImportJob(selectedJob)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-accent/50 bg-accent/12 px-3 py-1.5 text-[11px] font-semibold text-accent-hover transition-colors hover:bg-accent/22"
                >
                  <RotateCcw size={12} />
                  {t.importToForm}
                </button>
                {isSelectedActive ? (
                  <button
                    type="button"
                    disabled={busyId === selectedJob.job_id}
                    onClick={() => void handleCancel(selectedJob)}
                    className="inline-flex items-center gap-1 rounded-lg border border-danger/40 bg-danger/10 px-2.5 py-1.5 text-[11px] font-semibold text-danger transition-colors hover:bg-danger/20 disabled:opacity-40"
                  >
                    <X size={12} />
                    {t.cancel}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyId === selectedJob.job_id}
                    onClick={() => void handleDelete(selectedJob)}
                    title={t.delete}
                    className="rounded-lg border border-border bg-panel p-1.5 text-muted transition-colors hover:border-danger/50 hover:text-danger disabled:opacity-40"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="text-[12px] text-muted">{t.jobsHistory}</div>
          )}
        </header>

        {activeJobsBar}

        <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden p-5">
          {!selectedJob ? (
            <div className="rounded-xl border border-dashed border-border-strong bg-panel/30 px-6 py-10 text-center text-[12px] text-faint">
              {t.selectJobHint}
            </div>
          ) : selectedJob.error ? (
            <div className="w-full max-w-2xl rounded-xl border border-danger/40 bg-danger/10 p-5 shadow-lg">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-danger">
                  <AlertCircle size={14} />
                  {t.jobsError}
                </span>
                <button
                  type="button"
                  onClick={() => copyText("error", selectedJob.error || "")}
                  className="inline-flex items-center gap-1 rounded-md border border-danger/40 bg-bg-elev/80 px-2 py-1 text-[10px] font-semibold text-danger hover:bg-danger/20"
                >
                  {copiedKey === "error" ? <Check size={11} /> : <Copy size={11} />}
                  {t.copyError}
                </button>
              </div>
              <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-danger/90">
                {selectedJob.error}
              </pre>
            </div>
          ) : mediaHidden ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border-strong bg-panel/40 px-8 py-12 text-center text-[12px] text-muted">
              <EyeOff size={24} className="text-accent" />
              <span>{t.outputsHiddenNotice}</span>
            </div>
          ) : activeOutput && activeOutput.exists !== false ? (
            isVideoFile(activeOutput.filename) ? (
              <video
                key={activeOutput.url}
                src={activeOutput.url}
                controls
                autoPlay
                loop
                playsInline
                className="max-h-full max-w-full rounded-xl border border-border bg-black shadow-2xl"
              />
            ) : isAudioFile(activeOutput.filename) ? (
              <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border border-border bg-panel/80 p-6 shadow-2xl">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-accent/15 text-accent">
                  <Music size={28} />
                </div>
                <div className="truncate text-[13px] font-semibold text-text">
                  {activeOutput.filename}
                </div>
                <audio key={activeOutput.url} src={activeOutput.url} controls className="w-full" />
              </div>
            ) : (
              <img
                key={activeOutput.url}
                src={activeOutput.url}
                alt={activeOutput.filename}
                onClick={() => openLightboxFor(activeOutput, selectedJob)}
                className="max-h-full max-w-full cursor-zoom-in rounded-xl border border-border object-contain shadow-2xl"
              />
            )
          ) : activeOutput && activeOutput.exists === false ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border-strong bg-panel/40 px-8 py-12 text-center text-[12px] text-faint">
              <AlertCircle size={22} />
              <span>{t.fileRemoved}</span>
            </div>
          ) : isSelectedActive && selectedJob?.progress?.preview?.seq ? (
            <div className="flex h-full w-full max-w-3xl flex-col items-center justify-center gap-3">
              <div className="flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden rounded-xl border border-border bg-black/40 p-2 shadow-2xl">
                {selectedJob.progress.preview.media_type === "video" ? (
                  <video
                    key={`${selectedJob.progress.preview.seq}-${selectedJob.progress.preview.media_type}`}
                    src={client.previewUrl(selectedJob.job_id, selectedJob.progress.preview.seq, false)}
                    controls
                    autoPlay
                    loop
                    muted
                    playsInline
                    onTimeUpdate={(e) => {
                      previewVideoJobIdRef.current = selectedJob.job_id;
                      previewVideoTimeRef.current = e.currentTarget.currentTime;
                    }}
                    onVolumeChange={(e) => {
                      previewVideoMutedRef.current = e.currentTarget.muted;
                    }}
                    onLoadedMetadata={(e) => {
                      const el = e.currentTarget;
                      el.muted = previewVideoMutedRef.current;
                      if (previewVideoJobIdRef.current !== selectedJob.job_id) {
                        previewVideoJobIdRef.current = selectedJob.job_id;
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
                    key={`${selectedJob.progress.preview.seq}-${selectedJob.progress.preview.media_type}`}
                    src={client.previewUrl(selectedJob.job_id, selectedJob.progress.preview.seq, false)}
                    alt={t.livePreviewTitle}
                    className="h-full w-full rounded-lg object-contain"
                  />
                )}
              </div>
              <div className="flex w-full max-w-xl shrink-0 flex-col gap-2 rounded-xl border border-border bg-panel/80 p-3">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="min-w-0 truncate font-mono text-accent-hover">
                    {selectedJob.progress.message || t.jobsGenerating}
                    {selectedJob.progress.progress_pct != null ? ` (${selectedJob.progress.progress_pct}%)` : ""}
                    {(() => {
                      const p = selectedJob.progress;
                      const startedMs = selectedJob.started_at
                        ? selectedJob.started_at < 1e12
                          ? selectedJob.started_at * 1000
                          : selectedJob.started_at
                        : 0;
                      const ms =
                        selectedJob.execution_ms ||
                        (startedMs > 0 ? Math.max(0, Date.now() - startedMs) : selectedJob.elapsed_ms ?? 0);
                      const parts: string[] = [];
                      const isSamplerNode = !p?.node_type || /sampler/i.test(p.node_type);
                      if (p?.stage === "sampling" && isSamplerNode && p.step && p.total_steps && p.total_steps > p.step && ms > 0) {
                        const secPerStep = (ms / 1000) / p.step;
                        const etaS = Math.round(secPerStep * (p.total_steps - p.step));
                        if (secPerStep >= 0.2 && etaS >= 1) {
                          parts.push(`~${etaS}s left · ${secPerStep.toFixed(1)}s/step`);
                        }
                      }
                      if (selectedJob.cost_usd != null && selectedJob.cost_usd > 0) {
                        parts.push(`~$${selectedJob.cost_usd.toFixed(3)}`);
                      }
                      return parts.length > 0 ? ` · ${parts.join(" · ")}` : "";
                    })()}
                  </span>
                  <div className="flex shrink-0 items-center gap-2">
                    <a
                      href={client.previewUrl(selectedJob.job_id, selectedJob.progress.preview.seq, true)}
                      download
                      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-border bg-bg-elev px-2 py-1 text-[10px] font-medium text-text hover:border-border-strong"
                    >
                      <Download size={11} />
                      {t.livePreviewDownload}
                    </a>
                    <button
                      type="button"
                      onClick={() => void onCancelJob(selectedJob.job_id)}
                      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-danger/40 bg-danger/10 px-2 py-1 text-[10px] font-semibold text-danger hover:bg-danger/20"
                    >
                      {t.livePreviewAbort}
                    </button>
                  </div>
                </div>
                {selectedJob.progress.progress_pct != null && (
                  <div className="h-1.5 overflow-hidden rounded-full bg-bg">
                    <div
                      className="h-full rounded-full bg-accent transition-[width] duration-300"
                      style={{ width: `${Math.min(100, Math.max(0, selectedJob.progress.progress_pct))}%` }}
                    />
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex w-full max-w-md flex-col items-center gap-3 text-center text-[12px] text-muted">
              {isSelectedActive ? <Loader2 size={22} className="animate-spin text-accent" /> : <History size={22} className="text-faint" />}
              <span>
                {isSelectedActive
                  ? selectedJob?.progress?.message
                    ? `${selectedJob.progress.message}${selectedJob.progress.progress_pct != null ? ` (${selectedJob.progress.progress_pct}%)` : ""}`
                    : t.jobsGenerating
                  : t.outputsEmpty}
              </span>
              {isSelectedActive && selectedJob?.progress?.progress_pct != null && (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-bg">
                  <div
                    className="h-full rounded-full bg-accent transition-[width] duration-300"
                    style={{ width: `${Math.min(100, Math.max(0, selectedJob.progress.progress_pct))}%` }}
                  />
                </div>
              )}
              {isSelectedActive && (
                <span className="text-[11px] text-faint">{t.livePreviewEmpty}</span>
              )}
            </div>
          )}
        </div>

        {/* Bottom Filmstrip for multi-output jobs */}
        {selectedJob && selectedJob.outputs.length > 1 && (
          <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-t border-border bg-panel/50 px-4 py-2.5">
            {selectedJob.outputs.map((out, idx) => {
              const active = idx === selectedOutputIdx;
              const missing = out.exists === false;
              return (
                <button
                  key={`${selectedJob.job_id}-${out.subfolder}/${out.filename}-${idx}`}
                  type="button"
                  onClick={() => setSelectedOutputIdx(idx)}
                  title={missing ? t.fileRemoved : out.filename}
                  className={`relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border bg-bg transition-all ${
                    active
                      ? "border-accent ring-1 ring-accent shadow-[0_0_10px_rgb(124_92_255/0.35)]"
                      : "border-border opacity-75 hover:border-border-strong hover:opacity-100"
                  }`}
                >
                  {mediaHidden ? (
                    <div className="flex h-full w-full items-center justify-center text-faint">
                      <EyeOff size={13} />
                    </div>
                  ) : missing ? (
                    <div className="flex h-full w-full items-center justify-center text-faint">
                      <AlertCircle size={13} />
                    </div>
                  ) : (
                    <OutputThumb output={out} compact />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Right Inspector Pane: Generation Parameters */}
      <aside className="flex w-[380px] shrink-0 flex-col overflow-hidden border-l border-border bg-bg-elev/70 xl:w-[420px]">
        <div className="flex h-[52px] shrink-0 items-center justify-between border-b border-border px-4">
          <span className="text-[12px] font-bold uppercase tracking-[0.08em] text-text">
            {t.parametersLabel}
          </span>
          {(rawPrompt || expandedPrompt) && (
            <button
              type="button"
              onClick={() => copyText("prompt", rawPrompt || expandedPrompt)}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-panel px-2 py-1 text-[10px] font-medium text-muted transition-colors hover:border-accent/50 hover:text-text"
            >
              {copiedKey === "prompt" ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
              {t.copyPrompt}
            </button>
          )}
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {!selectedJob ? (
            <div className="py-10 text-center text-[11px] text-faint">{t.selectJobHint}</div>
          ) : (
            <>
              {/* Timing & Metrics */}
              <div className="space-y-2 rounded-xl border border-border bg-panel/60 p-3 text-[11px]">
                <JobTimingMetrics job={selectedJob} />
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-muted">
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                    <HardDrive size={10} className="text-faint" />
                    {t.downloadSize}: <strong className="text-text">{formatBytes(dlBytes)}</strong>
                  </span>
                  {selectedJob.cost_usd != null && selectedJob.cost_usd > 0 && (
                    <span className="font-mono tabular-nums text-muted">
                      ~${selectedJob.cost_usd.toFixed(4)}
                    </span>
                  )}
                </div>
                <div className="truncate font-mono text-[10px] text-faint" title={selectedJob.job_id}>
                  ID: {selectedJob.job_id}
                </div>
              </div>

              {/* Prompt & Expanded prompt */}
              {(rawPrompt || expandedPrompt) && (
                <div className="space-y-2 rounded-xl border border-border bg-panel/60 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                      {t.promptLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText("prompt", rawPrompt || expandedPrompt)}
                      className="inline-flex shrink-0 items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[9px] text-muted transition-colors hover:border-border-strong hover:text-text"
                    >
                      {copiedKey === "prompt" ? (
                        <>
                          <Check size={9} className="text-emerald-400" />
                          {t.copied}
                        </>
                      ) : (
                        <>
                          <Copy size={9} />
                          {t.copy}
                        </>
                      )}
                    </button>
                  </div>
                  <div className="max-h-48 select-text overflow-y-auto whitespace-pre-wrap break-words text-[11.5px] leading-relaxed text-text">
                    {rawPrompt || expandedPrompt}
                  </div>
                  {expandedPrompt && expandedPrompt !== rawPrompt && (
                    <div className="border-t border-border/60 pt-2">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-faint">
                          {t.expandedPromptLabel}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyText("expandedPrompt", expandedPrompt)}
                          className="inline-flex shrink-0 items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[9px] text-muted transition-colors hover:border-border-strong hover:text-text"
                        >
                          {copiedKey === "expandedPrompt" ? (
                            <>
                              <Check size={9} className="text-emerald-400" />
                              {t.copied}
                            </>
                          ) : (
                            <>
                              <Copy size={9} />
                              {t.copy}
                            </>
                          )}
                        </button>
                      </div>
                      <div className="max-h-36 select-text overflow-y-auto whitespace-pre-wrap break-words text-[10.5px] leading-relaxed text-muted">
                        {expandedPrompt}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Parameters */}
              {paramEntries.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                    {t.parametersLabel} ({paramEntries.length})
                  </div>
                  <div className="divide-y divide-border/60 rounded-xl border border-border bg-panel/60">
                    {paramEntries.map(([k, v]) => {
                      const isSeedParam =
                        (selectedJob?.inputs?.seed_modes && k in (selectedJob.inputs.seed_modes as Record<string, unknown>)) ||
                        ((k === "seed" || k.endsWith(":seed") || k.endsWith(":noise_seed")) && Number(v) < 0);
                      const resolvedSeed =
                        isSeedParam && selectedJob ? resolveJobSeedValue(selectedJob, k) : null;
                      const displayVal =
                        resolvedSeed && resolvedSeed.value !== null ? String(resolvedSeed.value) : String(v);
                      return (
                        <div key={k} className="flex items-start justify-between gap-3 px-3 py-2 text-[11px]">
                          <span className="shrink-0 font-mono text-faint">{k}</span>
                          <span className="flex items-center gap-1.5 break-all text-right font-mono text-text">
                            <span>{displayVal}</span>
                            {resolvedSeed?.wasAuto && (
                              <span className="rounded bg-accent/15 px-1 py-0.5 text-[9px] font-sans font-semibold uppercase text-accent-hover">
                                {t.seedAutoTag}
                              </span>
                            )}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Inputs */}
              {selectedJob.inputs && Object.keys(selectedJob.inputs).length > 0 && (
                <div className="space-y-2 rounded-xl border border-border bg-panel/60 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                      Inputs
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText("inputs", JSON.stringify(selectedJob.inputs, null, 2))}
                      className="inline-flex shrink-0 items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[9px] text-muted transition-colors hover:border-border-strong hover:text-text"
                    >
                      {copiedKey === "inputs" ? (
                        <>
                          <Check size={9} className="text-emerald-400" />
                          {t.copied}
                        </>
                      ) : (
                        <>
                          <Copy size={9} />
                          {t.copy}
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="select-text overflow-x-auto font-mono text-[10px] text-muted">
                    {JSON.stringify(selectedJob.inputs, null, 2)}
                  </pre>
                </div>
              )}

              {/* Texts / Traces */}
              {selectedJob.texts && Object.keys(selectedJob.texts).length > 0 && (
                <div className="space-y-2">
                  <div className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                    Texts
                  </div>
                  {Object.entries(selectedJob.texts).map(([label, text]) => (
                    <div key={label} className="rounded-xl border border-border bg-panel/60 p-3">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="truncate text-[10.5px] font-semibold text-muted">{label}</span>
                        <button
                          type="button"
                          onClick={() => copyText(`trace:${label}`, text)}
                          className="inline-flex shrink-0 items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[9px] text-muted transition-colors hover:border-border-strong hover:text-text"
                        >
                          {copiedKey === `trace:${label}` ? (
                            <>
                              <Check size={9} className="text-emerald-400" />
                              {t.copied}
                            </>
                          ) : (
                            <>
                              <Copy size={9} />
                              {t.copy}
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="max-h-40 select-text overflow-y-auto whitespace-pre-wrap break-words font-mono text-[10px] text-text/85">
                        {text}
                      </pre>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
