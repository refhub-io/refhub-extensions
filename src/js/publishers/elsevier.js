// ScienceDirect: citation tags for everything except authors, which are only on the page.
// The PDF is behind /pdfft, which redirects to a signed address on pdf.sciencedirectassets.com.
const pii = (url) => String(url).match(/\/pii\/(S?[0-9X]{16,17})/i)?.[1] || String(url).match(/[?&]pii=(S?[0-9X]{16,17})/i)?.[1] || "";
const article = (id) => `https://www.sciencedirect.com/science/article/pii/${id}`;

/** Authors as the page renders them: a given-name and a surname span each. */
export function readAuthors(html) {
  const group = String(html || "").match(/id="author-group"[\s\S]{0,60000}/)?.[0] || "";
  return [...group.matchAll(/class="given-name"[^>]*>([^<]*)<\/span>\s*<span class="(?:text )?surname"[^>]*>([^<]*)</g)].map(([, given, surname]) => `${given.trim()} ${surname.trim()}`);
}

export default {
  name: "elsevier",
  matches: (url) => /^https?:\/\/([\w-]+\.)*(sciencedirect|sciencedirectassets)\.com\//i.test(url),
  isPdf: (url) => /sciencedirectassets\.com\//i.test(url) || /\/pdfft\b/i.test(url),
  landing: (url) => (pii(url) ? article(pii(url)) : ""),
  pdfUrls: (url) => (pii(url) ? [`${article(pii(url))}/pdfft?isDTMRedir=true&download=true`] : []),
  read: async ({ html }) => ({ authors: readAuthors(html) }),
};
