// Mirror of forgehub_backend/param_roles.py. Keep both in sync.
import type { ParamRole, Workflow, WorkflowParam } from "./api";

export const SCHEMA_VERSION = 2;

export const PARAM_ROLES: ParamRole[] = [
  "none",
  "primary_prompt",
  "prompt_modifier",
  "random_seed",
  "enhancer_toggle",
  "bypass_toggle",
  "media_image",
  "media_video",
  "media_audio",
  "resolution_split",
];

const VALID = new Set<string>(PARAM_ROLES);
const MEDIA: Record<string, ParamRole> = {
  images: "media_image",
  video: "media_video",
  audio: "media_audio",
};

export function isSeedName(...candidates: Array<string | undefined | null>): boolean {
  for (const c of candidates) {
    const s = String(c ?? "").trim().toLowerCase();
    if (!s) continue;
    if (s === "seed" || s === "noise_seed" || s.endsWith(":seed") || s.endsWith(":noise_seed") || s.endsWith(".seed")) {
      return true;
    }
  }
  return false;
}

/** `<node_id>:<widget>` of a node-bound param, or null. */
export function nodeAddress(p: WorkflowParam): string | null {
  const target = String(p.target || "job");
  if (target.startsWith("node:")) return target.slice(5) || null;
  if (target === "node" && p.key.includes(":")) return p.key;
  return null;
}

/** Ordered list of `<node_id>:<widget>` addresses from `targets` (or single `target`). */
export function nodeAddresses(p: WorkflowParam): string[] {
  const rawTargets = p.targets;
  if (Array.isArray(rawTargets) && rawTargets.length > 0) {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const item of rawTargets) {
      const s = String(item || "").trim();
      const addr = s.startsWith("node:") ? s.slice(5).trim() : s;
      if (addr && addr.includes(":") && !seen.has(addr)) {
        seen.add(addr);
        out.push(addr);
      }
    }
    if (out.length > 0) return out;
  }
  const single = nodeAddress(p);
  return single ? [single] : [];
}

export function inferLegacyRole(p: WorkflowParam, bypassGroups: string[] = []): ParamRole {
  const target = String(p.target || "job");
  if (p.key === "prompt") return "primary_prompt";
  if (target === "prompt") return "prompt_modifier";
  if (p.key === "enhance") return "enhancer_toggle";
  if (p.key.startsWith("enable_") && bypassGroups.includes(p.key.slice(7))) return "bypass_toggle";
  if (p.type && MEDIA[p.type]) return MEDIA[p.type];
  if (p.splits && p.splits.length) return "resolution_split";
  const addr = nodeAddress(p);
  if (addr && isSeedName(p.key, addr)) return "random_seed";
  return "none";
}

/** Explicit valid `role` wins; otherwise infer from legacy conventions. */
export function effectiveRole(p: WorkflowParam, bypassGroups: string[] = []): ParamRole {
  const explicit = String(p.role || "").trim();
  if (VALID.has(explicit)) return explicit as ParamRole;
  return inferLegacyRole(p, bypassGroups);
}

export function firstWithRole(
  params: WorkflowParam[] | undefined,
  role: ParamRole,
  bypassGroups: string[] = [],
): WorkflowParam | undefined {
  return (params || []).find((p) => effectiveRole(p, bypassGroups) === role);
}

export function hasRole(params: WorkflowParam[] | undefined, role: ParamRole, bypassGroups: string[] = []): boolean {
  return firstWithRole(params, role, bypassGroups) !== undefined;
}

/** Form-state key of the primary prompt (falls back to the legacy "prompt"). */
export function primaryPromptKey(params: WorkflowParam[] | undefined, bypassGroups: string[] = []): string {
  return firstWithRole(params, "primary_prompt", bypassGroups)?.key || "prompt";
}

/** Extract prompt text and its parameter key from a job's parameters dict (handling node-prefixed keys). */
export function extractPromptFromParams(
  params?: Record<string, unknown> | null,
): { prompt: string; key: string | null } {
  if (!params) return { prompt: "", key: null };
  const direct = params.prompt;
  if (typeof direct === "string" && direct.trim()) {
    return { prompt: direct.trim(), key: "prompt" };
  }
  for (const [k, v] of Object.entries(params)) {
    if (typeof v !== "string" || !v.trim()) continue;
    const kl = k.toLowerCase();
    if ((kl.endsWith(":prompt") || kl.endsWith(":positive_prompt")) && !kl.includes("negative") && !kl.includes("system")) {
      return { prompt: v.trim(), key: k };
    }
  }
  return { prompt: "", key: null };
}

export function extractJobPrompts(
  job?: { parameters?: Record<string, unknown> | null; parameters_expanded?: Record<string, unknown> | null } | null,
): { rawPrompt: string; expandedPrompt: string; promptKey: string | null } {
  if (!job) return { rawPrompt: "", expandedPrompt: "", promptKey: null };
  const raw = extractPromptFromParams(job.parameters);
  const exp = extractPromptFromParams(job.parameters_expanded);
  return {
    rawPrompt: raw.prompt,
    expandedPrompt: exp.prompt,
    promptKey: raw.key || exp.key,
  };
}

/** Client-side twin of backend `migrate_parameters_to_v2` (idempotent). */
export function migrateParamsToV2(params: WorkflowParam[], bypassGroups: string[] = []): WorkflowParam[] {
  return params.map((p) => {
    const q: WorkflowParam = { ...p };
    if (q.target === "node" && q.key.includes(":")) q.target = `node:${q.key}`;
    q.role = effectiveRole(q, bypassGroups);
    return q;
  });
}

export type RunpodExecMode = "v2_pure" | "v2_director" | "director_phase_b" | "legacy_v1";

export function runpodExecutionMode(
  meta: Workflow | null,
  nodes: Array<{ class_type?: string }>,
): RunpodExecMode | null {
  if (!meta || meta.provider === "comfy_cloud" || meta.public_endpoint) return null;
  const hasDirectorNode = nodes.some(
    (n) => n.class_type === "MiniMaxH3DirectorCS" || n.class_type === "LTXDirector",
  );
  const hasDirectorCfg = Boolean(meta.director_config?.node_id);
  if (hasDirectorNode && !hasDirectorCfg) {
    return "director_phase_b";
  }
  const directorKeys = new Set([
    "prompt", "segments", "segment_seconds", "seconds", "fps",
    "global_prompt", "style", "subject_description", "reference_mode",
    "enhance", "vl_preset", "image_size", "images",
  ]);
  const params = meta.parameters || [];
  const groups = Object.keys(meta.bypass_groups || {});
  const graphRoles = new Set(["bypass_toggle", "prompt_modifier", "media_image", "media_video", "media_audio"]);
  for (const p of params) {
    const target = String(p.target || "job");
    const role = effectiveRole(p, groups);
    if (target === "ui" || nodeAddresses(p).length > 0 || target.startsWith("bypass_group:") || graphRoles.has(role)) {
      continue;
    }
    if (p.splits && p.splits.length > 0 && p.splits.every((d) => String(d).includes(":"))) continue;
    if (p.json_splits && p.json_splits.length > 0 && p.json_splits.every((d) => String(d).split("#")[0].includes(":"))) continue;
    if (p.option_patches && Object.keys(p.option_patches).length > 0) continue;
    if (hasDirectorCfg && directorKeys.has(p.key)) continue;
    return "legacy_v1";
  }
  const primary = firstWithRole(params, "primary_prompt", groups);
  if (primary && nodeAddresses(primary).length === 0) return "legacy_v1";
  return hasDirectorCfg ? "v2_director" : "v2_pure";
}
