import clsx from "clsx";
import { ChevronDown, ChevronRight, Clapperboard, Image as ImageIcon, Package, PanelLeftClose, Search, Star, Video } from "lucide-react";
import { useMemo, useState } from "react";
import type { Workflow } from "../api";
import { useT } from "../i18n";

const OUTPUT_ICONS: Record<string, React.ReactNode> = {
  video: <Video size={13} />,
  image: <ImageIcon size={13} />,
  audio: <Clapperboard size={13} />,
};

function isPublicEndpoint(w: Workflow): boolean {
  return Boolean(w.public_endpoint);
}

function isV2Workflow(w: Workflow): boolean {
  return (w.schema_version ?? 1) >= 2 || w.provider === "comfy_cloud";
}

function isV1Workflow(w: Workflow): boolean {
  return !isV2Workflow(w) && !isPublicEndpoint(w);
}

interface Props {
  workflows: Workflow[];
  selectedId: string;
  onSelect: (id: string) => void;
  favoriteIds: Set<string>;
  onToggleFavorite: (id: string) => void;
  favoritesOnly: boolean;
  onFavoritesOnlyChange: (value: boolean) => void;
  schemaFilter: "all" | "v2" | "v1";
  onSchemaFilterChange: (value: "all" | "v2" | "v1") => void;
  hideMigratedV1: boolean;
  onHideMigratedV1Change: (value: boolean) => void;
  collapsedGroups: Set<string>;
  onToggleGroup: (cat: string) => void;
  onCollapse?: () => void;
}

export default function Sidebar({
  workflows,
  selectedId,
  onSelect,
  favoriteIds,
  onToggleFavorite,
  favoritesOnly,
  onFavoritesOnlyChange,
  schemaFilter,
  onSchemaFilterChange,
  hideMigratedV1,
  onHideMigratedV1Change,
  collapsedGroups,
  onToggleGroup,
  onCollapse,
}: Props) {
  const t = useT();
  const [query, setQuery] = useState("");

  const migratedBaseIds = useMemo(
    () =>
      new Set(
        workflows
          .filter((w) => isV2Workflow(w) && Boolean(w.base_workflow_id))
          .map((w) => w.base_workflow_id as string),
      ),
    [workflows],
  );

  const { allCount, v2Count, v1Count } = useMemo(() => {
    let all = 0;
    let v2 = 0;
    let v1 = 0;
    for (const w of workflows) {
      const hiddenAsMigrated = hideMigratedV1 && isV1Workflow(w) && migratedBaseIds.has(w.id);
      if (!hiddenAsMigrated) all += 1;
      if (isV2Workflow(w) || isPublicEndpoint(w)) v2 += 1;
      if (isV1Workflow(w) && !hiddenAsMigrated) v1 += 1;
    }
    return { allCount: all, v2Count: v2, v1Count: v1 };
  }, [workflows, hideMigratedV1, migratedBaseIds]);

  const favoriteCount = useMemo(
    () => workflows.reduce((acc, w) => acc + (favoriteIds.has(w.id) ? 1 : 0), 0),
    [workflows, favoriteIds],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return workflows.filter((w) => {
      if (hideMigratedV1 && isV1Workflow(w) && migratedBaseIds.has(w.id)) return false;
      if (schemaFilter === "v2" && !(isV2Workflow(w) || isPublicEndpoint(w))) return false;
      if (schemaFilter === "v1" && !isV1Workflow(w)) return false;
      if (favoritesOnly && !favoriteIds.has(w.id)) return false;
      if (!q) return true;
      return `${w.name} ${w.category} ${(w.tags || []).join(" ")}`.toLowerCase().includes(q);
    });
  }, [workflows, query, favoritesOnly, favoriteIds, schemaFilter, hideMigratedV1, migratedBaseIds]);

  const grouped = useMemo(() => {
    const g: Record<string, Workflow[]> = {};
    for (const w of filtered) (g[w.category || "other"] ||= []).push(w);
    return g;
  }, [filtered]);

  return (
    <aside className="flex w-[290px] shrink-0 flex-col border-r border-border bg-bg-elev/70">
      <div className="flex h-[52px] shrink-0 items-center justify-between border-b border-border px-4">
        <h1 className="text-[13px] font-bold uppercase tracking-[0.08em] text-text">
          {t.modeWorkflows}
        </h1>
        <div className="flex items-center gap-1.5">
          <span className="rounded-md border border-border bg-panel px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-muted">
            {allCount}
          </span>
          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              title={`${t.collapseSidebar} (Ctrl+B)`}
              aria-label={t.collapseSidebar}
              className="rounded-md p-1 text-muted transition-colors hover:bg-panel-hover hover:text-text"
            >
              <PanelLeftClose size={14} />
            </button>
          )}
        </div>
      </div>
      <div className="border-b border-border px-4 py-3">
        <div className="flex items-center gap-1.5">
          <div className="relative min-w-0 flex-1">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.searchWorkflows}
              className="w-full rounded-lg border border-border bg-panel py-1.5 pl-8 pr-3 text-[12px] text-text outline-none transition-all placeholder:text-faint hover:border-border-strong focus:border-accent/70 focus:shadow-[var(--shadow-glow)]"
            />
          </div>
          <button
            type="button"
            onClick={() => onFavoritesOnlyChange(!favoritesOnly)}
            aria-pressed={favoritesOnly}
            aria-label={t.favoritesOnly}
            title={`${t.favoritesOnly} (${favoriteCount})`}
            className={clsx(
              "shrink-0 rounded-lg border px-2 py-1.5 transition-colors",
              favoritesOnly
                ? "border-amber-400/50 bg-amber-400/15 text-amber-400"
                : "border-border bg-panel text-faint hover:border-border-strong hover:text-text",
            )}
          >
            <Star size={14} className={favoritesOnly ? "fill-amber-400" : ""} />
          </button>
        </div>
        <div className="mt-2.5 grid grid-cols-3 gap-1 rounded-lg border border-border bg-panel p-0.5">
          {([
            { id: "all", label: t.filterAll, count: allCount },
            { id: "v2", label: t.filterV2, count: v2Count },
            { id: "v1", label: t.filterV1, count: v1Count },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSchemaFilterChange(tab.id)}
              className={clsx(
                "flex items-center justify-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors",
                schemaFilter === tab.id
                  ? "bg-accent/18 text-text ring-1 ring-accent/40"
                  : "text-muted hover:text-text",
              )}
            >
              <span>{tab.label}</span>
              <span className="font-mono text-[10px] text-faint">{tab.count}</span>
            </button>
          ))}
        </div>
        {migratedBaseIds.size > 0 && schemaFilter !== "v2" && (
          <label className="mt-2 flex cursor-pointer select-none items-center gap-2 rounded-lg px-1 py-0.5 text-[11px] text-muted transition-colors hover:text-text">
            <input
              type="checkbox"
              checked={hideMigratedV1}
              onChange={(e) => onHideMigratedV1Change(e.target.checked)}
              className="h-3.5 w-3.5 cursor-pointer rounded border-border-strong bg-panel accent-accent"
            />
            <span className="min-w-0 flex-1 truncate">{t.hideMigratedV1}</span>
          </label>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        {Object.entries(grouped).map(([cat, list]) => (
          <div key={cat} className="mb-3">
            <button
              onClick={() => onToggleGroup(cat)}
              className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-faint transition-colors hover:text-muted"
            >
              {collapsedGroups.has(cat) && !query.trim() ? <ChevronRight size={11} /> : <ChevronDown size={11} />}
              {OUTPUT_ICONS[list[0]?.outputs?.[0] || ""] ?? <Package size={13} />}
              {(t.categories as Record<string, string>)[cat] ?? cat}
              <span className="ml-auto rounded-md border border-border bg-panel px-1.5 text-[10px] text-muted">
                {list.length}
              </span>
            </button>
            {!(collapsedGroups.has(cat) && !query.trim()) && list.map((w) => {
              const isFav = favoriteIds.has(w.id);
              return (
                <div
                  key={w.id}
                  className={clsx(
                    "group relative mb-0.5 flex items-center rounded-lg transition-all duration-150",
                    w.id === selectedId
                      ? "bg-accent/12 text-text shadow-[inset_0_1px_0_rgb(255_255_255/0.04)] ring-1 ring-accent/50"
                      : "text-muted hover:bg-panel-hover hover:text-text",
                  )}
                >
                  {w.id === selectedId && (
                    <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-gradient-to-b from-accent-hover to-magenta shadow-[0_0_8px_rgb(124_92_255/0.6)]" />
                  )}
                  <button
                    type="button"
                    onClick={() => onSelect(w.id)}
                    className="min-w-0 flex-1 py-2 pl-3 pr-1 text-left"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="min-w-0 flex-1 truncate text-[13px] font-medium leading-tight">{w.name}</span>
                      {w.public_endpoint && (
                        <span className="shrink-0 rounded border border-emerald-400/35 bg-emerald-400/10 px-1 py-0.2 text-[9px] font-semibold uppercase tracking-wide text-emerald-300">
                          PE
                        </span>
                      )}
                      {w.provider === "comfy_cloud" && (
                        <span className="shrink-0 rounded border border-sky-400/30 bg-sky-400/10 px-1 py-0.2 text-[9px] font-semibold uppercase tracking-wide text-sky-300">
                          Comfy
                        </span>
                      )}
                      {!w.public_endpoint && w.provider !== "comfy_cloud" && (w.schema_version ?? 1) >= 2 && (
                        <span className="shrink-0 rounded border border-accent/35 bg-accent/10 px-1 py-0.2 text-[9px] font-semibold uppercase tracking-wide text-accent-hover">
                          V2
                        </span>
                      )}
                      {!w.public_endpoint && w.provider !== "comfy_cloud" && (w.schema_version ?? 1) < 2 && (
                        <span className="shrink-0 rounded border border-amber-400/30 bg-amber-400/10 px-1 py-0.2 text-[9px] font-semibold uppercase tracking-wide text-amber-300">
                          V1
                        </span>
                      )}
                    </div>
                    {w.description && (
                      <div className="mt-0.5 line-clamp-1 text-[11px] text-faint">{w.description}</div>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(w.id);
                    }}
                    title={isFav ? t.removeFavorite : t.addFavorite}
                    aria-label={isFav ? t.removeFavorite : t.addFavorite}
                    aria-pressed={isFav}
                    className={clsx(
                      "mr-1.5 shrink-0 rounded-md p-1.5 transition-all",
                      isFav
                        ? "text-amber-400 hover:bg-amber-400/10"
                        : "text-faint opacity-0 hover:bg-panel hover:text-text group-hover:opacity-100 focus-visible:opacity-100",
                    )}
                  >
                    <Star size={13} className={isFav ? "fill-current" : ""} />
                  </button>
                </div>
              );
            })}
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="px-3 py-8 text-center text-[12px] text-faint">
            <div>{favoritesOnly && favoriteCount === 0 ? t.noFavoriteWorkflows : t.noWorkflows}</div>
            {favoritesOnly && (
              <button
                type="button"
                onClick={() => onFavoritesOnlyChange(false)}
                className="mt-2.5 rounded-md border border-accent/40 bg-accent/10 px-2.5 py-1 text-[11px] font-medium text-accent transition-colors hover:bg-accent/20"
              >
                {t.showAllWorkflows}
              </button>
            )}
          </div>
        )}
      </div>

    </aside>
  );
}
