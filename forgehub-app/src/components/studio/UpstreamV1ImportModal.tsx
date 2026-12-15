import clsx from "clsx";
import { AlertTriangle, CheckCircle2, FileJson, GitBranch, RefreshCw, Search, Upload, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type {
  ForgeHubClient,
  ImportV1ApplyResponse,
  ImportV1PreviewResponse,
  UpstreamWorkflowItem,
} from "../../api";
import { Badge, Button, TextInput } from "../ui";

interface LastImportSummary {
  workflowName: string;
  mode: "save_v1" | "save_v1_and_v2" | "save_v2_only";
  v1Id?: string | null;
  v2Id?: string | null;
  v2Name?: string | null;
  isGraphless: boolean;
}

interface Props {
  open: boolean;
  client: ForgeHubClient;
  onClose: () => void;
  onApplied: (res: ImportV1ApplyResponse, options?: { keepOpen?: boolean }) => void;
  onOpenWorkflow?: (workflowId: string) => void;
}

export default function UpstreamV1ImportModal({ open, client, onClose, onApplied, onOpenWorkflow }: Props) {
  const [tab, setTab] = useState<"upstream" | "upload">("upstream");
  const [repo, setRepo] = useState("huchukato/ForgeHub");
  const [branch, setBranch] = useState("main");
  const [upstreamList, setUpstreamList] = useState<UpstreamWorkflowItem[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState("");
  const [query, setQuery] = useState("");

  const [preview, setPreview] = useState<ImportV1PreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState("");

  const [v2TargetId, setV2TargetId] = useState<string>("");
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState("");
  const [selectedUpstreamPath, setSelectedUpstreamPath] = useState<string | null>(null);
  const [stayOpen, setStayOpen] = useState(false);
  const [lastImport, setLastImport] = useState<LastImportSummary | null>(null);

  const [localFilename, setLocalFilename] = useState("");
  const [localWf, setLocalWf] = useState<Record<string, unknown> | null>(null);
  const [localMeta, setLocalMeta] = useState<Record<string, unknown> | null>(null);

  const loadUpstream = async () => {
    setListLoading(true);
    setListError("");
    try {
      const res = await client.listUpstreamWorkflows(repo.trim(), branch.trim());
      setUpstreamList(res.workflows || []);
    } catch (err) {
      setListError(err instanceof Error ? err.message : String(err));
    } finally {
      setListLoading(false);
    }
  };

  const refreshCurrentPreview = async () => {
    if (tab === "upstream" && selectedUpstreamPath) {
      setPreviewLoading(true);
      setPreviewError("");
      try {
        const res = await client.previewImportV1({
          source: "upstream",
          repo: repo.trim(),
          branch: branch.trim(),
          path: selectedUpstreamPath,
        });
        setPreview(res);
        setV2TargetId(res.v2_derivatives[0]?.id || "");
      } catch (err) {
        setPreviewError(err instanceof Error ? err.message : String(err));
      } finally {
        setPreviewLoading(false);
      }
    } else if (tab === "upload" && localWf) {
      setPreviewLoading(true);
      setPreviewError("");
      try {
        const res = await client.previewImportV1({
          source: "upload",
          filename: localFilename || "imported-v1.json",
          workflow: localWf,
          meta: localMeta,
        });
        setPreview(res);
        setV2TargetId(res.v2_derivatives[0]?.id || "");
      } catch (err) {
        setPreviewError(err instanceof Error ? err.message : String(err));
      } finally {
        setPreviewLoading(false);
      }
    }
  };

  useEffect(() => {
    if (!open) return;
    if (tab === "upstream") {
      void loadUpstream();
    }
    if (preview) {
      void refreshCurrentPreview();
    }
  }, [open, tab]);

  const filteredList = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return upstreamList;
    return upstreamList.filter((w) => w.name.toLowerCase().includes(q) || w.id.toLowerCase().includes(q));
  }, [upstreamList, query]);

  const handleSelectUpstream = async (item: UpstreamWorkflowItem) => {
    setSelectedUpstreamPath(item.path);
    setPreviewLoading(true);
    setPreviewError("");
    setApplyError("");
    try {
      const res = await client.previewImportV1({
        source: "upstream",
        repo: repo.trim(),
        branch: branch.trim(),
        path: item.path,
      });
      setPreview(res);
      setV2TargetId(res.v2_derivatives[0]?.id || "");
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : String(err));
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleLocalFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setPreviewError("");
    setApplyError("");
    let wfObj: Record<string, unknown> | null = localWf;
    let metaObj: Record<string, unknown> | null = localMeta;
    let wfName = localFilename;

    for (const file of Array.from(files)) {
      try {
        const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
        if (file.name.endsWith(".meta.json")) {
          metaObj = parsed;
        } else if (file.name.endsWith(".json")) {
          wfObj = parsed;
          wfName = file.name;
        }
      } catch {
        setPreviewError(`Invalid JSON in ${file.name}`);
        return;
      }
    }
    setLocalWf(wfObj);
    setLocalMeta(metaObj);
    setLocalFilename(wfName);

    if (wfObj) {
      setPreviewLoading(true);
      try {
        const res = await client.previewImportV1({
          source: "upload",
          filename: wfName || "imported-v1.json",
          workflow: wfObj,
          meta: metaObj,
        });
        setPreview(res);
        setV2TargetId(res.v2_derivatives[0]?.id || "");
      } catch (err) {
        setPreviewError(err instanceof Error ? err.message : String(err));
      } finally {
        setPreviewLoading(false);
      }
    }
  };

  const handleApply = async (mode: "save_v1" | "save_v1_and_v2" | "save_v2_only") => {
    if (!preview) return;
    setApplying(true);
    setApplyError("");
    try {
      const res = await client.applyImportV1({
        workflow: preview.workflow,
        meta: preview.meta,
        workflow_id: preview.workflow_id,
        filename_stem: preview.filename_stem,
        mode,
        v2_target_id: v2TargetId || undefined,
      });
      onApplied(res, { keepOpen: stayOpen });
      setLastImport({
        workflowName: preview.filename_stem || preview.workflow_id,
        mode,
        v1Id: res.v1_meta?.id,
        v2Id: res.v2_meta?.id,
        v2Name: res.v2_meta?.name,
        isGraphless: isGraphlessEndpoint,
      });
      if (stayOpen) {
        await Promise.all([
          tab === "upstream" ? loadUpstream() : Promise.resolve(),
          refreshCurrentPreview(),
        ]);
      } else {
        setUpstreamList([]);
        onClose();
      }
    } catch (err) {
      setApplyError(err instanceof Error ? err.message : String(err));
    } finally {
      setApplying(false);
    }
  };

  if (!open) return null;

  const gd = preview?.diff.graph_diff;
  const md = preview?.diff.meta_diff;
  const isPublicEndpoint = Boolean(preview?.transpile_preview.public_endpoint || preview?.meta?.public_endpoint);
  const isGraphlessEndpoint = isPublicEndpoint || Boolean(preview?.transpile_preview.graphless);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-border bg-bg-elev shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <GitBranch size={16} className="text-accent-hover" />
            <span className="text-[14px] font-bold">Import V1 / Upstream Workflow</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted transition-colors hover:bg-panel hover:text-text"
          >
            <X size={16} />
          </button>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-12">
          {/* Left: Source picker */}
          <div className="col-span-5 flex min-h-0 flex-col border-r border-border p-4">
            <div className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-panel p-0.5">
              <button
                type="button"
                onClick={() => setTab("upstream")}
                className={clsx(
                  "rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors",
                  tab === "upstream" ? "bg-accent/20 text-text" : "text-muted hover:text-text",
                )}
              >
                Upstream GitHub
              </button>
              <button
                type="button"
                onClick={() => setTab("upload")}
                className={clsx(
                  "rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors",
                  tab === "upload" ? "bg-accent/20 text-text" : "text-muted hover:text-text",
                )}
              >
                Local V1 Files
              </button>
            </div>

            {tab === "upstream" ? (
              <div className="mt-3 flex min-h-0 flex-1 flex-col gap-2.5">
                <div className="flex gap-1.5">
                  <TextInput value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/repo" />
                  <TextInput value={branch} onChange={(e) => setBranch(e.target.value)} placeholder="branch" className="w-24" />
                  <Button variant="ghost" onClick={() => void loadUpstream()} disabled={listLoading}>
                    <RefreshCw size={13} className={listLoading ? "animate-spin" : ""} />
                  </Button>
                </div>
                <div className="relative">
                  <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter upstream workflows…"
                    className="w-full rounded-lg border border-border bg-panel py-1.5 pl-7 pr-2.5 text-[12px] text-text outline-none focus:border-accent/60"
                  />
                </div>
                {listError && <div className="text-[11px] text-rose-400">{listError}</div>}
                <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
                  {filteredList.map((item) => (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => void handleSelectUpstream(item)}
                      className={clsx(
                        "flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-[12px] transition-colors",
                        selectedUpstreamPath === item.path
                          ? "border-accent/60 bg-accent/12 text-text"
                          : "border-border bg-panel/60 text-muted hover:border-border-strong hover:text-text",
                      )}
                    >
                      <span className="min-w-0 flex-1 truncate font-medium">{item.name}</span>
                      <div className="flex shrink-0 items-center gap-1">
                        {item.local_exists ? <Badge>Exists</Badge> : <Badge tone="accent">New</Badge>}
                        {item.v2_derivatives.length > 0 && <Badge>V2</Badge>}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border-strong bg-panel/50 p-6 text-center transition-colors hover:border-accent/60">
                  <Upload size={20} className="text-accent-hover" />
                  <div className="text-[12px] font-medium text-text">Select `.json` and optional `.meta.json`</div>
                  <div className="text-[11px] text-faint">ComfyUI API-format V1 workflow</div>
                  <input
                    type="file"
                    multiple
                    accept=".json"
                    className="hidden"
                    onChange={(e) => void handleLocalFiles(e.target.files)}
                  />
                </label>
                {localFilename && (
                  <div className="flex items-center gap-2 rounded-lg border border-border bg-panel px-3 py-2 text-[12px]">
                    <FileJson size={14} className="text-accent-hover" />
                    <span className="truncate">{localFilename}</span>
                    {localMeta && <Badge>meta</Badge>}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right: Diff & Apply */}
          <div className="col-span-7 flex min-h-0 flex-col p-4">
            {lastImport && (
              <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-emerald-400/35 bg-emerald-400/10 px-3 py-2 text-[12px] text-emerald-200">
                <div className="flex min-w-0 items-center gap-2">
                  <CheckCircle2 size={14} className="shrink-0 text-emerald-300" />
                  <div className="min-w-0 truncate">
                    <span className="font-semibold">{lastImport.workflowName}</span>
                    <span className="text-emerald-100/80">
                      {" — "}
                      {[
                        lastImport.v1Id
                          ? `${lastImport.isGraphless ? "Endpoint" : "V1"}: ${lastImport.v1Id}`
                          : null,
                        lastImport.v2Id
                          ? `V2: ${lastImport.v2Name || lastImport.v2Id} (${lastImport.v2Id})`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "Imported"}
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {lastImport.v2Id && onOpenWorkflow && (
                    <Button
                      variant="ghost"
                      onClick={() => {
                        onOpenWorkflow(lastImport.v2Id!);
                        onClose();
                      }}
                    >
                      Open in Studio
                    </Button>
                  )}
                  <button
                    type="button"
                    onClick={() => setLastImport(null)}
                    className="rounded p-1 text-emerald-200/70 hover:bg-emerald-400/15 hover:text-emerald-100"
                    aria-label="Dismiss import summary"
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>
            )}
            {previewLoading ? (
              <div className="flex flex-1 items-center justify-center text-[13px] text-muted">
                Computing diff & V2 transpilation preview…
              </div>
            ) : previewError ? (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-[12px] text-rose-300">
                {previewError}
              </div>
            ) : !preview ? (
              <div className="flex flex-1 items-center justify-center text-[13px] text-faint">
                Select an upstream workflow or upload local V1 files to inspect differences.
              </div>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-panel px-3.5 py-2.5">
                  <div>
                    <div className="text-[13px] font-bold">{preview.filename_stem}</div>
                    <div className="text-[11px] text-muted">
                      {isPublicEndpoint
                        ? preview.local_exists
                          ? "Comparing against local Public Endpoint"
                          : "New RunPod Public Endpoint (not in local catalog)"
                        : isGraphlessEndpoint
                          ? preview.local_exists
                            ? "Comparing against local Serverless Endpoint"
                            : "New Serverless Endpoint (not in local catalog)"
                          : preview.local_exists
                            ? "Comparing against local V1 workflow"
                            : "New V1 workflow (not in local catalog)"}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isGraphlessEndpoint ? (
                      <span className="inline-flex items-center gap-1 rounded-md border border-sky-400/35 bg-sky-400/10 px-2 py-0.5 text-[11px] text-sky-300">
                        {isPublicEndpoint ? "Public Endpoint" : "Serverless Endpoint"}
                      </span>
                    ) : preview.transpile_preview.ready_for_v2_worker ? (
                      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-400/35 bg-emerald-400/10 px-2 py-0.5 text-[11px] text-emerald-300">
                        <CheckCircle2 size={12} /> V2 Ready
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/35 bg-amber-400/10 px-2 py-0.5 text-[11px] text-amber-300">
                        <AlertTriangle size={12} /> Partial V2
                      </span>
                    )}
                  </div>
                </div>

                {!isGraphlessEndpoint && preview.v2_derivatives.length > 0 && (
                  <div className="rounded-xl border border-amber-400/35 bg-amber-400/10 p-3 text-[12px]">
                    <div className="font-semibold text-amber-200">
                      Existing V2 derivative(s) found for `{preview.workflow_id}`
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <span className="text-[11px] text-amber-100/80">Target when transpiling:</span>
                      <select
                        value={v2TargetId}
                        onChange={(e) => setV2TargetId(e.target.value)}
                        className="rounded-md border border-border bg-panel px-2 py-1 text-[11px] text-text"
                      >
                        <option value="">Create new V2 clone</option>
                        {preview.v2_derivatives.map((d) => (
                          <option key={d.id} value={d.id}>
                            Update {d.name} ({d.id}) — preserve UI customizations
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1 text-[12px]">
                  {!isGraphlessEndpoint && gd && (
                    <div className="rounded-xl border border-border bg-panel/60 p-3">
                      <div className="mb-2 flex items-center justify-between font-semibold">
                        <span>Graph Changes</span>
                        <span className="font-mono text-[11px] text-muted">
                          +{gd.summary.added} / -{gd.summary.removed} / ~{gd.summary.changed}
                        </span>
                      </div>
                      {gd.added_nodes.length === 0 && gd.removed_nodes.length === 0 && gd.changed_nodes.length === 0 ? (
                        <div className="text-[11px] text-faint">No node differences.</div>
                      ) : (
                        <div className="space-y-1.5 text-[11px]">
                          {gd.added_nodes.map((n) => (
                            <div key={`add-${n.node_id}`} className="text-emerald-300">
                              + #{n.node_id} {n.class_type} ({n.title})
                            </div>
                          ))}
                          {gd.removed_nodes.map((n) => (
                            <div key={`rem-${n.node_id}`} className="text-rose-300">
                              - #{n.node_id} {n.class_type} ({n.title})
                            </div>
                          ))}
                          {gd.changed_nodes.map((n) => (
                            <div key={`chg-${n.node_id}`} className="rounded border border-border/70 bg-bg-elev/60 p-2">
                              <div className="font-medium text-amber-200">
                                ~ #{n.node_id} {n.class_type}
                              </div>
                              {n.changed_inputs.map((ci) => (
                                <div key={ci.widget} className="mt-0.5 pl-2 font-mono text-[10px] text-muted">
                                  {ci.widget}
                                  {ci.is_model_like ? " [model]" : ""}: {JSON.stringify(ci.old)} → {JSON.stringify(ci.new)}
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {md && (
                    <div className="rounded-xl border border-border bg-panel/60 p-3">
                      <div className="mb-2 flex items-center justify-between font-semibold">
                        <span>Parameter Changes</span>
                        <span className="font-mono text-[11px] text-muted">
                          +{md.summary.added} / -{md.summary.removed} / ~{md.summary.changed}
                        </span>
                      </div>
                      {md.added_params.length === 0 && md.removed_params.length === 0 && md.changed_params.length === 0 ? (
                        <div className="text-[11px] text-faint">No parameter differences.</div>
                      ) : (
                        <div className="space-y-1 text-[11px]">
                          {md.added_params.map((p) => (
                            <div key={`pa-${String(p.key)}`} className="text-emerald-300">
                              + {String(p.key)}
                            </div>
                          ))}
                          {md.removed_params.map((p) => (
                            <div key={`pr-${String(p.key)}`} className="text-rose-300">
                              - {String(p.key)}
                            </div>
                          ))}
                          {md.changed_params.map((p) => (
                            <div key={`pc-${p.key}`} className="text-amber-200">
                              ~ {p.key} ({Object.keys(p.fields).join(", ")})
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {applyError && <div className="text-[11px] text-rose-400">{applyError}</div>}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                  <label className="flex cursor-pointer select-none items-center gap-2 text-[11px] text-muted hover:text-text">
                    <input
                      type="checkbox"
                      checked={stayOpen}
                      onChange={(e) => setStayOpen(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-border bg-panel accent-accent"
                    />
                    <span>Keep open to import more</span>
                  </label>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                  {isGraphlessEndpoint ? (
                    <Button variant="primary" disabled={applying} onClick={() => void handleApply("save_v1")}>
                      {isPublicEndpoint
                        ? preview.local_exists
                          ? "Replace Public Endpoint"
                          : "Import Public Endpoint"
                        : preview.local_exists
                          ? "Replace Endpoint"
                          : "Import Endpoint"}
                    </Button>
                  ) : (
                    <>
                      <Button variant="ghost" disabled={applying} onClick={() => void handleApply("save_v1")}>
                        Import as V1
                      </Button>
                      <Button variant="ghost" disabled={applying} onClick={() => void handleApply("save_v2_only")}>
                        Transpile to V2 Only
                      </Button>
                      <Button variant="primary" disabled={applying} onClick={() => void handleApply("save_v1_and_v2")}>
                        Import V1 + Transpile V2
                      </Button>
                    </>
                  )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
