import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Eye,
  EyeOff,
  Film,
  ImagePlus,
  Images,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { format, useT } from "../i18n";
import type { DirectorConfig, ForgeHubClient } from "../api";
import type { EnhancerEntry, PromptEnhancerController } from "../hooks/usePromptEnhancer";
import PromptEnhancerTray from "./PromptEnhancerTray";
import { TextArea, TextInput } from "./ui";

interface StoryboardPayload {
  global_prompt: string;
  scenes: string[];
}

function parseStoryboardPayload(raw: string | undefined): StoryboardPayload | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoryboardPayload>;
    if (parsed && Array.isArray(parsed.scenes)) {
      return {
        global_prompt: typeof parsed.global_prompt === "string" ? parsed.global_prompt : "",
        scenes: parsed.scenes.map((s) => String(s ?? "")),
      };
    }
  } catch {
    // ignore
  }
  return null;
}

function StoryboardAllTray({
  entry,
  elapsedSec,
  currentSnapshot,
  showGlobalField,
  onCancel,
  onApplyAll,
  onRetry,
  onDiscard,
  onRestoreOriginal,
}: {
  entry: EnhancerEntry | undefined;
  elapsedSec: number;
  currentSnapshot: string;
  showGlobalField: boolean;
  onCancel: () => void;
  onApplyAll: (payload: StoryboardPayload) => void;
  onRetry: () => void;
  onDiscard: () => void;
  onRestoreOriginal: (payload: StoryboardPayload) => void;
}) {
  const t = useT();
  const [draftGlobal, setDraftGlobal] = useState("");
  const [draftScenes, setDraftScenes] = useState<string[]>([]);
  const [showOriginal, setShowOriginal] = useState(false);

  useEffect(() => {
    if (entry?.status === "ready") {
      const parsed = parseStoryboardPayload(entry.enhancedText);
      if (parsed) {
        setDraftGlobal(parsed.global_prompt);
        setDraftScenes(parsed.scenes);
      }
      setShowOriginal(false);
    }
  }, [entry?.requestId, entry?.status, entry?.enhancedText]);

  if (!entry) return null;

  if (entry.status === "running") {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 text-[11px] text-accent-hover">
        <span className="flex items-center gap-2">
          <Loader2 size={13} className="shrink-0 animate-spin text-accent" />
          <span>{format(t.storyboardEnhanceAllRunning, elapsedSec)}</span>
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
    const hasConflict = currentSnapshot !== entry.snapshotText;
    const origParsed = parseStoryboardPayload(entry.snapshotText);
    return (
      <div className="space-y-2.5 rounded-xl border border-accent/50 bg-bg-elev/80 p-3 shadow-[0_4px_20px_rgb(124_92_255/0.14)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-accent-hover">
            <Sparkles size={12} className="text-accent" />
            {t.storyboardAllReadyTitle}
            {entry.elapsedSec ? (
              <span className="font-mono text-[10px] font-normal text-faint">({entry.elapsedSec}s)</span>
            ) : null}
          </span>
          {origParsed && (
            <button
              type="button"
              onClick={() => setShowOriginal((v) => !v)}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-panel px-2 py-0.5 text-[10px] font-medium text-muted hover:border-border-strong hover:text-text"
            >
              {showOriginal ? <EyeOff size={10} /> : <Eye size={10} />}
              {showOriginal ? t.enhancerHideOriginalBtn : t.enhancerViewOriginalBtn}
            </button>
          )}
        </div>

        {hasConflict && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-400/40 bg-amber-400/10 px-2.5 py-1.5 text-[11px] text-amber-200">
            <AlertTriangle size={12} className="shrink-0 text-amber-300" />
            <span>{t.enhancerConflictWarning}</span>
          </div>
        )}

        {showOriginal && origParsed && (
          <div className="space-y-1.5 rounded-lg border border-border bg-bg/70 p-2 text-[11px] text-muted">
            <div className="text-[9.5px] font-semibold uppercase tracking-wider text-faint">
              {t.enhancerOriginalLabel}
            </div>
            {showGlobalField && origParsed.global_prompt && (
              <div>
                <span className="font-semibold text-text/80">Global: </span>
                <span className="whitespace-pre-wrap">{origParsed.global_prompt}</span>
              </div>
            )}
            {origParsed.scenes.map((sc, i) => (
              <div key={i}>
                <span className="font-mono font-semibold text-accent-hover">
                  {t.storyboardSceneBadge} #{i + 1}:{" "}
                </span>
                <span className="whitespace-pre-wrap">{sc || "—"}</span>
              </div>
            ))}
          </div>
        )}

        {showGlobalField && (
          <div className="space-y-1">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">Global</div>
            <TextArea
              value={draftGlobal}
              onChange={(e) => setDraftGlobal(e.target.value)}
              className="min-h-[56px] text-[12px]"
            />
          </div>
        )}

        <div className="space-y-1.5">
          {draftScenes.map((sc, idx) => (
            <div key={idx} className="space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-accent-hover">
                {t.storyboardSceneBadge} #{idx + 1}
              </div>
              <TextArea
                value={sc}
                onChange={(e) => {
                  const next = [...draftScenes];
                  next[idx] = e.target.value;
                  setDraftScenes(next);
                }}
                className="min-h-[52px] text-[12px]"
              />
            </div>
          ))}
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
            onClick={() => onApplyAll({ global_prompt: draftGlobal.trim(), scenes: draftScenes.map((s) => s.trim()) })}
            className="inline-flex items-center gap-1 rounded-md border border-accent/60 bg-accent px-3 py-1 text-[11px] font-semibold text-white shadow-sm hover:brightness-110"
          >
            <Check size={11} />
            {t.storyboardAllApplyBtn}
          </button>
        </div>
      </div>
    );
  }

  if (entry.appliedOriginal && entry.appliedOriginal !== currentSnapshot) {
    const origParsed = parseStoryboardPayload(entry.appliedOriginal);
    if (origParsed) {
      return (
        <div className="flex items-center gap-2 text-[10.5px]">
          <button
            type="button"
            onClick={() => onRestoreOriginal(origParsed)}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-bg-elev/70 px-2 py-0.5 font-medium text-muted transition-colors hover:border-accent/50 hover:text-accent-hover"
          >
            <RotateCcw size={10} />
            {t.storyboardRestoreAllBtn}
          </button>
        </div>
      );
    }
  }

  return null;
}

interface Props {
  client: ForgeHubClient;
  workflowId?: string;
  chatEnabled?: boolean;
  enhancer?: PromptEnhancerController;
  onAfterApplyEnhance?: () => void;
  directorConfig: DirectorConfig;
  values: Record<string, unknown>;
  setValue: (key: string, value: unknown) => void;
  imageSlots: Record<string, string[]>;
  setImageSlots: React.Dispatch<React.SetStateAction<Record<string, string[]>>>;
  promptKey: string;
  maxScenes?: number;
  onError: (msg: string) => void;
  onPickKeyframeFromOutputs?: (sceneIdx: number) => void;
}

export default function DirectorStoryboardEditor({
  client,
  workflowId = "",
  chatEnabled = false,
  enhancer,
  onAfterApplyEnhance,
  directorConfig,
  values,
  setValue,
  imageSlots,
  setImageSlots,
  promptKey,
  maxScenes = 12,
  onError,
  onPickKeyframeFromOutputs,
}: Props) {
  const t = useT();
  const isLtx = directorConfig.kind === "ltx25";
  const keyframeInputRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const canEnhance = Boolean(chatEnabled && workflowId && enhancer);

  if (!isLtx) {
    const raw = String(values[promptKey] ?? "");
    const list = raw === "" ? [""] : raw.split(/\r?\n/);
    const totalSec = Math.max(1, Number(values.seconds ?? 10) || 10);
    const perSec = Math.max(1, Math.round(totalSec / list.length));
    const globalPromptVal = String(values.global_prompt ?? "");

    const commit = (next: string[]) => {
      setValue(promptKey, next.join("\n"));
    };

    const allTargetKey = "storyboard:all";
    const allEntry = canEnhance ? enhancer!.getEntry(workflowId, allTargetKey) : undefined;
    const allRunning = allEntry?.status === "running";
    const currentAllSnapshot = JSON.stringify({ global_prompt: globalPromptVal, scenes: list });

    const runEnhanceAll = () => {
      if (!canEnhance || allRunning) return;
      void enhancer!.startEnhance({
        workflowId,
        targetKey: allTargetKey,
        snapshotText: currentAllSnapshot,
        run: async (signal) => {
          const res = await client.enhanceStoryboard(
            {
              workflow_id: workflowId,
              mode: "all",
              global_prompt: globalPromptVal,
              scenes: list.map((p) => ({ prompt: p, seconds: perSec })),
              vl_preset: String(values.vl_preset ?? ""),
              total_seconds: totalSec,
              style: String(values.style ?? ""),
            },
            signal,
          );
          return {
            enhancedText: JSON.stringify({
              global_prompt: res.global_prompt ?? globalPromptVal,
              scenes: res.scenes,
            }),
            warning: res.warning,
          };
        },
      });
    };

    const runEnhanceScene = (idx: number) => {
      if (!canEnhance) return;
      const targetKey = `scene:${idx}`;
      const sceneText = list[idx] ?? "";
      void enhancer!.startEnhance({
        workflowId,
        targetKey,
        snapshotText: sceneText || `scene#${idx + 1}`,
        run: async (signal) => {
          const res = await client.enhanceStoryboard(
            {
              workflow_id: workflowId,
              mode: "scene",
              target_scene_index: idx,
              global_prompt: globalPromptVal,
              scenes: list.map((p) => ({ prompt: p, seconds: perSec })),
              vl_preset: String(values.vl_preset ?? ""),
              total_seconds: totalSec,
              style: String(values.style ?? ""),
            },
            signal,
          );
          return { enhancedText: res.scenes[0] ?? "", warning: res.warning };
        },
      });
    };

    return (
      <div className="space-y-2 rounded-xl border border-border/70 bg-bg-elev/40 p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
            <Film size={12} className="text-accent" />
            {t.storyboardTitle} ({list.length} {list.length > 1 ? t.storyboardScenePlural : t.storyboardSceneSingular} · ~{perSec}s {t.storyboardEach})
          </span>
          <div className="flex items-center gap-1.5">
            {canEnhance && (
              <button
                type="button"
                disabled={allRunning}
                onClick={runEnhanceAll}
                className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent/10 px-2 py-0.5 text-[10.5px] font-medium text-accent transition-colors hover:bg-accent/20 disabled:opacity-40"
              >
                <Sparkles size={10} className={allRunning ? "animate-pulse" : ""} />
                {t.storyboardEnhanceAllBtn}
              </button>
            )}
            <button
              type="button"
              onClick={() => commit([...list, ""])}
              className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent-hover hover:bg-accent/20"
            >
              <Plus size={11} /> {t.storyboardAddScene}
            </button>
          </div>
        </div>

        {canEnhance && (
          <StoryboardAllTray
            entry={allEntry}
            elapsedSec={enhancer!.getElapsedSec(allEntry)}
            currentSnapshot={currentAllSnapshot}
            showGlobalField={Boolean(values.global_prompt !== undefined)}
            onCancel={() => enhancer!.cancelEnhance(workflowId, allTargetKey)}
            onApplyAll={(payload) => {
              if (values.global_prompt !== undefined && payload.global_prompt) {
                setValue("global_prompt", payload.global_prompt);
              }
              commit(payload.scenes.map((s) => s.replace(/\r?\n/g, " ")));
              enhancer!.markApplied(workflowId, allTargetKey, currentAllSnapshot, JSON.stringify(payload));
              onAfterApplyEnhance?.();
            }}
            onRetry={runEnhanceAll}
            onDiscard={() => enhancer!.dismissProposal(workflowId, allTargetKey)}
            onRestoreOriginal={(orig) => {
              if (values.global_prompt !== undefined) setValue("global_prompt", orig.global_prompt);
              commit(orig.scenes);
              enhancer!.clearAppliedHistory(workflowId, allTargetKey);
            }}
          />
        )}

        <div className="space-y-2">
          {list.map((text, idx) => {
            const scKey = `scene:${idx}`;
            const scEntry = canEnhance ? enhancer!.getEntry(workflowId, scKey) : undefined;
            const scRunning = scEntry?.status === "running";
            return (
              <div key={idx} className="space-y-1.5 rounded-lg border border-border bg-panel p-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded bg-accent/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-accent-hover">
                    {t.storyboardSceneBadge} #{idx + 1} · {perSec}s
                  </span>
                  <div className="flex items-center gap-1">
                    {canEnhance && (
                      <button
                        type="button"
                        disabled={scRunning || !text.trim()}
                        onClick={() => runEnhanceScene(idx)}
                        title={t.storyboardEnhanceSceneBtn}
                        className="inline-flex items-center gap-1 rounded border border-accent/35 bg-accent/10 px-1.5 py-0.5 text-[10px] font-medium text-accent hover:bg-accent/20 disabled:opacity-35"
                      >
                        <Sparkles size={10} className={scRunning ? "animate-pulse" : ""} />
                        {scRunning ? `${enhancer!.getElapsedSec(scEntry)}s` : t.enhancerPreviewBtn}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => {
                        const copy = [...list];
                        [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                        commit(copy);
                      }}
                      className="rounded p-1 text-muted hover:bg-panel-hover disabled:opacity-30"
                      title={t.storyboardMoveUp}
                    >
                      <ArrowUp size={11} />
                    </button>
                    <button
                      type="button"
                      disabled={idx === list.length - 1}
                      onClick={() => {
                        const copy = [...list];
                        [copy[idx], copy[idx + 1]] = [copy[idx + 1], copy[idx]];
                        commit(copy);
                      }}
                      className="rounded p-1 text-muted hover:bg-panel-hover disabled:opacity-30"
                      title={t.storyboardMoveDown}
                    >
                      <ArrowDown size={11} />
                    </button>
                    <button
                      type="button"
                      disabled={list.length <= 1}
                      onClick={() => commit(list.filter((_, j) => j !== idx))}
                      className="rounded p-1 text-faint hover:text-danger disabled:opacity-30"
                      title={t.storyboardRemoveScene}
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>
                <TextArea
                  value={text}
                  onChange={(e) => {
                    const copy = [...list];
                    copy[idx] = e.target.value.replace(/\r?\n/g, " ");
                    commit(copy);
                  }}
                  placeholder={format(t.storyboardScenePlaceholder, idx + 1)}
                  className="min-h-[54px] text-[12px]"
                />
                {canEnhance && (
                  <PromptEnhancerTray
                    entry={scEntry}
                    elapsedSec={enhancer!.getElapsedSec(scEntry)}
                    currentText={text}
                    onCancel={() => enhancer!.cancelEnhance(workflowId, scKey)}
                    onApply={(finalText) => {
                      const copy = [...list];
                      copy[idx] = finalText.replace(/\r?\n/g, " ");
                      commit(copy);
                      enhancer!.markApplied(workflowId, scKey, text, copy[idx]);
                      onAfterApplyEnhance?.();
                    }}
                    onAppend={(finalText) => {
                      const copy = [...list];
                      copy[idx] = text.trim()
                        ? `${text.trim()} ${finalText.replace(/\r?\n/g, " ")}`
                        : finalText.replace(/\r?\n/g, " ");
                      commit(copy);
                      enhancer!.markApplied(workflowId, scKey, text, copy[idx]);
                      onAfterApplyEnhance?.();
                    }}
                    onRetry={() => runEnhanceScene(idx)}
                    onDiscard={() => enhancer!.dismissProposal(workflowId, scKey)}
                    onRestoreOriginal={() => {
                      if (scEntry?.appliedOriginal !== undefined) {
                        const copy = [...list];
                        copy[idx] = scEntry.appliedOriginal;
                        commit(copy);
                        enhancer!.clearAppliedHistory(workflowId, scKey);
                      }
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // LTX 2.5 Storyboard: segments (| separated) + segment_seconds (comma) + imageSlots.images
  const rawSegs = String(values.segments ?? "");
  const scenes = rawSegs === "" ? [""] : rawSegs.split("|");
  const rawSecs = String(values.segment_seconds ?? "")
    .split(",")
    .map((s) => s.trim());
  const imgs = imageSlots.images || [];
  const totalSec = Math.max(1, Number(values.seconds ?? 10) || 10);
  const autoPerSec = Math.max(1, Math.round(totalSec / scenes.length));
  const hasCustomSecs = rawSecs.some((s) => s.length > 0);
  const globalPromptVal = String(values[promptKey] ?? "");

  const normalizeSecs = (secs: string[]) =>
    secs.every((s) => !s.trim()) ? "" : secs.map((s) => s.trim()).join(", ");

  const commitLtx = (nextSegs: string[], nextSecs: string[], nextImgs: string[]) => {
    setValue("segments", nextSegs.join("|"));
    setValue("segment_seconds", normalizeSecs(nextSecs));
    setImageSlots((prev) => ({ ...prev, images: nextImgs }));
  };

  const uploadKeyframe = async (idx: number, file: File) => {
    try {
      const res = await client.uploadImage(file);
      const nextImgs = [...imgs];
      while (nextImgs.length <= idx) nextImgs.push("");
      nextImgs[idx] = res.filename;
      setImageSlots((prev) => ({ ...prev, images: nextImgs }));
    } catch (err) {
      onError(String(err));
    }
  };

  const buildLtxScenesPayload = () =>
    scenes.map((p, idx) => ({
      prompt: p,
      seconds: rawSecs[idx] || autoPerSec,
      image: imgs[idx] || undefined,
    }));

  const allTargetKey = "storyboard:all";
  const allEntry = canEnhance ? enhancer!.getEntry(workflowId, allTargetKey) : undefined;
  const allRunning = allEntry?.status === "running";
  const currentAllSnapshot = JSON.stringify({ global_prompt: globalPromptVal, scenes });

  const runEnhanceAllLtx = () => {
    if (!canEnhance || allRunning) return;
    void enhancer!.startEnhance({
      workflowId,
      targetKey: allTargetKey,
      snapshotText: currentAllSnapshot,
      run: async (signal) => {
        const res = await client.enhanceStoryboard(
          {
            workflow_id: workflowId,
            mode: "all",
            global_prompt: globalPromptVal,
            scenes: buildLtxScenesPayload(),
            vl_preset: String(values.vl_preset ?? ""),
            total_seconds: totalSec,
            style: String(values.style ?? ""),
          },
          signal,
        );
        return {
          enhancedText: JSON.stringify({
            global_prompt: res.global_prompt ?? globalPromptVal,
            scenes: res.scenes,
          }),
          warning: res.warning,
        };
      },
    });
  };

  const runEnhanceSceneLtx = (idx: number) => {
    if (!canEnhance) return;
    const scKey = `scene:${idx}`;
    const scText = scenes[idx] ?? "";
    const scImg = imgs[idx] ?? "";
    if (!scText.trim() && !scImg) return;
    void enhancer!.startEnhance({
      workflowId,
      targetKey: scKey,
      snapshotText: scText,
      run: async (signal) => {
        const res = await client.enhanceStoryboard(
          {
            workflow_id: workflowId,
            mode: "scene",
            target_scene_index: idx,
            global_prompt: globalPromptVal,
            scenes: buildLtxScenesPayload(),
            vl_preset: String(values.vl_preset ?? ""),
            total_seconds: totalSec,
            style: String(values.style ?? ""),
          },
          signal,
        );
        return { enhancedText: res.scenes[0] ?? "", warning: res.warning };
      },
    });
  };

  return (
    <div className="space-y-2 rounded-xl border border-border/70 bg-bg-elev/40 p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
          <Film size={12} className="text-accent" />
          {t.storyboardTitleLtx} ({scenes.length} {scenes.length > 1 ? t.storyboardScenePlural : t.storyboardSceneSingular}
          {!hasCustomSecs ? ` · ~${autoPerSec}s ${t.storyboardAuto}` : ""})
        </span>
        <div className="flex items-center gap-1.5">
          {canEnhance && (
            <button
              type="button"
              disabled={allRunning}
              onClick={runEnhanceAllLtx}
              className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent/10 px-2 py-0.5 text-[10.5px] font-medium text-accent transition-colors hover:bg-accent/20 disabled:opacity-40"
            >
              <Sparkles size={10} className={allRunning ? "animate-pulse" : ""} />
              {t.storyboardEnhanceAllBtn}
            </button>
          )}
          <button
            type="button"
            disabled={scenes.length >= maxScenes}
            onClick={() => commitLtx([...scenes, ""], [...rawSecs, ""], [...imgs])}
            className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent-hover hover:bg-accent/20 disabled:opacity-40"
          >
            <Plus size={11} /> {t.storyboardAddScene}
          </button>
        </div>
      </div>

      {canEnhance && (
        <StoryboardAllTray
          entry={allEntry}
          elapsedSec={enhancer!.getElapsedSec(allEntry)}
          currentSnapshot={currentAllSnapshot}
          showGlobalField={true}
          onCancel={() => enhancer!.cancelEnhance(workflowId, allTargetKey)}
          onApplyAll={(payload) => {
            if (payload.global_prompt) setValue(promptKey, payload.global_prompt);
            setValue("segments", payload.scenes.map((s) => s.replace(/\|/g, " ")).join("|"));
            enhancer!.markApplied(workflowId, allTargetKey, currentAllSnapshot, JSON.stringify(payload));
            onAfterApplyEnhance?.();
          }}
          onRetry={runEnhanceAllLtx}
          onDiscard={() => enhancer!.dismissProposal(workflowId, allTargetKey)}
          onRestoreOriginal={(orig) => {
            setValue(promptKey, orig.global_prompt);
            setValue("segments", orig.scenes.join("|"));
            enhancer!.clearAppliedHistory(workflowId, allTargetKey);
          }}
        />
      )}

      <div className="space-y-2">
        {scenes.map((text, idx) => {
          const secVal = rawSecs[idx] ?? "";
          const imgVal = imgs[idx] ?? "";
          const thumbSrc = imgVal ? `/outputs/${encodeURIComponent(imgVal)}?type=input` : "";
          const scKey = `scene:${idx}`;
          const scEntry = canEnhance ? enhancer!.getEntry(workflowId, scKey) : undefined;
          const scRunning = scEntry?.status === "running";
          return (
            <div key={idx} className="space-y-2 rounded-lg border border-border bg-panel p-2">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded bg-accent/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-accent-hover">
                  {t.storyboardSceneBadge} #{idx + 1}
                </span>
                <div className="flex items-center gap-1.5">
                  {canEnhance && (
                    <button
                      type="button"
                      disabled={scRunning || (!text.trim() && !imgVal)}
                      onClick={() => runEnhanceSceneLtx(idx)}
                      title={t.storyboardEnhanceSceneBtn}
                      className="inline-flex items-center gap-1 rounded border border-accent/35 bg-accent/10 px-1.5 py-0.5 text-[10px] font-medium text-accent hover:bg-accent/20 disabled:opacity-35"
                    >
                      <Sparkles size={10} className={scRunning ? "animate-pulse" : ""} />
                      {scRunning ? `${enhancer!.getElapsedSec(scEntry)}s` : t.enhancerPreviewBtn}
                    </button>
                  )}
                  <TextInput
                    value={secVal}
                    onChange={(e) => {
                      const nextSecs = [...rawSecs];
                      while (nextSecs.length <= idx) nextSecs.push("");
                      nextSecs[idx] = e.target.value;
                      setValue("segment_seconds", normalizeSecs(nextSecs));
                    }}
                    placeholder={`${t.storyboardAuto} (s)`}
                    className="w-20 py-0.5 text-center font-mono text-[11px]"
                    title={t.storyboardDurationTitle}
                  />
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => {
                      const sCopy = [...scenes];
                      const dCopy = [...rawSecs];
                      const iCopy = [...imgs];
                      [sCopy[idx - 1], sCopy[idx]] = [sCopy[idx], sCopy[idx - 1]];
                      [dCopy[idx - 1], dCopy[idx]] = [dCopy[idx], dCopy[idx - 1]];
                      [iCopy[idx - 1], iCopy[idx]] = [iCopy[idx], iCopy[idx - 1]];
                      commitLtx(sCopy, dCopy, iCopy);
                    }}
                    className="rounded p-1 text-muted hover:bg-panel-hover disabled:opacity-30"
                    title={t.storyboardMoveUp}
                  >
                    <ArrowUp size={11} />
                  </button>
                  <button
                    type="button"
                    disabled={idx === scenes.length - 1}
                    onClick={() => {
                      const sCopy = [...scenes];
                      const dCopy = [...rawSecs];
                      const iCopy = [...imgs];
                      [sCopy[idx], sCopy[idx + 1]] = [sCopy[idx + 1], sCopy[idx]];
                      [dCopy[idx], dCopy[idx + 1]] = [dCopy[idx + 1], dCopy[idx]];
                      [iCopy[idx], iCopy[idx + 1]] = [iCopy[idx + 1], iCopy[idx]];
                      commitLtx(sCopy, dCopy, iCopy);
                    }}
                    className="rounded p-1 text-muted hover:bg-panel-hover disabled:opacity-30"
                    title={t.storyboardMoveDown}
                  >
                    <ArrowDown size={11} />
                  </button>
                  <button
                    type="button"
                    disabled={scenes.length <= 1}
                    onClick={() =>
                      commitLtx(
                        scenes.filter((_, j) => j !== idx),
                        rawSecs.filter((_, j) => j !== idx),
                        imgs.filter((_, j) => j !== idx),
                      )
                    }
                    className="rounded p-1 text-faint hover:text-danger disabled:opacity-30"
                    title={t.storyboardRemoveScene}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              </div>

              <div className="flex items-start gap-2">
                <div className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-dashed border-border-strong bg-bg-elev">
                  <input
                    ref={(el) => {
                      keyframeInputRefs.current[idx] = el;
                    }}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (f) void uploadKeyframe(idx, f);
                    }}
                  />
                  {thumbSrc ? (
                    <button
                      type="button"
                      onClick={() => keyframeInputRefs.current[idx]?.click()}
                      className="h-full w-full"
                      title={t.storyboardReplaceKeyframe}
                    >
                      <img src={thumbSrc} alt="" className="h-full w-full object-cover" />
                    </button>
                  ) : onPickKeyframeFromOutputs ? (
                    <div className="flex h-full w-full flex-col">
                      <button
                        type="button"
                        onClick={() => keyframeInputRefs.current[idx]?.click()}
                        className="flex flex-1 items-center justify-center border-b border-dashed border-border-strong/70 text-faint transition-colors hover:bg-accent/10 hover:text-accent"
                        title={t.storyboardUploadKeyframe}
                      >
                        <ImagePlus size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onPickKeyframeFromOutputs(idx)}
                        className="flex flex-1 items-center justify-center text-faint transition-colors hover:bg-accent/10 hover:text-accent"
                        title={t.storyboardPickKeyframe}
                      >
                        <Images size={12} />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => keyframeInputRefs.current[idx]?.click()}
                      className="flex h-full w-full items-center justify-center text-faint hover:text-accent"
                    >
                      <ImagePlus size={16} />
                    </button>
                  )}
                  {imgVal && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const nextImgs = [...imgs];
                        nextImgs[idx] = "";
                        setImageSlots((prev) => ({ ...prev, images: nextImgs }));
                      }}
                      className="absolute right-0.5 top-0.5 rounded bg-black/70 p-0.5 text-white hover:bg-danger"
                      title={t.storyboardClearKeyframe}
                    >
                      <X size={9} />
                    </button>
                  )}
                </div>

                <TextArea
                  value={text}
                  onChange={(e) => {
                    const copy = [...scenes];
                    copy[idx] = e.target.value.replace(/\|/g, " ");
                    setValue("segments", copy.join("|"));
                  }}
                  placeholder={format(t.storyboardScenePlaceholder, idx + 1)}
                  className="min-h-[56px] flex-1 text-[12px]"
                />
              </div>

              {canEnhance && (
                <PromptEnhancerTray
                  entry={scEntry}
                  elapsedSec={enhancer!.getElapsedSec(scEntry)}
                  currentText={text}
                  onCancel={() => enhancer!.cancelEnhance(workflowId, scKey)}
                  onApply={(finalText) => {
                    const copy = [...scenes];
                    copy[idx] = finalText.replace(/\|/g, " ");
                    setValue("segments", copy.join("|"));
                    enhancer!.markApplied(workflowId, scKey, text, copy[idx]);
                    onAfterApplyEnhance?.();
                  }}
                  onAppend={(finalText) => {
                    const copy = [...scenes];
                    copy[idx] = text.trim()
                      ? `${text.trim()} ${finalText.replace(/\|/g, " ")}`
                      : finalText.replace(/\|/g, " ");
                    setValue("segments", copy.join("|"));
                    enhancer!.markApplied(workflowId, scKey, text, copy[idx]);
                    onAfterApplyEnhance?.();
                  }}
                  onRetry={() => runEnhanceSceneLtx(idx)}
                  onDiscard={() => enhancer!.dismissProposal(workflowId, scKey)}
                  onRestoreOriginal={() => {
                    if (scEntry?.appliedOriginal !== undefined) {
                      const copy = [...scenes];
                      copy[idx] = scEntry.appliedOriginal;
                      setValue("segments", copy.join("|"));
                      enhancer!.clearAppliedHistory(workflowId, scKey);
                    }
                  }}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
