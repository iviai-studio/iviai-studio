import { Check, ExternalLink, Key, Languages } from "lucide-react";
import { useContext, useState } from "react";
import type { ForgeHubClient } from "../api";
import { LANGUAGES, LangContext } from "../i18n";

interface Props {
  client: ForgeHubClient;
  onDone: (opts?: { openRunpodCenter?: boolean }) => void;
}

export default function OnboardingWizard({ client, onDone }: Props) {
  const { lang, setLang } = useContext(LangContext);
  const [step, setStep] = useState(0);
  const [apiKey, setApiKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  const saveKey = async () => {
    if (!apiKey.trim()) return setErr("API key required — or skip this step");
    setSaving(true);
    setErr("");
    try {
      await client.saveSettings({ runpod_api_key: apiKey.trim() });
      onDone({ openRunpodCenter: true });
    } catch (e) {
      setErr(String(e));
    } finally {
      setSaving(false);
    }
  };

  const steps = [
    { icon: Languages, title: "Language" },
    { icon: Key, title: "RunPod API key" },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-2xl border border-border bg-panel p-6 shadow-[var(--shadow-pop)]">
        <div className="mb-4 flex items-center gap-2">
          {steps.map((_, i) => (
            <div key={i} className="flex items-center gap-2">
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold ${
                  i < step
                    ? "bg-accent/20 text-accent"
                    : i === step
                      ? "bg-accent text-white"
                      : "bg-bg-elev text-faint"
                }`}
              >
                {i < step ? <Check size={12} /> : i + 1}
              </span>
              {i < steps.length - 1 && <span className="h-px w-4 bg-border" />}
            </div>
          ))}
        </div>

        <h2 className="mb-1 text-[15px] font-semibold">Welcome to IVIAI Studio</h2>
        <p className="mb-4 text-[13px] text-muted">
          {steps[step].title} — step {step + 1}/{steps.length}
        </p>

        {step === 0 && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {LANGUAGES.map((l) => (
                <button
                  key={l.id}
                  onClick={() => setLang(l.id)}
                  className={`rounded-lg border px-3 py-2.5 text-[12px] transition-colors ${
                    lang === l.id
                      ? "border-accent bg-accent/10 text-accent"
                      : "border-border text-muted hover:border-border-strong"
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
            <div className="flex justify-end pt-2">
              <button
                onClick={() => setStep(1)}
                className="rounded-lg bg-accent px-4 py-2 text-[13px] font-semibold text-white hover:brightness-110"
              >
                Next
              </button>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-3">
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !saving) void saveKey();
              }}
              placeholder="rpa_xxxxxxxxxxxxxxxx"
              className="w-full rounded-lg border border-border bg-bg-elev px-3 py-2 font-mono text-[12px] outline-none focus:border-accent/70"
            />
            <a
              href="https://console.runpod.io/user/credentials"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 text-[11px] text-accent hover:underline"
            >
              <ExternalLink size={11} /> Create your key on console.runpod.io
            </a>
            {err && <p className="text-[11px] text-danger">{err}</p>}
            <div className="flex justify-between pt-2">
              <button
                onClick={() => onDone({ openRunpodCenter: false })}
                className="text-[11px] text-muted hover:text-text"
              >
                Skip
              </button>
              <button
                onClick={() => void saveKey()}
                disabled={saving}
                className="rounded-lg bg-accent px-4 py-2 text-[13px] font-semibold text-white hover:brightness-110 disabled:opacity-50"
              >
                {saving ? "…" : "Open RunPod Control Center"}
              </button>
            </div>
          </div>
        )}

        <div className="mt-5 border-t border-border/60 pt-3 text-center text-[10px] text-faint">
          IVIAI Studio • Licensed under BSL 1.1 (Apache 2.0 after 24 months) • Derived from ForgeHub © 2025 huchukato
        </div>
      </div>
    </div>
  );
}
