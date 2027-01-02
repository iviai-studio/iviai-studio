import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export type EnhancerStatus = "idle" | "running" | "ready" | "error";

export interface EnhancerEntry {
  workflowId: string;
  targetKey: string;
  status: EnhancerStatus;
  requestId: number;
  snapshotText: string;
  enhancedText?: string;
  warning?: string | null;
  error?: string | null;
  startedAt?: number;
  elapsedSec?: number;
  appliedOriginal?: string;
  appliedEnhanced?: string;
}

export interface StartEnhanceOptions {
  workflowId: string;
  targetKey: string;
  snapshotText: string;
  run: (signal: AbortSignal) => Promise<{ enhancedText: string; warning?: string | null }>;
}

export interface WorkflowPendingSummary {
  runningCount: number;
  readyCount: number;
  hasPending: boolean;
  maxElapsedSec: number;
}

export interface PromptEnhancerController {
  entries: Record<string, EnhancerEntry>;
  nowMs: number;
  getEntry: (workflowId: string, targetKey: string) => EnhancerEntry | undefined;
  getElapsedSec: (entry: EnhancerEntry | undefined) => number;
  getWorkflowPending: (workflowId: string) => WorkflowPendingSummary;
  startEnhance: (opts: StartEnhanceOptions) => Promise<void>;
  cancelEnhance: (workflowId: string, targetKey: string) => void;
  dismissProposal: (workflowId: string, targetKey: string) => void;
  markApplied: (workflowId: string, targetKey: string, originalText: string, appliedText: string) => void;
  clearAppliedHistory: (workflowId: string, targetKey: string) => void;
}

const makeKey = (workflowId: string, targetKey: string) => `${workflowId}::${targetKey}`;

const isAbortError = (err: unknown): boolean => {
  if (!err) return false;
  if (err instanceof DOMException && err.name === "AbortError") return true;
  if (typeof err === "object" && "name" in err && (err as { name?: string }).name === "AbortError") return true;
  return String(err).toLowerCase().includes("abort");
};

export function usePromptEnhancer(): PromptEnhancerController {
  const [entries, setEntries] = useState<Record<string, EnhancerEntry>>({});
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const controllersRef = useRef<Record<string, AbortController>>({});
  const reqSeqRef = useRef(0);

  const hasRunning = useMemo(
    () => Object.values(entries).some((e) => e.status === "running"),
    [entries],
  );

  useEffect(() => {
    if (!hasRunning) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasRunning]);

  useEffect(() => {
    return () => {
      for (const ctrl of Object.values(controllersRef.current)) {
        try {
          ctrl.abort();
        } catch {
          // ignore
        }
      }
      controllersRef.current = {};
    };
  }, []);

  const getEntry = useCallback(
    (workflowId: string, targetKey: string) => entries[makeKey(workflowId, targetKey)],
    [entries],
  );

  const getElapsedSec = useCallback(
    (entry: EnhancerEntry | undefined) => {
      if (!entry) return 0;
      if (entry.status === "running" && entry.startedAt) {
        return Math.max(0, Math.floor((nowMs - entry.startedAt) / 1000));
      }
      return entry.elapsedSec ?? 0;
    },
    [nowMs],
  );

  const getWorkflowPending = useCallback(
    (workflowId: string): WorkflowPendingSummary => {
      let runningCount = 0;
      let readyCount = 0;
      let maxElapsedSec = 0;
      if (!workflowId) {
        return { runningCount: 0, readyCount: 0, hasPending: false, maxElapsedSec: 0 };
      }
      for (const entry of Object.values(entries)) {
        if (entry.workflowId !== workflowId) continue;
        if (entry.status === "running") {
          runningCount += 1;
          const sec = entry.startedAt ? Math.max(0, Math.floor((nowMs - entry.startedAt) / 1000)) : 0;
          if (sec > maxElapsedSec) maxElapsedSec = sec;
        } else if (entry.status === "ready") {
          readyCount += 1;
        }
      }
      return {
        runningCount,
        readyCount,
        hasPending: runningCount > 0 || readyCount > 0,
        maxElapsedSec,
      };
    },
    [entries, nowMs],
  );

  const startEnhance = useCallback(async ({ workflowId, targetKey, snapshotText, run }: StartEnhanceOptions) => {
    if (!workflowId || !targetKey) return;
    const key = makeKey(workflowId, targetKey);
    const prevCtrl = controllersRef.current[key];
    if (prevCtrl) {
      try {
        prevCtrl.abort();
      } catch {
        // ignore
      }
    }
    const ctrl = new AbortController();
    controllersRef.current[key] = ctrl;
    const requestId = ++reqSeqRef.current;
    const startedAt = Date.now();
    setNowMs(startedAt);

    setEntries((prev) => {
      const existing = prev[key];
      return {
        ...prev,
        [key]: {
          workflowId,
          targetKey,
          status: "running",
          requestId,
          snapshotText,
          startedAt,
          warning: null,
          error: null,
          appliedOriginal: existing?.appliedOriginal,
          appliedEnhanced: existing?.appliedEnhanced,
        },
      };
    });

    try {
      const res = await run(ctrl.signal);
      if (ctrl.signal.aborted) return;
      const elapsedSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      setEntries((prev) => {
        const cur = prev[key];
        if (!cur || cur.requestId !== requestId) return prev;
        return {
          ...prev,
          [key]: {
            ...cur,
            status: "ready",
            enhancedText: res.enhancedText,
            warning: res.warning ?? null,
            error: null,
            elapsedSec,
          },
        };
      });
    } catch (err) {
      if (ctrl.signal.aborted || isAbortError(err)) return;
      setEntries((prev) => {
        const cur = prev[key];
        if (!cur || cur.requestId !== requestId) return prev;
        return {
          ...prev,
          [key]: {
            ...cur,
            status: "error",
            error: err instanceof Error ? err.message : String(err),
          },
        };
      });
    } finally {
      if (controllersRef.current[key] === ctrl) {
        delete controllersRef.current[key];
      }
    }
  }, []);

  const cancelEnhance = useCallback((workflowId: string, targetKey: string) => {
    const key = makeKey(workflowId, targetKey);
    const ctrl = controllersRef.current[key];
    if (ctrl) {
      try {
        ctrl.abort();
      } catch {
        // ignore
      }
      delete controllersRef.current[key];
    }
    setEntries((prev) => {
      const cur = prev[key];
      if (!cur) return prev;
      return {
        ...prev,
        [key]: {
          ...cur,
          status: "idle",
          error: null,
          warning: null,
        },
      };
    });
  }, []);

  const dismissProposal = useCallback((workflowId: string, targetKey: string) => {
    const key = makeKey(workflowId, targetKey);
    setEntries((prev) => {
      const cur = prev[key];
      if (!cur) return prev;
      return {
        ...prev,
        [key]: {
          ...cur,
          status: "idle",
          enhancedText: undefined,
          warning: null,
          error: null,
        },
      };
    });
  }, []);

  const markApplied = useCallback(
    (workflowId: string, targetKey: string, originalText: string, appliedText: string) => {
      const key = makeKey(workflowId, targetKey);
      setEntries((prev) => {
        const cur = prev[key];
        return {
          ...prev,
          [key]: {
            workflowId,
            targetKey,
            status: "idle",
            requestId: cur?.requestId ?? 0,
            snapshotText: originalText,
            appliedOriginal: originalText,
            appliedEnhanced: appliedText,
          },
        };
      });
    },
    [],
  );

  const clearAppliedHistory = useCallback((workflowId: string, targetKey: string) => {
    const key = makeKey(workflowId, targetKey);
    setEntries((prev) => {
      const cur = prev[key];
      if (!cur) return prev;
      return {
        ...prev,
        [key]: {
          ...cur,
          appliedOriginal: undefined,
          appliedEnhanced: undefined,
        },
      };
    });
  }, []);

  return {
    entries,
    nowMs,
    getEntry,
    getElapsedSec,
    getWorkflowPending,
    startEnhance,
    cancelEnhance,
    dismissProposal,
    markApplied,
    clearAppliedHistory,
  };
}
