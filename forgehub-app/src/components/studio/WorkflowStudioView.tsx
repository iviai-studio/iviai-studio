import clsx from "clsx";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Download,
  Eye,
  FileUp,
  GripVertical,
  Info,
  Play,
  Redo2,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Undo2,
  Wrench,
  X,
} from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type {
  ComfyCloudRemoteWorkflow,
  ForgeHubClient,
  InspectedNode,
  InspectedWidget,
  ParamRole,
  Workflow,
  WorkflowParam,
  WorkflowValidationIssue,
  WorkflowValidationResult,
} from "../../api";
import { useT } from "../../i18n";
import { PARAM_ROLES, SCHEMA_VERSION, effectiveRole, migrateParamsToV2, nodeAddress, nodeAddresses, runpodExecutionMode } from "../../paramRoles";
import type { AppMode } from "../ModeSwitcher";
import RecipeForm from "../RecipeForm";
import { Badge, Button, Label, Select, TextArea, TextInput } from "../ui";
import UpstreamV1ImportModal from "./UpstreamV1ImportModal";

type SourceTab = "custom" | "clone" | "comfy" | "import";

interface Props {
  onModeChange: (mode: AppMode) => void;
  client: ForgeHubClient;
  workflows: Workflow[];
  initialWorkflowId?: string | null;
  onClearInitialWorkflow?: () => void;
  onWorkflowsChanged: (selectId?: string, openInWorkflowsMode?: boolean) => Promise<void> | void;
  onOpenComfyCloudSettings: () => void;
  registerModeGuard?: (fn: ((next: AppMode) => boolean) | null) => void;
}

const PARAM_TYPES = ["text", "int", "float", "bool", "select", "images", "video", "audio"];
const SECTION_CHOICES = [
  { value: "", label: "Auto" },
  { value: "Prompt", label: "Prompt" },
  { value: "Generation", label: "Generation" },
  { value: "Post-processing", label: "Post-processing" },
  { value: "Parameters", label: "Parameters" },
];

function widgetChoicesForType(paramType?: string): Array<{ value: string; label: string }> {
  if (paramType === "select") {
    return [
      { value: "", label: "Auto" },
      { value: "aspect_ratio", label: "Aspect Ratio Tiles" },
      { value: "searchable_select", label: "Searchable Select" },
      { value: "chips", label: "Chips / Pills" },
      { value: "select", label: "Dropdown Select" },
      { value: "toggle", label: "Toggle Switch" },
    ];
  }
  if (paramType === "text") {
    return [
      { value: "", label: "Auto" },
      { value: "wildcard_textarea", label: "Wildcard Textarea" },
      { value: "textarea", label: "Textarea (multiline)" },
      { value: "input", label: "Text Input (single line)" },
    ];
  }
  if (paramType === "bool") {
    return [
      { value: "", label: "Auto" },
      { value: "toggle", label: "Toggle Switch" },
    ];
  }
  return [{ value: "", label: "Auto" }];
}

function paramTargetPair(p: WorkflowParam): { nodeId: string; widget: string } | null {
  const target = String(p.target || "");
  const key = String(p.key || "");
  if (target.startsWith("node:")) {
    const raw = target.slice(5);
    const idx = raw.lastIndexOf(":");
    if (idx > 0) return { nodeId: raw.slice(0, idx), widget: raw.slice(idx + 1) };
  }
  const kIdx = key.lastIndexOf(":");
  if (kIdx > 0) return { nodeId: key.slice(0, kIdx), widget: key.slice(kIdx + 1) };
  return null;
}

export default function WorkflowStudioView({
  onModeChange,
  client,
  workflows,
  initialWorkflowId,
  onClearInitialWorkflow,
  onWorkflowsChanged,
  onOpenComfyCloudSettings,
  registerModeGuard,
}: Props) {
  const t = useT();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [sourceTab, setSourceTab] = useState<SourceTab>("custom");
  const [customFilter, setCustomFilter] = useState<"all" | "runpod" | "comfy_cloud">("all");
  const [upstreamV1ModalOpen, setUpstreamV1ModalOpen] = useState(false);
  const [sourceQuery, setSourceQuery] = useState("");
  const [nodeQuery, setNodeQuery] = useState("");

  // Active editor state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isNewWorkflow, setIsNewWorkflow] = useState(false);
  const [apiGraph, setApiGraph] = useState<Record<string, unknown> | null>(null);
  const [nodes, setNodes] = useState<InspectedNode[]>([]);
  const [draftMeta, setDraftMeta] = useState<Workflow | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [orphanedParams, setOrphanedParams] = useState<WorkflowParam[]>([]);

  // Visual vs JSON mode
  const [editorMode, setEditorMode] = useState<"visual" | "json">("visual");
  const [jsonText, setJsonText] = useState("");
  const [jsonError, setJsonError] = useState("");

  // Live preview state
  const [previewValues, setPreviewValues] = useState<Record<string, unknown>>({});
  const [previewImages, setPreviewImages] = useState<Record<string, string[]>>({});

  // Remote Comfy.org state
  const [remoteWorkflows, setRemoteWorkflows] = useState<ComfyCloudRemoteWorkflow[]>([]);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [remoteError, setRemoteError] = useState("");

  // Import state
  const [importProvider, setImportProvider] = useState<"runpod" | "comfy_cloud">("comfy_cloud");
  const [importDrag, setImportDrag] = useState(false);

  // Action feedback
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // Delete confirmation modal/inline
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleteAlsoRemote, setDeleteAlsoRemote] = useState(false);
  const [confirmRemotePath, setConfirmRemotePath] = useState<string | null>(null);

  // Wildcard prefixes & studio UI state
  const [wildcardPrefixes, setWildcardPrefixes] = useState<string[]>([]);
  const [wildcardsVersion, setWildcardsVersion] = useState(0);
  const [addParamOpen, setAddParamOpen] = useState(false);
  const [newBypassName, setNewBypassName] = useState("");

  // Stable UIDs, controlled Advanced drawers, and drag-and-drop state
  const uidCounterRef = useRef(0);
  const nextUid = () => `p_${++uidCounterRef.current}`;
  const [paramUids, setParamUids] = useState<string[]>([]);
  const [expandedAdvancedUids, setExpandedAdvancedUids] = useState<Set<string>>(() => new Set());
  const [dragParamIdx, setDragParamIdx] = useState<number | null>(null);
  const [dragTarget, setDragTarget] = useState<{ idx: number; position: "before" | "after" } | null>(null);
  const dragAllowedIdxRef = useRef<number | null>(null);
  const pendingMoveAnchorRef = useRef<{ uid: string; prevTop: number } | null>(null);

  // Validation & 3-pane synchronized selection state
  const [validationResult, setValidationResult] = useState<WorkflowValidationResult | null>(null);
  const [pendingSaveOpenAfter, setPendingSaveOpenAfter] = useState<boolean | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState<{
    metaJson: string;
    apiGraphJson: string;
    meta: Workflow;
    apiGraph: Record<string, unknown>;
    nodes: InspectedNode[];
  } | null>(null);
  const [confirmRevertOpen, setConfirmRevertOpen] = useState(false);
  const [unsavedLeaveOpen, setUnsavedLeaveOpen] = useState(false);
  const pendingLeaveActionRef = useRef<(() => void | Promise<void>) | null>(null);
  const draftMetaRef = useRef<Workflow | null>(null);
  draftMetaRef.current = draftMeta;
  const [undoStack, setUndoStack] = useState<Workflow[]>([]);
  const [redoStack, setRedoStack] = useState<Workflow[]>([]);
  const [recoveryDraft, setRecoveryDraft] = useState<{
    workflowId: string;
    savedAt: number;
    meta: Workflow;
    apiGraph: Record<string, unknown>;
    nodes: InspectedNode[];
  } | null>(null);
  const [selection, setSelection] = useState<{
    source: "node" | "param" | "preview" | "validation";
    paramKey: string | null;
    nodeIds: string[];
    widgetAddrs: string[];
    primaryAddr?: string | null;
    seq: number;
  } | null>(null);
  const selectionSeqRef = useRef(0);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const nodesScrollRef = useRef<HTMLDivElement | null>(null);
  const paramsScrollRef = useRef<HTMLDivElement | null>(null);
  const nodeCardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const widgetRowRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const resetParamUidsFor = (params?: WorkflowParam[] | null) => {
    setParamUids((params || []).map(() => nextUid()));
    setExpandedAdvancedUids(new Set());
    setValidationResult(null);
    setPendingSaveOpenAfter(null);
    setSelection(null);
  };

  const scrollElementIntoContainer = (
    container: HTMLElement | null,
    target: HTMLElement | null,
  ) => {
    if (!container || !target) return;
    const cRect = container.getBoundingClientRect();
    const tRect = target.getBoundingClientRect();
    const top =
      container.scrollTop + (tRect.top - cRect.top) - container.clientHeight / 2 + tRect.height / 2;
    container.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  };

  const paramGraphLinks = (
    p: WorkflowParam,
    bypassGroups: Record<string, string[]> = {},
  ): { widgetAddrs: string[]; nodeIds: string[] } => {
    const widgetAddrs: string[] = [];
    const seenAddrs = new Set<string>();
    const nodeIds: string[] = [];
    const seenNodes = new Set<string>();

    const pushAddr = (raw: string) => {
      const s = raw.trim();
      const addr = s.startsWith("node:") ? s.slice(5).trim() : s;
      const idx = addr.lastIndexOf(":");
      if (idx > 0) {
        if (!seenAddrs.has(addr)) {
          seenAddrs.add(addr);
          widgetAddrs.push(addr);
        }
        const nid = addr.slice(0, idx);
        if (nid && !seenNodes.has(nid)) {
          seenNodes.add(nid);
          nodeIds.push(nid);
        }
      }
    };

    for (const addr of nodeAddresses(p)) pushAddr(addr);
    for (const sp of p.splits || []) pushAddr(sp);

    const tgt = String(p.target || "");
    if (tgt.startsWith("bypass_group:")) {
      const gName = tgt.slice("bypass_group:".length);
      for (const nid of bypassGroups[gName] || []) {
        const s = String(nid);
        if (s && !seenNodes.has(s)) {
          seenNodes.add(s);
          nodeIds.push(s);
        }
      }
    } else if (p.key.startsWith("enable_") && bypassGroups[p.key.slice(7)]) {
      for (const nid of bypassGroups[p.key.slice(7)] || []) {
        const s = String(nid);
        if (s && !seenNodes.has(s)) {
          seenNodes.add(s);
          nodeIds.push(s);
        }
      }
    }

    return { widgetAddrs, nodeIds };
  };

  const selectFromParam = (
    p: WorkflowParam,
    source: "node" | "param" | "preview" | "validation",
    primaryAddr?: string | null,
  ) => {
    const { widgetAddrs, nodeIds } = paramGraphLinks(p, draftMeta?.bypass_groups || {});
    setSelection((prev) => {
      if (
        prev &&
        prev.source === source &&
        prev.paramKey === p.key &&
        (prev.primaryAddr ?? null) === (primaryAddr ?? null)
      ) {
        return prev;
      }
      selectionSeqRef.current += 1;
      return {
        source,
        paramKey: p.key,
        nodeIds,
        widgetAddrs,
        primaryAddr: primaryAddr ?? null,
        seq: selectionSeqRef.current,
      };
    });
  };

  const selectFromWidget = (nodeId: string, widget: string) => {
    const addr = `${nodeId}:${widget}`;
    const groups = draftMeta?.bypass_groups || {};
    const match = (draftMeta?.parameters || []).find((p) =>
      paramGraphLinks(p, groups).widgetAddrs.includes(addr),
    );
    if (match) {
      selectFromParam(match, "node", addr);
      return;
    }
    selectionSeqRef.current += 1;
    setSelection({
      source: "node",
      paramKey: null,
      nodeIds: [nodeId],
      widgetAddrs: [addr],
      primaryAddr: addr,
      seq: selectionSeqRef.current,
    });
  };

  const selectFromNode = (nodeId: string) => {
    const groups = draftMeta?.bypass_groups || {};
    const match = (draftMeta?.parameters || []).find((p) =>
      paramGraphLinks(p, groups).nodeIds.includes(nodeId),
    );
    if (match) {
      selectFromParam(match, "node");
      return;
    }
    selectionSeqRef.current += 1;
    setSelection({
      source: "node",
      paramKey: null,
      nodeIds: [nodeId],
      widgetAddrs: [],
      primaryAddr: null,
      seq: selectionSeqRef.current,
    });
  };

  const selectFromPreview = (paramKey: string) => {
    const match = (draftMeta?.parameters || []).find((p) => p.key === paramKey);
    if (match) {
      selectFromParam(match, "preview");
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelection(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!selection) return;
    if (selection.source !== "node") {
      const targetAddr = selection.primaryAddr || selection.widgetAddrs[0] || null;
      const targetNodeId = selection.nodeIds[0] || null;
      if (nodeQuery.trim() && (targetAddr || targetNodeId)) {
        const visibleHasNode = targetNodeId
          ? filteredNodes.some((n) => n.node_id === targetNodeId)
          : false;
        if (!visibleHasNode) {
          setNodeQuery("");
        }
      }
      const timer = window.setTimeout(() => {
        const el =
          (targetAddr ? widgetRowRefs.current[targetAddr] : null) ||
          (targetNodeId ? nodeCardRefs.current[targetNodeId] : null);
        scrollElementIntoContainer(nodesScrollRef.current, el);
      }, 40);
      return () => window.clearTimeout(timer);
    }
  }, [selection]);

  useEffect(() => {
    if (!selection || selection.source === "param" || !selection.paramKey) return;
    const idx = (draftMeta?.parameters || []).findIndex((p) => p.key === selection.paramKey);
    if (idx < 0) return;
    const uid = paramUids[idx];
    if (!uid) return;
    const timer = window.setTimeout(() => {
      scrollElementIntoContainer(paramsScrollRef.current, cardRefs.current[uid] ?? null);
    }, 40);
    return () => window.clearTimeout(timer);
  }, [selection]);

  const toggleAdvancedUid = (uid: string) => {
    setExpandedAdvancedUids((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  useEffect(() => {
    let active = true;
    client
      .listWildcards()
      .then((catalog) => {
        if (!active) return;
        const prefs = new Set<string>();
        for (const token of catalog) {
          const inner = token.replace(/^__|__$/g, "");
          const parts = inner.split("/");
          for (let i = 1; i < parts.length; i++) {
            const p = parts.slice(0, i).join("/") + "/";
            if (p) prefs.add(p);
          }
        }
        setWildcardPrefixes(Array.from(prefs).sort());
        setWildcardsVersion((v) => v + 1);
      })
      .catch(() => {
        /* wildcards optional */
      });
    return () => {
      active = false;
    };
  }, [client]);

  const customWorkflows = useMemo(
    () =>
      workflows.filter((w) => {
        if (!w.is_custom || w.public_endpoint) return false;
        if (customFilter !== "all" && (w.provider || "runpod") !== customFilter) return false;
        if (!sourceQuery.trim()) return true;
        return `${w.name} ${w.category} ${w.id}`.toLowerCase().includes(sourceQuery.trim().toLowerCase());
      }),
    [workflows, customFilter, sourceQuery],
  );

  const officialRunpodWorkflows = useMemo(
    () =>
      workflows.filter((w) => {
        if (w.is_custom || w.provider === "comfy_cloud" || w.public_endpoint) return false;
        if (!sourceQuery.trim()) return true;
        return `${w.name} ${w.category} ${w.id}`.toLowerCase().includes(sourceQuery.trim().toLowerCase());
      }),
    [workflows, sourceQuery],
  );

  const filteredRemoteWorkflows = useMemo(() => {
    const q = sourceQuery.trim().toLowerCase();
    if (!q) return remoteWorkflows;
    return remoteWorkflows.filter((rw) => `${rw.name} ${rw.path}`.toLowerCase().includes(q));
  }, [remoteWorkflows, sourceQuery]);

  const filteredNodes = useMemo(() => {
    const q = nodeQuery.trim().toLowerCase();
    if (!q) return nodes;
    return nodes.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.class_type.toLowerCase().includes(q) ||
        n.node_id.toLowerCase().includes(q) ||
        n.widgets.some(
          (w) =>
            w.widget.toLowerCase().includes(q) ||
            w.label.toLowerCase().includes(q),
        ),
    );
  }, [nodes, nodeQuery]);

  const seedPreviewFromMeta = (meta: Workflow) => {
    const vals: Record<string, unknown> = {};
    for (const p of meta.parameters || []) {
      if (p.default !== undefined) vals[p.key] = p.default;
      else if (p.type === "select" && p.options?.length) vals[p.key] = p.options[0];
    }
    setPreviewValues(vals);
    setPreviewImages({});
  };

  const captureSnapshot = (
    meta: Workflow,
    graph: Record<string, unknown>,
    inspectedNodes: InspectedNode[],
  ) => {
    const metaCopy = JSON.parse(JSON.stringify(meta)) as Workflow;
    const graphCopy = JSON.parse(JSON.stringify(graph)) as Record<string, unknown>;
    const nodesCopy = JSON.parse(JSON.stringify(inspectedNodes)) as InspectedNode[];
    setSavedSnapshot({
      metaJson: JSON.stringify(metaCopy),
      apiGraphJson: JSON.stringify(graphCopy),
      meta: metaCopy,
      apiGraph: graphCopy,
      nodes: nodesCopy,
    });
  };

  const isDirty = useMemo(() => {
    if (!draftMeta || !apiGraph) return false;
    if (!savedSnapshot) return true;
    if (JSON.stringify(apiGraph) !== savedSnapshot.apiGraphJson) return true;
    if (editorMode === "json") {
      try {
        return JSON.stringify(JSON.parse(jsonText)) !== savedSnapshot.metaJson;
      } catch {
        return true;
      }
    }
    return JSON.stringify(draftMeta) !== savedSnapshot.metaJson;
  }, [draftMeta, apiGraph, savedSnapshot, editorMode, jsonText]);

  const canRevert = Boolean(draftMeta && apiGraph && savedSnapshot && isDirty);
  const hasUnsavedChanges = Boolean(draftMeta && apiGraph && (isDirty || isNewWorkflow));
  const hasUnsavedChangesRef = useRef(false);
  hasUnsavedChangesRef.current = hasUnsavedChanges;

  const MAX_UNDO_HISTORY = 30;
  const studioRecoveryKey = (id: string) => `forgehub.studioRecovery.${id}`;

  const pushUndoSnapshot = (snapshot: Workflow) => {
    const copy = JSON.parse(JSON.stringify(snapshot)) as Workflow;
    setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_HISTORY - 1)), copy]);
    setRedoStack([]);
  };

  const clearHistory = () => {
    setUndoStack([]);
    setRedoStack([]);
  };

  const clearRecoveryDraft = (workflowId?: string | null) => {
    if (workflowId) {
      try {
        localStorage.removeItem(studioRecoveryKey(workflowId));
      } catch {
        // ignore storage errors
      }
    }
    setRecoveryDraft(null);
  };

  const handleUndo = () => {
    const cur = draftMetaRef.current;
    if (!cur || undoStack.length === 0) return;
    const prevMeta = undoStack[undoStack.length - 1];
    const curCopy = JSON.parse(JSON.stringify(cur)) as Workflow;
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, curCopy]);
    draftMetaRef.current = prevMeta;
    setDraftMeta(prevMeta);
    setJsonText(JSON.stringify(prevMeta, null, 2));
    if ((prevMeta.parameters || []).length !== (cur.parameters || []).length) {
      resetParamUidsFor(prevMeta.parameters);
    }
  };

  const handleRedo = () => {
    const cur = draftMetaRef.current;
    if (!cur || redoStack.length === 0) return;
    const nextMeta = redoStack[redoStack.length - 1];
    const curCopy = JSON.parse(JSON.stringify(cur)) as Workflow;
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, curCopy]);
    draftMetaRef.current = nextMeta;
    setDraftMeta(nextMeta);
    setJsonText(JSON.stringify(nextMeta, null, 2));
    if ((nextMeta.parameters || []).length !== (cur.parameters || []).length) {
      resetParamUidsFor(nextMeta.parameters);
    }
  };

  const handleRevert = () => {
    if (!savedSnapshot) return;
    const restoredMeta = JSON.parse(savedSnapshot.metaJson) as Workflow;
    const restoredGraph = JSON.parse(savedSnapshot.apiGraphJson) as Record<string, unknown>;
    const restoredNodes = JSON.parse(JSON.stringify(savedSnapshot.nodes)) as InspectedNode[];
    setDraftMeta(restoredMeta);
    setApiGraph(restoredGraph);
    setNodes(restoredNodes);
    resetParamUidsFor(restoredMeta.parameters);
    setJsonText(JSON.stringify(restoredMeta, null, 2));
    setJsonError("");
    setWarnings([]);
    setOrphanedParams([]);
    setValidationResult(null);
    setPendingSaveOpenAfter(null);
    seedPreviewFromMeta(restoredMeta);
    clearHistory();
    clearRecoveryDraft(editingId);
    setConfirmRevertOpen(false);
    setStatusMsg("Reverted unsaved changes.");
  };

  const guardUnsavedChanges = (nextAction: () => void | Promise<void>) => {
    if (!hasUnsavedChangesRef.current) {
      void nextAction();
      return;
    }
    pendingLeaveActionRef.current = nextAction;
    setUnsavedLeaveOpen(true);
  };

  useEffect(() => {
    if (!registerModeGuard) return;
    registerModeGuard((nextMode: AppMode) => {
      if (!hasUnsavedChangesRef.current) return true;
      guardUnsavedChanges(() => onModeChange(nextMode));
      return false;
    });
    return () => registerModeGuard(null);
  }, [registerModeGuard, onModeChange]);

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [hasUnsavedChanges]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "s") {
        if (!draftMeta || !apiGraph || busy) return;
        e.preventDefault();
        void handleSave(false);
        return;
      }
      if (editorMode === "visual" && draftMeta && !busy && (e.ctrlKey || e.metaKey) && !e.altKey) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase();
        const isTextInput =
          tag === "textarea" ||
          target?.isContentEditable ||
          (tag === "input" && (target as HTMLInputElement).type !== "checkbox");
        if (isTextInput) return;
        const k = e.key.toLowerCase();
        if (k === "z" && !e.shiftKey) {
          e.preventDefault();
          handleUndo();
        } else if ((k === "z" && e.shiftKey) || (k === "y" && !e.shiftKey)) {
          e.preventDefault();
          handleRedo();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  useEffect(() => {
    if (!editingId || isNewWorkflow || !draftMeta || !apiGraph) return;
    if (!isDirty) {
      try {
        localStorage.removeItem(studioRecoveryKey(editingId));
      } catch {
        // ignore
      }
      return;
    }
    const timer = window.setTimeout(() => {
      let metaToStore = draftMeta;
      if (editorMode === "json") {
        try {
          metaToStore = JSON.parse(jsonText) as Workflow;
        } catch {
          return;
        }
      }
      try {
        localStorage.setItem(
          studioRecoveryKey(editingId),
          JSON.stringify({
            workflowId: editingId,
            savedAt: Date.now(),
            meta: metaToStore,
            apiGraph,
            nodes,
          }),
        );
      } catch {
        // ignore storage quota errors
      }
    }, 600);
    return () => window.clearTimeout(timer);
  }, [draftMeta, apiGraph, nodes, editingId, isNewWorkflow, isDirty, editorMode, jsonText]);

  const loadExistingInStudio = async (workflowId: string) => {
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    setOrphanedParams([]);
    try {
      const res = await client.inspectExistingWorkflow(workflowId);
      const meta = res.existing_meta || res.draft_meta;
      setEditingId(meta.id);
      setIsNewWorkflow(false);
      setApiGraph(res.api_graph);
      setNodes(res.nodes);
      setDraftMeta(meta);
      resetParamUidsFor(meta.parameters);
      setWarnings(res.warnings || []);
      setJsonText(JSON.stringify(meta, null, 2));
      setJsonError("");
      setEditorMode("visual");
      seedPreviewFromMeta(meta);
      captureSnapshot(meta, res.api_graph, res.nodes);
      clearHistory();
      setRecoveryDraft(null);
      try {
        const raw = localStorage.getItem(studioRecoveryKey(workflowId));
        if (raw) {
          const parsed = JSON.parse(raw) as {
            workflowId?: string;
            savedAt?: number;
            meta?: Workflow;
            apiGraph?: Record<string, unknown>;
            nodes?: InspectedNode[];
          };
          if (
            parsed?.meta &&
            parsed?.apiGraph &&
            (JSON.stringify(parsed.meta) !== JSON.stringify(meta) ||
              JSON.stringify(parsed.apiGraph) !== JSON.stringify(res.api_graph))
          ) {
            setRecoveryDraft({
              workflowId,
              savedAt: parsed.savedAt || Date.now(),
              meta: parsed.meta,
              apiGraph: parsed.apiGraph,
              nodes: parsed.nodes || res.nodes,
            });
          }
        }
      } catch {
        // ignore corrupt recovery entry
      }
    } catch (e) {
      setErrorMsg(String(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (initialWorkflowId) {
      setSourceTab("custom");
      void loadExistingInStudio(initialWorkflowId);
      onClearInitialWorkflow?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialWorkflowId]);

  const fetchRemoteList = async () => {
    setRemoteLoading(true);
    setRemoteError("");
    try {
      const res = await client.listComfyCloudWorkflows();
      setRemoteWorkflows(res.workflows || []);
    } catch (e) {
      setRemoteError(String(e));
    } finally {
      setRemoteLoading(false);
    }
  };

  useEffect(() => {
    if (sourceTab === "comfy" && remoteWorkflows.length === 0 && !remoteLoading) {
      void fetchRemoteList();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceTab]);

  const handleDownloadRemote = async (path: string) => {
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    setOrphanedParams([]);
    try {
      const res = await client.downloadComfyCloudWorkflow(path, true);
      setEditingId(null);
      setIsNewWorkflow(true);
      setApiGraph(res.api_graph);
      setNodes(res.nodes);
      setDraftMeta(res.draft_meta);
      resetParamUidsFor(res.draft_meta.parameters);
      setWarnings(res.warnings || []);
      setJsonText(JSON.stringify(res.draft_meta, null, 2));
      setJsonError("");
      setEditorMode("visual");
      seedPreviewFromMeta(res.draft_meta);
      captureSnapshot(res.draft_meta, res.api_graph, res.nodes);
      clearHistory();
      setRecoveryDraft(null);
      setStatusMsg(`Downloaded ${path}`);
    } catch (e) {
      setErrorMsg(String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleCloneRunpod = async (workflowId: string) => {
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const res = await client.cloneWorkflow(workflowId);
      await onWorkflowsChanged();
      setSourceTab("custom");
      await loadExistingInStudio(res.meta.id);
      const rep = res.migration_report;
      if (rep?.requires_phase_b) {
        setWarnings((prev) => [...prev, rep.reason || "Director workflow requires Phase B (Timeline Builder)."]);
        setStatusMsg(`Cloned ${res.meta.id} (Director — Phase B pending)`);
      } else if (rep?.migrated?.length) {
        if (rep.unmapped?.length) {
          setWarnings((prev) => [...prev, `Unmapped V1 job param(s): ${rep.unmapped!.join(", ")}`]);
        }
        setStatusMsg(`Cloned & transpiled to V2 (${rep.migrated.length} param(s) bound to graph)`);
      } else {
        setStatusMsg(`Cloned to ${res.meta.id}`);
      }
    } catch (e) {
      setErrorMsg(String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleImportJsonFile = async (file: File) => {
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    setOrphanedParams([]);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const stem = file.name.replace(/\.json$/i, "").replace(/[_-]+/g, " ").trim();
      const res = await client.inspectWorkflow({
        workflow: parsed,
        provider: importProvider,
        name: stem || "Custom Workflow",
        use_comfy_object_info: importProvider === "comfy_cloud",
      });
      setEditingId(null);
      setIsNewWorkflow(true);
      setApiGraph(res.api_graph);
      setNodes(res.nodes);
      setDraftMeta(res.draft_meta);
      resetParamUidsFor(res.draft_meta.parameters);
      setWarnings(res.warnings || []);
      setJsonText(JSON.stringify(res.draft_meta, null, 2));
      setJsonError("");
      setEditorMode("visual");
      seedPreviewFromMeta(res.draft_meta);
      captureSnapshot(res.draft_meta, res.api_graph, res.nodes);
      clearHistory();
      setRecoveryDraft(null);
      setStatusMsg(`Loaded ${file.name}`);
    } catch (e) {
      setErrorMsg(String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleSyncFromComfy = async () => {
    if (!draftMeta || !editingId || isNewWorkflow) return;
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const res = await client.syncComfyCloudWorkflow(editingId, false);
      setApiGraph(res.api_graph);
      setNodes(res.nodes);
      setDraftMeta(res.merged_meta);
      resetParamUidsFor(res.merged_meta.parameters);
      setOrphanedParams(res.orphaned_parameters || []);
      setWarnings(res.warnings || []);
      setJsonText(JSON.stringify(res.merged_meta, null, 2));
      seedPreviewFromMeta(res.merged_meta);
      setStatusMsg("Synced remote graph — review changes and click Save.");
    } catch (e) {
      setErrorMsg(String(e));
    } finally {
      setBusy(false);
    }
  };

  const runValidation = async (
    metaOverride?: Workflow,
  ): Promise<WorkflowValidationResult | null> => {
    if (!apiGraph) return null;
    let targetMeta = metaOverride || draftMeta;
    if (!metaOverride && editorMode === "json") {
      try {
        targetMeta = JSON.parse(jsonText) as Workflow;
        setDraftMeta(targetMeta);
        resetParamUidsFor(targetMeta.parameters);
        setJsonError("");
      } catch (e) {
        setJsonError(String(e));
        return null;
      }
    }
    if (!targetMeta) return null;
    try {
      const res = await client.validateWorkflow({
        workflow: apiGraph,
        meta: targetMeta as unknown as Record<string, unknown>,
      });
      setValidationResult(res);
      return res;
    } catch (e) {
      setErrorMsg(String(e));
      return null;
    }
  };

  const applyFixToMeta = (meta: Workflow, issue: WorkflowValidationIssue): Workflow => {
    const fix = issue.fix;
    if (!fix) return meta;
    if (fix.action === "promote_node_target" && typeof fix.param_index === "number") {
      const nextParams = [...(meta.parameters || [])];
      const cur = nextParams[fix.param_index];
      if (cur) {
        nextParams[fix.param_index] = { ...cur, target: String(fix.target) };
      }
      return { ...meta, parameters: nextParams };
    }
    if (fix.action === "clamp_max_to_targets" && typeof fix.param_index === "number") {
      const nextParams = [...(meta.parameters || [])];
      const cur = nextParams[fix.param_index];
      if (cur && typeof fix.max === "number") {
        nextParams[fix.param_index] = { ...cur, max: fix.max };
      }
      return { ...meta, parameters: nextParams };
    }
    if (fix.action === "bind_all_image_loaders" && typeof fix.param_index === "number" && Array.isArray(fix.targets)) {
      const nextParams = [...(meta.parameters || [])];
      const cur = nextParams[fix.param_index];
      const targets = fix.targets.map((x) => String(x)).filter(Boolean);
      if (cur && targets.length > 0) {
        nextParams[fix.param_index] = {
          ...cur,
          target: targets[0],
          targets,
          max: targets.length,
        };
      }
      return { ...meta, parameters: nextParams };
    }
    if (fix.action === "migrate_to_v2") {
      return {
        ...meta,
        schema_version: SCHEMA_VERSION,
        parameters: migrateParamsToV2(meta.parameters || [], Object.keys(meta.bypass_groups || {})),
      };
    }
    if (fix.action === "enable_partner_key") {
      return { ...meta, send_comfy_org_key: true };
    }
    if (fix.action === "prune_bypass_nodes" && typeof fix.group === "string") {
      const bg = { ...(meta.bypass_groups || {}) };
      bg[fix.group] = Array.isArray(fix.valid_nodes) ? fix.valid_nodes.map(String) : [];
      return { ...meta, bypass_groups: bg };
    }
    return meta;
  };

  const applyValidationFix = async (issue: WorkflowValidationIssue) => {
    if (!draftMeta) return;
    const nextMeta = applyFixToMeta(draftMeta, issue);
    setDraftMeta(nextMeta);
    setJsonText(JSON.stringify(nextMeta, null, 2));
    const res = await runValidation(nextMeta);
    if (res && !res.has_errors && !res.has_warnings) {
      setPendingSaveOpenAfter(null);
    }
  };

  const applyAllValidationFixes = async () => {
    if (!draftMeta || !validationResult) return;
    let nextMeta = draftMeta;
    for (const issue of validationResult.issues) {
      if (issue.fixable && issue.fix) {
        nextMeta = applyFixToMeta(nextMeta, issue);
      }
    }
    setDraftMeta(nextMeta);
    setJsonText(JSON.stringify(nextMeta, null, 2));
    const res = await runValidation(nextMeta);
    if (res && !res.has_errors && !res.has_warnings) {
      setPendingSaveOpenAfter(null);
    }
  };

  const focusParamIssue = (paramIndex: number, openAdvanced = true) => {
    if (editorMode === "json") {
      switchEditorMode("visual");
    }
    if (openAdvanced && paramUids[paramIndex]) {
      setExpandedAdvancedUids((prev) => {
        const next = new Set(prev);
        next.add(paramUids[paramIndex]);
        return next;
      });
    }
    const targetParam = (draftMeta?.parameters || [])[paramIndex];
    if (targetParam) {
      selectFromParam(targetParam, "validation");
    }
  };

  const handleSave = async (openAfter = false, skipValidation = false): Promise<boolean> => {
    if (!draftMeta || !apiGraph) return false;
    let metaToSave = draftMeta;
    if (editorMode === "json") {
      try {
        metaToSave = JSON.parse(jsonText) as Workflow;
        setDraftMeta(metaToSave);
        setJsonError("");
      } catch (e) {
        setJsonError(String(e));
        return false;
      }
    }

    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      if (!skipValidation) {
        const res = await runValidation(metaToSave);
        if (res && (res.has_errors || res.has_warnings)) {
          setPendingSaveOpenAfter(openAfter);
          setBusy(false);
          return false;
        }
      }
      setPendingSaveOpenAfter(null);
      let saved: Workflow;
      if (isNewWorkflow || !editingId) {
        saved = await client.createCustomWorkflow({
          workflow: apiGraph,
          meta: metaToSave as unknown as Record<string, unknown>,
          overwrite: false,
        });
      } else {
        saved = await client.updateCustomWorkflow(editingId, {
          meta: metaToSave as unknown as Record<string, unknown>,
          workflow: apiGraph,
        });
      }
      setEditingId(saved.id);
      setIsNewWorkflow(false);
      setDraftMeta(saved);
      setJsonText(JSON.stringify(saved, null, 2));
      captureSnapshot(saved, apiGraph, nodes);
      clearHistory();
      clearRecoveryDraft(saved.id);
      setStatusMsg(`Saved '${saved.name}'`);
      await onWorkflowsChanged(saved.id, openAfter);
      if (sourceTab === "comfy") {
        void fetchRemoteList();
      }
      return true;
    } catch (e) {
      setErrorMsg(String(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCustom = async (workflowId: string, deleteRemote: boolean) => {
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      await client.deleteCustomWorkflow(workflowId, deleteRemote);
      if (editingId === workflowId) {
        setEditingId(null);
        setDraftMeta(null);
        setApiGraph(null);
        setNodes([]);
        setSavedSnapshot(null);
        setValidationResult(null);
        setPendingSaveOpenAfter(null);
        clearHistory();
      }
      clearRecoveryDraft(workflowId);
      setConfirmDeleteId(null);
      setDeleteAlsoRemote(false);
      await onWorkflowsChanged();
      if (deleteRemote || sourceTab === "comfy") {
        void fetchRemoteList();
      }
      setStatusMsg(`Deleted '${workflowId}'`);
    } catch (e) {
      setErrorMsg(String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRemoteOnly = async (path: string) => {
    setBusy(true);
    setErrorMsg("");
    try {
      await client.deleteComfyCloudRemoteWorkflow(path);
      setConfirmRemotePath(null);
      await fetchRemoteList();
      setStatusMsg(`Deleted remote '${path}'`);
    } catch (e) {
      setErrorMsg(String(e));
    } finally {
      setBusy(false);
    }
  };

  const updateMeta = (updater: (prev: Workflow) => Workflow) => {
    const prev = draftMetaRef.current;
    if (!prev) return;
    const next = updater(prev);
    if (JSON.stringify(next) !== JSON.stringify(prev)) {
      pushUndoSnapshot(prev);
    }
    draftMetaRef.current = next;
    setDraftMeta(next);
    setJsonText(JSON.stringify(next, null, 2));
  };

  const isWidgetSelected = (w: InspectedWidget) => {
    if (!draftMeta) return false;
    const addr = `${w.node_id}:${w.widget}`;
    return (draftMeta.parameters || []).some((p) => nodeAddresses(p).includes(addr));
  };

  const toggleWidget = (w: InspectedWidget) => {
    const addr = `${w.node_id}:${w.widget}`;
    const nodeTarget = `node:${addr}`;
    const curList = draftMeta?.parameters || [];
    const curExistingIdx = curList.findIndex((p) => nodeAddresses(p).includes(addr));
    const curParam = curExistingIdx >= 0 ? curList[curExistingIdx] : null;
    const willRemoveWholeParam =
      curExistingIdx >= 0 &&
      (!curParam?.targets?.length ||
        curParam.targets.filter((t) => t !== nodeTarget && t !== addr).length === 0);

    if (willRemoveWholeParam) {
      const removedUid = paramUids[curExistingIdx];
      setParamUids((u) => u.filter((_, i) => i !== curExistingIdx));
      if (removedUid) {
        setExpandedAdvancedUids((prev) => {
          const next = new Set(prev);
          next.delete(removedUid);
          return next;
        });
      }
    } else if (curExistingIdx < 0) {
      setParamUids((u) => [...u, nextUid()]);
    }

    updateMeta((prev) => {
      const list = [...(prev.parameters || [])];
      const existingIdx = list.findIndex((p) => nodeAddresses(p).includes(addr));
      if (existingIdx >= 0) {
        const cur = list[existingIdx];
        if (cur?.targets && cur.targets.length > 1) {
          const nextTargets = cur.targets.filter((t) => t !== nodeTarget && t !== addr);
          const nextMax =
            cur.type === "images" && cur.max === cur.targets.length
              ? Math.max(1, nextTargets.length)
              : cur.max;
          list[existingIdx] = {
            ...cur,
            targets: nextTargets,
            target: nextTargets[0] || cur.target,
            max: nextMax,
          };
        } else {
          list.splice(existingIdx, 1);
        }
      } else {
        const nextParam: WorkflowParam = {
          key: w.key,
          label: w.label,
          type: w.type,
          target: w.target,
          default: w.default,
        };
        if (w.display_widget) nextParam.widget = w.display_widget;
        if (w.section) nextParam.section = w.section;
        if (w.options?.length) nextParam.options = w.options;
        if (w.type === "images" || w.type === "video" || w.type === "audio") {
          const usedKeys = new Set(list.map((p) => p.key));
          const baseKey = w.type;
          let uniqueKey = baseKey;
          let suffix = 2;
          while (usedKeys.has(uniqueKey)) {
            uniqueKey = `${baseKey}_${suffix}`;
            suffix += 1;
          }
          nextParam.key = uniqueKey;
          nextParam.target = prev.provider === "runpod" ? "job" : `node:${w.node_id}:${w.widget}`;
          if (w.type === "images") {
            nextParam.max = w.max ?? 1;
          }
        }
        nextParam.role = effectiveRole(nextParam, Object.keys(prev.bypass_groups || {}));
        list.push(nextParam);
        selectFromParam(nextParam, "node", addr);
      }
      return { ...prev, parameters: list };
    });
  };

  const updateParamAt = (idx: number, patch: Partial<WorkflowParam>) => {
    updateMeta((prev) => {
      const next = [...(prev.parameters || [])];
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, parameters: next };
    });
  };

  const changeRole = (idx: number, role: ParamRole) => {
    updateMeta((prev) => {
      const next = [...(prev.parameters || [])];
      const cur = next[idx];
      if (!cur) return prev;
      const patch: Partial<WorkflowParam> = { role };
      // `prompt` is the graph-less address of a prompt modifier; leaving the role releases it.
      if (role === "prompt_modifier" && (!cur.target || cur.target === "job")) patch.target = "prompt";
      if (role !== "prompt_modifier" && cur.target === "prompt") {
        patch.target = "job";
        patch.prepend = undefined;
      }
      next[idx] = { ...cur, ...patch };
      return { ...prev, parameters: next };
    });
  };

  const reorderParam = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx) return;
    updateMeta((prev) => {
      const next = [...(prev.parameters || [])];
      if (fromIdx < 0 || fromIdx >= next.length || toIdx < 0 || toIdx >= next.length) {
        return prev;
      }
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return { ...prev, parameters: next };
    });
    setParamUids((prev) => {
      if (fromIdx < 0 || fromIdx >= prev.length || toIdx < 0 || toIdx >= prev.length) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const moveParam = (idx: number, delta: -1 | 1) => {
    const uid = paramUids[idx];
    const el = uid ? cardRefs.current[uid] : null;
    const container = paramsScrollRef.current;
    if (uid && el && container) {
      pendingMoveAnchorRef.current = {
        uid,
        prevTop: el.getBoundingClientRect().top - container.getBoundingClientRect().top,
      };
    }
    const p = (draftMeta?.parameters || [])[idx];
    if (p) selectFromParam(p, "param");
    reorderParam(idx, idx + delta);
  };

  useLayoutEffect(() => {
    const anchor = pendingMoveAnchorRef.current;
    pendingMoveAnchorRef.current = null;
    if (!anchor) return;
    const container = paramsScrollRef.current;
    const el = cardRefs.current[anchor.uid];
    if (!container || !el) return;
    const newTop = el.getBoundingClientRect().top - container.getBoundingClientRect().top;
    container.scrollTop += newTop - anchor.prevTop;
    // Safety visibility check in case scrollTop hit bounds
    const rect = el.getBoundingClientRect();
    const cRect = container.getBoundingClientRect();
    if (rect.bottom > cRect.bottom) {
      container.scrollTop += rect.bottom - cRect.bottom + 12;
    } else if (rect.top < cRect.top) {
      container.scrollTop -= cRect.top - rect.top + 12;
    }
  }, [draftMeta?.parameters]);

  const removeParamAt = (idx: number) => {
    const removedUid = paramUids[idx];
    setParamUids((u) => u.filter((_, i) => i !== idx));
    if (removedUid) {
      setExpandedAdvancedUids((prev) => {
        const next = new Set(prev);
        next.delete(removedUid);
        return next;
      });
    }
    updateMeta((prev) => {
      const next = [...(prev.parameters || [])];
      next.splice(idx, 1);
      return { ...prev, parameters: next };
    });
  };

  const setAsPrimaryPrompt = (idx: number) => {
    const curParams = draftMeta?.parameters || [];
    const dropIndices = new Set<number>();
    curParams.forEach((item, i) => {
      if (i !== idx && (item.key === "prompt" || item.role === "primary_prompt") && !paramTargetPair(item)) {
        dropIndices.add(i);
      }
    });
    if (dropIndices.size > 0) {
      setParamUids((u) => u.filter((_, i) => !dropIndices.has(i)));
    }
    updateMeta((prev) => {
      const next: WorkflowParam[] = [];
      let newIdx = idx;
      (prev.parameters || []).forEach((item, i) => {
        if (dropIndices.has(i)) {
          if (i < idx) newIdx -= 1;
          return;
        }
        if (i !== idx && (item.key === "prompt" || item.role === "primary_prompt")) {
          const pair = paramTargetPair(item);
          next.push({
            ...item,
            key: pair ? `${pair.nodeId}:${pair.widget}` : "prompt_prev",
            target: pair ? `node:${pair.nodeId}:${pair.widget}` : item.target,
            role: "none" as ParamRole,
          });
          return;
        }
        next.push(item);
      });
      const cur = next[newIdx];
      if (!cur) return { ...prev, parameters: next };
      const pair = paramTargetPair(cur);
      next[newIdx] = {
        ...cur,
        key: "prompt",
        role: "primary_prompt" as ParamRole,
        label: cur.label || "Prompt",
        target: pair ? `node:${pair.nodeId}:${pair.widget}` : cur.target,
        widget: "wildcard_textarea",
        section: "Prompt",
      };
      return { ...prev, parameters: next };
    });
  };

  const toggleOutputType = (kind: string) => {
    updateMeta((prev) => {
      const cur = new Set(prev.outputs || []);
      if (cur.has(kind)) {
        if (cur.size > 1) cur.delete(kind);
      } else {
        cur.add(kind);
      }
      return { ...prev, outputs: Array.from(cur) };
    });
  };

  const toggleCandidates = useMemo(() => {
    if (!draftMeta) return [];
    return (draftMeta.parameters || []).filter(
      (item) =>
        item.type === "bool" ||
        item.widget === "toggle" ||
        (item.type === "select" &&
          (item.options || []).length === 2 &&
          (item.options || []).every((o) => ["on", "off", "enable", "disable", "true", "false"].includes(o.toLowerCase()))),
    );
  }, [draftMeta]);

  const addPresetParam = (preset: "prompt_mod" | "res_split" | "custom") => {
    updateMeta((prev) => {
      const existingKeys = new Set((prev.parameters || []).map((p) => p.key));
      const uniqueKey = (base: string) => {
        let k = base;
        let n = 2;
        while (existingKeys.has(k)) {
          k = `${base}_${n++}`;
        }
        return k;
      };
      let nextParam: WorkflowParam;
      if (preset === "prompt_mod") {
        nextParam = {
          key: uniqueKey("style_mod"),
          label: "Style",
          type: "select",
          target: "prompt",
          role: "prompt_modifier",
          prepend: true,
          section: "Prompt",
          default: "None",
          options: ["None", "[CINEMATIC] - cinematic lighting, shallow depth of field"],
        };
      } else if (preset === "res_split") {
        const whNode = nodes.find(
          (n) =>
            n.widgets.some((w) => w.widget === "width") &&
            n.widgets.some((w) => w.widget === "height"),
        );
        const splits = whNode ? [`${whNode.node_id}:width`, `${whNode.node_id}:height`] : [];
        nextParam = {
          key: uniqueKey("image_size"),
          label: "Resolution",
          type: "select",
          target: "job",
          role: "resolution_split",
          widget: "aspect_ratio",
          section: "Generation",
          splits,
          default: "1024x1024 (1:1)",
          options: [
            "1024x1024 (1:1)",
            "1344x768 (16:9)",
            "768x1344 (9:16)",
            "1152x896 (4:3)",
            "896x1152 (3:4)",
          ],
        };
      } else {
        nextParam = {
          key: uniqueKey("custom_param"),
          label: "Custom Parameter",
          type: "text",
          target: "job",
          role: "none",
          default: "",
        };
      }
      return { ...prev, parameters: [...(prev.parameters || []), nextParam] };
    });
    setParamUids((u) => [...u, nextUid()]);
    setAddParamOpen(false);
  };

  const addBypassGroup = () => {
    const clean = newBypassName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, "_")
      .replace(/^_+|_+$/g, "");
    if (!clean) return;
    updateMeta((prev) => ({
      ...prev,
      bypass_groups: { ...(prev.bypass_groups || {}), [clean]: prev.bypass_groups?.[clean] || [] },
    }));
    setNewBypassName("");
  };

  const toggleBypassNode = (group: string, nodeId: string) => {
    updateMeta((prev) => {
      const bg = { ...(prev.bypass_groups || {}) };
      const cur = new Set(bg[group] || []);
      if (cur.has(nodeId)) cur.delete(nodeId);
      else cur.add(nodeId);
      bg[group] = Array.from(cur);
      return { ...prev, bypass_groups: bg };
    });
  };

  const removeBypassGroup = (group: string) => {
    updateMeta((prev) => {
      const bg = { ...(prev.bypass_groups || {}) };
      delete bg[group];
      return { ...prev, bypass_groups: bg };
    });
  };

  const ensureBypassToggle = (group: string) => {
    const toggleKey = `enable_${group}`;
    if (!(draftMeta?.parameters || []).some((p) => p.key === toggleKey)) {
      setParamUids((u) => [...u, nextUid()]);
    }
    updateMeta((prev) => {
      if ((prev.parameters || []).some((p) => p.key === toggleKey)) return prev;
      const nice = group.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
      return {
        ...prev,
        parameters: [
          ...(prev.parameters || []),
          {
            key: toggleKey,
            label: `Enable ${nice}`,
            type: "select",
            target: "job",
            role: "bypass_toggle",
            widget: "toggle",
            section: "Generation",
            default: "on",
            options: ["on", "off"],
          },
        ],
      };
    });
  };

  const imageLoaderWidgets = useMemo(
    () =>
      nodes.flatMap((n) =>
        n.widgets
          .filter((w) => w.type === "images")
          .map((w) => ({
            value: `node:${n.node_id}:${w.widget}`,
            nodeId: n.node_id,
            title: n.title || n.class_type,
            widget: w.widget,
            connected: w.connected !== false,
            consumerHint: w.consumer_hint || "",
          }))
      ),
    [nodes]
  );

  const autoBindImageTargets = (idx: number) => {
    const connected = imageLoaderWidgets.filter((w) => w.connected);
    const chosen = (connected.length > 0 ? connected : imageLoaderWidgets).map((w) => w.value);
    if (chosen.length === 0) return;
    updateParamAt(idx, {
      target: chosen[0],
      targets: chosen,
      max: chosen.length,
    });
  };

  const imageParamCount = useMemo(
    () => (draftMeta?.parameters || []).filter((p) => p.type === "images").length,
    [draftMeta]
  );

  const consolidateImageParams = () => {
    if (!draftMeta) return;
    const params = draftMeta.parameters || [];
    const imageIndices = params
      .map((p, i) => (p.type === "images" ? i : -1))
      .filter((i) => i >= 0);
    if (imageIndices.length < 2) return;

    const firstIdx = imageIndices[0];
    const combinedTargets: string[] = [];
    const seen = new Set<string>();
    for (const i of imageIndices) {
      for (const addr of nodeAddresses(params[i])) {
        const tVal = `node:${addr}`;
        if (!seen.has(tVal)) {
          seen.add(tVal);
          combinedTargets.push(tVal);
        }
      }
    }
    const first = params[firstIdx];
    const mergedParam: WorkflowParam = {
      ...first,
      target: combinedTargets[0] || first.target,
      targets: combinedTargets.length > 0 ? combinedTargets : undefined,
      max: Math.max(1, combinedTargets.length || first.max || imageIndices.length),
      label:
        combinedTargets.length > 1
          ? `Images (max. ${combinedTargets.length})`
          : first.label,
    };
    const nextParams = params
      .map((p, i) => (i === firstIdx ? mergedParam : p))
      .filter((_, i) => i === firstIdx || !imageIndices.includes(i));
    resetParamUidsFor(nextParams);
    updateMeta((prev) => ({ ...prev, parameters: nextParams }));
  };

  const switchEditorMode = (target: "visual" | "json") => {
    if (target === editorMode) return;
    if (target === "json" && draftMeta) {
      setJsonText(JSON.stringify(draftMeta, null, 2));
      setJsonError("");
      setEditorMode("json");
    } else if (target === "visual") {
      try {
        const parsed = JSON.parse(jsonText) as Workflow;
        setDraftMeta(parsed);
        resetParamUidsFor(parsed.parameters);
        setJsonError("");
        setEditorMode("visual");
      } catch (e) {
        setJsonError(String(e));
      }
    }
  };

  const bypassGroupNames = useMemo(
    () => Object.keys(draftMeta?.bypass_groups || {}),
    [draftMeta?.bypass_groups],
  );

  const roleLabels: Record<ParamRole, string> = {
    none: t.studioRoleNone,
    primary_prompt: t.studioRolePrimaryPrompt,
    prompt_modifier: t.studioRolePromptModifier,
    random_seed: t.studioRoleRandomSeed,
    enhancer_toggle: t.studioRoleEnhancerToggle,
    bypass_toggle: t.studioRoleBypassToggle,
    media_image: t.studioRoleMediaImage,
    media_video: t.studioRoleMediaVideo,
    media_audio: t.studioRoleMediaAudio,
    resolution_split: t.studioRoleResolutionSplit,
  };

  // Every node/widget a node-bound param may be re-bound to (target is never typed by hand).
  const bindingChoices = useMemo(
    () =>
      nodes.flatMap((n) =>
        n.widgets.map((w) => ({
          value: `node:${n.node_id}:${w.widget}`,
          label: `${n.title || n.class_type} (#${n.node_id}) · ${w.widget}`,
        })),
      ),
    [nodes],
  );

  const execMode = useMemo(() => runpodExecutionMode(draftMeta, nodes), [draftMeta, nodes]);

  const deleteTargetWf = confirmDeleteId
    ? workflows.find((w) => w.id === confirmDeleteId)
    : undefined;

  return (
    <div className="flex h-full min-h-0 flex-1 overflow-hidden">
      {/* Left Studio Sidebar */}
      <aside className="flex w-[310px] shrink-0 flex-col border-r border-border bg-bg-elev/70">
        <div className="flex h-[52px] shrink-0 items-center border-b border-border px-4">
          <h1 className="text-[13px] font-bold uppercase tracking-[0.08em] text-text">
            {t.modeStudio}
          </h1>
        </div>
        <div className="border-b border-border px-4 py-3">
          <div className="grid grid-cols-4 gap-1 rounded-xl border border-border bg-panel p-1 text-[10.5px] font-semibold">
            {(
              [
                { id: "custom", label: t.studioTabCustom },
                { id: "clone", label: t.studioTabClone },
                { id: "comfy", label: t.studioTabComfy },
                { id: "import", label: t.studioTabImport },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSourceTab(tab.id)}
                className={clsx(
                  "truncate rounded-lg px-1.5 py-1.5 transition-colors",
                  sourceTab === tab.id
                    ? "bg-accent/18 text-text ring-1 ring-accent/40"
                    : "text-muted hover:text-text",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setUpstreamV1ModalOpen(true)}
            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-panel px-2.5 py-1.5 text-[11px] font-semibold text-muted transition-colors hover:border-accent/50 hover:text-text"
          >
            Import V1 / Upstream
          </button>
          {sourceTab !== "import" && (
            <div className="relative mt-2.5">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
              <input
                value={sourceQuery}
                onChange={(e) => setSourceQuery(e.target.value)}
                placeholder={t.searchWorkflows}
                className="w-full rounded-lg border border-border bg-panel py-1.5 pl-8 pr-3 text-[12px] text-text outline-none placeholder:text-faint focus:border-accent/70"
              />
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-2.5">
          {sourceTab === "custom" && (
            <div className="space-y-2">
              <div className="flex gap-1 px-1">
                {(["all", "runpod", "comfy_cloud"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setCustomFilter(f)}
                    className={clsx(
                      "rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors",
                      customFilter === f
                        ? "border-accent/50 bg-accent/15 text-accent-hover"
                        : "border-border bg-panel text-muted hover:text-text",
                    )}
                  >
                    {f === "all" ? "All" : f === "runpod" ? "RunPod" : "Comfy.org"}
                  </button>
                ))}
              </div>
              {customWorkflows.map((w) => (
                <div
                  key={w.id}
                  className={clsx(
                    "group flex items-center gap-1.5 rounded-lg border px-2.5 py-2 transition-all",
                    editingId === w.id
                      ? "border-accent/50 bg-accent/12 text-text"
                      : "border-border/60 bg-panel/60 text-muted hover:border-border-strong hover:text-text",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (w.id !== editingId) guardUnsavedChanges(() => loadExistingInStudio(w.id));
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[12.5px] font-medium text-text">{w.name}</span>
                      <span className="shrink-0 rounded border border-border px-1 text-[9px] uppercase text-faint">
                        {w.provider === "comfy_cloud" ? "Comfy" : "RunPod"}
                      </span>
                    </div>
                    <div className="truncate text-[10.5px] text-faint">{w.category || w.id}</div>
                  </button>
                  <button
                    type="button"
                    title={t.studioDelete}
                    onClick={() => {
                      setConfirmDeleteId(w.id);
                      setDeleteAlsoRemote(false);
                    }}
                    className="rounded p-1 text-faint opacity-0 transition-opacity hover:bg-danger/15 hover:text-danger group-hover:opacity-100"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
              {customWorkflows.length === 0 && (
                <div className="px-2 py-8 text-center text-[11.5px] text-faint">
                  No custom workflows yet. Clone a RunPod recipe, download from Comfy.org, or import a JSON file.
                </div>
              )}
            </div>
          )}

          {sourceTab === "clone" && (
            <div className="space-y-1.5">
              {officialRunpodWorkflows.map((w) => (
                <div
                  key={w.id}
                  className="flex items-center gap-2 rounded-lg border border-border/60 bg-panel/60 px-2.5 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12.5px] font-medium text-text">{w.name}</div>
                    <div className="truncate text-[10.5px] text-faint">{w.category}</div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => guardUnsavedChanges(() => handleCloneRunpod(w.id))}
                    className="flex shrink-0 items-center gap-1 rounded-md border border-accent/40 bg-accent/10 px-2 py-1 text-[10.5px] font-semibold text-accent-hover hover:bg-accent/20 disabled:opacity-50"
                  >
                    <Copy size={11} /> Clone
                  </button>
                </div>
              ))}
            </div>
          )}

          {sourceTab === "comfy" && (
            <div className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-faint">
                  cloud.comfy.org
                </span>
                <button
                  type="button"
                  onClick={() => void fetchRemoteList()}
                  disabled={remoteLoading}
                  className="flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline disabled:opacity-50"
                >
                  <RefreshCw size={10} className={remoteLoading ? "animate-spin" : ""} /> Refresh
                </button>
              </div>
              {remoteError && (
                <div className="space-y-2 rounded-lg border border-danger/30 bg-danger/10 p-2.5 text-[11px] text-danger">
                  <div>{remoteError}</div>
                  <button
                    type="button"
                    onClick={onOpenComfyCloudSettings}
                    className="font-semibold underline"
                  >
                    Open Comfy Cloud Settings
                  </button>
                </div>
              )}
              {filteredRemoteWorkflows.map((rw) => (
                <div
                  key={rw.path}
                  className="space-y-1.5 rounded-lg border border-border/60 bg-panel/60 p-2.5"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-text" title={rw.path}>
                      {rw.name}
                    </span>
                    {rw.imported && <Badge tone="success">{t.studioImportedBadge}</Badge>}
                  </div>
                  <div className="truncate font-mono text-[10px] text-faint">{rw.path}</div>
                  <div className="flex items-center gap-1.5 pt-0.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => guardUnsavedChanges(() => handleDownloadRemote(rw.path))}
                      className="flex flex-1 items-center justify-center gap-1 rounded-md border border-accent/40 bg-accent/10 px-2 py-1 text-[10.5px] font-semibold text-accent-hover hover:bg-accent/20 disabled:opacity-50"
                    >
                      <Download size={11} /> {t.studioDownloadAndEdit}
                    </button>
                    {rw.imported && rw.local_workflow_id && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (rw.local_workflow_id && rw.local_workflow_id !== editingId) {
                            guardUnsavedChanges(() => loadExistingInStudio(rw.local_workflow_id!));
                          }
                        }}
                        className="rounded-md border border-border bg-bg-elev px-2 py-1 text-[10.5px] text-muted hover:text-text"
                      >
                        Edit
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      title="Delete from Comfy.org"
                      onClick={() => setConfirmRemotePath(rw.path)}
                      className="rounded-md border border-danger/30 bg-danger/10 p-1 text-danger hover:bg-danger/20"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {sourceTab === "import" && (
            <div className="space-y-3 p-1">
              <div>
                <Label>Target Provider</Label>
                <Select
                  value={importProvider}
                  onChange={(e) => setImportProvider(e.target.value as "runpod" | "comfy_cloud")}
                >
                  <option value="comfy_cloud">Comfy Cloud (cloud.comfy.org)</option>
                  <option value="runpod">RunPod (custom_workflows/runpod)</option>
                </Select>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) guardUnsavedChanges(() => handleImportJsonFile(f));
                  e.target.value = "";
                }}
              />
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setImportDrag(true);
                }}
                onDragLeave={() => setImportDrag(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setImportDrag(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) guardUnsavedChanges(() => handleImportJsonFile(f));
                }}
                onClick={() => fileInputRef.current?.click()}
                className={clsx(
                  "flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed p-6 text-center transition-colors",
                  importDrag
                    ? "border-accent bg-accent/10 text-accent"
                    : "border-border-strong bg-panel/60 text-muted hover:border-accent/60 hover:text-text",
                )}
              >
                <FileUp size={24} />
                <span className="text-[11.5px] leading-snug">{t.studioDropJsonHint}</span>
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Main Studio Workspace */}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-bg">
        {/* Studio Header */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-panel/60 px-5 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Wrench size={16} className="shrink-0 text-accent" />
            <h1 className="truncate text-[15px] font-bold tracking-tight">
              {draftMeta ? draftMeta.name : t.modeStudio}
            </h1>
            {draftMeta && (
              <Badge tone={draftMeta.provider === "comfy_cloud" ? "accent" : "success"}>
                {draftMeta.provider === "comfy_cloud" ? "Comfy Cloud" : "RunPod Custom"}
              </Badge>
            )}
            {execMode === "v2_pure" && (
              <Badge tone="success">V2 Pure (media_only)</Badge>
            )}
            {execMode === "v2_director" && (
              <Badge tone="success">V2 Pure (Director)</Badge>
            )}
            {execMode === "director_phase_b" && (
              <Badge tone="warning">Director (Phase B)</Badge>
            )}
            {execMode === "legacy_v1" && (
              <Badge tone="warning">Legacy V1 (_patch)</Badge>
            )}
            {draftMeta && hasUnsavedChanges && (
              <span className="rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                ● {t.studioUnsavedBadge}
              </span>
            )}
          </div>

          {draftMeta && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-lg border border-border bg-bg-elev p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => switchEditorMode("visual")}
                  className={clsx(
                    "flex items-center gap-1 rounded-md px-2.5 py-1",
                    editorMode === "visual" ? "bg-accent/20 text-text" : "text-muted hover:text-text",
                  )}
                >
                  <Eye size={12} /> {t.studioVisualMode}
                </button>
                <button
                  type="button"
                  onClick={() => switchEditorMode("json")}
                  className={clsx(
                    "flex items-center gap-1 rounded-md px-2.5 py-1",
                    editorMode === "json" ? "bg-accent/20 text-text" : "text-muted hover:text-text",
                  )}
                >
                  <Code2 size={12} /> {t.studioJsonMode}
                </button>
              </div>

              {!isNewWorkflow && draftMeta.remote_source_path && (
                <Button variant="ghost" disabled={busy} onClick={() => guardUnsavedChanges(() => handleSyncFromComfy())}>
                  <RefreshCw size={12} className="mr-1.5 inline" />
                  {t.studioSync}
                </Button>
              )}

              <Button
                variant="ghost"
                disabled={busy || undoStack.length === 0}
                onClick={handleUndo}
                title={`${t.studioUndo} (Ctrl+Z)`}
              >
                <Undo2 size={12} />
              </Button>
              <Button
                variant="ghost"
                disabled={busy || redoStack.length === 0}
                onClick={handleRedo}
                title={`${t.studioRedo} (Ctrl+Shift+Z)`}
              >
                <Redo2 size={12} />
              </Button>
              <Button
                variant="ghost"
                disabled={busy || !canRevert}
                onClick={() => setConfirmRevertOpen(true)}
                title={t.studioRevertDesc}
              >
                <RotateCcw size={12} className="mr-1.5 inline" />
                {t.studioRevert}
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => void runValidation()}>
                <ShieldCheck size={12} className="mr-1.5 inline" />
                {t.studioValidate}
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => void handleSave(false)}>
                <Save size={12} className="mr-1.5 inline" />
                {t.studioSave}
              </Button>
              <Button variant="primary" disabled={busy} onClick={() => void handleSave(true)}>
                <Play size={12} className="mr-1.5 inline" />
                {t.studioSaveAndRun}
              </Button>
            </div>
          )}
        </div>

        {/* Banners */}
        {(recoveryDraft || errorMsg || statusMsg || warnings.length > 0 || orphanedParams.length > 0 || jsonError || validationResult) && (
          <div className="shrink-0 space-y-2 border-b border-border bg-bg-elev/50 px-5 py-2.5 text-[12px]">
            {recoveryDraft && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-amber-200">
                <div className="flex items-center gap-1.5">
                  <AlertTriangle size={13} className="shrink-0 text-amber-300" />
                  <span>
                    {t.studioRecoveryFound}{" "}
                    {new Date(recoveryDraft.savedAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const d = recoveryDraft;
                      setDraftMeta(d.meta);
                      setApiGraph(d.apiGraph);
                      setNodes(d.nodes);
                      resetParamUidsFor(d.meta.parameters);
                      setJsonText(JSON.stringify(d.meta, null, 2));
                      setJsonError("");
                      seedPreviewFromMeta(d.meta);
                      clearHistory();
                      setRecoveryDraft(null);
                    }}
                    className="rounded-md border border-amber-400/50 bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/30"
                  >
                    {t.studioRecoveryRestore}
                  </button>
                  <button
                    type="button"
                    onClick={() => clearRecoveryDraft(recoveryDraft.workflowId)}
                    className="rounded-md border border-border bg-bg-elev px-2 py-0.5 text-[11px] text-muted hover:text-text"
                  >
                    {t.studioRecoveryDismiss}
                  </button>
                </div>
              </div>
            )}
            {errorMsg && <div className="text-danger">{errorMsg}</div>}
            {jsonError && <div className="text-danger">JSON Error: {jsonError}</div>}
            {statusMsg && (
              <div className="flex items-center gap-1.5 text-success">
                <Check size={13} /> {statusMsg}
              </div>
            )}
            {validationResult && (
              validationResult.issues.length === 0 ? (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-success/40 bg-success/10 px-3 py-1.5 text-success">
                  <div className="flex items-center gap-1.5 font-medium">
                    <ShieldCheck size={14} /> {t.studioValidationPassed}
                  </div>
                  <button
                    type="button"
                    onClick={() => setValidationResult(null)}
                    className="rounded p-0.5 hover:bg-success/20"
                  >
                    <X size={12} />
                  </button>
                </div>
              ) : (
                <div className="space-y-2 rounded-xl border border-border bg-panel/80 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-text">
                        {pendingSaveOpenAfter !== null ? t.studioSaveValidationTitle : t.studioValidate}
                      </span>
                      {validationResult.summary.errors > 0 && (
                        <span className="inline-flex items-center rounded-md border border-danger/40 bg-danger/15 px-2 py-0.5 text-[10.5px] font-semibold text-danger">
                          {validationResult.summary.errors} {t.studioValidationErrors}
                        </span>
                      )}
                      {validationResult.summary.warnings > 0 && (
                        <Badge tone="warning">
                          {validationResult.summary.warnings} {t.studioValidationWarnings}
                        </Badge>
                      )}
                      {validationResult.summary.infos > 0 && (
                        <Badge tone="accent">
                          {validationResult.summary.infos} {t.studioValidationInfos}
                        </Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {validationResult.issues.some((i) => i.fixable) && (
                        <Button variant="ghost" onClick={() => void applyAllValidationFixes()}>
                          {t.studioAutoFixAll}
                        </Button>
                      )}
                      {pendingSaveOpenAfter !== null && (
                        <>
                          <Button
                            variant="primary"
                            onClick={() => {
                              const firstParamIssue = validationResult.issues.find(
                                (i) => i.param_index !== null && i.param_index !== undefined,
                              );
                              if (firstParamIssue && typeof firstParamIssue.param_index === "number") {
                                focusParamIssue(firstParamIssue.param_index);
                              }
                            }}
                          >
                            {t.studioReviewIssues}
                          </Button>
                          <Button
                            variant="ghost"
                            onClick={() => void handleSave(pendingSaveOpenAfter, true)}
                          >
                            {t.studioSaveAnyway}
                          </Button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setValidationResult(null);
                          setPendingSaveOpenAfter(null);
                        }}
                        className="rounded p-1 text-faint hover:bg-panel-hover hover:text-text"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  </div>
                  <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                    {validationResult.issues.map((issue, i) => (
                      <div
                        key={`${issue.code}-${i}`}
                        className={clsx(
                          "flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11.5px]",
                          issue.severity === "error"
                            ? "border-danger/40 bg-danger/10 text-danger"
                            : issue.severity === "warning"
                              ? "border-warning/40 bg-warning/10 text-warning"
                              : "border-accent/40 bg-accent/10 text-accent-hover",
                        )}
                      >
                        <div className="flex min-w-0 flex-1 items-start gap-1.5">
                          {issue.severity === "info" ? (
                            <Info size={13} className="mt-0.5 shrink-0" />
                          ) : (
                            <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                          )}
                          <span className="leading-snug">{issue.message}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {typeof issue.param_index === "number" && (
                            <button
                              type="button"
                              onClick={() => focusParamIssue(issue.param_index!)}
                              className="rounded border border-current/30 px-2 py-0.5 text-[10.5px] font-semibold hover:bg-white/10"
                            >
                              {t.studioJumpToCard}
                            </button>
                          )}
                          {issue.fixable && (
                            <button
                              type="button"
                              onClick={() => void applyValidationFix(issue)}
                              className="rounded border border-current/40 bg-white/10 px-2 py-0.5 text-[10.5px] font-semibold hover:bg-white/20"
                            >
                              {t.studioAutoFix}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )
            )}
            {warnings.map((w, i) => (
              <div key={i} className="flex items-start gap-1.5 text-warning">
                <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                <span>{w}</span>
              </div>
            ))}
            {orphanedParams.length > 0 && (
              <div className="flex items-start gap-1.5 text-warning">
                <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                <span>
                  Orphaned parameters removed after remote sync:{" "}
                  {orphanedParams.map((p) => p.label || p.key).join(", ")}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Body */}
        {!draftMeta ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center text-muted">
            <Sparkles size={28} className="text-accent/70" />
            <p className="max-w-md text-[13px] leading-relaxed">{t.studioNoSelection}</p>
          </div>
        ) : editorMode === "json" ? (
          <div className="flex-1 overflow-hidden p-5">
            <textarea
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              spellCheck={false}
              className="h-full w-full resize-none rounded-xl border border-border bg-bg-elev p-4 font-mono text-[12px] text-text outline-none focus:border-accent/70"
            />
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-border overflow-hidden lg:grid-cols-12 lg:divide-x lg:divide-y-0">
            {/* Column 1: Graph Nodes Inspector */}
            <section className="flex min-h-0 flex-col overflow-hidden lg:col-span-3">
              <div className="border-b border-border px-3.5 py-2.5">
                <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted">
                  {t.studioNodesTitle} ({nodes.length})
                </div>
                <input
                  value={nodeQuery}
                  onChange={(e) => setNodeQuery(e.target.value)}
                  placeholder="Filter nodes / widgets…"
                  className="w-full rounded-lg border border-border bg-bg-elev px-2.5 py-1 text-[11.5px] text-text outline-none focus:border-accent/70"
                />
              </div>
              <div ref={nodesScrollRef} className="flex-1 space-y-2 overflow-y-auto p-3">
                {filteredNodes.map((node) => {
                  const isNodeSelected = Boolean(selection?.nodeIds.includes(node.node_id));
                  return (
                  <div
                    key={node.node_id}
                    ref={(el) => {
                      nodeCardRefs.current[node.node_id] = el;
                    }}
                    className={clsx(
                      "rounded-lg border p-2.5 transition",
                      isNodeSelected
                        ? "border-accent/70 bg-accent/5 ring-1 ring-accent/40"
                        : "border-border/70 bg-panel/60",
                    )}
                  >
                    <div
                      onClick={() => selectFromNode(node.node_id)}
                      className="flex cursor-pointer items-center justify-between gap-1.5"
                    >
                      <span className="truncate text-[12px] font-semibold text-text">
                        {node.title}
                      </span>
                      <span className="shrink-0 rounded bg-bg-elev px-1.5 py-0.5 font-mono text-[9.5px] text-faint">
                        #{node.node_id}
                      </span>
                    </div>
                    <div
                      onClick={() => selectFromNode(node.node_id)}
                      className="mb-2 cursor-pointer truncate font-mono text-[10px] text-faint"
                    >
                      {node.class_type}
                    </div>
                    <div className="space-y-1">
                      {node.widgets.map((w) => {
                        const checked = isWidgetSelected(w);
                        const addr = `${w.node_id}:${w.widget}`;
                        const isWidgetHighlighted = Boolean(selection?.widgetAddrs.includes(addr));
                        const displayName = w.promoted ? w.label : w.widget;
                        const hasDistinctRaw =
                          w.promoted &&
                          w.label.toLowerCase() !== w.widget.replace(/_/g, " ").toLowerCase();
                        return (
                          <div
                            key={w.key}
                            ref={(el) => {
                              widgetRowRefs.current[addr] = el;
                            }}
                            onClick={() => selectFromWidget(w.node_id, w.widget)}
                            title={hasDistinctRaw ? `${w.label} (${w.widget})` : w.label}
                            className={clsx(
                              "flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-[11.5px] transition",
                              isWidgetHighlighted
                                ? "bg-accent/15 ring-1 ring-accent/50"
                                : "hover:bg-panel-hover",
                            )}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onClick={(e) => e.stopPropagation()}
                              onChange={() => toggleWidget(w)}
                              className="h-3.5 w-3.5 rounded border-border-strong accent-accent"
                            />
                            <span className="min-w-0 flex-1 truncate text-text">
                              {displayName}
                              {hasDistinctRaw && (
                                <span className="ml-1.5 font-mono text-[9.5px] text-faint">
                                  ({w.widget})
                                </span>
                              )}
                            </span>
                            {w.promoted && (
                              <span
                                title="Exposed on subgraph UI"
                                className="shrink-0 rounded bg-accent/15 px-1 py-0.5 text-[8.5px] font-semibold uppercase tracking-wide text-accent-hover"
                              >
                                UI
                              </span>
                            )}
                            <span className="shrink-0 font-mono text-[9.5px] text-faint">
                              {w.type}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  );
                })}
              </div>
            </section>

            {/* Column 2: Form & Parameters (.meta) Editor */}
            <section className="flex min-h-0 flex-col overflow-hidden lg:col-span-5">
              <div className="relative flex items-center justify-between border-b border-border px-4 py-2.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                  {t.studioParamsTitle}
                </span>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setAddParamOpen((o) => !o)}
                    className="rounded-md border border-accent/40 bg-accent/10 px-2 py-1 text-[10.5px] font-semibold text-accent-hover hover:bg-accent/20"
                  >
                    {t.studioAddParam}
                  </button>
                  {addParamOpen && (
                    <div className="absolute right-0 top-full z-30 mt-1 w-60 overflow-hidden rounded-xl border border-border-strong bg-panel p-1 shadow-[var(--shadow-pop)]">
                      <button
                        type="button"
                        onClick={() => addPresetParam("prompt_mod")}
                        className="block w-full rounded-lg px-2.5 py-2 text-left text-[11.5px] text-text hover:bg-panel-hover"
                      >
                        {t.studioAddPromptModifier}
                      </button>
                      <button
                        type="button"
                        onClick={() => addPresetParam("res_split")}
                        className="block w-full rounded-lg px-2.5 py-2 text-left text-[11.5px] text-text hover:bg-panel-hover"
                      >
                        {t.studioAddResolutionSplit}
                      </button>
                      <button
                        type="button"
                        onClick={() => addPresetParam("custom")}
                        className="block w-full rounded-lg px-2.5 py-2 text-left text-[11.5px] text-text hover:bg-panel-hover"
                      >
                        {t.studioAddCustomParam}
                      </button>
                    </div>
                  )}
                </div>
              </div>
              <datalist id="fh-wildcard-prefixes">
                {wildcardPrefixes.map((pref) => (
                  <option key={pref} value={pref} />
                ))}
              </datalist>
              <div
                ref={paramsScrollRef}
                onDragOver={(e) => {
                  if (dragParamIdx === null) return;
                  const container = paramsScrollRef.current;
                  if (!container) return;
                  const cRect = container.getBoundingClientRect();
                  if (e.clientY - cRect.top < 48) {
                    container.scrollTop -= 12;
                  } else if (cRect.bottom - e.clientY < 48) {
                    container.scrollTop += 12;
                  }
                }}
                className="flex-1 space-y-4 overflow-y-auto p-4"
              >
                <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-panel/50 p-3.5">
                  <div>
                    <Label>Name</Label>
                    <TextInput
                      value={draftMeta.name}
                      onChange={(e) => updateMeta((m) => ({ ...m, name: e.target.value }))}
                    />
                  </div>
                  <div>
                    <Label>Category</Label>
                    <TextInput
                      value={draftMeta.category}
                      onChange={(e) => updateMeta((m) => ({ ...m, category: e.target.value }))}
                    />
                  </div>
                  <div className="col-span-2">
                    <Label>Description</Label>
                    <TextInput
                      value={draftMeta.description || ""}
                      onChange={(e) => updateMeta((m) => ({ ...m, description: e.target.value }))}
                    />
                  </div>
                  <div>
                    <Label>Provider</Label>
                    <Select
                      value={draftMeta.provider || "runpod"}
                      onChange={(e) =>
                        updateMeta((m) => ({
                          ...m,
                          provider: e.target.value as "runpod" | "comfy_cloud",
                        }))
                      }
                    >
                      <option value="comfy_cloud">Comfy Cloud (cloud.comfy.org)</option>
                      <option value="runpod">RunPod</option>
                    </Select>
                  </div>
                  <div>
                    <Label>Outputs</Label>
                    <div className="flex flex-wrap gap-2 pt-1.5">
                      {["image", "video", "audio"].map((kind) => (
                        <label key={kind} className="flex cursor-pointer items-center gap-1.5 text-[11.5px]">
                          <input
                            type="checkbox"
                            checked={(draftMeta.outputs || []).includes(kind)}
                            onChange={() => toggleOutputType(kind)}
                            className="accent-accent"
                          />
                          {kind}
                        </label>
                      ))}
                    </div>
                  </div>
                  {draftMeta.provider === "comfy_cloud" && (
                    <>
                      <div className="col-span-2">
                        <Label>Deployment URL (optional)</Label>
                        <TextInput
                          value={draftMeta.comfy_cloud_url || ""}
                          onChange={(e) =>
                            updateMeta((m) => ({ ...m, comfy_cloud_url: e.target.value }))
                          }
                          placeholder="https://cloud.comfy.org (leave blank for default)"
                          className="font-mono text-[12px]"
                        />
                      </div>
                      <div className="col-span-2">
                        <Label>{t.studioPartnerKeyLabel}</Label>
                        <Select
                          value={
                            draftMeta.send_comfy_org_key === true
                              ? "true"
                              : draftMeta.send_comfy_org_key === false
                                ? "false"
                                : ""
                          }
                          onChange={(e) => {
                            const v = e.target.value;
                            updateMeta((m) => ({
                              ...m,
                              send_comfy_org_key: v === "true" ? true : v === "false" ? false : null,
                            }));
                          }}
                        >
                          <option value="">{t.studioPartnerKeyInherit}</option>
                          <option value="true">{t.studioPartnerKeyEnabled}</option>
                          <option value="false">{t.studioPartnerKeyDisabled}</option>
                        </Select>
                        {draftMeta.send_comfy_org_key === true &&
                          Boolean((draftMeta.comfy_cloud_url || "").trim()) &&
                          (draftMeta.comfy_cloud_url || "").trim().replace(/\/+$/, "") !== "https://cloud.comfy.org" && (
                            <div className="mt-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-300">
                              {t.comfyCloudCustomHostKeyWarning}
                            </div>
                          )}
                      </div>
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-[10.5px] text-muted">
                          {t.studioRemoteCleanupLabel}
                        </label>
                        <Select
                          value={draftMeta.remote_media_cleanup ?? ""}
                          onChange={(e) => {
                            const v = e.target.value;
                            updateMeta((m) => ({
                              ...m,
                              remote_media_cleanup:
                                v === "off" || v === "outputs" || v === "all" ? v : null,
                            }));
                          }}
                        >
                          <option value="">{t.studioRemoteCleanupInherit}</option>
                          <option value="off">{t.remoteCleanupOff}</option>
                          <option value="outputs">{t.remoteCleanupOutputs}</option>
                          <option value="all">{t.remoteCleanupAll}</option>
                        </Select>
                        <p className="mt-1 text-[10px] text-faint">
                          {t.studioRemoteCleanupHint}
                        </p>
                      </div>
                    </>
                  )}
                  <details className="col-span-2 rounded-lg border border-border/70 bg-bg-elev/40 px-3 py-2">
                    <summary className="cursor-pointer select-none text-[11px] font-semibold text-muted hover:text-text">
                      {t.livePreviewStudioTitle}
                    </summary>
                    <div className="mt-2.5 grid grid-cols-2 gap-2.5 text-[11px]">
                      <label className="col-span-2 flex items-center gap-2 text-muted">
                        <input
                          type="checkbox"
                          checked={Boolean(draftMeta.live_preview?.enabled)}
                          onChange={(e) =>
                            updateMeta((m) => ({
                              ...m,
                              live_preview: {
                                mode: m.live_preview?.mode ?? "auto",
                                target_node_id: m.live_preview?.target_node_id ?? null,
                                model_input: m.live_preview?.model_input ?? "model",
                                taehv_model: m.live_preview?.taehv_model ?? "taeh3.safetensors",
                                default_on: m.live_preview?.default_on ?? true,
                                enabled: e.target.checked,
                              },
                            }))
                          }
                        />
                        <span>{t.livePreviewToggleLabel}</span>
                      </label>
                      {draftMeta.live_preview?.enabled && (
                        <>
                          <div>
                            <Label>{t.livePreviewStudioMode}</Label>
                            <Select
                              value={draftMeta.live_preview.mode}
                              onChange={(e) =>
                                updateMeta((m) => ({
                                  ...m,
                                  live_preview: {
                                    ...m.live_preview!,
                                    mode: e.target.value as "auto" | "ws_binary" | "video_kj" | "intermediate",
                                  },
                                }))
                              }
                            >
                              <option value="auto">auto</option>
                              <option value="ws_binary">ws_binary</option>
                              <option value="video_kj">video_kj</option>
                              <option value="intermediate">intermediate</option>
                            </Select>
                          </div>
                          <div>
                            <Label>{t.livePreviewStudioSampler}</Label>
                            <TextInput
                              value={draftMeta.live_preview.target_node_id ?? ""}
                              onChange={(e) =>
                                updateMeta((m) => ({
                                  ...m,
                                  live_preview: {
                                    ...m.live_preview!,
                                    target_node_id: e.target.value.trim() || null,
                                  },
                                }))
                              }
                              placeholder="e.g. 14"
                            />
                          </div>
                          <div>
                            <Label>{t.livePreviewStudioTaehv}</Label>
                            <TextInput
                              value={draftMeta.live_preview.taehv_model ?? ""}
                              onChange={(e) =>
                                updateMeta((m) => ({
                                  ...m,
                                  live_preview: {
                                    ...m.live_preview!,
                                    taehv_model: e.target.value.trim() || null,
                                  },
                                }))
                              }
                              placeholder="taeh3.safetensors"
                            />
                          </div>
                          <label className="flex items-center gap-2 self-end pb-1 text-muted">
                            <input
                              type="checkbox"
                              checked={draftMeta.live_preview.default_on ?? true}
                              onChange={(e) =>
                                updateMeta((m) => ({
                                  ...m,
                                  live_preview: {
                                    ...m.live_preview!,
                                    default_on: e.target.checked,
                                  },
                                }))
                              }
                            />
                            <span>{t.livePreviewStudioDefaultOn}</span>
                          </label>
                        </>
                      )}
                    </div>
                  </details>
                  <details className="col-span-2 rounded-lg border border-border/70 bg-bg-elev/40 px-3 py-2">
                    <summary className="cursor-pointer select-none text-[11px] font-semibold text-muted hover:text-text">
                      {t.studioMoreWorkflowMeta}
                    </summary>
                    <div className="mt-2.5 grid grid-cols-2 gap-2.5">
                      <div>
                        <Label>Tags (comma-separated)</Label>
                        <TextInput
                          value={(draftMeta.tags || []).join(", ")}
                          onChange={(e) =>
                            updateMeta((m) => ({
                              ...m,
                              tags: e.target.value
                                .split(",")
                                .map((s) => s.trim())
                                .filter(Boolean),
                            }))
                          }
                          placeholder="i2v, wan22, portrait"
                        />
                      </div>
                      <div>
                        <Label>Sidebar Order</Label>
                        <TextInput
                          type="number"
                          value={draftMeta.order ?? ""}
                          onChange={(e) =>
                            updateMeta((m) => ({
                              ...m,
                              order: e.target.value === "" ? null : parseInt(e.target.value, 10),
                            }))
                          }
                          placeholder="e.g. 10"
                        />
                      </div>
                      <div>
                        <Label>Price Hint</Label>
                        <TextInput
                          value={draftMeta.price_hint || ""}
                          onChange={(e) => updateMeta((m) => ({ ...m, price_hint: e.target.value }))}
                          placeholder="e.g. $0.02/run"
                        />
                      </div>
                      {draftMeta.provider === "runpod" && (
                        <>
                          <div>
                            <Label>Handler</Label>
                            <TextInput
                              value={draftMeta.handler || ""}
                              onChange={(e) => updateMeta((m) => ({ ...m, handler: e.target.value }))}
                              placeholder="e.g. mmh3, qwen21, pony"
                            />
                          </div>
                          <div>
                            <Label>Endpoint ID (optional)</Label>
                            <TextInput
                              value={draftMeta.endpoint_id || ""}
                              onChange={(e) => updateMeta((m) => ({ ...m, endpoint_id: e.target.value }))}
                              className="font-mono text-[11.5px]"
                            />
                          </div>
                          <div>
                            <Label>Endpoint Name (optional)</Label>
                            <TextInput
                              value={draftMeta.endpoint_name || ""}
                              onChange={(e) => updateMeta((m) => ({ ...m, endpoint_name: e.target.value }))}
                            />
                          </div>
                        </>
                      )}
                    </div>
                  </details>
                </div>

                {/* Bypass Groups Editor */}
                <details className="rounded-xl border border-border bg-panel/50 px-3.5 py-2.5">
                  <summary className="flex cursor-pointer select-none items-center justify-between text-[11px] font-bold uppercase tracking-wider text-muted hover:text-text">
                    <span>
                      {t.studioBypassGroups} ({Object.keys(draftMeta.bypass_groups || {}).length})
                    </span>
                  </summary>
                  <div className="mt-3 space-y-3">
                    <div className="flex gap-2">
                      <TextInput
                        value={newBypassName}
                        onChange={(e) => setNewBypassName(e.target.value)}
                        placeholder="Group name (e.g. turbo_lora, hires)"
                        className="font-mono text-[11.5px]"
                      />
                      <Button variant="ghost" type="button" onClick={addBypassGroup}>
                        {t.studioAddBypassGroup}
                      </Button>
                    </div>
                    {Object.entries(draftMeta.bypass_groups || {}).map(([gName, gNodes]) => {
                      const hasToggle = (draftMeta.parameters || []).some((p) => p.key === `enable_${gName}`);
                      return (
                        <div
                          key={gName}
                          className="space-y-2 rounded-lg border border-border/70 bg-bg-elev/50 p-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11.5px] font-semibold text-accent-hover">
                              {gName} ({gNodes.length} nodes)
                            </span>
                            <div className="flex items-center gap-1.5">
                              {!hasToggle && (
                                <button
                                  type="button"
                                  onClick={() => ensureBypassToggle(gName)}
                                  className="rounded border border-accent/40 bg-accent/10 px-2 py-0.5 text-[10px] font-semibold text-accent-hover hover:bg-accent/20"
                                >
                                  {t.studioCreateBypassToggle} (enable_{gName})
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => removeBypassGroup(gName)}
                                className="rounded p-1 text-faint hover:bg-danger/15 hover:text-danger"
                              >
                                <X size={12} />
                              </button>
                            </div>
                          </div>
                          <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                            {nodes.map((n) => {
                              const active = gNodes.includes(n.node_id);
                              return (
                                <button
                                  key={n.node_id}
                                  type="button"
                                  onClick={() => toggleBypassNode(gName, n.node_id)}
                                  className={clsx(
                                    "rounded border px-2 py-0.5 text-[10.5px] transition-colors",
                                    active
                                      ? "border-accent/60 bg-accent/15 text-accent-hover"
                                      : "border-border bg-panel text-muted hover:text-text",
                                  )}
                                  title={`${n.class_type} (#${n.node_id})`}
                                >
                                  #{n.node_id} {n.title}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </details>

                <div className="space-y-2.5">
                  {(draftMeta.parameters || []).map((p, idx) => {
                    const uid = paramUids[idx] || `fallback_${idx}`;
                    const advOpen = expandedAdvancedUids.has(uid);
                    const cardIssues = (validationResult?.issues || []).filter(
                      (i) => i.param_index === idx,
                    );
                    const hasCardError = cardIssues.some((i) => i.severity === "error");
                    const hasCardWarn = cardIssues.some((i) => i.severity === "warning");
                    return (
                    <div
                      key={uid}
                      ref={(el) => {
                        cardRefs.current[uid] = el;
                      }}
                      draggable
                      onDragStart={(e) => {
                        if (dragAllowedIdxRef.current !== idx) {
                          e.preventDefault();
                          return;
                        }
                        setDragParamIdx(idx);
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", String(idx));
                      }}
                      onDragOver={(e) => {
                        if (dragParamIdx === null) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        const rect = e.currentTarget.getBoundingClientRect();
                        const position: "before" | "after" =
                          e.clientY < rect.top + rect.height / 2 ? "before" : "after";
                        const isNoOp =
                          idx === dragParamIdx ||
                          (position === "after" && idx === dragParamIdx - 1) ||
                          (position === "before" && idx === dragParamIdx + 1);
                        if (isNoOp) {
                          if (dragTarget !== null) setDragTarget(null);
                        } else if (dragTarget?.idx !== idx || dragTarget?.position !== position) {
                          setDragTarget({ idx, position });
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (dragParamIdx !== null && dragTarget) {
                          const rawTo = dragTarget.position === "before" ? dragTarget.idx : dragTarget.idx + 1;
                          const finalIdx = dragParamIdx < rawTo ? rawTo - 1 : rawTo;
                          if (finalIdx !== dragParamIdx) {
                            const moved = (draftMeta?.parameters || [])[dragParamIdx];
                            reorderParam(dragParamIdx, finalIdx);
                            if (moved) selectFromParam(moved, "param");
                          }
                        }
                        setDragParamIdx(null);
                        setDragTarget(null);
                        dragAllowedIdxRef.current = null;
                      }}
                      onDragEnd={() => {
                        setDragParamIdx(null);
                        setDragTarget(null);
                        dragAllowedIdxRef.current = null;
                      }}
                      onMouseDownCapture={() => selectFromParam(p, "param")}
                      onFocusCapture={() => selectFromParam(p, "param")}
                      className={clsx(
                        "relative space-y-2 rounded-xl border bg-panel/60 p-3 transition",
                        dragParamIdx === idx
                          ? "border-dashed border-accent/60 opacity-40"
                          : selection?.paramKey === p.key
                            ? "border-accent ring-2 ring-accent/60"
                            : hasCardError
                              ? "border-danger/60"
                              : hasCardWarn
                                ? "border-warning/60"
                                : "border-border",
                      )}
                    >
                      {dragParamIdx !== null && dragTarget?.idx === idx && dragTarget.position === "before" && (
                        <div className="pointer-events-none absolute -top-[7px] left-1 right-1 z-20 flex items-center">
                          <span className="h-2 w-2 rounded-full bg-accent" />
                          <span className="h-[3px] flex-1 rounded-full bg-accent shadow-[0_0_8px_rgba(124,92,255,0.75)]" />
                          <span className="h-2 w-2 rounded-full bg-accent" />
                        </div>
                      )}
                      {dragParamIdx !== null && dragTarget?.idx === idx && dragTarget.position === "after" && (
                        <div className="pointer-events-none absolute -bottom-[7px] left-1 right-1 z-20 flex items-center">
                          <span className="h-2 w-2 rounded-full bg-accent" />
                          <span className="h-[3px] flex-1 rounded-full bg-accent shadow-[0_0_8px_rgba(124,92,255,0.75)]" />
                          <span className="h-2 w-2 rounded-full bg-accent" />
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span
                            onMouseDown={() => {
                              dragAllowedIdxRef.current = idx;
                            }}
                            onMouseUp={() => {
                              dragAllowedIdxRef.current = null;
                            }}
                            title={t.studioDragToReorder}
                            className="cursor-grab text-faint hover:text-muted active:cursor-grabbing"
                          >
                            <GripVertical size={13} />
                          </span>
                          <span className="truncate font-mono text-[11px] text-accent-hover">
                            {p.key} → {p.target || "job"}
                          </span>
                          {(hasCardError || hasCardWarn) && (
                            <span
                              title={cardIssues.map((i) => i.message).join("\n")}
                              className={clsx(
                                "shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-semibold",
                                hasCardError
                                  ? "bg-danger/15 text-danger"
                                  : "bg-warning/15 text-warning",
                              )}
                            >
                              {cardIssues.length}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => moveParam(idx, -1)}
                            disabled={idx === 0}
                            className="rounded p-1 text-muted hover:bg-panel-hover disabled:opacity-30"
                          >
                            <ArrowUp size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveParam(idx, 1)}
                            disabled={idx === (draftMeta.parameters || []).length - 1}
                            className="rounded p-1 text-muted hover:bg-panel-hover disabled:opacity-30"
                          >
                            <ArrowDown size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeParamAt(idx)}
                            className="rounded p-1 text-faint hover:bg-danger/15 hover:text-danger"
                          >
                            <X size={12} />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <Label>Label</Label>
                          <TextInput
                            value={p.label || ""}
                            onChange={(e) => updateParamAt(idx, { label: e.target.value })}
                          />
                        </div>
                        <div>
                          <Label>Type</Label>
                          <Select
                            value={p.type || "text"}
                            onChange={(e) => updateParamAt(idx, { type: e.target.value })}
                          >
                            {PARAM_TYPES.map((pt) => (
                              <option key={pt} value={pt}>
                                {pt}
                              </option>
                            ))}
                          </Select>
                        </div>
                        <div>
                          <Label>{t.studioWidgetLabel}</Label>
                          <Select
                            value={p.widget || ""}
                            onChange={(e) => updateParamAt(idx, { widget: e.target.value || undefined })}
                          >
                            {widgetChoicesForType(p.type).map((wc) => (
                              <option key={wc.value || "auto"} value={wc.value}>
                                {wc.label}
                              </option>
                            ))}
                          </Select>
                        </div>
                        <div>
                          <Label>{t.studioRoleLabel}</Label>
                          <Select
                            value={effectiveRole(p, bypassGroupNames)}
                            onChange={(e) => changeRole(idx, e.target.value as ParamRole)}
                          >
                            {PARAM_ROLES.map((r) => (
                              <option key={r} value={r}>
                                {roleLabels[r]}
                              </option>
                            ))}
                          </Select>
                        </div>
                        <div>
                          <Label>{t.studioSectionLabel}</Label>
                          <Select
                            value={p.section || ""}
                            onChange={(e) => updateParamAt(idx, { section: e.target.value || undefined })}
                          >
                            {SECTION_CHOICES.map((sc) => (
                              <option key={sc.value || "auto"} value={sc.value}>
                                {sc.label}
                              </option>
                            ))}
                          </Select>
                        </div>
                        <div>
                          <Label>Default</Label>
                          {p.type === "bool" ? (
                            <Select
                              value={p.default === true || p.default === "true" ? "true" : "false"}
                              onChange={(e) =>
                                updateParamAt(idx, { default: e.target.value === "true" })
                              }
                            >
                              <option value="true">true</option>
                              <option value="false">false</option>
                            </Select>
                          ) : (
                            <TextInput
                              value={p.default === undefined || p.default === null ? "" : String(p.default)}
                              onChange={(e) => {
                                const raw = e.target.value;
                                const trimmed = raw.trim();
                                let val: unknown = raw;
                                if (p.type === "int") {
                                  val = /^-?\d+$/.test(trimmed) ? parseInt(trimmed, 10) : raw;
                                } else if (p.type === "float") {
                                  val = /^-?\d+(\.\d+)?$/.test(trimmed) ? parseFloat(trimmed) : raw;
                                }
                                updateParamAt(idx, { default: val });
                              }}
                            />
                          )}
                          {effectiveRole(p, bypassGroupNames) === "random_seed" && (
                            <p className="mt-1 text-[10px] text-faint">
                              {t.studioSeedRandomHint}
                            </p>
                          )}
                        </div>
                        <div>
                          <Label>{t.studioParentToggle}</Label>
                          <Select
                            value={p.parent || ""}
                            onChange={(e) => updateParamAt(idx, { parent: e.target.value || undefined })}
                          >
                            <option value="">None</option>
                            {toggleCandidates
                              .filter((tc) => tc.key !== p.key)
                              .map((tc) => (
                                <option key={tc.key} value={tc.key}>
                                  {tc.label || tc.key} ({tc.key})
                                </option>
                              ))}
                            {p.parent && !toggleCandidates.some((tc) => tc.key === p.parent) && (
                              <option value={p.parent}>{p.parent}</option>
                            )}
                          </Select>
                        </div>
                        {p.type === "images" && (
                          <div>
                            <Label>{t.studioMaxImages}</Label>
                            <TextInput
                              type="number"
                              min={1}
                              max={20}
                              value={p.max ?? 1}
                              onChange={(e) =>
                                updateParamAt(idx, { max: Math.max(1, parseInt(e.target.value || "1", 10)) })
                              }
                            />
                          </div>
                        )}
                        {p.type === "images" && (
                          <div className="col-span-2 space-y-2 rounded-lg border border-border/70 bg-bg-elev/40 p-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <Label>{t.studioImageTargets}</Label>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {imageParamCount >= 2 && (
                                  <button
                                    type="button"
                                    onClick={consolidateImageParams}
                                    className="rounded-md border border-accent/40 bg-accent/10 px-2 py-0.5 text-[10.5px] font-semibold text-accent-hover hover:bg-accent/20"
                                  >
                                    {t.studioConsolidateImages}
                                  </button>
                                )}
                                {imageLoaderWidgets.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => autoBindImageTargets(idx)}
                                    className="rounded-md border border-border-strong bg-panel px-2 py-0.5 text-[10.5px] font-semibold text-text hover:border-accent"
                                  >
                                    {t.studioAutoBindImages}
                                  </button>
                                )}
                              </div>
                            </div>
                            {(() => {
                              const currentTargets =
                                p.targets && p.targets.length > 0
                                  ? p.targets
                                  : nodeAddresses(p).map((a) => `node:${a}`);
                              const setTargetsList = (nextTargets: string[]) => {
                                const nextMax =
                                  p.max === currentTargets.length
                                    ? Math.max(1, nextTargets.length)
                                    : p.max;
                                updateParamAt(idx, {
                                  targets: nextTargets.length > 0 ? nextTargets : undefined,
                                  target: nextTargets[0] || "job",
                                  max: nextMax,
                                });
                              };
                              const availableToAdd = imageLoaderWidgets.filter(
                                (w) => !currentTargets.includes(w.value)
                              );
                              return (
                                <div className="space-y-1.5">
                                  {currentTargets.map((tVal, tIdx) => {
                                    const metaW = imageLoaderWidgets.find((w) => w.value === tVal);
                                    return (
                                      <div
                                        key={`${tVal}-${tIdx}`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          selectFromParam(p, "param", tVal.replace(/^node:/, ""));
                                        }}
                                        className="flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-panel px-2 py-1 text-[11px] hover:border-accent/60"
                                      >
                                        <span className="rounded bg-accent/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-accent-hover">
                                          #{tIdx + 1}
                                        </span>
                                        <span className="min-w-0 flex-1 truncate font-mono text-text" title={tVal}>
                                          {tVal}
                                        </span>
                                        {metaW?.consumerHint && (
                                          <span className="hidden truncate font-mono text-[10px] text-faint sm:inline">
                                            → {metaW.consumerHint}
                                          </span>
                                        )}
                                        {metaW && !metaW.connected && (
                                          <span className="rounded bg-warning/15 px-1 py-0.5 font-mono text-[9px] text-warning">
                                            {t.studioUnusedNode}
                                          </span>
                                        )}
                                        <button
                                          type="button"
                                          disabled={tIdx === 0}
                                          onClick={() => {
                                            const copy = [...currentTargets];
                                            [copy[tIdx - 1], copy[tIdx]] = [copy[tIdx], copy[tIdx - 1]];
                                            setTargetsList(copy);
                                          }}
                                          className="rounded p-0.5 text-muted hover:text-text disabled:opacity-30"
                                          title="Move up"
                                        >
                                          <ArrowUp size={11} />
                                        </button>
                                        <button
                                          type="button"
                                          disabled={tIdx === currentTargets.length - 1}
                                          onClick={() => {
                                            const copy = [...currentTargets];
                                            [copy[tIdx], copy[tIdx + 1]] = [copy[tIdx + 1], copy[tIdx]];
                                            setTargetsList(copy);
                                          }}
                                          className="rounded p-0.5 text-muted hover:text-text disabled:opacity-30"
                                          title="Move down"
                                        >
                                          <ArrowDown size={11} />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setTargetsList(currentTargets.filter((_, j) => j !== tIdx))}
                                          className="rounded p-0.5 text-muted hover:text-danger"
                                          title="Remove"
                                        >
                                          <X size={11} />
                                        </button>
                                      </div>
                                    );
                                  })}
                                  {availableToAdd.length > 0 && (
                                    <Select
                                      value=""
                                      onChange={(e) => {
                                        if (e.target.value) {
                                          setTargetsList([...currentTargets, e.target.value]);
                                        }
                                      }}
                                      className="text-[11px]"
                                    >
                                      <option value="">{t.studioAddImageTarget}</option>
                                      {availableToAdd.map((w) => (
                                        <option key={w.value} value={w.value}>
                                          #{w.nodeId} {w.title}
                                          {w.consumerHint ? ` (→ ${w.consumerHint})` : ""}
                                          {!w.connected ? ` [${t.studioUnusedNode}]` : ""}
                                        </option>
                                      ))}
                                    </Select>
                                  )}
                                </div>
                              );
                            })()}
                          </div>
                        )}
                        {p.type === "text" && (p.widget === "wildcard_textarea" || effectiveRole(p, bypassGroupNames) === "primary_prompt") && (
                          <div className="col-span-2">
                            <Label>{t.studioWildcardPrefix}</Label>
                            <div className="flex items-center gap-1.5">
                              <TextInput
                                list="fh-wildcard-prefixes"
                                value={p.wildcard_prefix || ""}
                                onChange={(e) =>
                                  updateParamAt(idx, { wildcard_prefix: e.target.value || undefined })
                                }
                                placeholder="e.g. mmh3/, qwen21/, pmp/"
                                className="font-mono text-[12px]"
                              />
                              {p.wildcard_prefix && (
                                <button
                                  type="button"
                                  onClick={() => updateParamAt(idx, { wildcard_prefix: undefined })}
                                  className="rounded-lg border border-border bg-bg-elev p-2 text-faint hover:text-text"
                                  title="Clear"
                                >
                                  <X size={12} />
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                        {p.type === "text" && effectiveRole(p, bypassGroupNames) !== "primary_prompt" && (
                          <div className="col-span-2">
                            <button
                              type="button"
                              onClick={() => setAsPrimaryPrompt(idx)}
                              className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent/10 px-2.5 py-1 text-[11px] font-semibold text-accent-hover hover:bg-accent/20"
                            >
                              <Sparkles size={11} /> {t.studioSetPrimaryPrompt}
                            </button>
                          </div>
                        )}
                        {p.type === "select" && (
                          <div className="col-span-2">
                            <Label>Options (one per line)</Label>
                            <TextArea
                              value={(p.options || []).join("\n")}
                              onChange={(e) =>
                                updateParamAt(idx, {
                                  options: e.target.value
                                    .split(/\r?\n/)
                                    .map((s) => s.trim())
                                    .filter(Boolean),
                                })
                              }
                              className="min-h-[64px] font-mono text-[11.5px]"
                            />
                          </div>
                        )}
                        <div className="col-span-2 rounded-lg border border-border/60 bg-bg-elev/40 px-2.5 py-1.5">
                          <button
                            type="button"
                            onClick={() => toggleAdvancedUid(uid)}
                            className="flex w-full items-center gap-1 text-left text-[10.5px] font-semibold text-muted hover:text-text"
                          >
                            {advOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                            <span>{t.studioAdvancedParam}</span>
                          </button>
                          {advOpen && (
                          <div className="mt-2 grid grid-cols-2 gap-2">
                            <div>
                              <Label>{t.studioKeyIdLabel}</Label>
                              <TextInput
                                value={p.key}
                                onChange={(e) => updateParamAt(idx, { key: e.target.value.replace(/\s+/g, "_") })}
                                className="font-mono text-[11.5px]"
                              />
                              {(draftMeta.parameters || []).some((o, oi) => oi !== idx && o.key === p.key) && (
                                <p className="mt-1 text-[10px] text-danger">{t.studioKeyDuplicate}</p>
                              )}
                            </div>
                            <div>
                              <Label>{t.studioTargetReadonly}</Label>
                              <div
                                title={p.target || "job"}
                                className="truncate rounded-lg border border-border bg-bg-elev/60 px-2.5 py-1.5 font-mono text-[11.5px] text-muted"
                              >
                                {p.target || "job"}
                              </div>
                              {(nodeAddress(p) || !p.target || p.target === "job") && bindingChoices.length > 0 && (
                                <Select
                                  value=""
                                  onChange={(e) => {
                                    if (e.target.value) updateParamAt(idx, { target: e.target.value });
                                  }}
                                  className="mt-1 text-[11px]"
                                >
                                  <option value="">{t.studioChangeBinding}</option>
                                  {bindingChoices.map((c) => (
                                    <option key={c.value} value={c.value}>
                                      {c.label}
                                    </option>
                                  ))}
                                </Select>
                              )}
                            </div>
                            {p.target === "prompt" && (
                              <label className="col-span-2 flex cursor-pointer items-center gap-2 text-[11.5px] text-text">
                                <input
                                  type="checkbox"
                                  checked={Boolean(p.prepend)}
                                  onChange={(e) =>
                                    updateParamAt(idx, { prepend: e.target.checked ? true : undefined })
                                  }
                                  className="accent-accent"
                                />
                                <span>{t.studioPrependPrompt}</span>
                              </label>
                            )}
                            {(p.type === "select" || p.type === "text") && (
                              <div>
                                <Label>{t.studioCastType}</Label>
                                <Select
                                  value={p.cast || ""}
                                  onChange={(e) => updateParamAt(idx, { cast: e.target.value || undefined })}
                                >
                                  <option value="">None</option>
                                  <option value="int">int</option>
                                  <option value="float">float</option>
                                </Select>
                              </div>
                            )}
                            {p.type === "select" && (
                              <div>
                                <Label>{t.studioSplits}</Label>
                                <TextInput
                                  value={(p.splits || []).join(", ")}
                                  onChange={(e) => {
                                    const arr = e.target.value
                                      .split(",")
                                      .map((s) => s.trim())
                                      .filter(Boolean);
                                    updateParamAt(idx, { splits: arr.length ? arr : undefined });
                                  }}
                                  placeholder="129:98:width, 129:98:height"
                                  className="font-mono text-[11px]"
                                />
                              </div>
                            )}
                          </div>
                          )}
                        </div>
                      </div>
                    </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Column 3: Live Preview */}
            <section className="flex min-h-0 flex-col overflow-hidden bg-bg-elev/30 lg:col-span-4">
              <div className="border-b border-border px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-muted">
                {t.studioPreviewTitle}
              </div>
              <div className="flex-1 overflow-y-auto p-4">
                <RecipeForm
                  client={client}
                  workflowId={draftMeta.id}
                  parameters={draftMeta.parameters || []}
                  values={previewValues}
                  setValue={(k, v) => setPreviewValues((prev) => ({ ...prev, [k]: v }))}
                  imageSlots={previewImages}
                  setImageSlots={setPreviewImages}
                  wildcardsVersion={wildcardsVersion}
                  onError={setErrorMsg}
                  selectedParamKey={selection?.paramKey ?? null}
                  onSelectParam={selectFromPreview}
                  scrollToParam={
                    selection && selection.source !== "preview" && selection.paramKey
                      ? { key: selection.paramKey, seq: selection.seq }
                      : null
                  }
                  directorConfig={draftMeta.director_config}
                />
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Revert Confirmation Modal */}
      {confirmRevertOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setConfirmRevertOpen(false)}
        >
          <div
            className="w-full max-w-md space-y-4 rounded-2xl border border-border-strong bg-panel p-5 shadow-[var(--shadow-pop)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-[14px] font-bold text-text">{t.studioRevertTitle}</div>
            <p className="text-[12.5px] leading-relaxed text-muted">{t.studioRevertDesc}</p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setConfirmRevertOpen(false)}>
                {t.cancel}
              </Button>
              <Button variant="danger" onClick={handleRevert}>
                {t.studioRevertConfirm}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Unsaved Changes Leave Guard Modal (3 options) */}
      {unsavedLeaveOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => {
            setUnsavedLeaveOpen(false);
            pendingLeaveActionRef.current = null;
          }}
        >
          <div
            className="w-full max-w-md space-y-4 rounded-2xl border border-border-strong bg-panel p-5 shadow-[var(--shadow-pop)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-[14px] font-bold text-text">{t.studioUnsavedLeaveTitle}</div>
            <p className="text-[12.5px] leading-relaxed text-muted">{t.studioUnsavedLeaveDesc}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="ghost"
                onClick={() => {
                  setUnsavedLeaveOpen(false);
                  pendingLeaveActionRef.current = null;
                }}
              >
                {t.studioKeepEditing}
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  setUnsavedLeaveOpen(false);
                  const action = pendingLeaveActionRef.current;
                  pendingLeaveActionRef.current = null;
                  hasUnsavedChangesRef.current = false;
                  clearRecoveryDraft(editingId);
                  if (action) void action();
                }}
              >
                {t.studioDiscardChanges}
              </Button>
              <Button
                variant="primary"
                disabled={busy}
                onClick={async () => {
                  setUnsavedLeaveOpen(false);
                  const ok = await handleSave(false);
                  if (ok) {
                    const action = pendingLeaveActionRef.current;
                    pendingLeaveActionRef.current = null;
                    hasUnsavedChangesRef.current = false;
                    if (action) void action();
                  } else {
                    pendingLeaveActionRef.current = null;
                  }
                }}
              >
                {t.studioSaveAndContinue}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Custom Workflow Confirmation Modal */}
      {confirmDeleteId && deleteTargetWf && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setConfirmDeleteId(null)}
        >
          <div
            className="w-full max-w-md space-y-4 rounded-2xl border border-border-strong bg-panel p-5 shadow-[var(--shadow-pop)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-[14px] font-bold text-text">
              Delete "{deleteTargetWf.name}"?
            </div>
            {deleteTargetWf.remote_source_path && (
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-bg-elev p-2.5 text-[12px] text-muted">
                <input
                  type="checkbox"
                  checked={deleteAlsoRemote}
                  onChange={(e) => setDeleteAlsoRemote(e.target.checked)}
                  className="accent-danger"
                />
                <span>
                  {t.studioDeleteRemoteConfirm} ({deleteTargetWf.remote_source_path})
                </span>
              </label>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setConfirmDeleteId(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                disabled={busy}
                onClick={() => void handleDeleteCustom(confirmDeleteId, deleteAlsoRemote)}
              >
                {t.studioDelete}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Remote Comfy.org Workflow Confirmation Modal */}
      {confirmRemotePath && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setConfirmRemotePath(null)}
        >
          <div
            className="w-full max-w-md space-y-4 rounded-2xl border border-border-strong bg-panel p-5 shadow-[var(--shadow-pop)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-[14px] font-bold text-text">
              Delete remote workflow on Comfy.org?
            </div>
            <div className="font-mono text-[12px] text-muted">{confirmRemotePath}</div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setConfirmRemotePath(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                disabled={busy}
                onClick={() => void handleDeleteRemoteOnly(confirmRemotePath)}
              >
                {t.studioDelete}
              </Button>
            </div>
          </div>
        </div>
      )}
      <UpstreamV1ImportModal
        open={upstreamV1ModalOpen}
        client={client}
        onClose={() => setUpstreamV1ModalOpen(false)}
        onApplied={(res, opts) => {
          onWorkflowsChanged();
          if (opts?.keepOpen) return;
          if (res.v2_meta?.id) {
            setSourceTab("custom");
            void loadExistingInStudio(res.v2_meta.id);
          } else if (res.v1_meta?.id) {
            setSourceTab("clone");
            setStatusMsg(`Imported V1 workflow ${res.v1_meta.id}`);
          }
        }}
        onOpenWorkflow={(id) => {
          setSourceTab("custom");
          void loadExistingInStudio(id);
        }}
      />
    </div>
  );
}
