import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Eraser,
  Eye,
  EyeOff,
  Film,
  Images,
  Languages,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ForgeHubClient,
  GeminiModelOption,
  OutputFile,
  PromptTranslation,
  TranslatorProvider,
  WorkflowParam,
} from "../api";
import { useT } from "../i18n";
import { TRANSLATOR_LANGUAGES, getTranslatorLanguageLabel } from "../utils/translatorLanguages";
import { usePromptEnhancer, type PromptEnhancerController } from "../hooks/usePromptEnhancer";
import PromptEnhancerTray from "./PromptEnhancerTray";

export interface TranslatorDraft {
  nativeText: string;
  englishText: string;
  nativeLang?: string;
  provider?: TranslatorProvider;
  geminiModel?: string;
  useVisualContext?: boolean;
}

const PLAYGROUND_STORAGE_KEY = "forgehub_translator_playground";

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
  defaultGeminiModel?: string;
  geminiKeySet?: boolean;
  onSaveTranslatorDefaults?: (updates: {
    translator_provider?: TranslatorProvider;
    translator_gemini_model?: string;
  }) => Promise<void>;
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
  isActive?: boolean;
  chatEnabled?: boolean;
  promptEnhancer?: PromptEnhancerController;
  initialDraft?: TranslatorDraft | null;
  onDraftChange?: (draft: TranslatorDraft | null) => void;
}

export default function PromptTranslatorView({
  client,
  workflowId,
  workflowName = "",
  defaultNativeLang,
  defaultProvider,
  defaultGeminiModel = "gemini-2.5-flash",
  geminiKeySet = false,
  onSaveTranslatorDefaults,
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
  isActive = true,
  chatEnabled = false,
  promptEnhancer,
  initialDraft = null,
  onDraftChange,
}: Props) {
  const t = useT();
  const [nativeLang, setNativeLang] = useState(defaultNativeLang);
  const [provider, setProvider] = useState<TranslatorProvider>(defaultProvider);
  const [geminiModel, setGeminiModel] = useState(defaultGeminiModel);
  const [geminiModels, setGeminiModels] = useState<GeminiModelOption[]>([]);
  const [geminiModelsLoading, setGeminiModelsLoading] = useState(false);
  const [savingDefault, setSavingDefault] = useState(false);
  const [savedDefaultFeedback, setSavedDefaultFeedback] = useState(false);
  const [nativeText, setNativeText] = useState("");
  const [englishText, setEnglishText] = useState("");
  const [activeSide, setActiveSide] = useState<"native" | "english">("native");
  const [useVisualContext, setUseVisualContext] = useState(false);
  const [status, setStatus] = useState<"idle" | "translating" | "synced" | "error">("idle");
  const [translatingDir, setTranslatingDir] = useState<"native" | "english" | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [warningMsg, setWarningMsg] = useState("");
  const [divergenceOpen, setDivergenceOpen] = useState(false);
  const [copiedSide, setCopiedSide] = useState<"native" | "english" | null>(null);
  const [selectedMediaId, setSelectedMediaId] = useState<string | null>(null);
  const [imageZoom, setImageZoom] = useState(false);
  const [dragOverMedia, setDragOverMedia] = useState(false);
  const [describingImage, setDescribingImage] = useState(false);
  const localEnhancer = usePromptEnhancer();
  const enhancer = promptEnhancer ?? localEnhancer;
  const [autoBackTranslate, setAutoBackTranslate] = useState<boolean>(() => {
    try {
      const v = localStorage.getItem("forgehub_translator_auto_back_translate");
      return v === null ? true : v === "true";
    } catch {
      return true;
    }
  });

  // Playground state (completely isolated from main prompt & Apply)
  const [pgCollapsed, setPgCollapsed] = useState(() => {
    try {
      return localStorage.getItem("forgehub_translator_playground_collapsed") === "true";
    } catch {
      return false;
    }
  });
  const [pgNativeText, setPgNativeText] = useState(() => {
    try {
      const raw = localStorage.getItem(PLAYGROUND_STORAGE_KEY);
      if (!raw) return "";
      const parsed = JSON.parse(raw) as { nativeText?: string };
      return typeof parsed?.nativeText === "string" ? parsed.nativeText : "";
    } catch {
      return "";
    }
  });
  const [pgEnglishText, setPgEnglishText] = useState(() => {
    try {
      const raw = localStorage.getItem(PLAYGROUND_STORAGE_KEY);
      if (!raw) return "";
      const parsed = JSON.parse(raw) as { englishText?: string };
      return typeof parsed?.englishText === "string" ? parsed.englishText : "";
    } catch {
      return "";
    }
  });
  const [pgStatus, setPgStatus] = useState<"idle" | "translating" | "synced" | "error">("idle");
  const [pgTranslatingDir, setPgTranslatingDir] = useState<"native" | "english" | null>(null);
  const [pgErrorMsg, setPgErrorMsg] = useState("");
  const [pgWarningMsg, setPgWarningMsg] = useState("");
  const [pgCopiedSide, setPgCopiedSide] = useState<"native" | "english" | null>(null);

  const nativeRef = useRef<HTMLTextAreaElement>(null);
  const englishRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const pgAbortRef = useRef<AbortController | null>(null);
  const describeAbortRef = useRef<AbortController | null>(null);
  const reqIdRef = useRef(0);
  const pgReqIdRef = useRef(0);
  const hydratedWfRef = useRef<string | undefined | null>(null);
  const prevExternalEnglishRef = useRef<string>(currentEnglishPrompt);
  const prevDraftTranslationRef = useRef<PromptTranslation | null>(draftTranslation);
  const skipNextPersistRef = useRef<boolean>(true);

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

  // Persist playground textboxes in localStorage
  useEffect(() => {
    try {
      if (!pgNativeText && !pgEnglishText) {
        localStorage.removeItem(PLAYGROUND_STORAGE_KEY);
      } else {
        localStorage.setItem(
          PLAYGROUND_STORAGE_KEY,
          JSON.stringify({ nativeText: pgNativeText, englishText: pgEnglishText })
        );
      }
    } catch {
      /* ignore */
    }
  }, [pgNativeText, pgEnglishText]);

  // Effect A: Hydrate on mount or when workflowId changes
  useEffect(() => {
    if (hydratedWfRef.current !== null && hydratedWfRef.current !== workflowId) {
      abortRef.current?.abort();
      describeAbortRef.current?.abort();
    }
    hydratedWfRef.current = workflowId;
    skipNextPersistRef.current = true;
    prevExternalEnglishRef.current = currentEnglishPrompt;
    prevDraftTranslationRef.current = draftTranslation;

    setErrorMsg("");
    setWarningMsg("");
    setStatus("idle");
    setTranslatingDir(null);
    setImageZoom(false);

    if (initialDraft) {
      setNativeLang(initialDraft.nativeLang || draftTranslation?.native_lang || defaultNativeLang);
      setProvider(initialDraft.provider || defaultProvider);
      setGeminiModel(initialDraft.geminiModel || defaultGeminiModel || "gemini-2.5-flash");
      setUseVisualContext(Boolean(initialDraft.useVisualContext));
      setNativeText(initialDraft.nativeText);
      setEnglishText(initialDraft.englishText);
      setDivergenceOpen(false);
      return;
    }

    setNativeLang(draftTranslation?.native_lang || defaultNativeLang);
    setProvider(defaultProvider);
    setGeminiModel(defaultGeminiModel || "gemini-2.5-flash");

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workflowId]);

  // Effect B: React to external edits on the same workflow
  useEffect(() => {
    if (
      currentEnglishPrompt === prevExternalEnglishRef.current &&
      draftTranslation === prevDraftTranslationRef.current
    ) {
      return;
    }
    const draftTranslationChanged = draftTranslation !== prevDraftTranslationRef.current;
    prevExternalEnglishRef.current = currentEnglishPrompt;
    prevDraftTranslationRef.current = draftTranslation;

    if (
      currentEnglishPrompt === englishText &&
      (!draftTranslation || draftTranslation.native_prompt === nativeText)
    ) {
      setDivergenceOpen(false);
      return;
    }

    skipNextPersistRef.current = true;
    if (draftTranslationChanged) {
      setNativeLang(draftTranslation?.native_lang || defaultNativeLang);
      setNativeText(draftTranslation?.native_prompt || "");
      setEnglishText(currentEnglishPrompt || draftTranslation?.english_prompt || "");
      setDivergenceOpen(false);
      setStatus("idle");
    } else if (
      nativeText.trim() &&
      currentEnglishPrompt.trim() &&
      currentEnglishPrompt.trim() !== englishText.trim()
    ) {
      setEnglishText(currentEnglishPrompt);
      setDivergenceOpen(true);
    } else {
      setEnglishText(currentEnglishPrompt);
      setDivergenceOpen(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentEnglishPrompt, draftTranslation]);

  // Effect C: Persist working draft up to App.tsx
  useEffect(() => {
    if (skipNextPersistRef.current) {
      skipNextPersistRef.current = false;
      return;
    }
    onDraftChange?.({
      nativeText,
      englishText,
      nativeLang,
      provider,
      geminiModel,
      useVisualContext,
    });
  }, [nativeText, englishText, nativeLang, provider, geminiModel, useVisualContext, onDraftChange]);

  const fetchGeminiModels = useCallback(async () => {
    setGeminiModelsLoading(true);
    try {
      const res = await client.listGeminiModels();
      setGeminiModels(res.models || []);
    } catch {
      /* keep current model option */
    } finally {
      setGeminiModelsLoading(false);
    }
  }, [client]);

  useEffect(() => {
    if (provider === "gemini" && geminiKeySet && geminiModels.length === 0) {
      void fetchGeminiModels();
    }
  }, [provider, geminiKeySet, geminiModels.length, fetchGeminiModels]);

  const geminiModelOptions = useMemo(() => {
    const list = [...geminiModels];
    if (geminiModel && !list.some((m) => m.id === geminiModel)) {
      list.unshift({ id: geminiModel, display_name: geminiModel });
    }
    return list;
  }, [geminiModels, geminiModel]);

  const isDefaultDirty =
    provider !== defaultProvider ||
    (provider === "gemini" && geminiModel !== (defaultGeminiModel || "gemini-2.5-flash"));

  const handleSaveDefault = async () => {
    if (!onSaveTranslatorDefaults || savingDefault) return;
    setSavingDefault(true);
    try {
      await onSaveTranslatorDefaults({
        translator_provider: provider,
        ...(provider === "gemini" ? { translator_gemini_model: geminiModel } : {}),
      });
      setSavedDefaultFeedback(true);
      window.setTimeout(() => setSavedDefaultFeedback(false), 1800);
    } catch (e) {
      setErrorMsg(String(e).replace(/^Error:\s*/, ""));
    } finally {
      setSavingDefault(false);
    }
  };

  const runTranslation = useCallback(
    async (
      side: "native" | "english",
      textToTranslate: string,
      overrideProvider?: TranslatorProvider
    ) => {
      abortRef.current?.abort();

      if (!textToTranslate.trim()) {
        if (side === "native") setEnglishText("");
        else setNativeText("");
        setStatus("idle");
        setTranslatingDir(null);
        setErrorMsg("");
        setWarningMsg("");
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;
      const myReqId = ++reqIdRef.current;
      const activeProv = overrideProvider || provider;

      setStatus("translating");
      setTranslatingDir(side);
      setErrorMsg("");
      setWarningMsg("");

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
            model: activeProv === "gemini" ? geminiModel : undefined,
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
        if (res.warning) {
          setWarningMsg(res.warning);
        }
        setStatus("synced");
        setTranslatingDir(null);
      } catch (e) {
        if ((e as Error)?.name === "AbortError" || myReqId !== reqIdRef.current) return;
        setStatus("error");
        setTranslatingDir(null);
        setErrorMsg(String(e).replace(/^Error:\s*/, ""));
      }
    },
    [client, nativeLang, provider, geminiModel, useVisualContext, selectedMedia]
  );

  const runPlaygroundTranslation = useCallback(
    async (side: "native" | "english", textToTranslate: string) => {
      pgAbortRef.current?.abort();

      if (!textToTranslate.trim()) {
        if (side === "native") setPgEnglishText("");
        else setPgNativeText("");
        setPgStatus("idle");
        setPgTranslatingDir(null);
        setPgErrorMsg("");
        setPgWarningMsg("");
        return;
      }

      const controller = new AbortController();
      pgAbortRef.current = controller;
      const myReqId = ++pgReqIdRef.current;

      setPgStatus("translating");
      setPgTranslatingDir(side);
      setPgErrorMsg("");
      setPgWarningMsg("");

      const src = side === "native" ? nativeLang : "en";
      const dst = side === "native" ? "en" : nativeLang;
      const contextImages =
        useVisualContext && (provider === "gemini" || provider === "llm") && selectedMedia?.kind === "image"
          ? [selectedMedia.filename]
          : [];

      try {
        const res = await client.translatePrompt(
          {
            text: textToTranslate,
            source_lang: src,
            target_lang: dst,
            provider,
            model: provider === "gemini" ? geminiModel : undefined,
            preserve_tokens: true,
            images: contextImages,
          },
          controller.signal
        );
        if (myReqId !== pgReqIdRef.current) return;
        if (side === "native") {
          setPgEnglishText(res.translated_text);
        } else {
          setPgNativeText(res.translated_text);
        }
        if (res.warning) {
          setPgWarningMsg(res.warning);
        }
        setPgStatus("synced");
        setPgTranslatingDir(null);
      } catch (e) {
        if ((e as Error)?.name === "AbortError" || myReqId !== pgReqIdRef.current) return;
        setPgStatus("error");
        setPgTranslatingDir(null);
        setPgErrorMsg(String(e).replace(/^Error:\s*/, ""));
      }
    },
    [client, nativeLang, provider, geminiModel, useVisualContext, selectedMedia]
  );

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      pgAbortRef.current?.abort();
      describeAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && !e.shiftKey && e.key === "Enter") {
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
  }, [isActive, nativeText, englishText, nativeLang, provider, onApply]);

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
    } else {
      setEnglishText(nextVal);
    }
    setStatus("idle");
    setWarningMsg("");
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
      setStatus("idle");
      setWarningMsg("");
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return;
      setErrorMsg(String(e).replace(/^Error:\s*/, ""));
    } finally {
      setDescribingImage(false);
    }
  };

  const togglePlaygroundCollapsed = () => {
    setPgCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("forgehub_translator_playground_collapsed", String(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const insertPlaygroundIntoMain = (side: "native" | "english") => {
    const snippet = (side === "native" ? pgNativeText : pgEnglishText).trim();
    if (!snippet) return;
    const targetRef = side === "native" ? nativeRef.current : englishRef.current;
    const currentVal = side === "native" ? nativeText : englishText;
    const start = targetRef?.selectionStart ?? currentVal.length;
    const end = targetRef?.selectionEnd ?? currentVal.length;
    const prefix = start > 0 && !/\s$/.test(currentVal.slice(0, start)) ? " " : "";
    const suffix = end < currentVal.length && !/^\s/.test(currentVal.slice(end)) ? " " : "";
    const nextVal = currentVal.slice(0, start) + prefix + snippet + suffix + currentVal.slice(end);
    if (side === "native") {
      setNativeText(nextVal);
      setActiveSide("native");
    } else {
      setEnglishText(nextVal);
      setActiveSide("english");
    }
    setStatus("idle");
    setWarningMsg("");
    requestAnimationFrame(() => {
      targetRef?.focus();
      const pos = start + prefix.length + snippet.length + suffix.length;
      targetRef?.setSelectionRange(pos, pos);
    });
  };

  const copyPgText = (side: "native" | "english", text: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text).catch(() => {});
    setPgCopiedSide(side);
    window.setTimeout(() => setPgCopiedSide((cur) => (cur === side ? null : cur)), 1500);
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
          {provider === "gemini" && (
            <div className="flex items-center gap-1">
              <select
                value={geminiModel}
                onChange={(e) => setGeminiModel(e.target.value)}
                className="max-w-[190px] rounded-md border border-border bg-bg px-2 py-1 text-[11px] text-text outline-none focus:border-accent"
              >
                {geminiModelOptions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.display_name || m.id}
                  </option>
                ))}
              </select>
              {geminiKeySet && (
                <button
                  type="button"
                  onClick={() => void fetchGeminiModels()}
                  disabled={geminiModelsLoading}
                  title={t.translatorGeminiModelsRefresh}
                  className="rounded-md border border-border bg-bg p-1 text-muted hover:border-accent/50 hover:text-text disabled:opacity-50"
                >
                  <RefreshCw size={12} className={geminiModelsLoading ? "animate-spin" : ""} />
                </button>
              )}
            </div>
          )}
          {onSaveTranslatorDefaults && (
            <button
              type="button"
              onClick={() => void handleSaveDefault()}
              disabled={savingDefault || (!isDefaultDirty && !savedDefaultFeedback)}
              className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                savedDefaultFeedback
                  ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                  : isDefaultDirty
                    ? "border-accent/60 bg-accent/15 text-accent hover:bg-accent/25"
                    : "border-border bg-bg text-muted opacity-60"
              }`}
            >
              {savedDefaultFeedback ? <Check size={11} /> : <Save size={11} />}
              <span>{savedDefaultFeedback ? t.translatorSavedDefault : t.translatorSaveDefault}</span>
            </button>
          )}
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
                  setStatus("idle");
                  setWarningMsg("");
                }}
                onFocus={() => setActiveSide("native")}
                placeholder={`${nativeLabel}…`}
                className="min-h-0 flex-1 resize-none bg-transparent p-3.5 text-[13px] leading-relaxed text-text outline-none placeholder:text-faint"
              />
            </div>

            {/* Explicit Directional Translation Buttons */}
            <div className="flex shrink-0 flex-row items-center justify-center gap-2 md:w-12 md:flex-col">
              <button
                type="button"
                onClick={() => void runTranslation("native", nativeText)}
                disabled={status === "translating" || !nativeText.trim()}
                title={t.translatorDirNativeToEn.replace("{0}", nativeLabel)}
                className="flex h-9 w-11 items-center justify-center gap-0.5 rounded-lg border border-border bg-bg-elev text-text transition-colors hover:border-accent/60 hover:bg-accent/15 hover:text-accent disabled:cursor-not-allowed disabled:opacity-40"
              >
                {translatingDir === "native" ? (
                  <Loader2 size={14} className="animate-spin text-accent" />
                ) : (
                  <>
                    <Languages size={12} />
                    <ArrowRight size={12} />
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => void runTranslation("english", englishText)}
                disabled={status === "translating" || !englishText.trim()}
                title={t.translatorDirEnToNative.replace("{0}", nativeLabel)}
                className="flex h-9 w-11 items-center justify-center gap-0.5 rounded-lg border border-border bg-bg-elev text-text transition-colors hover:border-accent/60 hover:bg-accent/15 hover:text-accent disabled:cursor-not-allowed disabled:opacity-40"
              >
                {translatingDir === "english" ? (
                  <Loader2 size={14} className="animate-spin text-accent" />
                ) : (
                  <>
                    <ArrowLeft size={12} />
                    <Languages size={12} />
                  </>
                )}
              </button>
              {status === "synced" && (
                <span className="text-center text-[9px] font-medium text-emerald-400">
                  {t.translatorSynced}
                </span>
              )}
            </div>

              {/* English */}
            <div className="flex min-h-0 flex-1 flex-col rounded-xl border border-border bg-panel/60">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-text">English (Model)</span>
                  {activeSide === "english" && (
                    <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[9px] font-semibold text-accent">
                      Editing
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[10px] text-faint">
                  {chatEnabled && workflowId && (() => {
                    const enhKey = "translator:english";
                    const enhEntry = enhancer.getEntry(workflowId, enhKey);
                    const enhRunning = enhEntry?.status === "running";
                    const enhElapsed = enhancer.getElapsedSec(enhEntry);
                    const sourcePrompt = englishText.trim() || nativeText.trim();
                    const triggerEnhance = () => {
                      if (!sourcePrompt || !workflowId || enhRunning) return;
                      const imgs: string[] = [];
                      for (const p of parameters) {
                        if (p.type === "images") imgs.push(...(imageSlots[p.key] ?? []));
                      }
                      const styleTagParam = parameters.find((p) => p.key.endsWith(":style_tag"));
                      void enhancer.startEnhance({
                        workflowId,
                        targetKey: enhKey,
                        snapshotText: englishText,
                        run: async (signal) => {
                          const res = await client.enhancePrompt(
                            {
                              workflow_id: workflowId,
                              prompt: sourcePrompt,
                              vl_preset: String(values.vl_preset ?? ""),
                              seconds: values.seconds != null ? String(values.seconds) : undefined,
                              camera_tag: String(values.camera_tag ?? ""),
                              style_tag: styleTagParam ? String(values[styleTagParam.key] ?? "") : "",
                              style: String(values.style ?? ""),
                              images: imgs,
                            },
                            signal,
                          );
                          return { enhancedText: res.enhanced_prompt, warning: res.warning };
                        },
                      });
                    };
                    return (
                      <>
                        <label
                          className="inline-flex cursor-pointer select-none items-center gap-1 text-[10px] text-muted hover:text-text"
                          title={t.translatorAutoBackTranslateTitle}
                        >
                          <input
                            type="checkbox"
                            checked={autoBackTranslate}
                            onChange={(e) => {
                              const next = e.target.checked;
                              setAutoBackTranslate(next);
                              try {
                                localStorage.setItem("forgehub_translator_auto_back_translate", String(next));
                              } catch {
                                /* ignore */
                              }
                            }}
                            className="h-3 w-3 accent-accent"
                          />
                          <span>{t.translatorAutoBackTranslate}</span>
                        </label>
                        <button
                          type="button"
                          onClick={triggerEnhance}
                          disabled={enhRunning || !sourcePrompt}
                          title={t.enhancerPreviewBtn}
                          className="flex items-center gap-1 rounded border border-accent/40 bg-accent/10 px-2 py-0.5 text-[10px] font-medium text-accent transition-colors hover:bg-accent/20 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Sparkles size={10} className={enhRunning ? "animate-pulse" : ""} />
                          {enhRunning ? `${t.enhancerPreviewing} (${enhElapsed}s)` : t.enhancerPreviewBtn}
                        </button>
                      </>
                    );
                  })()}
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
                  setStatus("idle");
                  setWarningMsg("");
                }}
                onFocus={() => setActiveSide("english")}
                placeholder="English prompt…"
                className="min-h-0 flex-1 resize-none bg-transparent p-3.5 text-[13px] leading-relaxed text-text outline-none placeholder:text-faint"
              />
              {chatEnabled && workflowId && (() => {
                const enhKey = "translator:english";
                const enhEntry = enhancer.getEntry(workflowId, enhKey);
                if (!enhEntry) return null;
                const applyTranslatedEnhance = (finalText: string, mode: "replace" | "append") => {
                  if (!finalText) return;
                  const prevEn = englishText;
                  const nextEn =
                    mode === "append" && prevEn.trim()
                      ? `${prevEn.trim()}\n\n${finalText}`
                      : finalText;
                  setEnglishText(nextEn);
                  setActiveSide("english");
                  setStatus("idle");
                  enhancer.markApplied(workflowId, enhKey, prevEn, nextEn);
                  if (autoBackTranslate) {
                    void runTranslation("english", nextEn);
                  }
                };
                return (
                  <div className="border-t border-border/60 p-2.5">
                    <PromptEnhancerTray
                      entry={enhEntry}
                      elapsedSec={enhancer.getElapsedSec(enhEntry)}
                      currentText={englishText}
                      onCancel={() => enhancer.cancelEnhance(workflowId, enhKey)}
                      onApply={(finalText) => applyTranslatedEnhance(finalText, "replace")}
                      onAppend={(finalText) => applyTranslatedEnhance(finalText, "append")}
                      onRetry={() => {
                        const sourcePrompt = englishText.trim() || nativeText.trim();
                        if (!sourcePrompt) return;
                        const imgs: string[] = [];
                        for (const p of parameters) {
                          if (p.type === "images") imgs.push(...(imageSlots[p.key] ?? []));
                        }
                        const styleTagParam = parameters.find((p) => p.key.endsWith(":style_tag"));
                        void enhancer.startEnhance({
                          workflowId,
                          targetKey: enhKey,
                          snapshotText: englishText,
                          run: async (signal) => {
                            const res = await client.enhancePrompt(
                              {
                                workflow_id: workflowId,
                                prompt: sourcePrompt,
                                vl_preset: String(values.vl_preset ?? ""),
                                seconds: values.seconds != null ? String(values.seconds) : undefined,
                                camera_tag: String(values.camera_tag ?? ""),
                                style_tag: styleTagParam ? String(values[styleTagParam.key] ?? "") : "",
                                style: String(values.style ?? ""),
                                images: imgs,
                              },
                              signal,
                            );
                            return { enhancedText: res.enhanced_prompt, warning: res.warning };
                          },
                        });
                      }}
                      onDiscard={() => enhancer.dismissProposal(workflowId, enhKey)}
                      onRestoreOriginal={() => {
                        if (enhEntry.appliedOriginal !== undefined) {
                          setEnglishText(enhEntry.appliedOriginal);
                          enhancer.clearAppliedHistory(workflowId, enhKey);
                        }
                      }}
                    />
                  </div>
                );
              })()}
            </div>
          </div>

          {warningMsg && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200">
              {warningMsg}
            </div>
          )}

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

          {/* Translation Playground (isolated from main prompt) */}
          <div className="flex shrink-0 flex-col rounded-xl border border-border bg-panel/40">
            <div className="flex items-center justify-between border-b border-border/70 px-3.5 py-2">
              <button
                type="button"
                onClick={togglePlaygroundCollapsed}
                title={pgCollapsed ? t.translatorPlaygroundExpand : t.translatorPlaygroundCollapse}
                className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted hover:text-text"
              >
                {pgCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                <Languages size={12} className="text-accent" />
                <span>{t.translatorPlaygroundTitle}</span>
              </button>
              {!pgCollapsed && (
                <button
                  type="button"
                  onClick={() => {
                    pgAbortRef.current?.abort();
                    setPgNativeText("");
                    setPgEnglishText("");
                    setPgStatus("idle");
                    setPgTranslatingDir(null);
                    setPgErrorMsg("");
                    setPgWarningMsg("");
                  }}
                  disabled={!pgNativeText && !pgEnglishText}
                  className="flex items-center gap-1 rounded border border-border bg-bg px-2 py-0.5 text-[10px] text-muted hover:text-text disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Eraser size={10} />
                  <span>{t.translatorPlaygroundClear}</span>
                </button>
              )}
            </div>

            {!pgCollapsed && (
              <div className="flex flex-col gap-2 p-2.5">
                <div className="flex flex-col gap-2.5 md:flex-row">
                  {/* Playground Native */}
                  <div className="flex min-h-[104px] flex-1 flex-col rounded-lg border border-border bg-bg/60">
                    <div className="flex items-center justify-between border-b border-border/60 px-2.5 py-1.5">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                        {nativeLabel}
                      </span>
                      <div className="flex items-center gap-1.5 text-[10px] text-faint">
                        <span>{pgNativeText.length}</span>
                        <button
                          type="button"
                          onClick={() => insertPlaygroundIntoMain("native")}
                          disabled={!pgNativeText.trim()}
                          title={t.translatorPlaygroundInsert}
                          className="flex items-center gap-0.5 rounded border border-border px-1.5 py-0.5 text-[10px] text-accent hover:border-accent/50 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Plus size={10} />
                          <span>{t.translatorPlaygroundInsert}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => copyPgText("native", pgNativeText)}
                          className="flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-muted hover:text-text"
                        >
                          {pgCopiedSide === "native" ? (
                            <Check size={10} className="text-emerald-400" />
                          ) : (
                            <Copy size={10} />
                          )}
                        </button>
                      </div>
                    </div>
                    <textarea
                      value={pgNativeText}
                      onChange={(e) => {
                        setPgNativeText(e.target.value);
                        setPgStatus("idle");
                        setPgWarningMsg("");
                      }}
                      placeholder={`${nativeLabel}…`}
                      className="h-20 resize-none bg-transparent p-2.5 text-xs leading-relaxed text-text outline-none placeholder:text-faint"
                    />
                  </div>

                  {/* Playground Directional Buttons */}
                  <div className="flex shrink-0 flex-row items-center justify-center gap-1.5 md:w-12 md:flex-col">
                    <button
                      type="button"
                      onClick={() => void runPlaygroundTranslation("native", pgNativeText)}
                      disabled={pgStatus === "translating" || !pgNativeText.trim()}
                      title={t.translatorDirNativeToEn.replace("{0}", nativeLabel)}
                      className="flex h-8 w-10 items-center justify-center gap-0.5 rounded-md border border-border bg-bg-elev text-text transition-colors hover:border-accent/60 hover:bg-accent/15 hover:text-accent disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {pgTranslatingDir === "native" ? (
                        <Loader2 size={12} className="animate-spin text-accent" />
                      ) : (
                        <>
                          <Languages size={11} />
                          <ArrowRight size={11} />
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void runPlaygroundTranslation("english", pgEnglishText)}
                      disabled={pgStatus === "translating" || !pgEnglishText.trim()}
                      title={t.translatorDirEnToNative.replace("{0}", nativeLabel)}
                      className="flex h-8 w-10 items-center justify-center gap-0.5 rounded-md border border-border bg-bg-elev text-text transition-colors hover:border-accent/60 hover:bg-accent/15 hover:text-accent disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {pgTranslatingDir === "english" ? (
                        <Loader2 size={12} className="animate-spin text-accent" />
                      ) : (
                        <>
                          <ArrowLeft size={11} />
                          <Languages size={11} />
                        </>
                      )}
                    </button>
                  </div>

                  {/* Playground English */}
                  <div className="flex min-h-[104px] flex-1 flex-col rounded-lg border border-border bg-bg/60">
                    <div className="flex items-center justify-between border-b border-border/60 px-2.5 py-1.5">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                        English
                      </span>
                      <div className="flex items-center gap-1.5 text-[10px] text-faint">
                        <span>{pgEnglishText.length}</span>
                        <button
                          type="button"
                          onClick={() => insertPlaygroundIntoMain("english")}
                          disabled={!pgEnglishText.trim()}
                          title={t.translatorPlaygroundInsert}
                          className="flex items-center gap-0.5 rounded border border-border px-1.5 py-0.5 text-[10px] text-accent hover:border-accent/50 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Plus size={10} />
                          <span>{t.translatorPlaygroundInsert}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => copyPgText("english", pgEnglishText)}
                          className="flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-muted hover:text-text"
                        >
                          {pgCopiedSide === "english" ? (
                            <Check size={10} className="text-emerald-400" />
                          ) : (
                            <Copy size={10} />
                          )}
                        </button>
                      </div>
                    </div>
                    <textarea
                      value={pgEnglishText}
                      onChange={(e) => {
                        setPgEnglishText(e.target.value);
                        setPgStatus("idle");
                        setPgWarningMsg("");
                      }}
                      placeholder="English…"
                      className="h-20 resize-none bg-transparent p-2.5 text-xs leading-relaxed text-text outline-none placeholder:text-faint"
                    />
                  </div>
                </div>

                {pgWarningMsg && (
                  <div className="rounded border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[10px] text-amber-200">
                    {pgWarningMsg}
                  </div>
                )}
                {pgErrorMsg && (
                  <div className="rounded border border-danger/30 bg-danger/10 px-2.5 py-1 text-[10px] text-danger">
                    {pgErrorMsg}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
