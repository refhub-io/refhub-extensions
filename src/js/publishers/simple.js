// Sites with good metadata on the article page, where only the way from PDF to article is special.
const on = (host) => (url) => { try { return host.test(new URL(url).hostname); } catch { return false; } };
const site = (name, host, pdf, article) => ({
  name,
  matches: on(host),
  isPdf: (url) => pdf.test(url),
  landing: (url) => (pdf.test(url) ? url.replace(pdf, article) : ""),
});

export const simple = [
  site("springer", /(^|\.)springer(open)?\.com$/i, /\/content\/pdf\/(.+?)(?:\.pdf)?(?:[?#].*)?$/i, "/article/$1"),
  site("nature", /(^|\.)nature\.com$/i, /(\/articles\/[^/?#]+?)(_reference)?\.pdf(?:[?#].*)?$/i, "$1"),
  site("openreview", /(^|\.)openreview\.net$/i, /\/(?:pdf|attachment)\?(?:.*&)?id=([^&#]+).*$/i, "/forum?id=$1"),
  site("acl", /(^|\.)aclanthology\.org$/i, /\/([A-Za-z0-9.-]+?)(?:v\d+)?\.pdf(?:[?#].*)?$/i, "/$1/"),
  site("pmlr", /(^|\.)proceedings\.mlr\.press$/i, /\/(v\d+)\/([\w-]+)\/\2\.pdf.*$/i, "/$1/$2.html"),
  site("neurips", /(^|\.)(proceedings|papers)\.(neurips|nips)\.cc$/i, /\/file\/([0-9a-f]+)-Paper(-[\w-]+?)?\.pdf.*$/i, "/hash/$1-Abstract$2.html"),
  site("cvf", /(^|\.)openaccess\.thecvf\.com$/i, /\/papers\/(.+?)\.pdf.*$/i, "/html/$1.html"),
  {
    ...site("rxiv", /(^|\.)(biorxiv|medrxiv)\.org$/i, /(\/content\/(?:(?:bio|med)rxiv\/early\/[\d/]+\/)?[^?#]+?)\.full\.pdf.*$/i, "$1"),
    read: async ({ url }) => ({ journal: /medrxiv/i.test(url) ? "medRxiv" : "bioRxiv" }),
    pdfUrls: (url) => (/\/content\/10\.\d+\/[^?#]+v\d+/.test(url) && !/\.pdf/.test(url) ? [url.replace(/(v\d+)[^/]*$/, "$1.full.pdf")] : []),
  },
  site("plos", /(^|\.)journals\.plos\.org$/i, /\/article\/file\?id=([^&]+)&type=printable.*$/i, "/article?id=$1"),
  site("frontiers", /(^|\.)frontiersin\.org$/i, /(\/articles\/10\.\d+\/[^/]+)\/pdf.*$/i, "$1/full"),
  site("mdpi", /(^|\.)mdpi\.com$/i, /(\/\d{4}-\d{3}[\dX]\/\d+\/\d+\/\d+)\/pdf.*$/i, "$1"),
  site("pmc", /(^|\.)ncbi\.nlm\.nih\.gov$/i, /(\/articles\/PMC\d+)\/pdf\/.*$/i, "$1/"),
  // HAL and its institutional portals: /hal-123v1/document and /hal-123/file/name.pdf are the PDF.
  {
    name: "hal",
    matches: on(/(^|\.)(hal\.science|archives-ouvertes\.fr|hal\.[a-z0-9-]+\.fr)$/i),
    isPdf: (url) => /\/[a-z]+-\d+(v\d+)?\/(document|file\/)/i.test(url),
    landing: (url) => url.match(/^https?:\/\/[^/]+\/[a-z]+-\d+(?:v\d+)?/i)?.[0] || "",
  },
  // Open Journal Systems, the platform behind thousands of journals: /article/view/12/34 shows PDF 34 of article 12.
  {
    name: "ojs",
    matches: (url) => /\/article\/(view|download|viewFile)\/\d+\/\d+/i.test(url),
    isPdf: (url) => /\/article\/(download|viewFile)\//i.test(url),
    isViewer: (url) => /\/article\/view\/\d+\/\d+/i.test(url),
    landing: (url) => url.replace(/\/article\/(?:view|download|viewFile)\/(\d+)\/.*$/i, "/article/view/$1"),
    pdfUrls: (url) => [url.replace(/\/article\/view(?:File)?\//i, "/article/download/")],
  },
];
