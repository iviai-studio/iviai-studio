import clsx from "clsx";
import { Braces, Eye, EyeOff, History, Images, Languages, Layers, MessageSquare, Server, Settings } from "lucide-react";
import type { KeyboardEvent } from "react";
import { useT } from "../i18n";
import { VideoEditorIcon, WorkflowStudioIcon } from "./ModeIcons";

export type AppMode = "workflows" | "translate" | "outputs" | "history" | "editor" | "wildcards" | "studio" | "runpod";

const MODE_ORDER: AppMode[] = ["workflows", "translate", "outputs", "history", "editor", "wildcards", "studio", "runpod"];

interface Props {
  mode: AppMode;
  onChange: (mode: AppMode) => void;
  favoritesCount?: number;
  editorCount?: number;
  outputsCompactOpen?: boolean;
  onToggleOutputsCompact?: () => void;
  wildcardsOpen?: boolean;
  onOpenWildcards?: () => void;
  chatOpen?: boolean;
  onToggleChat?: () => void;
  outputsHidden?: boolean;
  onToggleOutputsHidden?: () => void;
  activeJobsCount?: number;
  historyOpen?: boolean;
  onToggleHistory?: () => void;
  settingsOpen?: boolean;
  onOpenSettings?: () => void;
}

interface RailItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  active: boolean;
  isWorkspaceMode?: boolean;
  badge?: number;
  badgeTone?: "amber" | "accent";
  onClick: () => void;
}

export default function ModeSwitcher({
  mode,
  onChange,
  favoritesCount,
  editorCount,
  outputsCompactOpen = false,
  onToggleOutputsCompact,
  wildcardsOpen = false,
  onOpenWildcards,
  chatOpen = false,
  onToggleChat,
  outputsHidden = false,
  onToggleOutputsHidden,
  activeJobsCount = 0,
  historyOpen = false,
  onToggleHistory,
  settingsOpen = false,
  onOpenSettings,
}: Props) {
  const t = useT();

  const handleTabKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const idx = MODE_ORDER.indexOf(mode);
    const delta = e.key === "ArrowDown" ? 1 : -1;
    const nextIdx = (idx + delta + MODE_ORDER.length) % MODE_ORDER.length;
    onChange(MODE_ORDER[nextIdx]);
  };

  const topItems: RailItem[] = [
    {
      id: "workflows",
      label: `${t.modeWorkflows} (Alt+W)`,
      icon: <Layers size={19} />,
      active: mode === "workflows",
      isWorkspaceMode: true,
      onClick: () => onChange("workflows"),
    },
    {
      id: "translate",
      label: `${t.translatorTitle} (Alt+T)`,
      icon: <Languages size={19} />,
      active: mode === "translate",
      isWorkspaceMode: true,
      onClick: () => onChange("translate"),
    },
    {
      id: "outputs",
      label: `${t.modeOutputs} (Alt+O)`,
      icon: <Images size={19} />,
      active: mode === "outputs" || outputsCompactOpen,
      isWorkspaceMode: true,
      badge:
        typeof favoritesCount === "number" && favoritesCount > 0 && mode !== "outputs" && !outputsCompactOpen
          ? favoritesCount
          : undefined,
      badgeTone: "amber",
      onClick: () => {
        if (outputsCompactOpen && onToggleOutputsCompact) {
          onToggleOutputsCompact();
          return;
        }
        onChange("outputs");
      },
    },
    {
      id: "history",
      label: `${t.jobsHistory} (Alt+J)`,
      icon: <History size={19} />,
      active: mode === "history" || historyOpen,
      isWorkspaceMode: true,
      badge: activeJobsCount > 0 ? activeJobsCount : undefined,
      badgeTone: "accent",
      onClick: () => {
        if (historyOpen && onToggleHistory) {
          onToggleHistory();
          return;
        }
        onChange("history");
      },
    },
  ];

  if (onToggleChat) {
    topItems.push({
      id: "chat",
      label: `${t.promptAssist} (Alt+C)`,
      icon: <MessageSquare size={19} />,
      active: chatOpen,
      isWorkspaceMode: false,
      onClick: onToggleChat,
    });
  }

  topItems.push({
    id: "editor",
    label: `${t.modeEditor} (Alt+V)`,
    icon: <VideoEditorIcon size={19} />,
    active: mode === "editor",
    isWorkspaceMode: true,
    badge: typeof editorCount === "number" && editorCount > 0 && mode !== "editor" ? editorCount : undefined,
    badgeTone: "accent",
    onClick: () => onChange("editor"),
  });

  const bottomItems: RailItem[] = [];

  if (onOpenWildcards) {
    bottomItems.push({
      id: "wildcards",
      label: `${t.wildcardsManager} (Alt+M)`,
      icon: <Braces size={19} />,
      active: mode === "wildcards" || wildcardsOpen,
      isWorkspaceMode: true,
      onClick: onOpenWildcards,
    });
  }

  bottomItems.push({
    id: "runpod",
    label: `${t.modeRunpod} (Alt+R)`,
    icon: <Server size={19} />,
    active: mode === "runpod",
    isWorkspaceMode: true,
    onClick: () => onChange("runpod"),
  });

  bottomItems.push({
    id: "studio",
    label: `${t.modeStudio} (Alt+S)`,
    icon: <WorkflowStudioIcon size={19} />,
    active: mode === "studio",
    isWorkspaceMode: true,
    onClick: () => onChange("studio"),
  });

  if (onToggleOutputsHidden) {
    bottomItems.push({
      id: "outputs-visibility",
      label: `${outputsHidden ? t.showOutputs : t.hideOutputs} (Alt+H)`,
      icon: outputsHidden ? <EyeOff size={19} /> : <Eye size={19} />,
      active: outputsHidden,
      isWorkspaceMode: false,
      onClick: onToggleOutputsHidden,
    });
  }

  if (onOpenSettings) {
    bottomItems.push({
      id: "settings",
      label: `${t.settings} (Alt+E)`,
      icon: <Settings size={19} />,
      active: settingsOpen,
      isWorkspaceMode: false,
      onClick: onOpenSettings,
    });
  }

  const renderItem = (item: RailItem) => (
    <button
      key={item.id}
      type="button"
      role={item.isWorkspaceMode ? "tab" : undefined}
      aria-selected={item.isWorkspaceMode ? item.active : undefined}
      aria-pressed={!item.isWorkspaceMode ? item.active : undefined}
      aria-label={item.label}
      title={item.label}
      onClick={item.onClick}
      className={clsx(
        "group relative flex h-10 w-10 items-center justify-center rounded-xl transition-all duration-150",
        item.active
          ? "bg-accent/18 text-accent-hover ring-1 ring-accent/50 shadow-[0_0_12px_rgb(124_92_255/0.18)]"
          : "text-muted hover:bg-panel-hover hover:text-text",
      )}
    >
      {item.active && item.isWorkspaceMode && (
        <span
          aria-hidden="true"
          className="absolute -left-[6px] top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-accent"
        />
      )}
      {item.icon}
      {typeof item.badge === "number" && (
        <span
          aria-hidden="true"
          className={clsx(
            "absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-mono text-[9px] font-bold",
            item.badgeTone === "amber"
              ? "bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/40"
              : "bg-accent text-white",
          )}
        >
          {item.badge}
        </span>
      )}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-[calc(100%+10px)] top-1/2 z-50 -translate-y-1/2 whitespace-nowrap rounded-md border border-border-strong bg-panel px-2.5 py-1 text-[11px] font-medium text-text opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        {item.label}
      </span>
    </button>
  );

  return (
    <aside
      aria-label="Workspace mode"
      className="relative z-50 flex h-full w-[52px] shrink-0 select-none flex-col items-center border-r border-border bg-bg-elev/90 py-2.5"
    >
      <div title={`IVIai Studio — ${t.tagline}`} className="flex items-center justify-center">
        <img
          src="./logo.png"
          alt="IVIai Studio"
          className="h-8 w-8 rounded-lg object-cover ring-1 ring-border-strong shadow-[0_0_16px_rgb(124_92_255/0.15)]"
        />
      </div>

      <div className="my-2.5 h-px w-7 bg-border" />

      <div
        role="tablist"
        aria-label="Workspace mode"
        aria-orientation="vertical"
        onKeyDown={handleTabKeyDown}
        className="flex flex-col items-center gap-1.5"
      >
        {topItems.map(renderItem)}
      </div>

      {bottomItems.length > 0 && (
        <div className="mt-auto flex flex-col items-center gap-1.5 border-t border-border/70 pt-2">
          {bottomItems.map(renderItem)}
        </div>
      )}
    </aside>
  );
}
