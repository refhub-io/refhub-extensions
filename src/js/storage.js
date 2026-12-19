import { browserApi } from "./browser-api.js";
import { BUILD_DEFAULTS } from "./config-defaults.js";

// The name dates from the prototype; changing it would sign everyone out.
const STORAGE_KEY = "refhubPrototypeConfig";

export const DEFAULT_CONFIG = {
  apiBaseUrl: BUILD_DEFAULTS.apiBaseUrl || "",
  appBaseUrl: BUILD_DEFAULTS.appBaseUrl || "",
  apiKey: "",
  lastVaultId: "",
  savePdf: true,
};

export async function loadConfig() {
  const result = await browserApi.storage.local.get(STORAGE_KEY);
  return {
    ...DEFAULT_CONFIG,
    ...(result?.[STORAGE_KEY] || {}),
  };
}

/** Stores the given settings on top of the current ones: saving a key keeps the last vault, and the other way round. */
export async function saveConfig(changes) {
  const config = { ...(await loadConfig()), ...changes };

  if (!BUILD_DEFAULTS.allowCustomUrls) {
    config.apiBaseUrl = DEFAULT_CONFIG.apiBaseUrl;
    config.appBaseUrl = DEFAULT_CONFIG.appBaseUrl;
  }

  await browserApi.storage.local.set({ [STORAGE_KEY]: config });
  return config;
}

export async function clearConfig() {
  await browserApi.storage.local.remove(STORAGE_KEY);
}
