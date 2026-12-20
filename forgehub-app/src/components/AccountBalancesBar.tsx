import clsx from "clsx";
import { ExternalLink, RefreshCw } from "lucide-react";
import type { AccountBalancesResponse, BalanceProvider, ForgehubBridge } from "../api";
import { format, useT } from "../i18n";

interface Props {
  balances: AccountBalancesResponse | null;
  refreshingProvider?: "all" | BalanceProvider | null;
  onRefresh: (provider?: BalanceProvider) => void;
  compact?: boolean;
  activePodCostPerHr?: number | null;
}

function openExternalUrl(url: string) {
  const bridge = (window as unknown as { forgehub?: ForgehubBridge }).forgehub;
  if (bridge?.openExternal) {
    void bridge.openExternal(url);
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

function formatCompactChars(chars: number): string {
  if (chars >= 1000) {
    return `${Math.round(chars / 1000)}k`;
  }
  return String(chars);
}

export default function AccountBalancesBar({ balances, refreshingProvider = null, onRefresh, compact = false, activePodCostPerHr = null }: Props) {
  const t = useT();
  if (!balances) return null;

  const { runpod, comfy_cloud: comfy, google_translate: gtrans } = balances;
  const showRunpod = runpod.configured;
  const showComfy = comfy.configured;
  const showGTrans = gtrans.configured && (gtrans.active || gtrans.monthly_chars_used > 0);

  if (!showRunpod && !showComfy && !showGTrans) {
    return null;
  }

  const isRefreshing = (provider: BalanceProvider) =>
    refreshingProvider === "all" || refreshingProvider === provider;

  const buttonBase = compact
    ? "inline-flex h-5 items-center gap-1 whitespace-nowrap rounded px-2 py-0 text-[11px] font-medium tabular-nums transition-colors"
    : "inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-[11px] font-medium tabular-nums transition-colors";

  return (
    <div className={clsx("flex items-center", compact ? "gap-1 border-l border-border/70 pl-2" : "gap-1.5")}>
      {showRunpod && (
        <button
          type="button"
          onClick={() => onRefresh("runpod")}
          disabled={isRefreshing("runpod")}
          title={
            runpod.available && runpod.balance_usd !== null
              ? `${format(t.balanceRunpodTooltip, runpod.billing_mode || "PREPAID")}${
                  activePodCostPerHr && activePodCostPerHr > 0
                    ? ` · ~${(runpod.balance_usd / activePodCostPerHr).toFixed(1)}h`
                    : ""
                }`
              : runpod.error || t.balanceUnavailable
          }
          className={clsx(
            buttonBase,
            runpod.available && runpod.balance_usd !== null
              ? runpod.balance_usd < 1
                ? compact
                  ? "bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                  : "border-rose-500/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                : runpod.balance_usd < 5
                  ? compact
                    ? "bg-amber-400/10 text-amber-200 hover:bg-amber-400/20"
                    : "border-amber-400/40 bg-amber-400/10 text-amber-200 hover:bg-amber-400/20"
                  : compact
                    ? "bg-transparent text-muted hover:bg-panel-hover hover:text-text"
                    : "border-border bg-panel text-muted hover:border-border-strong hover:text-text"
              : compact
                ? "bg-transparent text-faint hover:bg-panel-hover hover:text-muted"
                : "border-border bg-panel text-faint hover:border-border-strong hover:text-muted",
          )}
        >
          <span className="font-semibold">RunPod</span>
          <span>
            {runpod.available && runpod.balance_usd !== null
              ? `$${runpod.balance_usd.toFixed(2)}`
              : "—"}
          </span>
          {runpod.available && runpod.balance_usd !== null && activePodCostPerHr && activePodCostPerHr > 0 && (
            <span className="text-[10px] opacity-75">
              (~{(runpod.balance_usd / activePodCostPerHr).toFixed(1)}h)
            </span>
          )}
          {isRefreshing("runpod") && <RefreshCw size={10} className="animate-spin opacity-70" />}
        </button>
      )}

      {showComfy && (
        comfy.available && comfy.credits !== null ? (
          <button
            type="button"
            onClick={() => onRefresh("comfy_cloud")}
            disabled={isRefreshing("comfy_cloud")}
            title={
              typeof comfy.usd === "number"
                ? `${t.balanceComfyCreditsTooltip} (~$${comfy.usd.toFixed(2)})`
                : t.balanceComfyCreditsTooltip
            }
            className={clsx(
              buttonBase,
              compact
                ? "bg-transparent text-muted hover:bg-panel-hover hover:text-text"
                : "border-border bg-panel text-muted hover:border-border-strong hover:text-text",
            )}
          >
            <span className="font-semibold">Comfy</span>
            <span>{Math.round(comfy.credits).toLocaleString()}</span>
            {isRefreshing("comfy_cloud") && <RefreshCw size={10} className="animate-spin opacity-70" />}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => openExternalUrl(comfy.portal_url || "https://platform.comfy.org")}
            title={t.balanceComfyPortalTooltip}
            className={clsx(
              buttonBase,
              compact
                ? "bg-transparent text-muted hover:bg-panel-hover hover:text-text"
                : "border-border bg-panel text-muted hover:border-border-strong hover:text-text",
            )}
          >
            <span className="font-semibold">Comfy.org</span>
            <ExternalLink size={10} className="opacity-75" />
          </button>
        )
      )}

      {showGTrans && (
        <button
          type="button"
          onClick={() => onRefresh("google_translate")}
          disabled={isRefreshing("google_translate")}
          title={
            gtrans.monthly_chars_used > gtrans.free_tier_chars
              ? format(
                  t.balanceGTranslateOverTooltip,
                  gtrans.monthly_chars_used.toLocaleString(),
                  gtrans.estimated_cost_usd.toFixed(2),
                )
              : format(t.balanceGTranslateTooltip, gtrans.monthly_chars_used.toLocaleString())
          }
          className={clsx(
            buttonBase,
            gtrans.monthly_chars_used > gtrans.free_tier_chars
              ? compact
                ? "bg-amber-400/10 text-amber-200 hover:bg-amber-400/20"
                : "border-amber-400/40 bg-amber-400/10 text-amber-200 hover:bg-amber-400/20"
              : gtrans.monthly_chars_used >= gtrans.free_tier_chars * 0.8
                ? compact
                  ? "bg-amber-400/5 text-amber-200 hover:bg-amber-400/15"
                  : "border-amber-400/30 bg-amber-400/5 text-amber-200 hover:bg-amber-400/15"
                : compact
                  ? "bg-transparent text-muted hover:bg-panel-hover hover:text-text"
                  : "border-border bg-panel text-muted hover:border-border-strong hover:text-text",
          )}
        >
          <span className="font-semibold">GTrans</span>
          <span>
            {gtrans.monthly_chars_used > gtrans.free_tier_chars
              ? `~$${gtrans.estimated_cost_usd.toFixed(2)}`
              : `${formatCompactChars(gtrans.monthly_chars_used)}/500k`}
          </span>
          {isRefreshing("google_translate") && <RefreshCw size={10} className="animate-spin opacity-70" />}
        </button>
      )}
    </div>
  );
}
