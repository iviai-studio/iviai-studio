import { useState } from "react";
import { X } from "lucide-react";
import type { ForgeHubClient } from "../../api";
import { Button, TextInput } from "../ui";

interface Props {
  open: boolean;
  client: ForgeHubClient;
  onClose: () => void;
  onCreated: () => void;
}

export default function CreateServerlessModal({ open, client, onClose, onCreated }: Props) {
  const [name, setName] = useState("forgehub-serverless");
  const [gpuPool, setGpuPool] = useState("ADA_48_PRO");
  const [workersMin, setWorkersMin] = useState("0");
  const [workersMax, setWorkersMax] = useState("2");
  const [idleTimeout, setIdleTimeout] = useState("15");
  const [networkVolumeId, setNetworkVolumeId] = useState("");
  const [profiles, setProfiles] = useState("core,mmh3");
  const [flashboot, setFlashboot] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  if (!open) return null;

  const handleSubmit = async () => {
    setSaving(true);
    setErr("");
    try {
      const spec: Record<string, unknown> = {
        name: name.trim() || "forgehub-serverless",
        gpu: { pools: [gpuPool.trim() || "ADA_48_PRO"] },
        workers: {
          min: parseInt(workersMin, 10) || 0,
          max: parseInt(workersMax, 10) || 1,
          idleTimeout: parseInt(idleTimeout, 10) || 15,
        },
        flashboot,
        env: {
          MODEL_PROFILES: profiles.trim() || "core,mmh3",
          VOLUME_READ_ONLY: "true",
        },
      };
      if (networkVolumeId.trim()) {
        spec.networkVolumeId = networkVolumeId.trim();
      }
      await client.createRunpodServerless(spec);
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
          <h2 className="text-[14px] font-semibold text-text">Create Serverless Endpoint</h2>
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
            <span className="text-muted">GPU Pool</span>
            <TextInput value={gpuPool} onChange={(e) => setGpuPool(e.target.value)} className="w-full font-mono" />
          </label>
          <div className="grid grid-cols-3 gap-2">
            <label className="block space-y-1">
              <span className="text-muted">Min</span>
              <TextInput type="number" value={workersMin} onChange={(e) => setWorkersMin(e.target.value)} className="w-full" />
            </label>
            <label className="block space-y-1">
              <span className="text-muted">Max</span>
              <TextInput type="number" value={workersMax} onChange={(e) => setWorkersMax(e.target.value)} className="w-full" />
            </label>
            <label className="block space-y-1">
              <span className="text-muted">Idle (s)</span>
              <TextInput type="number" value={idleTimeout} onChange={(e) => setIdleTimeout(e.target.value)} className="w-full" />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-muted">Network Volume ID (optional)</span>
            <TextInput value={networkVolumeId} onChange={(e) => setNetworkVolumeId(e.target.value)} className="w-full font-mono" />
          </label>
          <label className="block space-y-1">
            <span className="text-muted">MODEL_PROFILES</span>
            <TextInput value={profiles} onChange={(e) => setProfiles(e.target.value)} className="w-full font-mono" />
          </label>
          <label className="flex items-center gap-2 text-muted">
            <input type="checkbox" checked={flashboot} onChange={(e) => setFlashboot(e.target.checked)} />
            <span>Enable FlashBoot</span>
          </label>
        </div>

        {err && <div className="rounded bg-danger/10 px-2.5 py-1.5 text-[11px] text-danger">{err}</div>}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="button" variant="primary" disabled={saving} onClick={() => void handleSubmit()}>
            {saving ? "Creating..." : "Create Serverless"}
          </Button>
        </div>
      </div>
    </div>
  );
}
