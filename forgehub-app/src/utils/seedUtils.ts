import type { JobRecord, WorkflowParam } from "../api";

export type SeedMode = "auto" | "fixed";

const SAFE_31BIT_MAX = 2147483647; // 2^31 - 1

export function generateRandomSeed(param?: WorkflowParam): number {
  let lo = 1;
  let hi = SAFE_31BIT_MAX;
  if (typeof param?.max === "number" && Number.isFinite(param.max) && param.max >= 0) {
    hi = Math.min(Math.floor(param.max), SAFE_31BIT_MAX);
  }
  const rawMin = (param as { min?: number } | undefined)?.min;
  if (typeof rawMin === "number" && Number.isFinite(rawMin) && rawMin > 0) {
    lo = Math.floor(rawMin);
  }
  if (lo > hi) lo = Math.max(0, hi);
  const span = hi - lo + 1;
  if (span <= 1) return lo;

  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return lo + (arr[0] % span);
  }
  return lo + Math.floor(Math.random() * span);
}

export function resolveJobSeedValue(
  job: Pick<JobRecord, "parameters" | "parameters_expanded" | "inputs">,
  key: string,
): { value: number | null; wasAuto: boolean } {
  const rawVal = job.parameters?.[key];
  const expVal = job.parameters_expanded?.[key];
  const seedModes = (job.inputs?.seed_modes ?? null) as Record<string, string> | null;
  const recordedMode = seedModes?.[key];

  const parseNum = (v: unknown): number | null => {
    if (typeof v === "number" && Number.isFinite(v)) return Math.trunc(v);
    if (typeof v === "string" && v.trim() !== "") {
      const n = Number(v);
      if (Number.isFinite(n)) return Math.trunc(n);
    }
    return null;
  };

  const rawNum = parseNum(rawVal);
  const expNum = parseNum(expVal);

  // Legacy job: raw seed was -1 (negative), resolved seed is in parameters_expanded
  if (rawNum !== null && rawNum < 0) {
    return {
      value: expNum !== null && expNum >= 0 ? expNum : null,
      wasAuto: true,
    };
  }

  const effectiveNum = rawNum !== null ? rawNum : expNum;
  return {
    value: effectiveNum !== null && effectiveNum >= 0 ? effectiveNum : null,
    wasAuto: recordedMode === "auto",
  };
}
