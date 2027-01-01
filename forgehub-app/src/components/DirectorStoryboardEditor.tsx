import { ArrowDown, ArrowUp, Film, ImagePlus, Images, Plus, Trash2, X } from "lucide-react";
import { useRef } from "react";
import type { DirectorConfig, ForgeHubClient } from "../api";
import { TextArea, TextInput } from "./ui";

interface Props {
  client: ForgeHubClient;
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
  const isLtx = directorConfig.kind === "ltx25";
  const keyframeInputRefs = useRef<Record<number, HTMLInputElement | null>>({});

  if (!isLtx) {
    const raw = String(values[promptKey] ?? "");
    const list = raw === "" ? [""] : raw.split(/\r?\n/);
    const totalSec = Math.max(1, Number(values.seconds ?? 10) || 10);
    const perSec = Math.max(1, Math.round(totalSec / list.length));

    const commit = (next: string[]) => {
      setValue(promptKey, next.join("\n"));
    };

    return (
      <div className="space-y-2 rounded-xl border border-border/70 bg-bg-elev/40 p-2.5">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
            <Film size={12} className="text-accent" />
            Storyboard ({list.length} scene{list.length > 1 ? "s" : ""} · ~{perSec}s each)
          </span>
          <button
            type="button"
            onClick={() => commit([...list, ""])}
            className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent-hover hover:bg-accent/20"
          >
            <Plus size={11} /> Add scene
          </button>
        </div>

        <div className="space-y-2">
          {list.map((text, idx) => (
            <div key={idx} className="rounded-lg border border-border bg-panel p-2 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded bg-accent/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-accent-hover">
                  Scene #{idx + 1} · {perSec}s
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => {
                      const copy = [...list];
                      [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                      commit(copy);
                    }}
                    className="rounded p-1 text-muted hover:bg-panel-hover disabled:opacity-30"
                    title="Move up"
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
                    title="Move down"
                  >
                    <ArrowDown size={11} />
                  </button>
                  <button
                    type="button"
                    disabled={list.length <= 1}
                    onClick={() => commit(list.filter((_, j) => j !== idx))}
                    className="rounded p-1 text-faint hover:text-danger disabled:opacity-30"
                    title="Remove scene"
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
                placeholder={`Describe scene #${idx + 1}...`}
                className="min-h-[54px] text-[12px]"
              />
            </div>
          ))}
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

  return (
    <div className="space-y-2 rounded-xl border border-border/70 bg-bg-elev/40 p-2.5">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
          <Film size={12} className="text-accent" />
          LTX Storyboard ({scenes.length} scene{scenes.length > 1 ? "s" : ""}
          {!hasCustomSecs ? ` · ~${autoPerSec}s auto` : ""})
        </span>
        <button
          type="button"
          disabled={scenes.length >= maxScenes}
          onClick={() => commitLtx([...scenes, ""], [...rawSecs, ""], [...imgs])}
          className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent-hover hover:bg-accent/20 disabled:opacity-40"
        >
          <Plus size={11} /> Add scene
        </button>
      </div>

      <div className="space-y-2">
        {scenes.map((text, idx) => {
          const secVal = rawSecs[idx] ?? "";
          const imgVal = imgs[idx] ?? "";
          const thumbSrc = imgVal ? `/outputs/${encodeURIComponent(imgVal)}?type=input` : "";
          return (
            <div key={idx} className="rounded-lg border border-border bg-panel p-2 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded bg-accent/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-accent-hover">
                  Scene #{idx + 1}
                </span>
                <div className="flex items-center gap-1.5">
                  <TextInput
                    value={secVal}
                    onChange={(e) => {
                      const nextSecs = [...rawSecs];
                      while (nextSecs.length <= idx) nextSecs.push("");
                      nextSecs[idx] = e.target.value;
                      setValue("segment_seconds", normalizeSecs(nextSecs));
                    }}
                    placeholder="auto (s)"
                    className="w-20 py-0.5 text-center font-mono text-[11px]"
                    title="Scene duration in seconds (blank = even split)"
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
                      title="Replace keyframe from disk"
                    >
                      <img src={thumbSrc} alt="" className="h-full w-full object-cover" />
                    </button>
                  ) : onPickKeyframeFromOutputs ? (
                    <div className="flex h-full w-full flex-col">
                      <button
                        type="button"
                        onClick={() => keyframeInputRefs.current[idx]?.click()}
                        className="flex flex-1 items-center justify-center border-b border-dashed border-border-strong/70 text-faint transition-colors hover:bg-accent/10 hover:text-accent"
                        title="Upload keyframe from disk"
                      >
                        <ImagePlus size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onPickKeyframeFromOutputs(idx)}
                        className="flex flex-1 items-center justify-center text-faint transition-colors hover:bg-accent/10 hover:text-accent"
                        title="Pick image or video frame from Outputs"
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
                      title="Clear keyframe"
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
                  placeholder={`Describe scene #${idx + 1}...`}
                  className="min-h-[56px] flex-1 text-[12px]"
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
