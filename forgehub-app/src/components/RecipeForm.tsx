import { AlertCircle, CheckCircle2, ChevronDown, ChevronRight, Dices, EyeOff, Film, GripVertical, History, ImagePlus, Images, Languages, Lock, Music, RotateCcw, Search, Shuffle, Sparkles, X, XCircle } from "lucide-react";
import type { OutputPickerTarget } from "../utils/mediaInputTargets";
import { generateRandomSeed, type SeedMode } from "../utils/seedUtils";
import { useEffect, useRef, useState } from "react";
import type { DirectorConfig, ForgeHubClient, JobRecord, PromptTranslation, WorkflowParam } from "../api";
import DirectorStoryboardEditor from "./DirectorStoryboardEditor";
import PromptEnhancerTray from "./PromptEnhancerTray";
import { usePromptEnhancer, type PromptEnhancerController } from "../hooks/usePromptEnhancer";
import { effectiveRole, extractJobPrompts, firstWithRole, hasRole, primaryPromptKey } from "../paramRoles";
import { Card, Label, Select, TextArea, TextInput, Toggle } from "./ui";
import OutputThumb from "./OutputThumb";
import WildcardTextArea from "./WildcardTextArea";
import { format, localizeParamLabel, Translations, useLang, useT } from "../i18n";

const SEC_TITLES: Record<string, keyof Translations> = {
  "Prompt": "secPrompt",
  "Enhancer (QwenVL)": "secEnhancer",
  "Generation": "secGeneration",
  "Post-processing": "secPost",
  "Advanced": "secAdvanced",
  "Parameters": "secParameters",
};

// Aspect-ratio → size presets for the `image_size` param (Pixaroma-style picker).
const SIZE_PRESETS: Record<string, string[]> = {
  "16:9": ["1344x768", "1536x864", "1920x1088", "2048x1152"],
  "4:3": ["1152x864", "1440x1088", "2048x1536"],
  "1:1": ["1024x1024", "1152x1152", "1344x1344", "2048x2048"],
  "3:4": ["864x1152", "1088x1440", "1536x2048"],
  "9:16": ["768x1344", "864x1536", "1088x1920", "1152x2048"],
  "2:3": ["768x1152", "832x1248", "1344x2016"],
  "3:2": ["1152x768", "1248x832", "2016x1344"],
  "21:9": ["1536x640", "2016x864", "2528x1088"],
};

// MiniMax resolution node: [w, h, tier] per aspect ratio (ComfyUI-PerfectVideoResolution).
// Tiers above Native are upscaler territory — H3's trained envelope ends at the
// Native budget, so the picker offers only what the model renders well directly.
const VIDEO_PRESETS: Record<string, [number, number, string][]> = {
  "1:1": [[512,512,"Fast Draft"],[640,640,"Preview"],[768,768,"High Detail"],[1024,1024,"Native"]],
  "3:4": [[448,576,"Fast Draft"],[576,736,"Preview"],[672,896,"High Detail"],[864,1184,"Native"]],
  "4:3": [[576,448,"Fast Draft"],[736,576,"Preview"],[896,672,"High Detail"],[1184,864,"Native"]],
  "9:16": [[384,672,"Fast Draft"],[480,864,"Preview"],[576,1024,"High Detail"],[768,1344,"Native"]],
  "16:9": [[672,384,"Fast Draft"],[864,480,"Preview"],[1024,576,"High Detail"],[1344,768,"Native"]],
  "21:9": [[768,320,"Fast Draft"],[992,416,"Preview"],[1184,512,"High Detail"],[1536,672,"Native"]],
};

const videoLabel = (row: [number, number, string]) => `${row[2]} — ${row[0]}×${row[1]}`;
const videoTier = (v: string) =>
  (VIDEO_PRESETS["1:1"].map((r) => r[2]).find((t) => v.includes(t)) || "Native");

function ratioOf(size: string): string | null {
  for (const [ratio, sizes] of Object.entries(SIZE_PRESETS)) {
    if (sizes.includes(size)) return ratio;
  }
  return null;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a)) || 1;
  let y = Math.abs(Math.round(b)) || 1;
  while (y) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function SizePicker({ value, onChange, options }: { value: string; onChange: (v: string) => void; options?: string[] }) {
  const t = useT();
  const opts = options ?? [];
  const autoOpt = opts.find((o) => /^auto\b/i.test(o.trim()));
  const tagged = opts.filter((o) => /^\d+[xX×*]\d+\s*\(/.test(o));
  const ratioOnly =
    tagged.length === 0
      ? opts
          .map((o) => {
            if (/^auto/i.test(o.trim())) return null;
            const m = o.match(/(\d+)\s*:\s*(\d+)/);
            if (!m) return null;
            const label = `${m[1]}:${m[2]}`;
            const sub = o.match(/\(([^)]+)\)/)?.[1]?.trim() ?? "";
            return { raw: o, label, rw: Number(m[1]), rh: Number(m[2]), sub };
          })
          .filter((x): x is { raw: string; label: string; rw: number; rh: number; sub: string } => x !== null)
      : [];

  const isRatioOnly = ratioOnly.length > 0;
  const isAuto = !!autoOpt && value.trim().toLowerCase().startsWith("auto");

  if (isRatioOnly) {
    return (
      <div className="flex flex-wrap gap-1.5">
        {autoOpt && (
          <button
            type="button"
            onClick={() => onChange(autoOpt)}
            className={`flex w-16 flex-col items-center gap-1 rounded-lg border px-1 py-2 transition-all duration-150 ${
              isAuto
                ? "border-accent/60 bg-accent/10 text-accent shadow-[0_0_12px_rgb(124_92_255/0.15)]"
                : "border-border bg-bg-elev text-muted hover:border-border-strong hover:bg-panel-hover hover:text-text"
            }`}
          >
            <Sparkles size={14} className="text-current" />
            <span className="text-[10px] font-semibold">Auto</span>
          </button>
        )}
        {ratioOnly.map((item) => {
          const sel = item.raw === value;
          const rw = Math.max(1, item.rw);
          const rh = Math.max(1, item.rh);
          return (
            <button
              key={item.raw}
              type="button"
              title={item.raw}
              onClick={() => onChange(item.raw)}
              className={`flex min-w-[64px] flex-col items-center gap-1 rounded-lg border px-1.5 py-2 transition-all duration-150 ${
                sel
                  ? "border-accent/60 bg-accent/10 text-accent shadow-[0_0_12px_rgb(124_92_255/0.15)]"
                  : "border-border bg-bg-elev text-muted hover:border-border-strong hover:bg-panel-hover hover:text-text"
              }`}
            >
              <span
                className="rounded-sm border border-current"
                style={{
                  width: Math.min(24, Math.max(8, 10 + (rw / rh) * 10)),
                  height: Math.min(24, Math.max(8, 10 + (rh / rw) * 10)),
                }}
              />
              <span className="text-[10px] font-semibold">{item.label}</span>
              {item.sub && (
                <span className="max-w-[74px] truncate text-[8.5px] opacity-75">{item.sub}</span>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  const useTagged = tagged.length > 0;
  const plainSizes = !useTagged ? opts.filter((o) => /^\d+[xX×*]\d+$/.test(o.trim())) : [];
  const usePlainCustom = !useTagged && plainSizes.length > 0;
  const groups: Record<string, string[]> = {};
  const taggedMeta: Record<string, { dims: string; tier: string }> = {};
  if (useTagged) {
    for (const o of tagged) {
      const m = o.match(/^(\d+)[xX×*](\d+)\s*\((.+)\)\s*$/);
      if (m) {
        const inner = m[3].trim();
        const rm = inner.match(/(\d+\s*:\s*\d+)/);
        const canonicalRatio = rm ? rm[1].replace(/\s+/g, "") : inner;
        const tier = rm ? inner.replace(rm[1], "").trim() : "";
        (groups[canonicalRatio] ??= []).push(o);
        taggedMeta[o] = { dims: `${m[1]}×${m[2]}`, tier };
      }
    }
  } else if (usePlainCustom) {
    for (const o of plainSizes) {
      const [w, h] = o.trim().split(/[xX×*]/).map(Number);
      const r = ratioOf(o) ?? `${w / gcd(w, h)}:${h / gcd(w, h)}`;
      (groups[r] ??= []).push(o);
    }
  }
  const presets = useTagged || usePlainCustom ? groups : SIZE_PRESETS;
  const active = isAuto
    ? "__auto__"
    : useTagged
      ? (Object.keys(groups).find((r) => groups[r].includes(value)) ?? Object.keys(groups)[0])
      : usePlainCustom
        ? (Object.keys(groups).find((r) => groups[r].includes(value)) ?? Object.keys(groups)[0])
        : (ratioOf(value) ?? "1:1");
  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        {autoOpt && (
          <button
            type="button"
            onClick={() => onChange(autoOpt)}
            className={`flex w-16 flex-col items-center gap-1 rounded-lg border px-1 py-2 transition-all duration-150 ${
              isAuto
                ? "border-accent/60 bg-accent/10 text-accent shadow-[0_0_12px_rgb(124_92_255/0.15)]"
                : "border-border bg-bg-elev text-muted hover:border-border-strong hover:bg-panel-hover hover:text-text"
            }`}
          >
            <Sparkles size={14} className="text-current" />
            <span className="text-[10px] font-semibold">Auto</span>
          </button>
        )}
        {Object.keys(presets).map((ratio) => {
          const [rw, rh] = ratio.split(":").map(Number);
          const sel = ratio === active;
          return (
            <button
              key={ratio}
              type="button"
              onClick={() => onChange(presets[ratio][0])}
              className={`flex w-16 flex-col items-center gap-1 rounded-lg border px-1 py-2 transition-all duration-150 ${
                sel
                  ? "border-accent/60 bg-accent/10 text-accent shadow-[0_0_12px_rgb(124_92_255/0.15)]"
                  : "border-border bg-bg-elev text-muted hover:border-border-strong hover:bg-panel-hover hover:text-text"
              }`}
            >
              <span
                className="rounded-sm border border-current"
                style={{
                  width: Math.min(22, Math.max(8, 10 + ((rw || 1) / (rh || 1)) * 10)),
                  height: Math.min(22, Math.max(8, 10 + ((rh || 1) / (rw || 1)) * 10)),
                }}
              />
              <span className="text-[10px] font-semibold">{ratio}</span>
            </button>
          );
        })}
      </div>
      {isAuto && (
        <div className="mt-2 text-[11px] text-muted">{t.sizeAutoHint}</div>
      )}
      {!isAuto && presets[active] && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {presets[active].map((s) => {
            const tm = taggedMeta[s];
            const label = tm
              ? `${tm.dims}${tm.tier ? ` · ${tm.tier}` : ""}`
              : s.replace(/[xX*]/g, "×");
            return (
              <button
                key={s}
                type="button"
                onClick={() => onChange(s)}
                className={`rounded-md border px-2 py-1 font-mono text-[11px] transition-all duration-150 ${
                  s === value
                    ? "border-accent/60 bg-accent/10 text-accent"
                    : "border-border bg-bg-elev text-muted hover:border-border-strong hover:bg-panel-hover hover:text-text"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function SearchableSelect({
  value,
  options,
  onChange,
  placeholder = "Filter options…",
}: {
  value: string;
  options: string[];
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [open]);

  const filtered = query.trim()
    ? options.filter((o) => o.toLowerCase().includes(query.trim().toLowerCase()))
    : options;
  const visible = filtered.slice(0, 150);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-border bg-bg-elev px-3 py-2 text-left text-[13px] text-text transition-all hover:border-border-strong focus:border-accent/70"
      >
        <span className="min-w-0 flex-1 truncate font-mono text-[12px]">
          {value || options[0] || "—"}
        </span>
        <span className="shrink-0 rounded bg-panel px-1.5 py-0.5 text-[10px] text-faint">
          {options.length}
        </span>
        <ChevronDown size={13} className={`shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="absolute left-0 right-0 top-full z-40 mt-1 overflow-hidden rounded-xl border border-border-strong bg-panel shadow-[var(--shadow-pop)]">
          <div className="flex items-center gap-2 border-b border-border bg-bg-elev px-2.5 py-2">
            <Search size={13} className="shrink-0 text-faint" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setOpen(false);
              }}
              placeholder={placeholder}
              className="w-full bg-transparent text-[12px] text-text outline-none placeholder:text-faint"
            />
            {query && (
              <button type="button" onClick={() => setQuery("")} className="text-faint hover:text-text">
                <X size={12} />
              </button>
            )}
          </div>
          <div className="max-h-60 overflow-y-auto p-1">
            {visible.map((o) => (
              <button
                key={o}
                type="button"
                onClick={() => {
                  onChange(o);
                  setOpen(false);
                  setQuery("");
                }}
                className={`block w-full truncate rounded-lg px-2.5 py-1.5 text-left font-mono text-[11.5px] transition-colors ${
                  o === value
                    ? "bg-accent/15 font-semibold text-accent-hover"
                    : "text-text hover:bg-panel-hover"
                }`}
                title={o}
              >
                {o}
              </button>
            ))}
            {filtered.length === 0 && (
              <div className="px-3 py-4 text-center text-[11px] text-faint">No matches</div>
            )}
            {filtered.length > visible.length && (
              <div className="px-2.5 py-1.5 text-center text-[10px] text-faint">
                Showing {visible.length} of {filtered.length} — type to filter
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ChipsPicker({ value, options, onChange }: { value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          onClick={() => onChange(o)}
          className={`rounded-lg border px-2.5 py-1.5 text-[11.5px] font-medium transition-all duration-150 ${
            o === value
              ? "border-accent/60 bg-accent/15 text-accent shadow-[0_0_10px_rgb(124_92_255/0.15)]"
              : "border-border bg-bg-elev text-muted hover:border-border-strong hover:bg-panel-hover hover:text-text"
          }`}
        >
          {o}
        </button>
      ))}
    </div>
  );
}

function SegmentedPicker({ value, options, onChange }: { value: string; options: string[]; onChange: (v: string) => void }) {
  const t = useT();
  const many = options.length > 3;
  return (
    <div className="flex overflow-hidden rounded-full border border-border">
      {options.map((o, i) => {
        const sel = value === o;
        const clean = o.replace(/\s+-\s+.*$/, "").trim();
        const label = clean.toLowerCase() === "passthrough" ? t.postPassthrough : clean;
        return (
          <button
            key={o}
            type="button"
            onClick={() => onChange(o)}
            className={`min-w-0 flex-1 ${many ? "px-1.5 py-1.5 text-[11px] leading-tight" : "px-3 py-2 text-[12px]"} font-semibold uppercase tracking-wide transition-colors ${
              sel ? "bg-accent text-white" : "bg-bg-elev text-muted hover:text-text"
            } ${i > 0 ? "border-l border-border" : ""}`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

// Param keys grouped into sections — everything else falls to "Parameters".
const SECTIONS: Array<{ title: string; keys: string[] }> = [
  { title: "Prompt", keys: ["prompt", "style", "images", "video", "global_prompt", "subject_description"] },
  { title: "Enhancer (QwenVL)", keys: ["enhance", "vl_preset", "camera_tag"] },
  { title: "Generation", keys: ["seconds", "config", "seed", "image_size", "pass1_resolution", "final_resolution"] },
  { title: "Post-processing", keys: ["post_processing", "upscale", "upscale_model", "upscale_target", "rife", "enable_rife", "enable_film_grain"] },
];

const BINARY_PAIRS: Array<[string, string]> = [
  ["on", "off"],
  ["enable", "disable"],
  ["true", "false"],
];

const binarySelectPair = (p: WorkflowParam): [string, string] | null => {
  const opts = p.options ?? [];
  if (opts.length !== 2) return null;
  const lower = new Set(opts.map((o) => o.trim().toLowerCase()));
  for (const [a, b] of BINARY_PAIRS) {
    if (lower.has(a) && lower.has(b)) {
      const onOpt = opts.find((o) => o.trim().toLowerCase() === a) ?? a;
      const offOpt = opts.find((o) => o.trim().toLowerCase() === b) ?? b;
      return [onOpt, offOpt];
    }
  }
  return null;
};

const resolveDisplayWidget = (p: WorkflowParam): string | undefined => {
  if (p.widget && p.widget !== "auto") return p.widget;
  if (p.segmented) return "segmented";
  if (effectiveRole(p) === "resolution_split" || p.key === "image_size") return "aspect_ratio";
  if (effectiveRole(p) === "primary_prompt") return "wildcard_textarea";
  if (p.type === "select" && (p.options?.length ?? 0) > 50) return "searchable_select";
  return undefined;
};

// Anything rendered as a switch — binary selects and bools — pairs two per row.
const isToggle = (p: WorkflowParam) => {
  const w = resolveDisplayWidget(p);
  if (w === "toggle") return true;
  if (w && w !== "auto") return false;
  return p.type === "bool" || binarySelectPair(p) !== null;
};

// Numeric and plain-select params pack two per row; everything else gets a full row.
const isCompact = (p: WorkflowParam) => {
  const w = resolveDisplayWidget(p);
  if (w === "aspect_ratio" || w === "size_picker" || w === "segmented" || w === "chips" || w === "textarea" || w === "wildcard_textarea") {
    return false;
  }
  if ((p.type === "int" || p.type === "float") && (p.options?.length ?? 0) > 0) {
    return false;
  }
  if (w === "searchable_select" || w === "select" || w === "input") {
    return true;
  }
  return p.type === "int" || p.type === "float" || p.type === "select";
};

interface Props {
  client: ForgeHubClient;
  workflowId?: string;
  endpointId?: string;
  parameters: WorkflowParam[];
  values: Record<string, unknown>;
  setValue: (key: string, value: unknown) => void;
  imageSlots: Record<string, string[]>;
  setImageSlots: React.Dispatch<React.SetStateAction<Record<string, string[]>>>;
  onError: (msg: string) => void;
  // ShowText trace of the last finished job ("Wildcards expanded", "Final prompt").
  jobTexts?: Record<string, string>;
  mediaHidden?: boolean;
  onImportJob?: (job: JobRecord) => void;
  onOpenHistory?: () => void;
  dataDirVersion?: number;
  wildcardsVersion?: number;
  chatEnabled?: boolean;
  promptEnhancer?: PromptEnhancerController;
  onOpenWildcards?: (prefix?: string) => void;
  onSaveSelectionAsWildcard?: (selectedText: string, prefix?: string) => void;
  selectedParamKey?: string | null;
  onSelectParam?: (paramKey: string) => void;
  scrollToParam?: { key: string; seq: number } | null;
  directorConfig?: DirectorConfig | null;
  promptTranslation?: PromptTranslation | null;
  onPromptTranslationChange?: (t: PromptTranslation | null) => void;
  onOpenTranslator?: () => void;
  onPickFromOutputs?: (target: Omit<OutputPickerTarget, "returnMode">) => void;
  seedModes?: Record<string, SeedMode>;
  onSeedModeChange?: (key: string, mode: SeedMode) => void;
  importedOriginalSeeds?: Record<string, number>;
  onClearImportedSeed?: (key: string) => void;
}

export default function RecipeForm({
  client,
  workflowId = "",
  endpointId = "",
  parameters,
  values,
  setValue,
  imageSlots,
  setImageSlots,
  onError,
  jobTexts = {},
  mediaHidden = false,
  onImportJob,
  onOpenHistory,
  dataDirVersion = 0,
  wildcardsVersion = 0,
  chatEnabled = false,
  promptEnhancer,
  onOpenWildcards,
  onSaveSelectionAsWildcard,
  selectedParamKey = null,
  onSelectParam,
  scrollToParam = null,
  directorConfig = null,
  promptTranslation = null,
  onPromptTranslationChange,
  onOpenTranslator,
  onPickFromOutputs,
  seedModes,
  onSeedModeChange,
  importedOriginalSeeds,
  onClearImportedSeed,
}: Props) {
  const t = useT();
  const { lang } = useLang();
  const pLabel = (p: WorkflowParam) => localizeParamLabel(p.label || p.key, lang);
  const [preflightMissing, setPreflightMissing] = useState<string[]>([]);
  const [preflightMissingProfiles, setPreflightMissingProfiles] = useState<string[]>([]);
  const [preflightMissingModels, setPreflightMissingModels] = useState<string[]>([]);
  const [preflightVolumeName, setPreflightVolumeName] = useState<string>("");
  useEffect(() => {
    if (!workflowId || !endpointId) {
      setPreflightMissing([]);
      setPreflightMissingProfiles([]);
      setPreflightMissingModels([]);
      setPreflightVolumeName("");
      return;
    }
    let cancelled = false;
    client
      .preflightWorkflow(workflowId, endpointId)
      .then((res) => {
        if (!cancelled) {
          setPreflightMissing(res.missing_nodes || []);
          setPreflightMissingProfiles(res.missing_profiles || []);
          setPreflightMissingModels(res.missing_models || []);
          setPreflightVolumeName(res.volume_name || "");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPreflightMissing([]);
          setPreflightMissingProfiles([]);
          setPreflightMissingModels([]);
          setPreflightVolumeName("");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [client, workflowId, endpointId]);
  const [storyboardVisual, setStoryboardVisual] = useState(true);
  const fileRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<JobRecord[] | null>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [dragSlot, setDragSlot] = useState<{ paramKey: string; index: number } | null>(null);
  const [dragOverSlot, setDragOverSlot] = useState<{
    paramKey: string;
    index: number;
    position: "before" | "after";
  } | null>(null);
  const localEnhancer = usePromptEnhancer();
  const enhancer = promptEnhancer ?? localEnhancer;
  const [autoDisabledEnhancer, setAutoDisabledEnhancer] = useState(false);

  const reorderImageSlot = (
    paramKey: string,
    fromIndex: number,
    targetIndex: number,
    position: "before" | "after"
  ) => {
    setImageSlots((prev) => {
      const cur = [...(prev[paramKey] ?? [])];
      if (fromIndex < 0 || fromIndex >= cur.length || targetIndex < 0 || targetIndex >= cur.length) {
        return prev;
      }
      let insertAt = position === "after" ? targetIndex + 1 : targetIndex;
      if (fromIndex < insertAt) insertAt -= 1;
      if (fromIndex === insertAt) return prev;
      const [moved] = cur.splice(fromIndex, 1);
      cur.splice(insertAt, 0, moved);
      return { ...prev, [paramKey]: cur };
    });
  };

  useEffect(() => {
    setHistoryOpen(false);
    setHistory(null);
  }, [dataDirVersion]);

  const toggleHistory = async () => {
    const next = !historyOpen;
    setHistoryOpen(next);
    if (next) {
      setHistory(null);
      try {
        const res = await client.listJobs({ status: "history", limit: 25 });
        setHistory(res.jobs);
      } catch {
        setHistory([]);
      }
    }
  };

  // Video resolution fields ("*:aspect_ratio" + "*:resolution") stay in sync:
  // changing the ratio rewrites the label with the same tier at the new size.
  const aspectKey = parameters.find((p) => p.key.endsWith(":aspect_ratio"))?.key;
  const resParam = parameters.find((p) => p.key.endsWith(":resolution"));
  const resKey = resParam?.key;
  const aspect = aspectKey ? String(values[aspectKey] ?? "") : "";
  const isVideoPresetRes =
    !!resKey &&
    (!(resParam?.options?.length) ||
      resParam.options.some((o) => ["Fast Draft", "Preview", "High Detail", "Native"].some((tier) => o.includes(tier))));
  const resRows = aspectKey && resKey && isVideoPresetRes ? VIDEO_PRESETS[aspect] : undefined;

  useEffect(() => {
    if (!resRows || !resKey) return;
    const label = videoLabel(resRows.find((r) => r[2] === videoTier(String(values[resKey] ?? ""))) ?? resRows[3]);
    if (values[resKey] !== label) setValue(resKey, label);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aspect]);

  const upload = async (param: WorkflowParam, file: File) => {
    try {
      const res = await client.uploadImage(file);
      const max = param.max ?? 1;
      setImageSlots((prev) => ({
        ...prev,
        [param.key]: [...(prev[param.key] ?? []), res.filename].slice(-max),
      }));
    } catch (e) {
      onError(String(e));
    }
  };

  const uploadMedia = async (param: WorkflowParam, file: File) => {
    try {
      const res = await client.uploadImage(file);
      setValue(param.key, res.filename);
    } catch (e) {
      onError(String(e));
    }
  };

  const dropProps = (key: string, accept: (f: File) => boolean, onFiles: (files: File[]) => void) => ({
    onDragOver: (e: React.DragEvent) => {
      if (dragSlot || e.dataTransfer.types.includes("application/x-forgehub-slot-reorder")) return;
      if (e.dataTransfer.types.includes("Files")) {
        e.preventDefault();
        setDragKey(key);
      }
    },
    onDragLeave: () => setDragKey((k) => (k === key ? null : k)),
    onDrop: (e: React.DragEvent) => {
      if (dragSlot || e.dataTransfer.types.includes("application/x-forgehub-slot-reorder")) return;
      e.preventDefault();
      setDragKey(null);
      const files = [...e.dataTransfer.files].filter(accept);
      if (files.length) onFiles(files);
    },
  });
  const dropActive = (key: string) => dragKey === key;
  const dropRing = (key: string) =>
    dropActive(key) ? "ring-2 ring-accent/60 bg-accent/5" : "";

  const renderField = (p: WorkflowParam) => {
    const v = values[p.key];
    if (p.type === "images") {
      const files = imageSlots[p.key] ?? [];
      const max = p.max ?? 1;
      const canReorder = max > 1 && files.length > 1;
      return (
        <div
          className={`flex flex-wrap gap-2 rounded-lg p-1 transition-all duration-150 ${dropRing(p.key)}`}
          {...dropProps(p.key, (f) => f.type.startsWith("image/"), (dropped) => {
            for (const f of dropped) upload(p, f);
          })}
        >
          {files.map((f, i) => {
            const isDragging = dragSlot?.paramKey === p.key && dragSlot.index === i;
            const isOverThis = dragOverSlot?.paramKey === p.key && dragOverSlot.index === i;
            const overPos = isOverThis ? dragOverSlot.position : null;
            const isNoOp =
              !dragSlot ||
              dragSlot.paramKey !== p.key ||
              dragSlot.index === i ||
              (overPos === "before" && dragSlot.index === i - 1) ||
              (overPos === "after" && dragSlot.index === i + 1);
            const showBeforeBar = isOverThis && overPos === "before" && !isNoOp;
            const showAfterBar = isOverThis && overPos === "after" && !isNoOp;
            return (
            <div
              key={i}
              draggable={canReorder}
              onDragStart={(e) => {
                if (!canReorder) return;
                setDragSlot({ paramKey: p.key, index: i });
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData(
                  "application/x-forgehub-slot-reorder",
                  JSON.stringify({ paramKey: p.key, index: i })
                );
              }}
              onDragOver={(e) => {
                if (!dragSlot || dragSlot.paramKey !== p.key) return;
                e.preventDefault();
                e.stopPropagation();
                e.dataTransfer.dropEffect = "move";
                const rect = e.currentTarget.getBoundingClientRect();
                const position: "before" | "after" =
                  e.clientX < rect.left + rect.width / 2 ? "before" : "after";
                if (
                  dragOverSlot?.paramKey !== p.key ||
                  dragOverSlot.index !== i ||
                  dragOverSlot.position !== position
                ) {
                  setDragOverSlot({ paramKey: p.key, index: i, position });
                }
              }}
              onDragLeave={(e) => {
                if (
                  dragOverSlot?.paramKey === p.key &&
                  dragOverSlot.index === i &&
                  !e.currentTarget.contains(e.relatedTarget as Node | null)
                ) {
                  setDragOverSlot(null);
                }
              }}
              onDrop={(e) => {
                if (!dragSlot || dragSlot.paramKey !== p.key) return;
                e.preventDefault();
                e.stopPropagation();
                const rect = e.currentTarget.getBoundingClientRect();
                const fallbackPos: "before" | "after" =
                  e.clientX < rect.left + rect.width / 2 ? "before" : "after";
                const pos =
                  dragOverSlot?.paramKey === p.key && dragOverSlot.index === i
                    ? dragOverSlot.position
                    : fallbackPos;
                reorderImageSlot(p.key, dragSlot.index, i, pos);
                setDragSlot(null);
                setDragOverSlot(null);
              }}
              onDragEnd={() => {
                setDragSlot(null);
                setDragOverSlot(null);
              }}
              className={`group relative rounded-lg transition-all duration-150 ${
                canReorder ? "cursor-grab active:cursor-grabbing" : ""
              } ${isDragging ? "scale-95 opacity-40" : ""}`}
            >
              {showBeforeBar && (
                <div className="pointer-events-none absolute -left-1.5 bottom-1 top-1 z-20 w-1 rounded-full bg-accent shadow-[0_0_10px_rgb(124_92_255/0.9)]">
                  <span className="absolute -left-1 -top-1 h-3 w-3 rounded-full border-2 border-panel bg-accent" />
                  <span className="absolute -bottom-1 -left-1 h-3 w-3 rounded-full border-2 border-panel bg-accent" />
                </div>
              )}
              {showAfterBar && (
                <div className="pointer-events-none absolute -right-1.5 bottom-1 top-1 z-20 w-1 rounded-full bg-accent shadow-[0_0_10px_rgb(124_92_255/0.9)]">
                  <span className="absolute -left-1 -top-1 h-3 w-3 rounded-full border-2 border-panel bg-accent" />
                  <span className="absolute -bottom-1 -left-1 h-3 w-3 rounded-full border-2 border-panel bg-accent" />
                </div>
              )}
              {mediaHidden ? (
                <div
                  title={f}
                  aria-label={f}
                  className="flex h-36 w-36 flex-col items-center justify-center gap-1.5 rounded-lg border border-border bg-bg-elev/60 px-2.5 text-center text-muted shadow-[var(--shadow-panel)]"
                >
                  <EyeOff size={18} className="text-faint" />
                  <span className="w-full truncate font-mono text-[10px] text-faint">{f}</span>
                </div>
              ) : (
                <img
                  src={client.abs(`/outputs/${f}?type=input`)}
                  alt={f}
                  title={f}
                  draggable={false}
                  className="h-36 w-auto max-w-60 rounded-lg border border-border object-cover shadow-[var(--shadow-panel)]"
                />
              )}
              {max > 1 && (
                <span className="pointer-events-none absolute left-1.5 top-1.5 inline-flex items-center gap-0.5 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                  {canReorder && <GripVertical size={10} className="opacity-80" />}
                  #{i + 1}
                </span>
              )}
              <button
                type="button"
                onClick={() => setImageSlots((prev) => ({ ...prev, [p.key]: files.filter((_, j) => j !== i) }))}
                className="absolute -right-1.5 -top-1.5 rounded-full bg-danger p-0.5 text-white opacity-0 shadow-md transition-opacity group-hover:opacity-100"
              >
                <X size={10} />
              </button>
            </div>
            );
          })}
          {files.length < max && (
            <>
              <input
                ref={(el) => { fileRefs.current[p.key] = el; }}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) upload(p, f);
                  e.target.value = "";
                }}
              />
              {onPickFromOutputs ? (
                <div className="flex h-36 w-36 flex-col overflow-hidden rounded-lg border border-dashed border-border-strong bg-bg-elev/50 transition-all duration-150 hover:border-accent/50">
                  <button
                    type="button"
                    onClick={() => fileRefs.current[p.key]?.click()}
                    className="flex flex-1 flex-col items-center justify-center gap-1 border-b border-dashed border-border-strong/80 text-muted transition-colors hover:bg-accent/5 hover:text-accent"
                  >
                    <ImagePlus size={18} />
                    <span className="text-[11px] font-medium">{t.uploadFromDisk}</span>
                  </button>
                  <button
                    type="button"
                    title={t.pickFromOutputsTitle}
                    onClick={() =>
                      onPickFromOutputs({
                        paramKey: p.key,
                        label: p.label || p.key,
                        kind: "image",
                        max,
                      })
                    }
                    className="flex flex-1 flex-col items-center justify-center gap-1 text-muted transition-colors hover:bg-accent/5 hover:text-accent"
                  >
                    <span className="flex items-center gap-1">
                      <Images size={16} />
                      <Film size={13} className="opacity-80" />
                    </span>
                    <span className="text-[11px] font-medium">{t.pickFromOutputs}</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileRefs.current[p.key]?.click()}
                  className="flex h-36 w-36 items-center justify-center rounded-lg border border-dashed border-border-strong bg-bg-elev/50 text-muted transition-all duration-150 hover:border-accent/60 hover:bg-accent/5 hover:text-accent hover:shadow-[0_0_12px_rgb(124_92_255/0.12)]"
                >
                  <ImagePlus size={24} />
                </button>
              )}
            </>
          )}
        </div>
      );
    }
    const dw = resolveDisplayWidget(p);
    if (isToggle(p)) {
      const pair = binarySelectPair(p);
      if (pair) {
        return (
          <Toggle
            checked={String(v ?? "") === pair[0]}
            onChange={(nv) => setValue(p.key, nv ? pair[0] : pair[1])}
          />
        );
      }
      return <Toggle checked={v !== false} onChange={(nv) => setValue(p.key, nv)} />;
    }
    if (dw === "aspect_ratio" || dw === "size_picker") {
      return <SizePicker value={String(v ?? "")} options={p.options} onChange={(nv) => setValue(p.key, nv)} />;
    }
    if (dw === "segmented" && p.options?.length) {
      return <SegmentedPicker value={String(v ?? "")} options={p.options} onChange={(nv) => setValue(p.key, nv)} />;
    }
    if (dw === "chips" && p.options?.length) {
      return <ChipsPicker value={String(v ?? "")} options={p.options} onChange={(nv) => setValue(p.key, nv)} />;
    }
    if (dw === "searchable_select" && p.options?.length) {
      return (
        <SearchableSelect
          value={String(v ?? "")}
          options={p.options}
          onChange={(nv) => setValue(p.key, nv)}
          placeholder={t.studioSearchOptionsPlaceholder}
        />
      );
    }
    if (p.key.endsWith(":resolution") && resRows) {
      const opts = resRows.map(videoLabel);
      const current = opts.find((o) => o.startsWith(videoTier(String(v ?? ""))));
      return (
        <Select value={current ?? String(v ?? "")} onChange={(e) => setValue(p.key, e.target.value)}>
          {opts.map((o) => <option key={o} value={o}>{o}</option>)}
        </Select>
      );
    }
    if (p.type === "select" || dw === "select") {
      return (
        <Select value={String(v ?? "")} onChange={(e) => setValue(p.key, e.target.value)}>
          {(p.options || []).map((o) => {
            const tag = /^\[[^\]]*\]\s*-\s*/.test(o) ? o.replace(/\s*-.*$/, "") : o;
            return <option key={o} value={o} title={o}>{tag}</option>;
          })}
        </Select>
      );
    }
    if (p.type === "int" || p.type === "float") {
      if (p.type === "int" && effectiveRole(p) === "random_seed") {
        const mode: SeedMode = seedModes?.[p.key] ?? "auto";
        const isAuto = mode === "auto";
        const numVal = typeof v === "number" ? v : Number(v);
        const displayVal = v === undefined || v === null || (Number.isFinite(numVal) && numVal < 0) ? "" : String(v);
        const origSeed = importedOriginalSeeds?.[p.key];
        const showOrigRescue = origSeed !== undefined && Number.isFinite(origSeed) && numVal !== origSeed;

        return (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <TextInput
                type="number"
                min={0}
                value={displayVal}
                onChange={(e) => {
                  const parsed = parseInt(e.target.value || "0", 10);
                  const safe = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
                  setValue(p.key, safe);
                  onSeedModeChange?.(p.key, "fixed");
                }}
                className="min-w-0 flex-1 font-mono"
              />
              <button
                type="button"
                onClick={() => setValue(p.key, generateRandomSeed(p))}
                title={t.seedRollNowTitle}
                className="flex h-[38px] w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-bg-elev text-muted transition-colors hover:border-accent/60 hover:text-accent-hover"
              >
                <Dices size={15} />
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextMode: SeedMode = isAuto ? "fixed" : "auto";
                  onSeedModeChange?.(p.key, nextMode);
                  if (nextMode === "auto" && (!Number.isFinite(numVal) || numVal < 0)) {
                    setValue(p.key, generateRandomSeed(p));
                  }
                }}
                title={isAuto ? t.seedModeAutoTitle : t.seedModeFixedTitle}
                className={`inline-flex h-[38px] shrink-0 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                  isAuto
                    ? "border-accent/50 bg-accent/15 text-accent-hover hover:bg-accent/25"
                    : "border-border bg-bg-elev text-muted hover:border-border-strong hover:text-text"
                }`}
              >
                {isAuto ? <Shuffle size={12} /> : <Lock size={12} />}
                <span>{isAuto ? t.seedModeAuto : t.seedModeFixed}</span>
              </button>
            </div>
            {showOrigRescue && (
              <button
                type="button"
                onClick={() => {
                  setValue(p.key, origSeed);
                  onSeedModeChange?.(p.key, "fixed");
                  onClearImportedSeed?.(p.key);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-bg-elev/70 px-2 py-0.5 text-[10.5px] font-medium text-muted transition-colors hover:border-accent/50 hover:text-accent-hover"
              >
                <RotateCcw size={10} />
                {format(t.seedUseImportedOriginal, origSeed)}
              </button>
            )}
          </div>
        );
      }
      if (p.options?.length) {
        const numVal = v === undefined || v === null || v === "" ? NaN : Number(v);
        return (
          <div className="flex items-center gap-2">
            <div className="flex min-w-0 flex-1 overflow-hidden rounded-full border border-border">
              {p.options.map((o, i) => {
                const optNum = Number(o);
                const sel = Number.isFinite(numVal) && numVal === optNum;
                const optLabel = p.key.endsWith(":quality")
                  ? o === "60"
                    ? t.qualityCompact
                    : o === "75"
                      ? t.qualityStandard
                      : o === "90"
                        ? t.qualityHigh
                        : o
                  : o;
                return (
                  <button
                    key={o}
                    type="button"
                    onClick={() => setValue(p.key, p.type === "int" ? parseInt(o, 10) : parseFloat(o))}
                    className={`min-w-0 flex-1 px-2 py-2 text-[11px] font-semibold tracking-wide transition-colors ${
                      sel ? "bg-accent text-white" : "bg-bg-elev text-muted hover:text-text"
                    } ${i > 0 ? "border-l border-border" : ""}`}
                  >
                    {optLabel}
                  </button>
                );
              })}
            </div>
            <div className="w-20 shrink-0">
              <TextInput
                type="number"
                min={p.min}
                max={p.max}
                value={v === undefined || v === null ? "" : String(v)}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (raw === "") {
                    setValue(p.key, "");
                    return;
                  }
                  let parsed = p.type === "int" ? parseInt(raw, 10) : parseFloat(raw);
                  if (!Number.isFinite(parsed)) return;
                  if (p.min !== undefined && parsed < p.min) parsed = p.min;
                  if (p.max !== undefined && parsed > p.max) parsed = p.max;
                  setValue(p.key, parsed);
                }}
                className="text-center font-mono [-moz-appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
            </div>
          </div>
        );
      }
      return (
        <TextInput
          type="number"
          value={v === undefined || v === null ? "" : String(v)}
          onChange={(e) => setValue(p.key, p.type === "int" ? parseInt(e.target.value || "0", 10) : parseFloat(e.target.value || "0"))}
          className="[-moz-appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
      );
    }
    if (p.type === "video") {
      const fname = String(v ?? "");
      const videoSrc = fname
        ? (fname.startsWith("http") ? fname : client.abs(`/outputs/${fname}?type=input`))
        : "";
      return (
        <div
          className={`flex items-center gap-2 rounded-lg p-1 transition-all duration-150 ${dropRing(p.key)}`}
          {...dropProps(p.key, (f) => f.type.startsWith("video/"), (dropped) => {
            if (dropped[0]) uploadMedia(p, dropped[0]);
          })}
        >
          {videoSrc && !mediaHidden && (
            <video
              src={videoSrc}
              muted
              playsInline
              preload="metadata"
              className="h-36 w-auto max-w-60 rounded-lg border border-border object-cover shadow-[var(--shadow-panel)]"
            />
          )}
          <TextInput
            value={fname}
            onChange={(e) => setValue(p.key, e.target.value)}
            placeholder="https://… (o carica un file)"
          />
          <input
            ref={(el) => { fileRefs.current[p.key] = el; }}
            type="file"
            accept="video/*"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) uploadMedia(p, f);
            }}
          />
          <button
            type="button"
            onClick={() => fileRefs.current[p.key]?.click()}
            className="flex shrink-0 items-center gap-1.5 rounded-lg border border-dashed border-border-strong bg-bg-elev/50 px-3 py-1.5 text-xs text-muted transition-all duration-150 hover:border-accent/60 hover:text-accent"
          >
            <Film size={14} /> {fname ? t.changeVideo : t.uploadVideo}
          </button>
          {onPickFromOutputs && (
            <button
              type="button"
              title={t.pickMediaFromOutputsTitle}
              onClick={() =>
                onPickFromOutputs({
                  paramKey: p.key,
                  label: p.label || p.key,
                  kind: "video",
                  max: 1,
                })
              }
              className="flex shrink-0 items-center gap-1.5 rounded-lg border border-dashed border-border-strong bg-bg-elev/50 px-3 py-1.5 text-xs text-muted transition-all duration-150 hover:border-accent/60 hover:text-accent"
            >
              <Images size={14} /> {t.pickFromOutputs}
            </button>
          )}
        </div>
      );
    }
    if (p.type === "audio") {
      const fname = String(v ?? "");
      return (
        <div
          className={`flex items-center gap-2 rounded-lg p-1 transition-all duration-150 ${dropRing(p.key)}`}
          {...dropProps(p.key, (f) => f.type.startsWith("audio/"), (dropped) => {
            if (dropped[0]) uploadMedia(p, dropped[0]);
          })}
        >
          <TextInput
            value={fname}
            onChange={(e) => setValue(p.key, e.target.value)}
            placeholder="https://… (o carica un file)"
          />
          <input
            ref={(el) => { fileRefs.current[p.key] = el; }}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) uploadMedia(p, f);
            }}
          />
          <button
            type="button"
            onClick={() => fileRefs.current[p.key]?.click()}
            className="flex shrink-0 items-center gap-1.5 rounded-lg border border-dashed border-border-strong bg-bg-elev/50 px-3 py-1.5 text-xs text-muted transition-all duration-150 hover:border-accent/60 hover:text-accent"
          >
            <Music size={14} /> {fname ? t.changeAudio : t.uploadAudio}
          </button>
          {onPickFromOutputs && (
            <button
              type="button"
              title={t.pickMediaFromOutputsTitle}
              onClick={() =>
                onPickFromOutputs({
                  paramKey: p.key,
                  label: p.label || p.key,
                  kind: "audio",
                  max: 1,
                })
              }
              className="flex shrink-0 items-center gap-1.5 rounded-lg border border-dashed border-border-strong bg-bg-elev/50 px-3 py-1.5 text-xs text-muted transition-all duration-150 hover:border-accent/60 hover:text-accent"
            >
              <Images size={14} /> {t.pickFromOutputs}
            </button>
          )}
        </div>
      );
    }
    // text — wildcard_textarea or prompt gets the wildcard-autocomplete textarea
    if (dw === "wildcard_textarea") {
      return (
        <WildcardTextArea
          client={client}
          value={String(v ?? "")}
          presetPrefix={p.wildcard_prefix}
          refreshToken={dataDirVersion + wildcardsVersion * 1000}
          onChange={(nv) => setValue(p.key, nv)}
          onOpenManager={onOpenWildcards}
          onSaveSelectionAsWildcard={onSaveSelectionAsWildcard}
        />
      );
    }
    if (dw === "textarea") {
      return <TextArea value={String(v ?? "")} onChange={(e) => setValue(p.key, e.target.value)} />;
    }
    if (dw === "input") {
      return <TextInput value={String(v ?? "")} onChange={(e) => setValue(p.key, e.target.value)} />;
    }
    return String(v ?? "").length > 60 ? (
      <TextArea value={String(v ?? "")} onChange={(e) => setValue(p.key, e.target.value)} />
    ) : (
      <TextInput value={String(v ?? "")} onChange={(e) => setValue(p.key, e.target.value)} />
    );
  };

  const hiddenByStoryboard = new Set<string>();
  if (directorConfig?.node_id && storyboardVisual) {
    if (directorConfig.kind === "ltx25") {
      hiddenByStoryboard.add("segments");
      hiddenByStoryboard.add("segment_seconds");
      hiddenByStoryboard.add("images");
    } else {
      hiddenByStoryboard.add(primaryPromptKey(parameters));
    }
  }

  const sections = SECTIONS.map((s) => ({
    ...s,
    params: parameters.filter((p) => {
      if (hiddenByStoryboard.has(p.key)) return false;
      if (p.section) return p.section === s.title;
      return (
        s.keys.includes(p.key) ||
        (s.title === "Prompt" && p.key.endsWith(":mode")) ||
        (s.title === "Enhancer (QwenVL)" && p.key.endsWith(":style_tag"))
      );
    }),
  })).filter((s) => s.params.length > 0);
  const sectioned = new Set(sections.flatMap((s) => s.params.map((p) => p.key)));
  const advancedParams = parameters.filter((p) => !hiddenByStoryboard.has(p.key) && p.section === "Advanced");
  const rest = parameters.filter((p) => !sectioned.has(p.key) && !hiddenByStoryboard.has(p.key) && p.section !== "Advanced");

  // Tuning params declared with "parent": "<toggleKey>" appear only while that
  // toggle is "on", in a compact two-column panel under the toggle row.
  const fieldRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [advancedOpen, setAdvancedOpen] = useState(false);

  useEffect(() => {
    setAdvancedOpen(false);
  }, [workflowId]);

  useEffect(() => {
    const key = scrollToParam?.key;
    if (!key) return;
    const targetParam = parameters.find((item) => item.key === key);
    if (targetParam?.section === "Advanced") {
      setAdvancedOpen(true);
    }
    let el = fieldRefs.current[key];
    if (!el) {
      const p = parameters.find((item) => item.key === key);
      if (p?.parent) {
        el = fieldRefs.current[p.parent];
      }
    }
    if (!el) return;
    let container: HTMLElement | null = el.parentElement;
    while (container) {
      const style = window.getComputedStyle(container);
      if (
        (style.overflowY === "auto" || style.overflowY === "scroll") &&
        container.scrollHeight > container.clientHeight
      ) {
        break;
      }
      container = container.parentElement;
    }
    if (container) {
      const cRect = container.getBoundingClientRect();
      const eRect = el.getBoundingClientRect();
      const targetTop =
        container.scrollTop + (eRect.top - cRect.top) - container.clientHeight / 2 + eRect.height / 2;
      container.scrollTo({ top: Math.max(0, targetTop), behavior: "smooth" });
    } else {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [scrollToParam, parameters]);

  const wrapField = (paramKey: string, content: React.ReactNode, extraClass = "") => {
    const isSelected = Boolean(selectedParamKey && selectedParamKey === paramKey);
    return (
      <div
        key={paramKey}
        ref={(el) => {
          fieldRefs.current[paramKey] = el;
        }}
        onMouseDownCapture={onSelectParam ? () => onSelectParam(paramKey) : undefined}
        onFocusCapture={onSelectParam ? () => onSelectParam(paramKey) : undefined}
        className={`${extraClass} ${
          isSelected
            ? "rounded-lg bg-accent/5 p-1 -m-1 ring-2 ring-accent/60 transition"
            : "transition"
        }`.trim()}
      >
        {content}
      </div>
    );
  };

  const childPanel = (parentKey: string) => {
    const kids = parameters.filter((p) => p.parent === parentKey);
    const pv = values[parentKey];
    if (!kids.length || (pv !== "on" && pv !== true)) return null;
    return (
      <div className="grid grid-cols-2 gap-3 rounded-lg border border-border/60 bg-bg-elev/30 p-3">
        {kids.map((k) =>
          wrapField(
            k.key,
            <>
              <Label>{pLabel(k)}</Label>
              {renderField(k)}
            </>,
            isCompact(k) ? "" : "col-span-2",
          ),
        )}
      </div>
    );
  };

  const enhancerParam = firstWithRole(parameters, "enhancer_toggle");
  const enhanceKey = enhancerParam?.key || "enhance";
  const enhancerPair = enhancerParam ? binarySelectPair(enhancerParam) : null;
  const enhanceOn = enhancerParam
    ? enhancerPair
      ? String(values[enhanceKey] ?? "") === enhancerPair[0]
      : values[enhanceKey] !== false && values[enhanceKey] !== "off"
    : false;

  useEffect(() => {
    setAutoDisabledEnhancer(false);
  }, [workflowId]);

  useEffect(() => {
    if (enhanceOn) setAutoDisabledEnhancer(false);
  }, [enhanceOn]);

  const primaryKey = primaryPromptKey(parameters);
  const primaryEnhEntry = workflowId ? enhancer.getEntry(workflowId, primaryKey) : undefined;
  const primaryEnhRunning = primaryEnhEntry?.status === "running";
  const primaryEnhElapsed = enhancer.getElapsedSec(primaryEnhEntry);
  const wfEnhPending = enhancer.getWorkflowPending(workflowId);

  const handlePreviewEnhance = async () => {
    const promptText = String(values[primaryKey] ?? "").trim();
    if (!promptText || !workflowId || primaryEnhRunning) return;
    onError("");
    const imgs: string[] = [];
    for (const p of parameters) {
      if (p.type === "images") imgs.push(...(imageSlots[p.key] ?? []));
    }
    const styleTagParam = parameters.find((p) => p.key.endsWith(":style_tag"));
    await enhancer.startEnhance({
      workflowId,
      targetKey: primaryKey,
      snapshotText: promptText,
      run: async (signal) => {
        const res = await client.enhancePrompt(
          {
            workflow_id: workflowId,
            prompt: promptText,
            vl_preset: String(values.vl_preset ?? ""),
            seconds: values.seconds != null ? String(values.seconds) : undefined,
            camera_tag: String(values.camera_tag ?? ""),
            style_tag: styleTagParam ? String(values[styleTagParam.key] ?? "") : "",
            style: String(values.style ?? ""),
            images: imgs,
          },
          signal,
        );
        return {
          enhancedText: res.enhanced_prompt,
          warning: res.warning,
        };
      },
    });
  };

  const applyPrimaryEnhancement = (finalText: string, mode: "replace" | "append") => {
    if (!workflowId || !finalText) return;
    const currentText = String(values[primaryKey] ?? "");
    const nextText =
      mode === "append" && currentText.trim()
        ? `${currentText.trim()}\n\n${finalText}`
        : finalText;
    setValue(primaryKey, nextText);
    enhancer.markApplied(workflowId, primaryKey, currentText, nextText);
    if (onPromptTranslationChange && currentText.trim()) {
      const preservedNative = promptTranslation?.native_prompt?.trim()
        ? promptTranslation.native_prompt
        : currentText.trim();
      onPromptTranslationChange({
        native_lang: promptTranslation?.native_lang || lang,
        native_prompt: preservedNative,
        english_prompt: nextText,
        provider: promptTranslation?.provider || "prompt_assist",
      });
    }
    if (enhancerParam && enhanceOn) {
      setValue(enhanceKey, enhancerPair ? enhancerPair[1] : false);
      setAutoDisabledEnhancer(true);
    }
  };

  const renderRows = (params: WorkflowParam[]) => {
    const rows: React.ReactNode[] = [];
    for (let i = 0; i < params.length; i++) {
      const p = params[i];
      if (p.parent) continue; // shown inside its parent's childPanel
      if (effectiveRole(p) === "enhancer_toggle") {
        const allKids = parameters.filter((k) => k.parent === p.key);
        const presetChild =
          allKids.find((k) => k.key === "vl_preset") ??
          (allKids.length === 1 && allKids[0].type === "select" ? allKids[0] : undefined);
        const otherKids = allKids.filter((k) => k !== presetChild);

        rows.push(
          <div
            key={p.key}
            className={`grid items-center gap-3 ${
              presetChild ? "grid-cols-1 sm:grid-cols-[minmax(200px,auto)_1fr]" : "grid-cols-1"
            }`}
          >
            {wrapField(
              p.key,
              <div className="flex h-[38px] items-center justify-between gap-3 rounded-lg border border-border bg-bg-elev/40 px-3">
                <span className="text-[12px] text-muted leading-tight">{pLabel(p)}</span>
                {renderField(p)}
              </div>,
            )}
            {presetChild &&
              wrapField(
                presetChild.key,
                <div className={`flex items-center gap-2.5 transition-opacity ${enhanceOn ? "" : "opacity-45"}`}>
                  <span className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                    {pLabel(presetChild)}
                  </span>
                  <div className="min-w-0 flex-1">
                    {enhanceOn ? (
                      renderField(presetChild)
                    ) : (
                      <Select value="" disabled className="cursor-not-allowed">
                        <option value="" />
                      </Select>
                    )}
                  </div>
                </div>,
              )}
          </div>,
        );
        if (enhanceOn && otherKids.length > 0) {
          rows.push(
            <div key={`${p.key}-other-kids`} className="grid grid-cols-2 gap-3 rounded-lg border border-border/60 bg-bg-elev/30 p-3">
              {otherKids.map((k) =>
                wrapField(
                  k.key,
                  <>
                    <Label>{pLabel(k)}</Label>
                    {renderField(k)}
                  </>,
                  isCompact(k) ? "" : "col-span-2",
                ),
              )}
            </div>,
          );
        } else if (autoDisabledEnhancer && !enhanceOn) {
          rows.push(
            <div
              key={`${p.key}-auto-disabled`}
              className="rounded-lg border border-accent/30 bg-accent/10 px-2.5 py-1.5 text-[10.5px] text-muted"
            >
              {t.enhancerAutoDisabledNote}
            </div>,
          );
        }
        continue;
      }
      if (isToggle(p)) {
        const hasKids = (q: WorkflowParam) => parameters.some((k) => k.parent === q.key);
        const toggles = [p];
        if (!hasKids(p)) {
          while (i + 1 < params.length && isToggle(params[i + 1]) && !hasKids(params[i + 1]) && toggles.length < 2) {
            toggles.push(params[++i]);
          }
        }
        rows.push(
          <div key={p.key} className={`grid gap-3 ${toggles.length > 1 ? "grid-cols-2" : ""}`}>
            {toggles.map((tg) =>
              wrapField(
                tg.key,
                <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-bg-elev/40 px-3 py-2.5">
                  <span className="text-[12px] text-muted leading-tight">{pLabel(tg)}</span>
                  {renderField(tg)}
                </div>,
              ),
            )}
          </div>,
        );
        for (const tg of toggles) {
          const panel = childPanel(tg.key);
          if (panel) rows.push(panel);
        }
        continue;
      }
      if (isCompact(p)) {
        const group = [p];
        while (i + 1 < params.length && !params[i + 1].parent && !isToggle(params[i + 1]) && isCompact(params[i + 1]) && group.length < 2) {
          group.push(params[++i]);
        }
        rows.push(
          <div key={p.key} className={`grid gap-3 ${group.length > 1 ? "grid-cols-2" : ""}`}>
            {group.map((g) =>
              wrapField(
                g.key,
                <>
                  <Label>{pLabel(g)}</Label>
                  {renderField(g)}
                </>,
              ),
            )}
          </div>,
        );
        continue;
      }
      rows.push(
        wrapField(
          p.key,
          <>
            <Label>{pLabel(p)}</Label>
            {renderField(p)}
          </>,
        ),
      );
    }
    return rows;
  };

  return (
    <div className="space-y-4">
      {wfEnhPending.hasPending && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-accent/40 bg-accent/10 px-3 py-1.5 text-[11px] text-accent-hover">
          <span className="flex items-center gap-1.5">
            <Sparkles size={12} className={wfEnhPending.runningCount > 0 ? "animate-pulse text-accent" : "text-accent"} />
            {wfEnhPending.runningCount > 0
              ? format(t.enhancerPendingBannerRunning, wfEnhPending.maxElapsedSec)
              : t.enhancerPendingBannerReady}
          </span>
        </div>
      )}
      {preflightMissing.length > 0 && (
        <div className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-[11px] text-amber-200">
          Missing custom node(s) on endpoint: {preflightMissing.slice(0, 3).join(", ")}
          {preflightMissing.length > 3 ? ` (+${preflightMissing.length - 3})` : ""}
        </div>
      )}
      {preflightMissingProfiles.length > 0 && (
        <div className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-[11px] text-amber-200">
          <div className="font-semibold">
            Perfil(is) ausente(s) no volume{preflightVolumeName ? ` "${preflightVolumeName}"` : ""}:{" "}
            <span className="font-mono">{preflightMissingProfiles.join(", ")}</span>
          </div>
          {preflightMissingModels.length > 0 && (
            <div className="mt-0.5 text-[10px] text-amber-100/80">
              Modelos: {preflightMissingModels.slice(0, 3).join(", ")}
              {preflightMissingModels.length > 3 ? ` (+${preflightMissingModels.length - 3})` : ""}
            </div>
          )}
          <div className="mt-0.5 text-[10px] text-amber-100/80">
            Popule o(s) perfil(is) na aba RunPod Control Center → Volumes e Storage antes de executar.
          </div>
        </div>
      )}
      {sections.map((s) => (
        <Card key={s.title}>
          <div className="mb-3 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
            <span className="h-3 w-[3px] rounded-full bg-gradient-to-b from-accent to-magenta" />
            {SEC_TITLES[s.title] ? String(t[SEC_TITLES[s.title]]) : s.title}
            {s.title.startsWith("Enhancer") && enhanceOn && (
              <span className="rounded-md border border-accent/40 bg-accent/15 px-2 py-0.5 text-[9px] normal-case tracking-normal text-accent-hover">
                {t.enhancerBadge}
              </span>
            )}
            {s.title === "Prompt" && (
              <span className="relative ml-auto flex items-center gap-1.5">
                {directorConfig?.node_id && (
                  <button
                    type="button"
                    onClick={() => setStoryboardVisual((v) => !v)}
                    className="rounded-md border border-border bg-bg-elev px-2 py-0.5 text-[10px] font-medium normal-case tracking-normal text-muted hover:border-accent/50 hover:text-text"
                  >
                    {storyboardVisual ? t.storyboardRawTextBtn : t.storyboardVisualBtn}
                  </button>
                )}
                {hasRole(parameters, "primary_prompt") && onOpenTranslator && (
                  <button
                    type="button"
                    onClick={onOpenTranslator}
                    title={`${t.translatorBtn} (Alt+T)`}
                    className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium normal-case tracking-normal transition-colors ${
                      promptTranslation?.native_prompt
                        ? "border-accent/60 bg-accent/15 text-accent"
                        : "border-border text-muted hover:border-border-strong hover:text-text"
                    }`}
                  >
                    <Languages size={11} />
                    {t.translatorBtn}
                    {promptTranslation?.native_prompt && (
                      <span className="rounded bg-accent/20 px-1 text-[8px] font-semibold uppercase">
                        {promptTranslation.native_lang.split("-")[0]}⇄EN
                      </span>
                    )}
                  </button>
                )}
                {chatEnabled && workflowId && hasRole(parameters, "primary_prompt") && (
                  <button
                    type="button"
                    onClick={() => void handlePreviewEnhance()}
                    disabled={primaryEnhRunning || !String(values[primaryKey] ?? "").trim()}
                    title={t.enhancerPreviewBtn}
                    className="flex items-center gap-1 rounded-md border border-accent/40 bg-accent/10 px-2 py-1 text-[10px] font-medium normal-case tracking-normal text-accent transition-colors hover:bg-accent/20 disabled:opacity-40"
                  >
                    <Sparkles size={11} className={primaryEnhRunning ? "animate-pulse" : ""} />
                    {primaryEnhRunning
                      ? `${t.enhancerPreviewing} (${primaryEnhElapsed}s)`
                      : t.enhancerPreviewBtn}
                  </button>
                )}
                <button
                  onClick={toggleHistory}
                  title={t.promptTrace}
                  className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium normal-case tracking-normal transition-colors ${
                    historyOpen
                      ? "border-accent/60 bg-accent/15 text-accent"
                      : "border-border text-muted hover:border-border-strong hover:text-text"
                  }`}
                >
                  <History size={11} />
                  {t.history}
                </button>
                {historyOpen && (
                  <>
                    <button className="fixed inset-0 z-20 cursor-default" onClick={() => setHistoryOpen(false)} />
                    <div className="absolute right-0 top-full z-30 mt-1.5 flex max-h-96 w-[420px] flex-col overflow-hidden rounded-xl border border-border bg-panel shadow-[var(--shadow-panel)]">
                      <div className="flex-1 overflow-y-auto p-1.5">
                        {history === null ? (
                          <div className="px-3 py-4 text-center text-[11px] text-muted">{t.historyLoading}</div>
                        ) : history.length === 0 ? (
                          <div className="px-3 py-4 text-center text-[11px] text-muted">{t.jobsEmpty}</div>
                        ) : (
                          history.map((job) => {
                            const { rawPrompt, expandedPrompt: expPrompt } = extractJobPrompts(job);
                            const firstOut = job.outputs.find((o) => o.exists !== false);
                            return (
                              <div
                                key={job.job_id}
                                className="flex items-start gap-2 rounded-lg px-2 py-2 transition-colors hover:bg-panel-hover"
                              >
                                {firstOut && !mediaHidden && (
                                  <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded border border-border bg-bg">
                                    <OutputThumb output={firstOut} compact />
                                  </div>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setValue(primaryPromptKey(parameters), rawPrompt || expPrompt);
                                    onPromptTranslationChange?.(job.prompt_translation ?? null);
                                    setHistoryOpen(false);
                                  }}
                                  title={`${t.usePromptOnly}: ${rawPrompt || expPrompt || job.workflow_name}`}
                                  className="min-w-0 flex-1 text-left"
                                >
                                  <div className="line-clamp-2 text-[11px] leading-snug text-text">
                                    {rawPrompt || expPrompt || t.noPrompt}
                                  </div>
                                  {job.prompt_translation?.native_prompt && (
                                    <div className="mt-0.5 line-clamp-1 text-[10px] leading-snug text-accent/80">
                                      [{job.prompt_translation.native_lang}] {job.prompt_translation.native_prompt}
                                    </div>
                                  )}
                                  {expPrompt && expPrompt !== rawPrompt && (
                                    <div className="mt-0.5 line-clamp-1 text-[10px] leading-snug text-faint">
                                      {expPrompt}
                                    </div>
                                  )}
                                  <div className="mt-1 flex items-center gap-1.5 text-[9px] text-faint">
                                    {job.status === "success" ? (
                                      <CheckCircle2 size={10} className="shrink-0 text-emerald-400" />
                                    ) : job.status === "error" ? (
                                      <AlertCircle size={10} className="shrink-0 text-danger" />
                                    ) : (
                                      <XCircle size={10} className="shrink-0 text-amber-400" />
                                    )}
                                    <span className="truncate">{job.workflow_name || job.workflow_id}</span>
                                  </div>
                                </button>
                                {onImportJob && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setHistoryOpen(false);
                                      onImportJob(job);
                                    }}
                                    title={t.importToForm}
                                    className="shrink-0 rounded-md border border-border bg-bg-elev p-1.5 text-muted transition-colors hover:border-accent/60 hover:text-accent"
                                  >
                                    <RotateCcw size={11} />
                                  </button>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                      {onOpenHistory && (
                        <div className="border-t border-border bg-bg-elev/60 p-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setHistoryOpen(false);
                              onOpenHistory();
                            }}
                            className="flex w-full items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-semibold text-accent-hover transition-colors hover:bg-accent/10"
                          >
                            <History size={12} />
                            {t.openFullHistory}
                          </button>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </span>
            )}
          </div>
          <div className="space-y-3">
            {renderRows(s.params)}
            {s.title === "Prompt" && workflowId && hasRole(parameters, "primary_prompt") && (
              <PromptEnhancerTray
                entry={primaryEnhEntry}
                elapsedSec={primaryEnhElapsed}
                currentText={String(values[primaryKey] ?? "")}
                onCancel={() => enhancer.cancelEnhance(workflowId, primaryKey)}
                onApply={(finalText) => applyPrimaryEnhancement(finalText, "replace")}
                onAppend={(finalText) => applyPrimaryEnhancement(finalText, "append")}
                onRetry={() => void handlePreviewEnhance()}
                onDiscard={() => enhancer.dismissProposal(workflowId, primaryKey)}
                onRestoreOriginal={() => {
                  if (primaryEnhEntry?.appliedOriginal !== undefined) {
                    setValue(primaryKey, primaryEnhEntry.appliedOriginal);
                    enhancer.clearAppliedHistory(workflowId, primaryKey);
                    if (promptTranslation?.provider === "prompt_assist") {
                      onPromptTranslationChange?.(null);
                    }
                  }
                }}
              />
            )}
            {s.title === "Prompt" && directorConfig?.node_id && storyboardVisual && (
              <DirectorStoryboardEditor
                client={client}
                workflowId={workflowId}
                chatEnabled={chatEnabled}
                enhancer={enhancer}
                onAfterApplyEnhance={() => {
                  if (enhancerParam && enhanceOn) {
                    setValue(enhanceKey, enhancerPair ? enhancerPair[1] : false);
                    setAutoDisabledEnhancer(true);
                  }
                }}
                directorConfig={directorConfig}
                values={values}
                setValue={setValue}
                imageSlots={imageSlots}
                setImageSlots={setImageSlots}
                promptKey={primaryPromptKey(parameters)}
                maxScenes={parameters.find((p) => p.key === "images")?.max ?? 12}
                onError={onError}
                onPickKeyframeFromOutputs={
                  onPickFromOutputs
                    ? (sceneIdx) =>
                        onPickFromOutputs({
                          paramKey: "images",
                          label: `${t.storyboardSceneBadge} #${sceneIdx + 1}`,
                          kind: "image",
                          max: 1,
                          slotIndex: sceneIdx,
                        })
                    : undefined
                }
              />
            )}
          </div>
          {s.title === "Prompt" && (
            <div className="mt-3 space-y-2 border-t border-border/60 pt-3">
              {Object.keys(jobTexts).length === 0 ? (
                <details className="group rounded-lg border border-border/60 bg-bg-elev/40">
                  <summary className="flex cursor-pointer select-none items-center gap-2 px-3 py-2 text-[12px] font-medium text-faint transition-colors hover:text-muted">
                    <ChevronRight size={12} className="transition-transform group-open:rotate-90" />
                    {t.promptTrace}
                    <span className="ml-auto text-[9px] uppercase tracking-wide">{t.traceFills}</span>
                  </summary>
                  <div className="border-t border-border/60 px-3 py-2 text-[11px] italic text-faint">
                    {t.traceBody}
                  </div>
                </details>
              ) : (
                Object.entries(jobTexts).map(([label, text]) => (
                  <details key={label} className="group rounded-lg border border-border bg-bg-elev transition-colors open:border-border-strong">
                    <summary className="flex cursor-pointer select-none items-center gap-2 px-3 py-2 text-[12px] font-medium text-muted transition-colors hover:text-text">
                      <ChevronRight size={12} className="transition-transform group-open:rotate-90" />
                      {label}
                    </summary>
                    <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words border-t border-border px-3 py-2 font-mono text-[11px] leading-relaxed text-text/80">
                      {text}
                    </pre>
                  </details>
                ))
              )}
            </div>
          )}
        </Card>
      ))}
      {rest.length > 0 && (
        <Card>
          <div className="mb-3 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
            <span className="h-3 w-[3px] rounded-full bg-gradient-to-b from-accent to-magenta" />
            {t.secParameters}
          </div>
          <div className="space-y-3">{renderRows(rest)}</div>
        </Card>
      )}
      {advancedParams.length > 0 && (
        <Card>
          <button
            type="button"
            onClick={() => setAdvancedOpen((v) => !v)}
            className="flex w-full items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted transition-colors hover:text-text"
          >
            <span className="h-3 w-[3px] rounded-full bg-gradient-to-b from-accent to-magenta" />
            <span>{t.secAdvanced}</span>
            <span className="rounded bg-bg-elev px-1.5 py-0.5 font-mono text-[10px] font-normal text-faint">
              {advancedParams.length}
            </span>
            <span className="ml-auto text-faint">
              {advancedOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </span>
          </button>
          {advancedOpen && (
            <div className="mt-3 space-y-3">{renderRows(advancedParams)}</div>
          )}
        </Card>
      )}
      {parameters.length === 0 && (
        <div className="rounded-xl border border-dashed border-border p-8 text-center text-[12px] text-muted">
          {t.noParams}
        </div>
      )}
    </div>
  );
}
