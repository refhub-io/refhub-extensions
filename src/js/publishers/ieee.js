// IEEE Xplore has no citation tags: the article page assigns everything to one script variable.
// stamp.jsp shows the PDF in a frame; getPDF.jsp returns the file.
import { cleanText } from "../capture/text.js";
import { assignedJson } from "./page-data.js";

const number = (url) => String(url).match(/\/document\/(\d+)/)?.[1] || String(url).match(/[?&]arnumber=(\d+)/i)?.[1] || "";

export function readXplore(html) {
  const meta = assignedJson(html, "xplGlobal.document.metadata");
  if (!meta?.title) return {};
  const conference = Boolean(meta.isConference);
  const journal = cleanText(meta.publicationTitle || meta.displayPublicationTitle);
  return {
    scholarly: true,
    type: conference ? "inproceedings" : meta.isChapter || meta.isBook ? "incollection" : "article",
    title: meta.formulaStrippedArticleTitle || meta.title,
    doi: meta.doi,
    authors: meta.authors?.length ? meta.authors.map((author) => author.name) : meta.authorNames,
    abstract: meta.abstract,
    journal,
    booktitle: conference ? journal : "",
    year: parseInt(meta.publicationYear, 10) || undefined,
    volume: conference ? "" : meta.volume,
    issue: conference ? "" : meta.issue,
    firstPage: meta.startPage,
    lastPage: meta.endPage,
    publisher: meta.publisher || "IEEE",
    issn: meta.issn?.[0]?.value,
    isbn: meta.isbn?.[0]?.value,
    keywords: meta.keywords?.find((group) => /author/i.test(group.type))?.kwd,
  };
}

export default {
  name: "ieee",
  matches: (url) => /^https?:\/\/ieeexplore\.ieee\.org\//i.test(url),
  isPdf: (url) => /\/ielx?\d+\/.+\.pdf/i.test(url) || /\/getPDF\.jsp/i.test(url),
  isViewer: (url) => /\/stamp\/stamp\.jsp/i.test(url),
  landing: (url) => (number(url) ? `https://ieeexplore.ieee.org/document/${number(url)}` : ""),
  pdfUrls: (url) => (number(url) ? [`https://ieeexplore.ieee.org/stampPDF/getPDF.jsp?tp=&arnumber=${number(url)}&ref=`] : []),
  read: async ({ html }) => readXplore(html),
};
