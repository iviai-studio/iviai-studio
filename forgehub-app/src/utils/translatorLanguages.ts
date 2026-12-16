import type { Language } from "../i18n";

export interface TranslatorLanguageOption {
  code: string;
  label: string;
}

export const TRANSLATOR_LANGUAGES: TranslatorLanguageOption[] = [
  { code: "pt-BR", label: "Português (Brasil)" },
  { code: "pt", label: "Português (Portugal)" },
  { code: "es", label: "Español" },
  { code: "it", label: "Italiano" },
  { code: "fr", label: "Français" },
  { code: "de", label: "Deutsch" },
  { code: "ja", label: "日本語 (Japanese)" },
  { code: "ko", label: "한국어 (Korean)" },
  { code: "zh-CN", label: "中文 (简体)" },
  { code: "zh-TW", label: "中文 (繁體)" },
  { code: "ru", label: "Русский" },
  { code: "ar", label: "العربية" },
  { code: "hi", label: "हिन्दी" },
  { code: "nl", label: "Nederlands" },
  { code: "pl", label: "Polski" },
  { code: "tr", label: "Türkçe" },
  { code: "uk", label: "Українська" },
  { code: "vi", label: "Tiếng Việt" },
  { code: "id", label: "Bahasa Indonesia" },
  { code: "sv", label: "Svenska" },
  { code: "cs", label: "Čeština" },
  { code: "ro", label: "Română" },
  { code: "el", label: "Ελληνικά" },
  { code: "he", label: "עברית" },
  { code: "th", label: "ไทย" },
  { code: "da", label: "Dansk" },
  { code: "fi", label: "Suomi" },
  { code: "no", label: "Norsk" },
  { code: "hu", label: "Magyar" },
  { code: "sk", label: "Slovenčina" },
  { code: "bg", label: "Български" },
];

export function normalizeLocaleToTranslatorCode(locale: string | undefined | null): string | null {
  if (!locale) return null;
  const clean = locale.trim().replace(/_/g, "-");
  if (!clean) return null;
  const lower = clean.toLowerCase();
  if (lower.startsWith("en")) return null;
  const exact = TRANSLATOR_LANGUAGES.find((l) => l.code.toLowerCase() === lower);
  if (exact) return exact.code;
  if (lower === "zh-hans" || lower === "zh-sg") return "zh-CN";
  if (lower === "zh-hant" || lower === "zh-hk" || lower === "zh-mo") return "zh-TW";
  const base = lower.split("-")[0];
  const byBase = TRANSLATOR_LANGUAGES.find((l) => l.code.toLowerCase() === base || l.code.toLowerCase().startsWith(`${base}-`));
  return byBase ? byBase.code : null;
}

export function resolveNativeLanguage(configured: string | undefined, osLocale: string | undefined, uiLang: Language): string {
  if (configured && configured !== "auto") {
    return configured;
  }
  const fromOs = normalizeLocaleToTranslatorCode(osLocale);
  if (fromOs) return fromOs;
  if (uiLang === "pt") return "pt-BR";
  if (uiLang === "es") return "es";
  if (uiLang === "it") return "it";
  return "pt-BR";
}

export function getTranslatorLanguageLabel(code: string): string {
  return TRANSLATOR_LANGUAGES.find((l) => l.code === code)?.label ?? code;
}
