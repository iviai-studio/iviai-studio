import { BookOpen, Check, Copy, CornerDownLeft, Pin, PinOff, Sparkles, X } from "lucide-react";
import { isValidElement, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ForgeHubClient, WorkflowDoc } from "../api";
import { useT } from "../i18n";

interface Props {
  client: ForgeHubClient;
  workflowId: string;
  workflowName: string;
  open: boolean;
  pinned: boolean;
  lang: string;
  onClose: () => void;
  onTogglePin: () => void;
  onInsertPrompt?: (text: string) => void;
  onApplyPreset?: (params: Record<string, unknown>, label?: string) => void;
}

interface TocItem {
  id: string;
  title: string;
}

function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");
}

function extractText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractText).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return "";
}

function extractToc(markdown: string): TocItem[] {
  const items: TocItem[] = [];
  let inFence = false;
  for (const line of markdown.split(/\r?\n/)) {
    if (line.trim().startsWith("```")) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const m = line.match(/^##\s+(.+)$/);
    if (m) {
      const title = m[1].replace(/[`*_~]/g, "").trim();
      const id = slugifyHeading(title);
      if (id) items.push({ id, title });
    }
  }
  return items;
}

function parsePresetBlock(raw: string): {
  label?: string;
  description?: string;
  params: Record<string, unknown>;
} | null {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const obj = parsed as Record<string, unknown>;
    if (obj.params && typeof obj.params === "object" && !Array.isArray(obj.params)) {
      return {
        label: typeof obj.label === "string" ? obj.label : undefined,
        description: typeof obj.description === "string" ? obj.description : undefined,
        params: obj.params as Record<string, unknown>,
      };
    }
    return { params: obj };
  } catch {
    return null;
  }
}

export default function WorkflowDocDrawer({
  client,
  workflowId,
  workflowName,
  open,
  pinned,
  lang,
  onClose,
  onTogglePin,
  onInsertPrompt,
  onApplyPreset,
}: Props) {
  const t = useT();
  const [doc, setDoc] = useState<WorkflowDoc | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [appliedKey, setAppliedKey] = useState<string | null>(null);
  const [width, setWidth] = useState<number>(() => {
    const saved = Number(localStorage.getItem("forgehub.docWidth"));
    return Number.isFinite(saved) && saved >= 380 ? Math.min(920, saved) : 560;
  });
  const scrollRef = useRef<HTMLDivElement>(null);

  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = width;
    const maxW = Math.min(920, Math.max(480, window.innerWidth - 360));
    let latest = startWidth;
    const onMove = (ev: PointerEvent) => {
      latest = Math.round(Math.min(maxW, Math.max(380, startWidth + (startX - ev.clientX))));
      setWidth(latest);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      localStorage.setItem("forgehub.docWidth", String(latest));
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  useEffect(() => {
    if (!open || !workflowId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    client
      .getWorkflowDoc(workflowId, lang)
      .then((res) => {
        if (!cancelled) setDoc(res);
      })
      .catch((e) => {
        if (!cancelled) {
          setDoc(null);
          setError(e instanceof Error ? e.message : String(e));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [client, workflowId, lang, open]);

  useEffect(() => {
    if (!open || pinned) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, pinned, onClose]);

  const toc = useMemo(() => (doc?.content ? extractToc(doc.content) : []), [doc?.content]);

  const copyText = (text: string, key: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1500);
  };

  const scrollToHeading = (id: string) => {
    const container = scrollRef.current;
    if (!container) return;
    const target = container.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  if (!open) return null;

  const containerClass = pinned
    ? "relative flex h-full min-h-0 shrink-0 flex-col border-l border-border bg-bg-elev/90"
    : "fixed top-0 bottom-7 right-0 z-40 flex flex-col border-l border-border bg-bg-elev/95 shadow-2xl backdrop-blur-md";

  return (
    <aside
      className={containerClass}
      style={{ width: `${width}px`, maxWidth: pinned ? "60vw" : "calc(100vw - 52px)" }}
      aria-label={t.workflowDocTitle}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        onPointerDown={startResize}
        className="absolute inset-y-0 left-0 z-10 w-1.5 cursor-col-resize transition-colors hover:bg-accent/50"
      />
      <div className="flex h-[52px] shrink-0 items-center justify-between gap-2 border-b border-border px-4">
        <div className="flex min-w-0 items-center gap-2">
          <BookOpen size={14} className="shrink-0 text-accent" />
          <div className="min-w-0">
            <div className="truncate text-[13px] font-semibold tracking-tight text-text">
              {t.workflowDocTitle}
            </div>
            <div className="truncate text-[10.5px] text-muted">{workflowName}</div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onTogglePin}
            title={pinned ? t.workflowDocUnpin : t.workflowDocPin}
            aria-label={pinned ? t.workflowDocUnpin : t.workflowDocPin}
            className={`rounded-md p-1.5 transition-colors ${
              pinned
                ? "bg-accent/15 text-accent hover:bg-accent/25"
                : "text-muted hover:bg-panel-hover hover:text-text"
            }`}
          >
            {pinned ? <PinOff size={14} /> : <Pin size={14} />}
          </button>
          <button
            type="button"
            onClick={onClose}
            title={t.cancel}
            aria-label={t.cancel}
            className="rounded-md p-1.5 text-muted transition-colors hover:bg-panel-hover hover:text-text"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {toc.length > 0 && !loading && !error && (
        <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-border/70 bg-panel/50 px-3 py-2">
          <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-faint">
            {t.workflowDocToc}:
          </span>
          {toc.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => scrollToHeading(item.id)}
              className="shrink-0 rounded-md border border-border/80 bg-bg-elev px-2 py-0.5 text-[11px] text-muted transition-colors hover:border-accent/50 hover:text-text"
            >
              {item.title}
            </button>
          ))}
        </div>
      )}

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-5 py-4">
        {loading && (
          <div className="py-8 text-center text-[12px] text-muted">{t.workflowDocLoading}</div>
        )}
        {!loading && error && (
          <div className="rounded-lg border border-border bg-panel p-3 text-[12px] text-muted">
            {t.workflowDocEmpty}
          </div>
        )}
        {!loading && !error && doc && (
          <div className="min-w-0 max-w-full space-y-3 break-words text-[12.5px] leading-relaxed text-text/90">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                h1: ({ children }) => {
                  const id = slugifyHeading(extractText(children));
                  return (
                    <h1 id={id} className="border-b border-border pb-2 text-[16px] font-bold tracking-tight text-text">
                      {children}
                    </h1>
                  );
                },
                h2: ({ children }) => {
                  const id = slugifyHeading(extractText(children));
                  return (
                    <h2 id={id} className="mt-5 scroll-mt-3 border-b border-border/60 pb-1 text-[14px] font-semibold text-text">
                      {children}
                    </h2>
                  );
                },
                h3: ({ children }) => {
                  const id = slugifyHeading(extractText(children));
                  return (
                    <h3 id={id} className="mt-3 scroll-mt-3 text-[13px] font-semibold text-accent-hover">
                      {children}
                    </h3>
                  );
                },
                p: ({ children }) => <p className="text-[12.5px] leading-relaxed text-text/85">{children}</p>,
                ul: ({ children }) => <ul className="list-disc space-y-1 pl-5 text-text/85">{children}</ul>,
                ol: ({ children }) => <ol className="list-decimal space-y-1 pl-5 text-text/85">{children}</ol>,
                li: ({ children }) => <li className="leading-relaxed">{children}</li>,
                strong: ({ children }) => <strong className="font-semibold text-text">{children}</strong>,
                hr: () => <hr className="my-4 border-border/70" />,
                blockquote: ({ children }) => (
                  <blockquote className="rounded-r-lg border-l-2 border-accent bg-accent/10 px-3 py-2 text-[12px] text-text/90">
                    {children}
                  </blockquote>
                ),
                table: ({ children }) => (
                  <div className="my-2 w-full max-w-full overflow-x-auto rounded-lg border border-border">
                    <table className="w-full border-collapse text-left text-[11px]">{children}</table>
                  </div>
                ),
                thead: ({ children }) => <thead className="bg-panel text-[11px] font-semibold text-text">{children}</thead>,
                tbody: ({ children }) => <tbody className="divide-y divide-border/60">{children}</tbody>,
                tr: ({ children }) => <tr className="even:bg-panel/30">{children}</tr>,
                th: ({ children }) => <th className="border-b border-border px-2 py-1.5 font-semibold break-words">{children}</th>,
                td: ({ children }) => <td className="px-2 py-1.5 align-top text-muted break-words">{children}</td>,
                code: ({ className, children, ...props }) => {
                  const match = /language-([\w-]+)/.exec(className || "");
                  const langTag = match?.[1]?.toLowerCase() || "";
                  const raw = String(children).replace(/\n$/, "");
                  const isBlock = Boolean(match) || raw.includes("\n");

                  if (!isBlock) {
                    return (
                      <code
                        className="break-all rounded border border-border/70 bg-panel px-1 py-0.5 font-mono text-[11px] text-accent-hover"
                        {...props}
                      >
                        {children}
                      </code>
                    );
                  }

                  if (langTag === "prompt") {
                    const key = `prompt:${raw.slice(0, 32)}`;
                    const copied = copiedKey === key;
                    return (
                      <div className="my-2 overflow-hidden rounded-lg border border-accent/40 bg-panel/80">
                        <div className="flex items-center justify-between border-b border-border/70 bg-accent/10 px-2.5 py-1.5">
                          <span className="text-[10.5px] font-semibold uppercase tracking-wider text-accent-hover">
                            Prompt
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => copyText(raw, key)}
                              className="flex items-center gap-1 rounded border border-border bg-bg-elev px-2 py-0.5 text-[10.5px] text-muted transition-colors hover:text-text"
                            >
                              {copied ? <Check size={11} className="text-success" /> : <Copy size={11} />}
                              {copied ? t.workflowDocCopied : t.workflowDocCopy}
                            </button>
                            {onInsertPrompt && (
                              <button
                                type="button"
                                onClick={() => onInsertPrompt(raw)}
                                className="flex items-center gap-1 rounded border border-accent/50 bg-accent/20 px-2 py-0.5 text-[10.5px] font-semibold text-accent-hover transition-colors hover:bg-accent/30"
                              >
                                <CornerDownLeft size={11} />
                                {t.workflowDocInsertPrompt}
                              </button>
                            )}
                          </div>
                        </div>
                        <pre className="max-w-full overflow-x-auto whitespace-pre-wrap p-2.5 font-mono text-[11.5px] leading-relaxed text-text">
                          {raw}
                        </pre>
                      </div>
                    );
                  }

                  if (langTag === "forgehub-preset") {
                    const preset = parsePresetBlock(raw);
                    if (preset) {
                      const key = `preset:${preset.label ?? raw.slice(0, 32)}`;
                      const applied = appliedKey === key;
                      const entries = Object.entries(preset.params);
                      return (
                        <div className="my-2 overflow-hidden rounded-lg border border-border-strong bg-panel/90">
                          <div className="flex items-center justify-between gap-2 border-b border-border/70 bg-bg-elev/80 px-3 py-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 text-[12px] font-semibold text-text">
                                <Sparkles size={12} className="shrink-0 text-accent" />
                                <span className="truncate">{preset.label || t.workflowDocApplyPreset}</span>
                              </div>
                              {preset.description && (
                                <div className="mt-0.5 text-[11px] text-muted">{preset.description}</div>
                              )}
                            </div>
                            {onApplyPreset && (
                              <button
                                type="button"
                                onClick={() => {
                                  onApplyPreset(preset.params, preset.label);
                                  setAppliedKey(key);
                                  setTimeout(() => setAppliedKey((cur) => (cur === key ? null : cur)), 1600);
                                }}
                                className="flex shrink-0 items-center gap-1 rounded-md border border-accent/50 bg-accent/20 px-2.5 py-1 text-[11px] font-semibold text-accent-hover transition-colors hover:bg-accent/30"
                              >
                                {applied ? <Check size={12} className="text-success" /> : <Sparkles size={12} />}
                                {applied ? t.workflowDocPresetApplied : t.workflowDocApplyPreset}
                              </button>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1.5 p-2.5">
                            {entries.map(([k, v]) => (
                              <span
                                key={k}
                                className="rounded border border-border bg-bg-elev px-1.5 py-0.5 font-mono text-[10.5px] text-muted"
                              >
                                <span className="text-text/80">{k}</span>: {String(v)}
                              </span>
                            ))}
                          </div>
                        </div>
                      );
                    }
                  }

                  const codeKey = `code:${raw.slice(0, 32)}`;
                  const copied = copiedKey === codeKey;
                  return (
                    <div className="group relative my-2 overflow-hidden rounded-lg border border-border bg-panel/70">
                      <button
                        type="button"
                        onClick={() => copyText(raw, codeKey)}
                        className="absolute right-2 top-2 flex items-center gap-1 rounded border border-border bg-bg-elev px-1.5 py-0.5 text-[10px] text-muted opacity-0 transition-opacity hover:text-text group-hover:opacity-100"
                      >
                        {copied ? <Check size={10} className="text-success" /> : <Copy size={10} />}
                        {copied ? t.workflowDocCopied : t.workflowDocCopy}
                      </button>
                      <pre className="max-w-full overflow-x-auto p-2.5 font-mono text-[11px] leading-relaxed text-text/90">
                        {raw}
                      </pre>
                    </div>
                  );
                },
                pre: ({ children }) => <>{children}</>,
              }}
            >
              {doc.content}
            </ReactMarkdown>
          </div>
        )}
      </div>
    </aside>
  );
}
