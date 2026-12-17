import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Check,
  Copy,
  Eye,
  EyeOff,
  Film,
  Images,
  Languages,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ForgeHubClient,
  OutputFile,
  PromptTranslation,
  TranslatorProvider,
  WorkflowParam,
} from "../api";
import { useT } from "../i18n";
import { TRANSLATOR_LANGUAGES, getTranslatorLanguageLabel } from "../utils/translatorLanguages";

export interface TranslatorMediaItem {
  id: string;
  kind: "image" | "video";
  paramKey: string;
  slotIndex: number;
  label: string;
  filename: string;
  url: string;
  maxSlots: number;
}

interface Props {
  client: ForgeHubClient;
  workflowId?: string;
  workflowName?: string;
  defaultNativeLang: string;
  defaultProvider: TranslatorProvider;
  currentEnglishPrompt: string;
  draftTranslation: PromptTranslation | null;
  parameters: WorkflowParam[];
  values: Record<string, unknown>;
  imageSlots: Record<string, string[]>;
  setValue: (key: string, value: unknown) => void;
  setImageSlots: React.Dispatch<React.SetStateAction<Record<string, string[]>>>;
  onUseOutputAsInput?: (file: File, remoteUrl?: string) => Promise<void>;
  onOpenOutputsDrawer?: () => void;
  mediaHidden?: boolean;
  onToggleMediaHidden?: () => void;
  onApply: (englishPrompt: string, translation: PromptTranslation) => void;
  onBackToWorkflow?: () => void;
}

export default function PromptTranslatorView({
  client,
  workflowId,
  workflowName = "",
  defaultNativeLang,
  defaultProvider,
  currentEnglishPrompt,
  draftTranslation,
  parameters,
  values,
  imageSlots,
  setValue,
  setImageSlots,
  onUseOutputAsInput,
  onOpenOutputsDrawer,
  mediaHidden = false,
  onToggleMediaHidden,
  onApply,
  onBackToWorkflow,
}: Props) {
  const t = useT();
  const [nativeLang, setNativeLang] = useState(defaultNativeLang);
  const [provider, setProvider] = useState<TranslatorProvider>(defaultProvider);
  const [nativeText, setNativeText] = useState("");
  const [englishText, setEnglishText] = useState("");
  const [activeSide, setActiveSide] = useState<"native" | "english">("native");
  const [autoTranslate, setAutoTranslate] = useState(true);
  const [useVisualContext, setUseVisualContext] = useState(false);
  const [status, setStatus] = useState<"idle" | "translating" | "synced" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [divergenceOpen, setDivergenceOpen] = useState(false);
  const [copiedSide, setCopiedSide] = useState<"native" | "english" | null>(null);
  const [selectedMediaId, setSelectedMediaId] = useState<string | null>(null);
  const [imageZoom, setImageZoom] = useState(false);
  const [dragOverMedia, setDragOverMedia] = useState(false);
  const [describingImage, setDescribingImage] = useState(false);

  const nativeRef = useRef<HTMLTextAreaElement>(null);
  const englishRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const describeAbortRef = useRef<AbortController | null>(null);
  const reqIdRef = useRef(0);
  const timerRef = useRef<number | null>(null);

  const hasImageParams = useMemo(() => parameters.some((p) => p.type === "images"), [parameters]);
  const hasVideoParams = useMemo(() => parameters.some((p) => p.type === "video"), [parameters]);

  const mediaItems = useMemo<TranslatorMediaItem[]>(() => {
    const items: TranslatorMediaItem[] = [];
    for (const p of parameters) {
      if (p.type === "images") {
        const slots = imageSlots[p.key] ?? [];
        const maxSlots = p.max ?? 1;
        slots.forEach((fname, idx) => {
          if (!fname) return;
          items.push({
            id: `img:${p.key}:${idx}:${fname}`,
            kind: "image",
            paramKey: p.key,
            slotIndex: idx,
            label: maxSlots > 1 ? `Img ${idx + 1}` : p.label || "Image",
            filename: fname,
            url: client.inputUrl(fname),
            maxSlots,
          });
        });
      } else if (p.type === "video") {
        const fname = typeof values[p.key] === "string" ? String(values[p.key]).trim() : "";
        if (fname) {
          items.push({
            id: `vid:${p.key}:${fname}`,
            kind: "video",
            paramKey: p.key,
            slotIndex: 0,
            label: p.label || "Video",
            filename: fname,
            url: client.inputUrl(fname),
            maxSlots: 1,
          });
        }
      }
    }
    return items;
  }, [parameters, imageSlots, values, client]);

  useEffect(() => {
    if (!mediaItems.length) {
      setSelectedMediaId(null);
      return;
    }
    if (!selectedMediaId || !mediaItems.some((m) => m.id === selectedMediaId)) {
      setSelectedMediaId(mediaItems[0].id);
    }
  }, [mediaItems, selectedMediaId]);

  const selectedMedia = useMemo(
    () => mediaItems.find((m) => m.id === selectedMediaId) ?? mediaItems[0] ?? null,
    [mediaItems, selectedMediaId]
  );

  // Sync with workflow prompt / draft on mount or workflow change
  useEffect(() => {
    setNativeLang(draftTranslation?.native_lang || defaultNativeLang);
    setProvider(defaultProvider);
    setErrorMsg("");
    setStatus("idle");
    setImageZoom(false);

    const trimmedCurrent = currentEnglishPrompt.trim();
    const trimmedDraftEn = (draftTranslation?.english_prompt || "").trim();
    const trimmedDraftNative = (draftTranslation?.native_prompt || "").trim();

    if (trimmedDraftNative && trimmedCurrent && trimmedDraftEn && trimmedCurrent !== trimmedDraftEn) {
      setNativeText(draftTranslation?.native_prompt || "");
      setEnglishText(currentEnglishPrompt);
      setDivergenceOpen(true);
    } else if (trimmedDraftNative) {
      setNativeText(draftTranslation?.native_prompt || "");
      setEnglishText(currentEnglishPrompt || draftTranslation?.english_prompt || "");
      setDivergenceOpen(false);
    } else {
      setNativeText("");
      setEnglishText(currentEnglishPrompt);
      setDivergenceOpen(false);
    }
  }, [currentEnglishPrompt, draftTranslation, defaultNativeLang, defaultProvider]);

  const runTranslation = useCallback(
    async (
      side: "native" | "english",
      textToTranslate: string,
      overrideProvider?: TranslatorProvider
    ) => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      abortRef.current?.abort();

      if (!textToTranslate.trim()) {
        if (side === "native") setEnglishText("");
        else setNativeText("");
        setStatus("idle");
        setErrorMsg("");
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;
      const myReqId = ++reqIdRef.current;
      const activeProv = overrideProvider || provider;

      setStatus("translating");
      setErrorMsg("");

      const src = side === "native" ? nativeLang : "en";
      const dst = side === "native" ? "en" : nativeLang;
      const contextImages =
        useVisualContext && (activeProv === "gemini" || activeProv === "llm") && selectedMedia?.kind === "image"
          ? [selectedMedia.filename]
          : [];

      try {
        const res = await client.translatePrompt(
          {
            text: textToTranslate,
            source_lang: src,
            target_lang: dst,
            provider: activeProv,
            preserve_tokens: true,
            images: contextImages,
          },
          controller.signal
        );
        if (myReqId !== reqIdRef.current) return;
        if (side === "native") {
          setEnglishText(res.translated_text);
        } else {
          setNativeText(res.translated_text);
        }
        setStatus("synced");
      } catch (e) {
        if ((e as Error)?.name === "AbortError" || myReqId !== reqIdRef.current) return;
        setStatus("error");
        setErrorMsg(String(e).replace(/^Error:\s*/, ""));
      }
    },
    [client, nativeLang, provider, useVisualContext, selectedMedia]
  );

  const scheduleTranslation = useCallback(
    (side: "native" | "english", textValue: string) => {
      if (!autoTranslate) return;
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        void runTranslation(side, textValue);
      }, 500);
    },
    [autoTranslate, runTranslation]
  );

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      abortRef.current?.abort();
      describeAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key === "Enter") {
        e.preventDefault();
        const text = activeSide === "native" ? nativeText : englishText;
        void runTranslation(activeSide, text);
      } else if (e.ctrlKey && !e.shiftKey && e.key === "Enter") {
        e.preventDefault();
        onApply(englishText, {
          native_lang: nativeLang,
          native_prompt: nativeText,
          english_prompt: englishText,
          provider,
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeSide, nativeText, englishText, nativeLang, provider, runTranslation, onApply]);

  const attachOutputFile = async (o: OutputFile) => {
    try {
      if (onUseOutputAsInput) {
        const resp = await fetch(o.url);
        const blob = await resp.blob();
        const file = new File([blob], o.filename, {
          type: blob.type || (o.media_type === "video" ? "video/mp4" : "image/png"),
        });
        await onUseOutputAsInput(file, o.remote_url ?? undefined);
      }
    } catch (e) {
      setErrorMsg(String(e));
    }
  };

  const handleLocalUpload = async (files: FileList | File[]) => {
    const arr = Array.from(files);
    if (!arr.length) return;
    for (const file of arr) {
      if (onUseOutputAsInput) {
        await onUseOutputAsInput(file);
      }
    }
  };

  const handleRemoveMedia = (item: TranslatorMediaItem) => {
    if (item.kind === "image") {
      setImageSlots((prev) => {
        const cur = [...(prev[item.paramKey] ?? [])];
        cur.splice(item.slotIndex, 1);
        return { ...prev, [item.paramKey]: cur };
      });
    } else {
      setValue(item.paramKey, "");
    }
  };

  const handleMoveMedia = (item: TranslatorMediaItem, dir: -1 | 1) => {
    if (item.kind !== "image") return;
    setImageSlots((prev) => {
      const cur = [...(prev[item.paramKey] ?? [])];
      const nextIdx = item.slotIndex + dir;
      if (nextIdx < 0 || nextIdx >= cur.length) return prev;
      [cur[item.slotIndex], cur[nextIdx]] = [cur[nextIdx], cur[item.slotIndex]];
      return { ...prev, [item.paramKey]: cur };
    });
  };

  const insertMediaReference = (item: TranslatorMediaItem) => {
    const refText = item.kind === "video" ? "the video" : `image ${item.slotIndex + 1}`;
    const targetRef = activeSide === "native" ? nativeRef.current : englishRef.current;
    const currentVal = activeSide === "native" ? nativeText : englishText;
    const start = targetRef?.selectionStart ?? currentVal.length;
    const end = targetRef?.selectionEnd ?? currentVal.length;
    const prefix = start > 0 && !/\s$/.test(currentVal.slice(0, start)) ? " " : "";
    const suffix = end < currentVal.length && !/^\s/.test(currentVal.slice(end)) ? " " : "";
    const nextVal = currentVal.slice(0, start) + prefix + refText + suffix + currentVal.slice(end);
    if (activeSide === "native") {
      setNativeText(nextVal);
      scheduleTranslation("native", nextVal);
    } else {
      setEnglishText(nextVal);
      scheduleTranslation("english", nextVal);
    }
    requestAnimationFrame(() => {
      targetRef?.focus();
      const pos = start + prefix.length + refText.length + suffix.length;
      targetRef?.setSelectionRange(pos, pos);
    });
  };

  const copyText = (side: "native" | "english", text: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedSide(side);
    window.setTimeout(() => setCopiedSide((cur) => (cur === side ? null : cur)), 1500);
  };

  const handleDescribeSelectedImage = async () => {
    if (!selectedMedia || selectedMedia.kind !== "image" || describingImage) return;
    describeAbortRef.current?.abort();
    const controller = new AbortController();
    describeAbortRef.current = controller;
    setDescribingImage(true);
    setErrorMsg("");
    try {
      const res = await client.describeImage(
        {
          image: selectedMedia.filename,
          workflow_id: workflowId,
        },
        controller.signal
      );
      const extracted = res.description.trim();
      if (!extracted) return;
      const nextEnglish = !englishText.trim()
        ? extracted
        : `${englishText}${/\s$/.test(englishText) ? "" : "\n\n"}${extracted}`;
      setActiveSide("english");
      setEnglishText(nextEnglish);
      setDivergenceOpen(false);
      if (autoTranslate) {
        void runTranslation("english", nextEnglish);
      }
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return;
      setErrorMsg(String(e).replace(/^Error:\s*/, ""));
    } finally {
      setDescribingImage(false);
    }
  };

  const nativeLabel = getTranslatorLanguageLabel(nativeLang);

  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-bg">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-panel/80 px-5 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Languages size={18} className="text-accent" />
          <h1 className="text-sm font-semibold text-text">{t.translatorTitle}</h1>
          {workflowName && (
            <span className="rounded-md border border-border bg-bg-elev px-2 py-0.5 text-[11px] text-muted">
              {workflowName}
            </span>
          )}
          <select
            value={nativeLang}
            onChange={(e) => setNativeLang(e.target.value)}
            className="rounded-md border border-border bg-bg px-2.5 py-1 text-[11px] text-text outline-none focus:border-accent"
          >
            {TRANSLATOR_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value as TranslatorProvider)}
            className="rounded-md border border-border bg-bg px-2.5 py-1 text-[11px] text-text outline-none focus:border-accent"
          >
            <option value="google_free">{t.translatorProviderGoogleFree}</option>
            <option value="google_cloud">{t.translatorProviderGoogleCloud}</option>
            <option value="gemini">{t.translatorProviderGemini}</option>
            <option value="llm">{t.translatorProviderLlm}</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(provider === "gemini" || provider === "llm") && selectedMedia?.kind === "image" && (
            <label className="flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-bg px-2.5 py-1 text-[11px] text-muted hover:text-text">
              <input
                type="checkbox"
                checked={useVisualContext}
                onChange={(e) => setUseVisualContext(e.target.checked)}
                className="accent-accent"
              />
              <Eye size={12} />
              <span>{t.translatorVisualContext}</span>
            </label>
          )}
          <button
            type="button"
            onClick={() => setAutoTranslate((v) => !v)}
            className={`flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
              autoTranslate
                ? "border-accent/50 bg-accent/10 text-accent"
                : "border-border bg-bg text-muted hover:text-text"
            }`}
          >
            {autoTranslate ? <Play size={11} /> : <Pause size={11} />}
            {t.translatorAutoTranslate}
          </button>
          <button
            type="button"
            onClick={() => void runTranslation(activeSide, activeSide === "native" ? nativeText : englishText)}
            disabled={status === "translating"}
            className="flex items-center gap-1 rounded-md border border-border bg-bg px-2.5 py-1 text-[11px] font-medium text-muted transition-colors hover:border-accent/50 hover:text-text disabled:opacity-50"
            title="Ctrl+Shift+Enter"
          >
            <RefreshCw size={11} className={status === "translating" ? "animate-spin" : ""} />
            {t.translatorTranslateNow}
          </button>
          {onBackToWorkflow && (
            <button
              type="button"
              onClick={onBackToWorkflow}
              className="rounded-lg border border-border bg-bg px-3 py-1.5 text-xs font-medium text-muted hover:text-text"
            >
              {t.modeWorkflows}
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              onApply(englishText, {
                native_lang: nativeLang,
                native_prompt: nativeText,
                english_prompt: englishText,
                provider,
              })
            }
            className="flex items-center gap-1.5 rounded-lg bg-accent px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-accent-hover"
            title="Ctrl+Enter"
          >
            <ArrowLeftRight size={13} />
            {t.translatorApplyBtn}
          </button>
        </div>
      </div>

      {/* External edit divergence banner */}
      {divergenceOpen && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/10 px-5 py-2 text-xs text-amber-200">
          <span>{t.translatorDivergenceBanner}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setDivergenceOpen(false);
                setActiveSide("english");
                void runTranslation("english", englishText);
              }}
              className="rounded-md border border-amber-400/50 bg-amber-500/20 px-2.5 py-1 text-[11px] font-medium text-amber-100 hover:bg-amber-500/30"
            >
              {t.translatorDivergenceUpdateNative}
            </button>
            <button
              type="button"
              onClick={() => setDivergenceOpen(false)}
              className="rounded-md border border-border bg-bg px-2.5 py-1 text-[11px] text-muted hover:text-text"
            >
              {t.translatorDivergenceKeepNative}
            </button>
          </div>
        </div>
      )}

      {/* 2 Large Areas */}
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden p-4 lg:flex-row">
        {/* AREA 1: Selected Media & Thumbnails */}
        <div
          onDragOver={(e) => {
            if (
              e.dataTransfer.types.includes("Files") ||
              e.dataTransfer.types.includes("application/x-forgehub-output")
            ) {
              e.preventDefault();
              setDragOverMedia(true);
            }
          }}
          onDragLeave={() => setDragOverMedia(false)}
          onDrop={async (e) => {
            e.preventDefault();
            setDragOverMedia(false);
            const rawOutput = e.dataTransfer.getData("application/x-forgehub-output");
            if (rawOutput) {
              try {
                const parsed = JSON.parse(rawOutput) as OutputFile;
                await attachOutputFile(parsed);
                return;
              } catch {
                /* ignore */
              }
            }
            if (e.dataTransfer.files?.length) {
              await handleLocalUpload(e.dataTransfer.files);
            }
          }}
          className={`flex min-h-[260px] w-full flex-col overflow-hidden rounded-xl border bg-panel/60 lg:w-[40%] lg:min-w-[340px] ${
            dragOverMedia ? "border-accent ring-2 ring-accent/40" : "border-border"
          }`}
        >
          <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
              <Images size={13} />
              {t.translatorMediaPanelTitle}
              {mediaItems.length > 0 && (
                <span className="rounded bg-bg-elev px-1.5 py-0.5 text-[10px] text-text">
                  {mediaItems.length}
                </span>
              )}
            </span>
            <div className="flex items-center gap-1.5">
              {onOpenOutputsDrawer && (
                <button
                  type="button"
                  onClick={onOpenOutputsDrawer}
                  className="flex items-center gap-1 rounded border border-border bg-bg px-2 py-1 text-[11px] text-muted hover:border-accent/50 hover:text-text"
                >
                  <Images size={12} />
                  {t.modeOutputs}
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleDescribeSelectedImage()}
                disabled={!selectedMedia || selectedMedia.kind !== "image" || describingImage}
                title={t.translatorDescribeImageTooltip}
                className="flex items-center gap-1 rounded border border-accent/40 bg-accent/10 px-2 py-1 text-[11px] font-medium text-accent hover:bg-accent/20 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {describingImage ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                {describingImage ? t.translatorDescribingImage : t.translatorDescribeImage}
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1 rounded border border-border bg-bg px-2 py-1 text-[11px] text-muted hover:border-accent/50 hover:text-text"
              >
                <Upload size={12} />
                {t.translatorUploadMedia}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={[hasImageParams ? "image/*" : "", hasVideoParams ? "video/*" : ""].filter(Boolean).join(",") || "image/*,video/*"}
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) void handleLocalUpload(e.target.files);
                  e.target.value = "";
                }}
              />
            </div>
          </div>

          {/* Large Media Preview */}
          <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black/40 p-3">
            {selectedMedia ? (
              mediaHidden ? (
                <div className="flex flex-col items-center justify-center gap-2.5 px-6 text-center text-xs text-faint">
                  <EyeOff size={28} className="text-muted" />
                  <span>{t.outputsHiddenNotice}</span>
                  {onToggleMediaHidden && (
                    <button
                      type="button"
                      onClick={onToggleMediaHidden}
                      className="flex items-center gap-1.5 rounded-md border border-border bg-bg px-2.5 py-1 text-[11px] font-medium text-text transition-colors hover:border-accent/50 hover:text-accent"
                    >
                      <Eye size={12} />
                      {t.showOutputs}
                    </button>
                  )}
                </div>
              ) : selectedMedia.kind === "video" ? (
                <video
                  key={selectedMedia.url}
                  src={selectedMedia.url}
                  controls
                  loop
                  muted
                  className="max-h-full max-w-full rounded-lg object-contain"
                />
              ) : (
                <div className="relative flex h-full w-full items-center justify-center overflow-auto">
                  <img
                    src={selectedMedia.url}
                    alt={selectedMedia.filename}
                    onClick={() => setImageZoom((z) => !z)}
                    className={`rounded-lg transition-transform ${
                      imageZoom
                        ? "scale-150 cursor-zoom-out"
                        : "max-h-full max-w-full cursor-zoom-in object-contain"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setImageZoom((z) => !z)}
                    className="absolute bottom-2 right-2 rounded-md bg-black/60 p-1.5 text-white/80 hover:text-white"
                  >
                    {imageZoom ? <ZoomOut size={14} /> : <ZoomIn size={14} />}
                  </button>
                </div>
              )
            ) : (
              <div className="px-6 text-center text-xs text-faint">{t.translatorMediaEmpty}</div>
            )}
          </div>

          {/* Thumbnails Strip */}
          {mediaItems.length > 0 && (
            <div className="flex gap-2 overflow-x-auto border-t border-border bg-bg/50 p-2.5">
              {mediaItems.map((m) => {
                const isSel = m.id === selectedMedia?.id;
                return (
                  <div
                    key={m.id}
                    className={`group relative flex w-20 shrink-0 flex-col overflow-hidden rounded-lg border transition-colors ${
                      isSel ? "border-accent bg-accent/10" : "border-border bg-bg-elev"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedMediaId(m.id)}
                      className="relative h-14 w-full overflow-hidden bg-black/40"
                    >
                      {mediaHidden ? (
                        <div className="flex h-full w-full items-center justify-center text-faint">
                          <EyeOff size={14} />
                        </div>
                      ) : m.kind === "video" ? (
                        <div className="flex h-full w-full items-center justify-center text-muted">
                          <Film size={16} />
                        </div>
                      ) : (
                        <img src={m.url} alt={m.filename} className="h-full w-full object-cover" />
                      )}
                      <span className="absolute left-0.5 top-0.5 rounded bg-black/70 px-1 text-[8px] font-semibold text-white">
                        {m.label}
                      </span>
                    </button>
                    <div className="flex items-center justify-between px-1 py-0.5">
                      <button
                        type="button"
                        onClick={() => insertMediaReference(m)}
                        className="text-[9px] font-medium text-accent hover:underline"
                        title={t.translatorInsertRef}
                      >
                        +ref
                      </button>
                      <div className="flex items-center gap-0.5">
                        {m.kind === "image" && m.maxSlots > 1 && m.slotIndex > 0 && (
                          <button
                            type="button"
                            onClick={() => handleMoveMedia(m, -1)}
                            className="text-muted hover:text-text"
                          >
                            <ArrowLeft size={10} />
                          </button>
                        )}
                        {m.kind === "image" && m.maxSlots > 1 && (
                          <button
                            type="button"
                            onClick={() => handleMoveMedia(m, 1)}
                            className="text-muted hover:text-text"
                          >
                            <ArrowRight size={10} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemoveMedia(m)}
                          className="text-muted hover:text-danger"
                        >
                          <Trash2 size={10} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* AREA 2: Bidirectional Translation Panel */}
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
          <div className="flex min-h-0 flex-1 flex-col gap-3 md:flex-row">
            {/* Native Language */}
            <div className="flex min-h-0 flex-1 flex-col rounded-xl border border-border bg-panel/60">
              <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-text">{nativeLabel}</span>
                  {activeSide === "native" && (
                    <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[9px] font-semibold text-accent">
                      Editing
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 text-[10px] text-faint">
                  <span>{nativeText.length} chars</span>
                  <button
                    type="button"
                    onClick={() => copyText("native", nativeText)}
                    className="flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-muted hover:text-text"
                  >
                    {copiedSide === "native" ? <Check size={10} className="text-emerald-400" /> : <Copy size={10} />}
                  </button>
                </div>
              </div>
              <textarea
                ref={nativeRef}
                value={nativeText}
                onChange={(e) => {
                  const v = e.target.value;
                  setActiveSide("native");
                  setNativeText(v);
                  scheduleTranslation("native", v);
                }}
                onFocus={() => setActiveSide("native")}
                placeholder={`${nativeLabel}…`}
                className="min-h-0 flex-1 resize-none bg-transparent p-3.5 text-[13px] leading-relaxed text-text outline-none placeholder:text-faint"
              />
            </div>

            {/* Direction Indicator */}
            <div className="flex shrink-0 flex-row items-center justify-center gap-2 md:w-10 md:flex-col">
              <div className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-bg-elev text-muted">
                {status === "translating" ? (
                  <Loader2 size={14} className="animate-spin text-accent" />
                ) : activeSide === "native" ? (
                  <ArrowRight size={14} className="text-accent" />
                ) : (
                  <ArrowLeft size={14} className="text-accent" />
                )}
              </div>
              <span className="text-center text-[9px] font-medium text-faint">
                {status === "translating"
                  ? t.translatorTranslating
                  : status === "synced"
                    ? t.translatorSynced
                    : !autoTranslate
                      ? t.translatorPaused
                      : ""}
              </span>
            </div>

            {/* English */}
            <div className="flex min-h-0 flex-1 flex-col rounded-xl border border-border bg-panel/60">
              <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-text">English (Model)</span>
                  {activeSide === "english" && (
                    <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[9px] font-semibold text-accent">
                      Editing
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 text-[10px] text-faint">
                  <span>{englishText.length} chars</span>
                  <button
                    type="button"
                    onClick={() => copyText("english", englishText)}
                    className="flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-muted hover:text-text"
                  >
                    {copiedSide === "english" ? <Check size={10} className="text-emerald-400" /> : <Copy size={10} />}
                  </button>
                </div>
              </div>
              <textarea
                ref={englishRef}
                value={englishText}
                onChange={(e) => {
                  const v = e.target.value;
                  setActiveSide("english");
                  setEnglishText(v);
                  scheduleTranslation("english", v);
                }}
                onFocus={() => setActiveSide("english")}
                placeholder="English prompt…"
                className="min-h-0 flex-1 resize-none bg-transparent p-3.5 text-[13px] leading-relaxed text-text outline-none placeholder:text-faint"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-1.5 text-[11px] text-danger">
              <span className="truncate">{errorMsg}</span>
              {provider !== "google_free" && (
                <button
                  type="button"
                  onClick={() => {
                    setProvider("google_free");
                    void runTranslation(
                      activeSide,
                      activeSide === "native" ? nativeText : englishText,
                      "google_free"
                    );
                  }}
                  className="shrink-0 rounded border border-danger/40 bg-danger/20 px-2 py-0.5 text-[10px] font-medium text-white hover:bg-danger/30"
                >
                  {t.translatorFallbackGoogleFree}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
