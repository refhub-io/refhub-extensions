// Atypon's platform: ACM, Wiley, Taylor & Francis, SAGE, Science, ACS, SIAM and many societies.
//   /doi/{doi}, /doi/abs|full/{doi}   article page
//   /doi/epdf|pdf|reader/{doi}        HTML reader around the PDF
//   /doi/pdfdirect/{doi}              the file (Wiley, ACM); other sites serve it from /doi/pdf/
// ACM's article page has no citation tags. Its reader (and Wiley's) has a small metadata service.
import { firstDoi } from "../capture/text.js";
import { assignedJson } from "./page-data.js";

const PATH = /^(https?:\/\/[^/]+)\/doi\/(?:(abs|full|epub|epdf|pdf|pdfdirect|pdfplus|reader|book|figure|suppl|fullHtml)\/)?(10\.\d{4,9}\/[^?#]+)/i;
const parts = (url) => {
  const match = String(url).match(PATH);
  return match ? { origin: match[1], view: (match[2] || "").toLowerCase(), doi: match[3] } : null;
};
const on = (host) => (url) => { try { return host.test(new URL(url).hostname); } catch { return false; } };
const isAcm = on(/^dl\.acm\.org$/i);
const isWiley = on(/(^|\.)wiley\.com$/i);
// Asked for as a download, /doi/pdf/ is the file on every site; without it, a site with a reader opens that.
const opensReader = (url) => hasReader(url) && !/[?&]download=true/i.test(url);
const hasReader = (url) => isAcm(url) || isWiley(url);

export function readReaderMetadata(json) {
  const { metadata = "", abstract = "" } = json?.itemInfo || {};
  return {
    title: metadata.match(/<h4[^>]*class="[^"]*title[^"]*"[^>]*>([\s\S]*?)<\/h4>/i)?.[1] || "",
    authors: [...metadata.matchAll(/<span[^>]*class="[^"]*author[^"]*"[^>]*>([\s\S]*?)<\/span>/gi)]
      .map((match) => match[1].replace(/<[^>]+>/g, " ").replace(/[\s,]+(and\s*)?$/i, "")),
    abstract: abstract.replace(/<h\d[^>]*>\s*abstract\s*<\/h\d>/i, ""),
  };
}

export default {
  name: "atypon",
  matches: (url) => Boolean(parts(url)),
  isPdf: (url) => ["pdfdirect"].includes(parts(url)?.view) || (parts(url)?.view === "pdf" && !opensReader(url)),
  isViewer: (url) => ["epdf", "reader"].includes(parts(url)?.view) || (parts(url)?.view === "pdf" && opensReader(url)),
  landing: (url) => { const p = parts(url); return p ? `${p.origin}/doi/${p.doi}` : ""; },
  pdfUrls: (url) => {
    const p = parts(url);
    if (!p) return [];
    const plain = `${p.origin}/doi/pdf/${p.doi}${hasReader(url) ? "?download=true" : ""}`;
    return isAcm(url) ? [plain] : isWiley(url) ? [`${p.origin}/doi/pdfdirect/${p.doi}?download=true`, plain] : [plain, `${plain}?download=true`];
  },
  async read({ html, url, fetchJson }) {
    const p = parts(url);
    const config = assignedJson(html, "readerConfig");
    const known = { doi: firstDoi(config?.doi, p?.doi), scholarly: true };
    if (!p || !hasReader(url)) return known;
    // Wiley's article pages have full citation tags, so only its reader needs the service.
    if (isAcm(url) || config) Object.assign(known, readReaderMetadata(await fetchJson(new URL(config?.metadataUrl || `/doi/reader/metadata/${p.doi}`, p.origin).href)));
    known.title ||= config?.title;
    known.booktitle = config?.bookTitle;
    if (known.booktitle) known.type = "inproceedings";
    const signed = config?.epubConfig?.epubUrl;
    // The reader's own link: personal and short-lived, so it's used for the download and never saved.
    if (signed) known.privatePdfUrls = [new URL(signed, p.origin).href];
    return known;
  },
};
