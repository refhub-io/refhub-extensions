import { sendRuntimeMessage } from "./browser-api.js";
import { BUILD_DEFAULTS } from "./config-defaults.js";
import { clearConfig, loadConfig, saveConfig } from "./storage.js";

const $ = (id) => document.getElementById(id);
const address = (value) => value.trim().replace(/\/+$/, "").replace(/\/api\/v1$/, "");

$("version").textContent = `v${(globalThis.browser ?? globalThis.chrome).runtime.getManifest().version}`;
$("endpoints").hidden = !BUILD_DEFAULTS.allowCustomUrls;

$("show-key").addEventListener("click", () => {
  const hidden = $("api-key").type === "password";
  $("api-key").type = hidden ? "text" : "password";
  $("show-key").textContent = hidden ? "hide" : "show";
  $("show-key").setAttribute("aria-pressed", String(hidden));
});

$("clear").addEventListener("click", async () => {
  await clearConfig();
  await fill();
  notice("Disconnected. Your key is gone from this browser.", "success");
});

// A key is tried before it's kept: a typo used to be saved as if it worked.
$("form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const config = {
    apiBaseUrl: BUILD_DEFAULTS.allowCustomUrls ? address($("api-base-url").value) : BUILD_DEFAULTS.apiBaseUrl,
    appBaseUrl: BUILD_DEFAULTS.allowCustomUrls ? address($("app-base-url").value) : BUILD_DEFAULTS.appBaseUrl,
    apiKey: $("api-key").value.trim(),
  };
  $("save").disabled = true;
  $("save").textContent = "checking...";
  try {
    const { writable } = await sendRuntimeMessage({ type: "refhub:check-key", config });
    await saveConfig(config);
    if (writable) notice(`Connected. You can save to ${writable} vault${writable === 1 ? "" : "s"}.`, "success");
    else notice("Connected, but this key can't write to any vault. Give it vaults:write, or create a vault first.", "warn");
  } catch (error) {
    const message = error.code === "key_rejected" ? "This key was rejected, so it wasn't saved. Check that you copied all of it." : `${error.message} The key wasn't saved.`;
    notice(message, "error");
  } finally {
    $("save").disabled = false;
    $("save").textContent = "check and save";
  }
});

async function fill() {
  const config = await loadConfig();
  $("api-base-url").value = config.apiBaseUrl;
  $("app-base-url").value = config.appBaseUrl;
  $("api-key").value = config.apiKey;
  $("keys-link").href = `${config.appBaseUrl}/profile-edit?tab=api-keys`;
}

function notice(text, kind) {
  $("notice").hidden = !text;
  $("notice").className = `notice ${kind}`;
  $("notice").textContent = text;
}

fill();
