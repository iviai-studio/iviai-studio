/**
 * One-time localStorage compatibility sync between legacy `forgehub.*` / `forgehub-*`
 * keys and `iviau.*` / `iviau-*` keys so existing users keep all preferences and
 * workflow drafts seamlessly across the IVIAU AI Studio rebrand.
 */
const MIGRATION_FLAG = "iviau.legacyStorageMigrated.v1";

export function migrateLegacyLocalStorage(): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    if (window.localStorage.getItem(MIGRATION_FLAG) === "1") return;

    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k) keys.push(k);
    }

    for (const key of keys) {
      if (key.startsWith("forgehub.")) {
        const nextKey = "iviau." + key.slice("forgehub.".length);
        if (window.localStorage.getItem(nextKey) === null) {
          const val = window.localStorage.getItem(key);
          if (val !== null) window.localStorage.setItem(nextKey, val);
        }
      } else if (key.startsWith("forgehub-")) {
        const nextKey = "iviau-" + key.slice("forgehub-".length);
        if (window.localStorage.getItem(nextKey) === null) {
          const val = window.localStorage.getItem(key);
          if (val !== null) window.localStorage.setItem(nextKey, val);
        }
      }
    }

    window.localStorage.setItem(MIGRATION_FLAG, "1");
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}
