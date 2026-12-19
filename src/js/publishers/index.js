/**
 * Publisher modules: the few things a site doesn't say in standard metadata.
 *
 *   matches(url)        does this module own the address?
 *   isPdf(url)          the address is a PDF file
 *   isViewer(url)       the address is an HTML page that shows the PDF
 *   landing(url)        the article page behind a PDF or viewer address ("" if unknown)
 *   pdfUrls(url, item)  addresses of the PDF to try, best first
 *   read({ html, url, fetchJson })  extra facts from the article page, in readPaper()'s `known` shape
 *
 * First match wins. Add a file (or a line in simple.js) for a new site, and a case in test/.
 */
import atypon from "./atypon.js";
import arxiv from "./arxiv.js";
import elsevier from "./elsevier.js";
import ieee from "./ieee.js";
import { simple } from "./simple.js";

const generic = {
  name: "generic",
  matches: () => true,
  isPdf: (url) => /\.pdf$/i.test(pathOf(url)) || /\/content\/pdf\//i.test(pathOf(url)),
};

const DEFAULTS = {
  isPdf: generic.isPdf,
  isViewer: () => false,
  landing: () => "",
  pdfUrls: () => [],
  read: async () => ({}),
};

const PUBLISHERS = [arxiv, ieee, elsevier, atypon, ...simple, generic].map((entry) => ({ ...DEFAULTS, ...entry }));

export function publisherFor(url) {
  return PUBLISHERS.find((entry) => entry.matches(url ?? ""));
}

function pathOf(url) {
  try { return new URL(url).pathname; } catch { return ""; }
}
