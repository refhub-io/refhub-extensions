import { browserApi, sendRuntimeMessage } from "./browser-api.js";
import { saveConfig } from "./storage.js";
import { INBOX_TARGET } from "./inbox.js";

const $ = (id) => document.getElementById(id);
const send = (type, data = {}) => sendRuntimeMessage({ type: `refhub:${type}`, ...data });

const TYPES = { article: "article", inproceedings: "conference paper", incollection: "book chapter", book: "book", phdthesis: "phd thesis", mastersthesis: "master's thesis", techreport: "report", misc: "web page" };
const PDF_PROBLEMS = {
  no_access: "but the publisher didn't give your browser the pdf. open the pdf in a tab, then save it from there.",
  not_found: "but the publisher has no pdf at that address.",
  too_large: "but the pdf is over 100 mb, too big to copy.",
  drive_not_linked: "but google drive isn't linked to this account.",
  drive_failed: "but google drive didn't take the pdf. try again later.",
  not_attached: "and the pdf is in your drive, but refhub couldn't attach it to the paper.",
  failed: "but the pdf couldn't be downloaded.",
};

let capture = null;
let vaults = [];
let config = null;
let drive = null;
let saved = false;

$("open-settings").addEventListener("click", openSettings);
$("setup-settings").addEventListener("click", openSettings);
$("retry").addEventListener("click", start);
$("refresh").addEventListener("click", async () => { await loadVaults(true); await checkDuplicate(); });
$("vault").addEventListener("change", async () => {
  config = await saveConfig({ lastVaultId: $("vault").value });
  saved = false;
  if (capture) capture.duplicate = false;
  notice("");
  renderPdfOption();
  syncButton();
  await checkDuplicate();
});
$("save-pdf").addEventListener("change", () => saveConfig({ savePdf: $("save-pdf").checked }));
$("save-form").addEventListener("submit", (event) => { event.preventDefault(); save(); });
// The app's own save shortcut. Enter already submits the form.
addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") { event.preventDefault(); save(); }
});

start();

async function start() {
  show("capture");
  $("paper").setAttribute("aria-busy", "true");
  notice("");
  try {
    ({ config } = await send("get-config"));
    $("setup-keys").href = `${config.appBaseUrl}/profile-edit?tab=api-keys`;
    if (!config.apiKey) return show("setup");
    // The page first: it doesn't need the API, so it shows while the vaults load.
    await Promise.all([loadCapture(), loadVaults(false), loadDrive()]);
    if (capture) await checkDuplicate();
  } catch (error) {
    fail(error.message);
  }
}

function show(id) {
  for (const section of ["setup", "failed", "capture"]) $(section).hidden = section !== id;
}

function fail(message) {
  $("failed-text").textContent = message.toLowerCase();
  show("failed");
}

async function loadCapture() {
  capture = null;
  const result = await send("capture");
  if (!result.saveable) throw new Error(result.blockReason || "this page has nothing to save.");
  capture = result;
  render(result);
}

function render({ item, hostname, missing, pageType, scholarly }) {
  $("type").textContent = pageType === "pdf" && !scholarly ? "pdf" : TYPES[item.publication_type] || item.publication_type;
  $("host").textContent = hostname;
  $("title").textContent = item.title;
  $("title").title = item.title;
  $("authors").textContent = authorLine(item.authors);
  $("authors").title = (item.authors || []).join(", ");
  $("venue").textContent = [item.journal, item.year].filter(Boolean).join(" • ");
  $("missing").hidden = !missing.length;
  $("missing").textContent = missing.length ? `missing: ${missing.map((key) => (key === "journal" ? "venue" : key)).join(" • ")}` : "";

  const volume = [item.volume && `vol ${item.volume}`, item.issue && `no ${item.issue}`, item.pages && `pp ${item.pages}`].filter(Boolean).join(" • ");
  const fields = [["doi", item.doi], ["published_in", volume], ["publisher", item.publisher], ["abstract", item.abstract], ["keywords", item.keywords?.join(", ")], ["url", item.url], ["pdf", item.pdf_url]];
  $("fields").replaceChildren(...fields.filter(([, value]) => value).flatMap(([name, value]) => {
    const term = document.createElement("dt");
    const text = document.createElement("dd");
    term.textContent = name;
    text.textContent = value;
    return [term, text];
  }));
  $("more").hidden = !$("fields").childElementCount;
  $("paper").setAttribute("aria-busy", "false");
  renderPdfOption();
  syncButton();
}

function authorLine(authors = []) {
  return authors.length > 4 ? `${authors.slice(0, 3).join(", ")} and ${authors.length - 3} more` : authors.join(", ");
}

async function loadVaults(forceRefresh) {
  $("vault").disabled = true;
  ({ vaults, config } = await send("list-vaults", { forceRefresh }));
  const options = vaults.map((vault) => new Option(vault.permission === "owner" ? vault.name : `${vault.name} (shared)`, vault.id, false, vault.id === config.lastVaultId));
  // The inbox comes first: a paper can wait there to be filed and tagged later.
  const inbox = new Option("inbox (file later)", INBOX_TARGET, false, config.lastVaultId === INBOX_TARGET);
  $("vault").replaceChildren(inbox, ...options);
  // The last choice if it's still there; else the first vault, as before; the inbox only without one.
  const remembered = config.lastVaultId === INBOX_TARGET || options.some((option) => option.value === config.lastVaultId);
  if (!remembered && options.length) $("vault").value = options[0].value;
  $("vault").disabled = false;
  if (!options.length) notice("this key covers no vault you can add to, so papers go to your inbox. to save straight to a vault, create one in refhub or use a key that covers one.", "warn");
  renderPdfOption();
  syncButton();
}

async function loadDrive() {
  drive = await send("drive-status").catch(() => null);
  renderPdfOption();
}

function renderPdfOption() {
  const hasPdf = Boolean(capture?.pdfUrls?.length || capture?.privatePdfUrls?.length);
  const toInbox = $("vault").value === INBOX_TARGET;
  const available = Boolean(drive?.linked && hasPdf && !toInbox);
  $("save-pdf").disabled = !available;
  $("save-pdf").checked = available && config?.savePdf !== false;
  $("pdf-note").textContent = toInbox ? "not for the inbox: save the pdf once it's in a vault" : !drive ? "drive_status_unavailable" : !drive.linked ? "link drive in refhub, under storage" : !capture ? "looking_for_pdf" : !hasPdf ? "no_pdf_on_this_page" : `to your ${drive.folder_name || "refhub"} folder`;
}

/** A second copy is allowed, but never by accident. */
async function checkDuplicate() {
  const vaultId = $("vault").value;
  if (!capture?.item.doi || !vaultId || vaultId === INBOX_TARGET || saved) return;
  const existing = await send("find-duplicate", { vaultId, item: { title: capture.item.title, doi: capture.item.doi } }).catch(() => null);
  if (vaultId !== $("vault").value || saved) return;
  capture.duplicate = Boolean(existing);
  notice(existing ? "this vault already has this paper." : "", "warn", existing && vaultAddress(vaultId));
  syncButton();
}

function vaultAddress(vaultId) {
  return `${config.appBaseUrl}/vault/${vaultId}`;
}

async function save() {
  if ($("save").disabled || !capture) return;
  const vaultId = $("vault").value;
  const vault = vaults.find((entry) => entry.id === vaultId);
  const savePdf = $("save-pdf").checked && !$("save-pdf").disabled;
  $("save").disabled = true;
  $("save").textContent = vaultId === INBOX_TARGET ? "adding..." : savePdf ? "saving paper and pdf..." : "saving...";
  notice("");
  try {
    const { item, pdfUrls, privatePdfUrls, tabId, tabUrl } = capture;
    const { openUrl, pdf, inbox } = await send("save", { vaultId, item, pdfUrls, privatePdfUrls, tabId, tabUrl, savePdf });
    saved = true;
    $("open-vault").textContent = inbox ? "open inbox" : "open vault";
    if (inbox) {
      notice("in your inbox, to file and tag later.", "success");
      $("open-vault").href = openUrl;
      $("open-vault").hidden = false;
      $("save").hidden = true;
      $("open-vault").focus();
      return;
    }
    const outcome = !pdf ? "." : pdf.stored ? ", with its pdf in your drive." : `, ${PDF_PROBLEMS[pdf.reason] || PDF_PROBLEMS.failed}`;
    notice(`saved to ${vault?.name || "refhub"}${outcome}`, pdf && !pdf.stored ? "warn" : "success");
    $("open-vault").href = openUrl;
    $("open-vault").hidden = false;
    $("save").hidden = true;
    $("open-vault").focus();
  } catch (error) {
    notice(error.message.toLowerCase(), "error");
    syncButton();
  }
}

function syncButton() {
  $("save").hidden = saved;
  $("open-vault").hidden = !saved;
  $("save").disabled = !(capture?.saveable && $("vault").value && !$("vault").disabled);
  $("save").textContent = $("vault").value === INBOX_TARGET ? "add to inbox" : capture?.duplicate ? "save another copy" : "save paper";
}

function notice(text, kind = "", link = "") {
  const box = $("notice");
  box.hidden = !text;
  box.className = `notice ${kind}`;
  box.textContent = text;
  if (text && link) {
    const anchor = Object.assign(document.createElement("a"), { href: link, textContent: "open vault", target: "_blank", rel: "noreferrer" });
    box.append(" ", anchor);
  }
}

function openSettings() {
  browserApi.runtime.openOptionsPage();
}
