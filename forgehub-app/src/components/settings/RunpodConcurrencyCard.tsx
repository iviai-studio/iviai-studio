import { AlertTriangle, Cpu, Play, RefreshCw, RotateCw, Server, Square, Trash2 } from "lucide-react";
import { useState } from "react";
import type { PodActionType } from "../../api";
import { format, useT } from "../../i18n";
import { Badge, Button, Select, TextInput } from "../ui";

interface Props {
  endpointId: string;
  endpointKind: "serverless" | "pod" | "";
  hasApiKey: boolean;
  remoteWorkersMax: number | null;
  remoteWorkersMin: number | null;
  refreshingEndpoint: boolean;
  onRefreshEndpoint: () => void;
  batchConcurrency: number;
  batchConcurrencyInput: string;
  onBatchConcurrencyInputChange: (val: string) => void;
  onBatchConcurrencyBlur: () => void;
  onQuickSetBatchConcurrency: (val: number) => void;
  remoteWorkersInput: string;
  onRemoteWorkersInputChange: (val: string) => void;
  onRemoteWorkersBlur: () => void;
  remoteWorkersMinInput: string;
  onRemoteWorkersMinInputChange: (val: string) => void;
  idleTimeoutInput: string;
  onIdleTimeoutInputChange: (val: string) => void;
  execTimeoutSecInput: string;
  onExecTimeoutSecInputChange: (val: string) => void;
  scalerTypeInput: "QUEUE_DELAY" | "REQUEST_COUNT";
  onScalerTypeInputChange: (val: "QUEUE_DELAY" | "REQUEST_COUNT") => void;
  scalerValueInput: string;
  onScalerValueInputChange: (val: string) => void;
  inQueueCount: number | null;
  purgingQueue: boolean;
  onPurgeQueue: () => void;
  podStatus?: string;
  podCostPerHr?: number | null;
  podStopAt?: string | null;
  actingPod: boolean;
  onPodAction: (action: PodActionType) => void;
  onPodAutoStop: (hoursFromNow: number | null) => void;
  syncLocalOnRemoteApply: boolean;
  onSyncLocalOnRemoteApplyChange: (checked: boolean) => void;
  updatingRemoteWorkers: boolean;
  onApplyRemoteWorkers: () => void;
  workersMsg: string;
  workersErr: string;
}

export default function RunpodConcurrencyCard({
  endpointId,
  endpointKind,
  hasApiKey,
  remoteWorkersMax,
  remoteWorkersMin,
  refreshingEndpoint,
  onRefreshEndpoint,
  batchConcurrency,
  batchConcurrencyInput,
  onBatchConcurrencyInputChange,
  onBatchConcurrencyBlur,
  onQuickSetBatchConcurrency,
  remoteWorkersInput,
  onRemoteWorkersInputChange,
  onRemoteWorkersBlur,
  remoteWorkersMinInput,
  onRemoteWorkersMinInputChange,
  idleTimeoutInput,
  onIdleTimeoutInputChange,
  execTimeoutSecInput,
  onExecTimeoutSecInputChange,
  scalerTypeInput,
  onScalerTypeInputChange,
  scalerValueInput,
  onScalerValueInputChange,
  inQueueCount,
  purgingQueue,
  onPurgeQueue,
  podStatus,
  podCostPerHr,
  podStopAt,
  actingPod,
  onPodAction,
  onPodAutoStop,
  syncLocalOnRemoteApply,
  onSyncLocalOnRemoteApplyChange,
  updatingRemoteWorkers,
  onApplyRemoteWorkers,
  workersMsg,
  workersErr,
}: Props) {
  const t = useT();
  const [confirmPurge, setConfirmPurge] = useState(false);
  const trimmedEndpoint = endpointId.trim();
  const isPod = endpointKind === "pod" || /^https?:\/\//i.test(trimmedEndpoint);
  const isServerless = !!trimmedEndpoint && !isPod;
  const parsedRemote = parseInt(remoteWorkersInput, 10);
  const remoteInputValid = !Number.isNaN(parsedRemote) && parsedRemote >= 0 && parsedRemote <= 50;

  const applyPreset = (preset: "economy" | "interactive" | "batch") => {
    if (preset === "economy") {
      onRemoteWorkersMinInputChange("0");
      onRemoteWorkersInputChange("1");
      onIdleTimeoutInputChange("5");
    } else if (preset === "interactive") {
      onRemoteWorkersMinInputChange("1");
      onRemoteWorkersInputChange("2");
      onIdleTimeoutInputChange("120");
    } else {
      onRemoteWorkersMinInputChange("0");
      onRemoteWorkersInputChange("5");
      onScalerTypeInputChange("REQUEST_COUNT");
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-border bg-bg-elev/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
          <span className="flex h-5 w-5 items-center justify-center rounded-md border border-accent/40 bg-accent/15 text-accent">
            {isPod ? <Server size={11} /> : <Cpu size={11} />}
          </span>
          {t.runpodConcurrencySection}
        </div>
        <div className="flex items-center gap-2">
          {isPod && (
            <Badge tone="muted">{t.runpodModePod}</Badge>
          )}
          {isServerless && (
            <Badge tone="accent">
              {t.runpodModeServerless}
              {remoteWorkersMax != null ? ` · ${format(t.runpodRemoteWorkersBadge, remoteWorkersMax)}` : ""}
            </Badge>
          )}
          {isServerless && hasApiKey && (
            <button
              type="button"
              onClick={onRefreshEndpoint}
              disabled={refreshingEndpoint}
              className="flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline disabled:opacity-50"
            >
              <RefreshCw size={10} className={refreshingEndpoint ? "animate-spin" : ""} />
              {t.runpodCheckEndpoint}
            </button>
          )}
        </div>
      </div>

      {/* Local ForgeHub batch concurrency */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-panel px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="text-[12px] font-medium text-text">{t.batchConcurrencyLabel}</div>
          {isServerless && remoteWorkersMax != null && (
            <div className="mt-0.5 text-[10px] text-muted">
              {t.runpodRemoteWorkersLabel}: <strong className="font-mono text-text">{remoteWorkersMax}</strong>
              {remoteWorkersMin != null && ` (min ${remoteWorkersMin})`}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isServerless && remoteWorkersMax != null && remoteWorkersMax >= 1 && batchConcurrency !== remoteWorkersMax && (
            <button
              type="button"
              onClick={() => onQuickSetBatchConcurrency(Math.min(50, remoteWorkersMax))}
              className="rounded-md border border-accent/40 bg-accent/10 px-2 py-1 text-[10px] font-semibold text-accent-hover transition-colors hover:bg-accent/20"
            >
              {format(t.runpodMatchRemote, Math.min(50, remoteWorkersMax))}
            </button>
          )}
          {isPod && batchConcurrency > 1 && (
            <button
              type="button"
              onClick={() => onQuickSetBatchConcurrency(1)}
              className="rounded-md border border-warning/40 bg-warning/10 px-2 py-1 text-[10px] font-semibold text-warning transition-colors hover:bg-warning/20"
            >
              {t.runpodSetToOne}
            </button>
          )}
          <TextInput
            type="number"
            min={1}
            max={50}
            value={batchConcurrencyInput}
            onChange={(e) => onBatchConcurrencyInputChange(e.target.value)}
            onBlur={onBatchConcurrencyBlur}
            className="w-20 py-1 text-right font-mono text-[12px]"
          />
        </div>
      </div>

      {/* Contextual warnings */}
      {isPod && batchConcurrency > 1 && (
        <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-[11px] text-warning">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span>{t.runpodPodConcurrencyHint}</span>
        </div>
      )}

      {isServerless && remoteWorkersMax != null && batchConcurrency > remoteWorkersMax && (
        <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-[11px] text-warning">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span>{format(t.runpodAboveRemoteHint, batchConcurrency, remoteWorkersMax)}</span>
        </div>
      )}

      {isServerless && batchConcurrency >= 8 && (
        <div className="text-[10px] text-muted">
          {t.runpodHighConcurrencyHint}
        </div>
      )}

      {/* Level 2: Explicit remote Serverless config update */}
      {isServerless && (
        <div className="space-y-2.5 rounded-lg border border-border bg-panel/80 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-semibold text-text">{t.runpodRemoteScaleTitle}</div>
              <div className="mt-0.5 text-[10px] leading-relaxed text-muted">{t.runpodRemoteScaleHint}</div>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => applyPreset("economy")}
                className="rounded border border-border bg-panel px-2 py-0.5 text-[10px] text-muted hover:border-accent/40 hover:text-text"
              >
                {t.runpodPresetEconomy}
              </button>
              <button
                type="button"
                onClick={() => applyPreset("interactive")}
                className="rounded border border-border bg-panel px-2 py-0.5 text-[10px] text-muted hover:border-accent/40 hover:text-text"
              >
                {t.runpodPresetInteractive}
              </button>
              <button
                type="button"
                onClick={() => applyPreset("batch")}
                className="rounded border border-border bg-panel px-2 py-0.5 text-[10px] text-muted hover:border-accent/40 hover:text-text"
              >
                {t.runpodPresetBatch}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <label className="space-y-1 text-[10px] text-muted">
              <span>{t.runpodWorkersMinLabel}</span>
              <TextInput
                type="number"
                min={0}
                max={50}
                value={remoteWorkersMinInput}
                onChange={(e) => onRemoteWorkersMinInputChange(e.target.value)}
                disabled={updatingRemoteWorkers || !hasApiKey}
                className="w-full py-1 text-right font-mono text-[12px]"
              />
            </label>
            <label className="space-y-1 text-[10px] text-muted">
              <span>{t.runpodWorkersMaxLabel}</span>
              <TextInput
                type="number"
                min={0}
                max={50}
                value={remoteWorkersInput}
                onChange={(e) => onRemoteWorkersInputChange(e.target.value)}
                onBlur={onRemoteWorkersBlur}
                disabled={updatingRemoteWorkers || !hasApiKey}
                className="w-full py-1 text-right font-mono text-[12px]"
              />
            </label>
            <label className="space-y-1 text-[10px] text-muted">
              <span>{t.runpodIdleTimeoutLabel}</span>
              <TextInput
                type="number"
                min={1}
                max={3600}
                value={idleTimeoutInput}
                onChange={(e) => onIdleTimeoutInputChange(e.target.value)}
                disabled={updatingRemoteWorkers || !hasApiKey}
                className="w-full py-1 text-right font-mono text-[12px]"
              />
            </label>
            <label className="space-y-1 text-[10px] text-muted">
              <span>{t.runpodExecTimeoutLabel}</span>
              <TextInput
                type="number"
                min={10}
                max={86400}
                value={execTimeoutSecInput}
                onChange={(e) => onExecTimeoutSecInputChange(e.target.value)}
                disabled={updatingRemoteWorkers || !hasApiKey}
                className="w-full py-1 text-right font-mono text-[12px]"
              />
            </label>
            <label className="space-y-1 text-[10px] text-muted">
              <span>{t.runpodScalerTypeLabel}</span>
              <Select
                value={scalerTypeInput}
                onChange={(e) => onScalerTypeInputChange(e.target.value as "QUEUE_DELAY" | "REQUEST_COUNT")}
                disabled={updatingRemoteWorkers || !hasApiKey}
                className="w-full py-1 text-[11px]"
              >
                <option value="QUEUE_DELAY">QUEUE_DELAY</option>
                <option value="REQUEST_COUNT">REQUEST_COUNT</option>
              </Select>
            </label>
            <label className="space-y-1 text-[10px] text-muted">
              <span>{t.runpodScalerValueLabel}</span>
              <TextInput
                type="number"
                min={1}
                value={scalerValueInput}
                onChange={(e) => onScalerValueInputChange(e.target.value)}
                disabled={updatingRemoteWorkers || !hasApiKey}
                className="w-full py-1 text-right font-mono text-[12px]"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              type="button"
              variant="ghost"
              disabled={updatingRemoteWorkers || !hasApiKey || !remoteInputValid}
              onClick={onApplyRemoteWorkers}
              className="border-accent/50 bg-accent/10 px-3 py-1.5 text-[11px] text-accent-hover hover:bg-accent/20"
            >
              {updatingRemoteWorkers ? t.runpodApplyingConfig : t.runpodApplyConfig}
            </Button>

            {!confirmPurge ? (
              <Button
                type="button"
                variant="ghost"
                disabled={purgingQueue || !hasApiKey}
                onClick={() => setConfirmPurge(true)}
                className="ml-auto border-danger/40 bg-danger/10 px-2.5 py-1.5 text-[11px] text-danger hover:bg-danger/20"
              >
                <Trash2 size={12} />
                {t.runpodPurgeQueue}
                {inQueueCount != null ? ` (${inQueueCount})` : ""}
              </Button>
            ) : (
              <div className="ml-auto flex items-center gap-1.5 rounded-md border border-danger/40 bg-danger/10 px-2 py-1 text-[11px] text-danger">
                <span>{format(t.runpodPurgeQueueConfirm, inQueueCount ?? 0)}</span>
                <button
                  type="button"
                  disabled={purgingQueue}
                  onClick={() => {
                    setConfirmPurge(false);
                    onPurgeQueue();
                  }}
                  className="rounded bg-danger px-2 py-0.5 text-[10px] font-semibold text-white hover:opacity-90"
                >
                  OK
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmPurge(false)}
                  className="rounded border border-border px-1.5 py-0.5 text-[10px] text-muted hover:text-text"
                >
                  ×
                </button>
              </div>
            )}
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-[11px] text-muted">
            <input
              type="checkbox"
              checked={syncLocalOnRemoteApply}
              onChange={(e) => onSyncLocalOnRemoteApplyChange(e.target.checked)}
              disabled={updatingRemoteWorkers}
              className="accent-[var(--color-accent)]"
            />
            <span>{t.runpodSyncLocalCheckbox}</span>
          </label>

          {workersMsg && (
            <div className="rounded-md bg-success/10 px-2.5 py-1.5 text-[11px] text-success">
              {workersMsg}
            </div>
          )}
          {workersErr && (
            <div className="rounded-md bg-danger/10 px-2.5 py-1.5 text-[11px] text-danger">
              {workersErr}
            </div>
          )}
        </div>
      )}

      {/* Pod lifecycle & auto-stop control */}
      {isPod && (
        <div className="space-y-2.5 rounded-lg border border-border bg-panel/80 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] font-semibold text-text">{t.runpodPodControlTitle}</div>
            <div className="flex items-center gap-2 text-[10px] text-muted">
              {podStatus && <Badge tone="muted">{podStatus}</Badge>}
              {podCostPerHr != null && <span className="font-mono">${podCostPerHr.toFixed(2)}/h</span>}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="ghost"
              disabled={actingPod || !hasApiKey}
              onClick={() => onPodAction("start")}
              className="border-success/40 bg-success/10 px-2.5 py-1 text-[11px] text-success hover:bg-success/20"
            >
              <Play size={11} />
              {t.runpodPodStart}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={actingPod || !hasApiKey}
              onClick={() => onPodAction("stop")}
              className="border-danger/40 bg-danger/10 px-2.5 py-1 text-[11px] text-danger hover:bg-danger/20"
            >
              <Square size={11} />
              {t.runpodPodStop}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={actingPod || !hasApiKey}
              onClick={() => onPodAction("restart")}
              className="border-border bg-panel px-2.5 py-1 text-[11px] text-text hover:bg-panel-hover"
            >
              <RotateCw size={11} />
              {t.runpodPodRestart}
            </Button>

            <div className="ml-auto flex items-center gap-1 text-[10px] text-muted">
              <span>{t.runpodPodAutoStop}:</span>
              <button
                type="button"
                disabled={actingPod || !hasApiKey}
                onClick={() => onPodAutoStop(1)}
                className="rounded border border-border bg-panel px-1.5 py-0.5 hover:text-text"
              >
                +1h
              </button>
              <button
                type="button"
                disabled={actingPod || !hasApiKey}
                onClick={() => onPodAutoStop(2)}
                className="rounded border border-border bg-panel px-1.5 py-0.5 hover:text-text"
              >
                +2h
              </button>
              {podStopAt && (
                <button
                  type="button"
                  disabled={actingPod || !hasApiKey}
                  onClick={() => onPodAutoStop(null)}
                  className="rounded border border-amber-400/40 bg-amber-400/10 px-1.5 py-0.5 text-amber-300"
                >
                  {t.runpodPodClearAutoStop}
                </button>
              )}
            </div>
          </div>

          {workersMsg && (
            <div className="rounded-md bg-success/10 px-2.5 py-1.5 text-[11px] text-success">
              {workersMsg}
            </div>
          )}
          {workersErr && (
            <div className="rounded-md bg-danger/10 px-2.5 py-1.5 text-[11px] text-danger">
              {workersErr}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
