// The extension's service worker: reads the open tab, saves the paper, stores its PDF.
import { createApi } from "./api.js";
import { browserApi } from "./browser-api.js";
import { collectPage, fetchPdfInPage, fetchTextInPage } from "./capture/page.js";
import { candidateDoi, fillFromRecord, needsRecord, NOT_READY, parseHtml, readPaper, recordMatchesPage } from "./capture/metadata.js";
import { isPdf, readPdf } from "./capture/pdf.js";
import { cleanUrl, isPrivateHost, isSignedUrl, sameHost } from "./capture/text.js";
import { publisherFor } from "./publishers/index.js";
import { loadConfig, saveConfig } from "./storage.js";
import { INBOX_TARGET, inboxCapture } from "./inbox.js";

const CACHE_MS = 60_000;
const MAX_PDF_BYTES = 100 * 1024 * 1024;
// Bytes fetched inside a tab travel back as text, so bigger files are fetched by the worker instead.
const MAX_PDF_BYTES_IN_PAGE = 30 * 1024 * 1024;

const runtime = (globalThis.browser ?? globalThis.chrome).runtime;
runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const handler = handlers[message?.type];
  Promise.resolve(handler ? handler(message) : Promise.reject(new Error("unknown message")))
    .then(sendResponse)
    .catch((error) => sendResponse({ __error: error.message, __code: error.code }));
  return true;
});

const handlers = {
  "refhub:get-config": async () => ({ config: await loadConfig() }),
  "refhub:list-vaults": (message) => writableVaults(message.forceRefresh),
  // Never cached: someone who just linked their Drive comes straight back to this popup.
  "refhub:drive-status": async () => (await api()).driveStatus(),
  "refhub:capture": captureTab,
  "refhub:find-duplicate": async ({ vaultId, item }) => (await api()).findDuplicate(vaultId, item),
  "refhub:save": save,
  "refhub:check-key": checkKey,
};

// ── refhub ──────────────────────────────────────────────────────────────────

async function api() {
  const config = await loadConfig();
  if (!config.apiBaseUrl || !config.apiKey) throw new Error("add your refhub api key in settings first.");
  return createApi(config);
}

/** Answers kept for a minute, per key: a different key must never see the last one's vaults. */
const cache = new Map();
async function cached(name, load, forceRefresh) {
  const { apiKey, apiBaseUrl } = await loadConfig();
  const owner = `${apiBaseUrl} ${apiKey}`;
  const hit = cache.get(name);
  if (!forceRefresh && hit?.owner === owner && Date.now() - hit.at < CACHE_MS) return hit.value;
  const value = await load(await api());
  cache.set(name, { owner, at: Date.now(), value });
  return value;
}

const isWritable = (vault) => ["owner", "editor"].includes(vault.permission);

async function writableVaults(forceRefresh) {
  const vaults = await cached("vaults", (client) => client.listVaults(), forceRefresh);
  return { vaults: vaults.filter(isWritable), config: await loadConfig() };
}

/** Tries a key before it's stored, and says what it can do. */
async function checkKey({ config }) {
  const client = createApi(config);
  const [vaults, canWrite] = await Promise.all([client.listVaults(), client.canWrite()]);
  return { vaults: vaults.length, writable: vaults.filter(isWritable).length, canWrite };
}

async function vaultUrl(config, vaultId) {
  const vaults = await cached("vaults", (client) => client.listVaults()).catch(() => []);
  const vault = vaults.find((entry) => entry.id === vaultId);
  return vault?.visibility === "public" && vault.public_slug
    ? `${config.appBaseUrl}/public/${vault.public_slug}`
    : `${config.appBaseUrl}/vault/${vaultId}`;
}

// ── reading the tab ─────────────────────────────────────────────────────────

async function runInTab(tabId, func, args = []) {
  const [injection] = await browserApi.scripting.executeScript({ target: { tabId }, func, args });
  return injection?.result ?? null;
}

async function captureTab() {
  const [tab] = await browserApi.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab?.id || !/^https?:/i.test(tab.url || "")) throw new Error("open a paper's web page or pdf first.");

  const publisher = publisherFor(tab.url);
  // Null when the browser refuses scripts here: Firefox's PDF viewer does, and so do its own pages.
  const page = await runInTab(tab.id, collectPage, [true]).catch(() => null);
  const showsPdf = page ? /\/pdf$/i.test(page.contentType) : publisher.isPdf(tab.url) || !publisher.isViewer(tab.url);

  let capture;
  if (showsPdf) capture = await capturePdf(tab, publisher, Boolean(page) || publisher.isPdf(tab.url));
  else if (publisher.isViewer(tab.url)) capture = await captureViewer(tab, publisher, page);
  else capture = await capturePage(tab, publisher, page);

  const client = await api().catch(() => null);
  if (client && capture.item) {
    const guess = page ? candidateDoi(page, capture) : "";
    if (needsRecord(capture) && !capture.lookedUp) capture = fillFromRecord(capture, await client.lookupDoi(capture.item.doi).catch(() => null));
    else if (guess) {
      const record = await client.lookupDoi(guess).catch(() => null);
      if (recordMatchesPage(record, page)) {
        capture = fillFromRecord({ ...capture, scholarly: true, item: { ...capture.item, doi: guess, title: "", publication_type: "article" } }, record);
      }
    }
  }
  return finish(capture, tab, publisher);
}

/** Pages of the same site are fetched inside the tab, where the reader is signed in. */
async function fetchPage(tab, url, accept) {
  const sameSite = new URL(tab.url).origin === new URL(url).origin;
  const inTab = sameSite ? await runInTab(tab.id, fetchTextInPage, [url]).catch(() => null) : null;
  const reply = inTab?.ok ? inTab : await fetchTextInPage(url);
  return reply.ok && accept.test(reply.type) ? reply : null;
}

const reader = (tab, url, html) => ({
  html,
  url,
  fetchJson: async (address) => {
    // A page decides this address, so it only ever leads back to the page's own site.
    if (new URL(address).origin !== new URL(url).origin) return null;
    const reply = await fetchPage(tab, address, /json|text/i);
    try { return reply && JSON.parse(reply.text); } catch { return null; }
  },
});

async function capturePage(tab, publisher, page) {
  const known = await publisher.read(reader(tab, tab.url, page.html)).catch(() => ({}));
  return { pageType: "article", ...readPaper(page, known) };
}

/** The article page behind a PDF or a reader. Nothing if it's missing, or is itself a bot check. */
async function captureLanding(tab, publisher, url) {
  const landing = publisher.landing(url);
  if (!landing || landing === url) return null;
  const reply = await fetchPage(tab, landing, /html|xml/i);
  if (!reply) return null;
  const page = parseHtml(reply.text, reply.url || landing);
  const known = await publisher.read(reader(tab, landing, page.html)).catch(() => ({}));
  const capture = readPaper(page, known);
  return capture.scholarly && !capture.blockReason ? capture : null;
}

async function captureViewer(tab, publisher, page) {
  const known = await publisher.read(reader(tab, tab.url, page.html)).catch(() => ({}));
  const viewer = readPaper(page, known);
  const landing = await captureLanding(tab, publisher, tab.url);
  if (!landing) return { pageType: "reader", ...viewer, item: { ...viewer.item, url: publisher.landing(tab.url) || viewer.item.url } };
  return { pageType: "reader", ...landing, pdfUrls: [...viewer.pdfUrls, ...landing.pdfUrls], privatePdfUrls: viewer.privatePdfUrls, item: { ...viewer.item, ...landing.item } };
}

async function capturePdf(tab, publisher, isCertain) {
  const landing = await captureLanding(tab, publisher, tab.url);
  if (landing) return { pageType: "pdf", ...landing, pdfUrls: [tab.url, ...landing.pdfUrls] };

  // Nothing but the file. Its DOI, printed or in its metadata, says which paper it is.
  const url = cleanUrl(tab.url);
  const name = decodeURIComponent(new URL(url).pathname.split("/").pop() || "").replace(/\.pdf$/i, "").replace(/[_+]+/g, " ");
  const file = await downloadPdf(tab, [tab.url]).catch(() => null);
  if (!file && !isCertain) throw new Error("the browser doesn't let extensions read this page.");
  const inside = file ? await readPdf(file.bytes).catch(() => ({})) : {};
  const known = await publisher.read(reader(tab, tab.url, "")).catch(() => ({}));
  const item = { title: inside.title, authors: inside.authors, doi: known.doi || inside.doi, url: isSignedUrl(url) ? "" : url, pdf_url: isSignedUrl(url) ? "" : url, publication_type: "article" };
  const capture = { pageType: "pdf", item, pdfUrls: [tab.url], scholarly: Boolean(item.doi), typeKnown: false, blockReason: "", lookedUp: true };
  // Without a record, the file's name is the only title there is; the popup marks it as a guess.
  const record = item.doi ? await api().then((client) => client.lookupDoi(item.doi)).catch(() => null) : null;
  const filled = fillFromRecord(capture, record);
  if (!filled.item.title) filled.item.title = tab.title && !/^https?:/.test(tab.title) ? tab.title.replace(/\.pdf$/i, "") : name || "untitled pdf";
  if (item.doi && record) filled.item.url = `https://doi.org/${item.doi}`;
  return filled;
}

function finish(capture, tab, publisher) {
  const { item } = capture;
  const own = publisher.pdfUrls(tab.url, item);
  const pdfUrls = [...new Set([...capture.pdfUrls, ...own].map((url) => cleanUrl(url)).filter((url) => url && !publisherFor(url).isViewer(url)))];
  const privatePdfUrls = capture.privatePdfUrls || [];
  const saved = pdfUrls.find((url) => !isSignedUrl(url) && !privatePdfUrls.includes(url));
  const result = { ...capture, tabId: tab.id, tabUrl: tab.url, hostname: new URL(tab.url).hostname.replace(/^www\./, ""), pdfUrls: pdfUrls.slice(0, 4), privatePdfUrls, item: { ...item } };
  if (saved) result.item.pdf_url = saved;
  else delete result.item.pdf_url;
  if (!result.item.title) result.blockReason ||= NOT_READY;
  result.saveable = !result.blockReason;
  // What a citation still lacks, so the popup can say so before saving.
  result.missing = capture.scholarly || capture.pageType === "pdf" ? ["authors", "year", "journal", "doi"].filter((key) => key !== "journal" || !["misc", "book", "phdthesis", "mastersthesis", "techreport"].includes(result.item.publication_type)).filter((key) => !(Array.isArray(result.item[key]) ? result.item[key].length : result.item[key])) : [];
  return result;
}

// ── saving ──────────────────────────────────────────────────────────────────

async function save({ vaultId, item, pdfUrls = [], privatePdfUrls = [], tabId, tabUrl, savePdf }) {
  if (!vaultId) throw new Error("choose a vault first.");
  if (!item?.title) throw new Error("this page has no title to save.");
  const client = await api();
  if (vaultId === INBOX_TARGET) {
    // Filed and tagged later from the inbox, so no vault and no pdf yet.
    await client.addToInbox(inboxCapture(item));
    const config = await saveConfig({ lastVaultId: vaultId });
    return { openUrl: `${config.appBaseUrl}/inbox`, pdf: null, inbox: true };
  }
  const added = await client.addItem(vaultId, item);
  const config = await saveConfig({ lastVaultId: vaultId });

  let pdf = null;
  if (savePdf && pdfUrls.length + privatePdfUrls.length && added?.id) {
    pdf = await storePdf(client, vaultId, added.id, { id: tabId, url: tabUrl }, pdfUrls, privatePdfUrls).catch((error) => ({ stored: false, reason: error.reason || "failed", detail: error.message }));
  }
  return { openUrl: await vaultUrl(config, vaultId), pdf };
}

const pdfError = (reason, message) => Object.assign(new Error(message), { reason });

/** The PDF, downloaded by the reader's own browser: it has the access, refhub's server doesn't. */
async function downloadPdf(tab, urls) {
  let failure = pdfError("failed", "no pdf address worked");
  for (const url of urls) {
    for (const attempt of [fetchInTab, fetchInWorker]) {
      const result = await attempt(tab, url).catch((error) => ({ reason: "failed", detail: error.message }));
      if (result?.bytes) return { ...result, url };
      // "No access" and "that's a web page" say more than a failed connection: report those.
      if (result && failure.reason === "failed") failure = pdfError(result.reason, result.detail || result.reason);
    }
  }
  throw failure;
}

async function fetchInTab(tab, url) {
  // Only for pages of the tab's own site, and only while the tab is still there.
  if (!tab.id || !tab.url || new URL(tab.url).origin !== new URL(url).origin) return null;
  const reply = await runInTab(tab.id, fetchPdfInPage, [url, MAX_PDF_BYTES_IN_PAGE]).catch(() => null);
  if (!reply) return null;
  if (reply.ok) return { bytes: new Uint8Array(await (await fetch(reply.data)).arrayBuffer()) };
  return { reason: reasonFor(reply) };
}

/**
 * A page chooses its own PDF link, so the link is only trusted as far as the page: logins go along to
 * the page's own host alone, and a link to this computer or its network is never followed, unless
 * that's where the page itself is. The browser follows redirects before saying where they led, so a
 * reply from another host is thrown away, and asked for again without a login.
 */
async function fetchInWorker(tab, url) {
  const isLocal = (address) => !sameHost(tab.url, address) && isPrivateHost(new URL(address).hostname);
  const get = (address, credentials) => fetch(address, { credentials, headers: { accept: "application/pdf,*/*;q=0.8" } });
  if (isLocal(url)) return { reason: "failed", detail: "private address" };
  let response = await get(url, sameHost(tab.url, url) ? "include" : "omit");
  if (isLocal(response.url)) {
    await response.body?.cancel();
    return { reason: "failed", detail: "private address" };
  }
  if (sameHost(tab.url, url) && !sameHost(tab.url, response.url)) {
    await response.body?.cancel();
    response = await get(response.url, "omit");
  }
  if (!response.ok) return { reason: reasonFor(response) };
  const bytes = await readUpTo(response, MAX_PDF_BYTES);
  if (!bytes) return { reason: "too_large" };
  return isPdf(bytes) ? { bytes } : { reason: "no_access" };
}

/** The whole body, or null as soon as it passes the limit: Content-Length is only a claim. */
async function readUpTo(response, limit) {
  const parts = [];
  let size = 0;
  const reader = response.body.getReader();
  for (let part; !(part = await reader.read()).done;) {
    size += part.value.length;
    if (size > limit) { await reader.cancel(); return null; }
    parts.push(part.value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  return bytes;
}

const reasonFor = ({ status, notPdf, tooLarge }) =>
  tooLarge ? "failed" : notPdf || [401, 402, 403].includes(status) ? "no_access" : [404, 410].includes(status) ? "not_found" : "failed";

async function storePdf(client, vaultId, itemId, tab, urls, privateUrls) {
  const { bytes, url } = await downloadPdf(tab, [...privateUrls, ...urls]);
  const session = await client.startPdf(vaultId, itemId).catch((error) => { throw pdfError(error.code === "drive_not_linked" ? "drive_not_linked" : "drive_failed", error.message); });
  // Straight from the browser to the reader's Google Drive: the file never passes through refhub.
  const upload = await fetch(session.upload_url, { method: "PUT", headers: { "Content-Type": "application/pdf" }, body: bytes });
  if (!upload.ok) throw pdfError("drive_failed", `google drive answered ${upload.status}`);
  const file = await upload.json().catch(() => ({}));
  const link = file.webViewLink || file.webContentLink || null;
  await client.finishPdf(vaultId, itemId, { file_id: file.id, web_view_link: link, source_url: privateUrls.includes(url) || isSignedUrl(url) ? null : url })
    .catch((error) => { throw pdfError("not_attached", error.message); });
  return { stored: true, link };
}
