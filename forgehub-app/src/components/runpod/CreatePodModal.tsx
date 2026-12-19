import { useState } from "react";
import { X } from "lucide-react";
import type { ForgeHubClient } from "../../api";
import { Button, TextInput } from "../ui";

interface Props {
  open: boolean;
  client: ForgeHubClient;
  defaultCpuMaintenance?: boolean;
  onClose: () => void;
  onCreated: () => void;
}

export default function CreatePodModal({
  open,
  client,
  defaultCpuMaintenance = false,
  onClose,
  onCreated,
}: Props) {
  const [name, setName] = useState(defaultCpuMaintenance ? "forgehub-cpu-maintenance" : "forgehub-gpu-pod");
  const [imageName, setImageName] = useState("ghcr.io/marcoscmonteiro/runpod-forgehub:latest");
  const [cpuMode, setCpuMode] = useState(defaultCpuMaintenance);
  const [gpuTypeId, setGpuTypeId] = useState("NVIDIA RTX A6000");
  const [networkVolumeId, setNetworkVolumeId] = useState("");
  const [profiles, setProfiles] = useState("core,mmh3");
  const [readOnly, setReadOnly] = useState(!defaultCpuMaintenance);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  if (!open) return null;

  const handleSubmit = async () => {
    setSaving(true);
    setErr("");
    try {
      const spec: Record<string, unknown> = {
        name: name.trim() || "forgehub-pod",
        imageName: imageName.trim(),
        ports: ["8000/http", "8188/http", "22/tcp"],
        env: {
          MODEL_PROFILES: profiles.trim() || "core,mmh3",
          VOLUME_READ_ONLY: readOnly ? "true" : "false",
        },
      };
      if (cpuMode) {
        spec.computeType = "CPU";
      } else {
        spec.gpuTypeIds = [gpuTypeId.trim() || "NVIDIA RTX A6000"];
        spec.gpuCount = 1;
      }
      if (networkVolumeId.trim()) {
        spec.networkVolumeId = networkVolumeId.trim();
      }
      await client.createRunpodPod(spec);
      onCreated();
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md space-y-3 rounded-2xl border border-border-strong bg-bg-elev p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-[14px] font-semibold text-text">
            {cpuMode ? "Create CPU Maintenance Pod" : "Create RunPod Pod"}
          </h2>
          <button type="button" onClick={onClose} className="text-muted hover:text-text">
            <X size={16} />
          </button>
        </div>

        <div className="space-y-2 text-[11px]">
          <label className="block space-y-1">
            <span className="text-muted">Name</span>
            <TextInput value={name} onChange={(e) => setName(e.target.value)} className="w-full" />
          </label>
          <label className="block space-y-1">
            <span className="text-muted">Docker Image</span>
            <TextInput value={imageName} onChange={(e) => setImageName(e.target.value)} className="w-full font-mono text-[11px]" />
          </label>
          <label className="flex items-center gap-2 text-muted">
            <input type="checkbox" checked={cpuMode} onChange={(e) => setCpuMode(e.target.checked)} />
            <span>CPU-only Maintenance Pod</span>
          </label>
          {!cpuMode && (
            <label className="block space-y-1">
              <span className="text-muted">GPU Type ID</span>
              <TextInput value={gpuTypeId} onChange={(e) => setGpuTypeId(e.target.value)} className="w-full" />
            </label>
          )}
          <label className="block space-y-1">
            <span className="text-muted">Network Volume ID (optional)</span>
            <TextInput value={networkVolumeId} onChange={(e) => setNetworkVolumeId(e.target.value)} className="w-full font-mono" />
          </label>
          <label className="block space-y-1">
            <span className="text-muted">MODEL_PROFILES</span>
            <TextInput value={profiles} onChange={(e) => setProfiles(e.target.value)} className="w-full font-mono" />
          </label>
          <label className="flex items-center gap-2 text-muted">
            <input type="checkbox" checked={readOnly} onChange={(e) => setReadOnly(e.target.checked)} />
            <span>VOLUME_READ_ONLY=true</span>
          </label>
        </div>

        {err && <div className="rounded bg-danger/10 px-2.5 py-1.5 text-[11px] text-danger">{err}</div>}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="button" variant="primary" disabled={saving} onClick={() => void handleSubmit()}>
            {saving ? "Creating..." : "Create Pod"}
          </Button>
        </div>
      </div>
    </div>
  );
}
