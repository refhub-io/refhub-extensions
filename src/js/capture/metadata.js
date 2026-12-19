// Turns what a page says about itself into one refhub paper. Pure: unit-tested without a browser.
import { authorList, cleanText, cleanUrl, compact, decodeEntities, firstAuthors, firstDoi, firstText, firstYear, fold, isSignedUrl, publicUrl } from "./text.js";

/** The same shape collectPage() returns, from a page fetched as text (the article behind a PDF). */
export function parseHtml(html, url) {
  const attributes = (tag) => {
    const found = {};
    for (const [, name, , double, single, bare] of tag.matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
      found[name.toLowerCase()] = decodeEntities(double ?? single ?? bare ?? "");
    }
    return found;
  };
  const head = html.replace(/<!--[\s\S]*?-->/g, "");
  const metas = [];
  for (const [tag] of head.matchAll(/<meta\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi)) {
    const { name, property, content } = attributes(tag);
    if ((name || property) && content?.trim()) metas.push([(name || property).trim().toLowerCase(), content.trim()]);
  }
  let canonical = "";
  for (const [tag] of head.matchAll(/<link\b[^>]*>/gi)) {
    const link = attributes(tag);
    if (/\bcanonical\b/i.test(link.rel || "")) { canonical = link.href || ""; break; }
  }
  return {
    url,
    contentType: "text/html",
    title: decodeEntities(head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || ""),
    heading: cleanText(head.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || ""),
    canonical,
    metas,
    jsonLd: [...head.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((match) => match[1]),
    pdfLink: "",
    doiLinks: [],
    abstractBlock: "",
    html,
  };
}

// ── structured data (JSON-LD) ───────────────────────────────────────────────

const LD_TYPES = { scholarlyarticle: "article", article: "", medicalscholarlyarticle: "article", book: "book", chapter: "incollection", thesis: "phdthesis", report: "techreport", dataset: "misc", softwaresourcecode: "misc" };

function readJsonLd(blocks) {
  const nodes = [];
  const walk = (node) => {
    if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === "object") { nodes.push(node); walk(node["@graph"]); walk(node.mainEntity); }
  };
  for (const block of blocks || []) {
    try { walk(JSON.parse(block)); } catch { /* broken JSON on the page */ }
  }
  const typeOf = (node) => [node["@type"]].flat().map((type) => String(type ?? "").replace(/^.*[/#]/, "").toLowerCase()).find((type) => type in LD_TYPES);
  const node = nodes.find((entry) => typeOf(entry) && typeOf(entry) !== "article") || nodes.find(typeOf);
  if (!node) return {};
  const part = [node.isPartOf].flat().find(Boolean);
  const journal = part?.isPartOf && !part?.name ? [part.isPartOf].flat()[0] : part;
  const identifiers = [node.identifier, node.sameAs, node.doi, node["@id"]].flat().map((id) => (typeof id === "object" ? id?.value || id?.["@id"] : id));
  return {
    scholarly: typeOf(node) !== "article",
    type: LD_TYPES[typeOf(node)],
    title: node.headline || node.name,
    authors: [node.author || node.creator].flat().filter(Boolean).map((author) => (typeof author === "string" ? author : author.name || [author.givenName, author.familyName].filter(Boolean).join(" "))),
    date: node.datePublished || node.dateCreated,
    doi: firstDoi(identifiers),
    journal: journal?.name,
    volume: part?.volumeNumber || node.volumeNumber,
    abstract: node.abstract || node.description,
    publisher: node.publisher?.name,
    keywords: [node.keywords].flat().filter((word) => typeof word === "string"),
  };
}

// ── one paper from one page ─────────────────────────────────────────────────

const BOT_CHECK = /^(just a moment|attention required|access denied|client challenge|verifying your browser|security check|are you a robot|human verification|checking your browser|request rejected|pardon our interruption|robot check|oh noes|making sure you|service unavailable|error: the request|40[134]\b|(page )?not found|50[023]\b)/i;

export const NOT_READY = "this site is checking your browser or blocking the page. once the paper shows, open refhub again.";

const clipAbstract = (value, title, authors) => {
  const text = cleanText(value).replace(/^abstract[\s:.–-]*/i, "");
  // Some sites (ACL, CVF) use the description for a citation line, or repeat the title.
  if (!text || fold(text) === fold(title) || (authors[0] && fold(text).startsWith(fold(authors[0])))) return "";
  return text;
};

/** "Title | Site", "Title - Journal" → "Title": only for the tab title and social tags, which carry the site's name. */
const stripSite = (title, site) => {
  let text = cleanText(title).replace(/^\[[\w./-]+\]\s+/, "");
  text = text.split(/\s[|]\s/)[0];
  if (site && fold(text).endsWith(fold(site))) text = text.slice(0, text.length - cleanText(site).length).replace(/[\s:–—-]+$/, "");
  return text || cleanText(title);
};

/**
 * @param {ReturnType<typeof parseHtml>} page what the page says
 * @param {object} known what a publisher module read from the page itself; it wins over meta tags
 */
export function readPaper(page, known = {}) {
  const tags = new Map();
  for (const [key, value] of page.metas) tags.set(key, [...(tags.get(key) || []), value]);
  const all = (...keys) => keys.flatMap((key) => tags.get(key) || []);
  const ld = readJsonLd(page.jsonLd);

  const hasCitation = all("citation_title", "citation_doi", "citation_author", "citation_authors", "citation_journal_title").length > 0;
  const site = firstText(all("og:site_name", "application-name"));
  const title = firstText(known.title, all("citation_title", "dc.title", "dcterms.title", "eprints.title", "bepress_citation_title", "prism.title"), ld.scholarly ? ld.title : "")
    || stripSite(firstText(ld.title, all("og:title", "twitter:title"), page.title, page.heading), site);
  const authors = firstAuthors(known.authors, all("citation_author"), all("citation_authors"), all("bepress_citation_author"), all("dc.creator", "dcterms.creator", "eprints.creators_name"), ld.authors, hasCitation ? [] : all("author", "article:author"));
  const url = publicUrl(cleanUrl(known.url || usableCanonical(page) || page.url, page.url));
  const doi = firstDoi(known.doi, all("citation_doi", "prism.doi", "bepress_citation_doi", "publication_doi", "dc.identifier", "dcterms.identifier", "dc.identifier.doi", "dc.source"), ld.doi, page.url, url);

  const proceedings = firstText(known.booktitle, all("citation_conference_title", "citation_conference"));
  const book = firstText(all("citation_inbook_title", "citation_book_title"));
  const journal = firstText(known.journal, all("citation_journal_title", "bepress_citation_journal_title", "prism.publicationname"), book, proceedings, all("dc.relation.ispartof", "dc.source.title", "citation_series_title"), ld.journal, all("citation_journal_abbrev"));
  const thesisAt = firstText(all("citation_dissertation_institution"));
  const reportAt = firstText(all("citation_technical_report_institution"));
  const isbn = firstText(known.isbn, all("citation_isbn"));

  let type = known.type || "";
  if (!type) {
    if (thesisAt) type = /master|msc|m\.s/i.test(firstText(all("citation_dissertation_name"))) ? "mastersthesis" : "phdthesis";
    else if (reportAt) type = "techreport";
    else if (proceedings && !all("citation_journal_title").length) type = "inproceedings";
    else if (book) type = "incollection";
    else if (/^advances in neural information processing/i.test(journal)) type = "inproceedings";
    else if (all("citation_journal_title").length) type = "article";
    else if (ld.type) type = ld.type;
    else if (isbn && !journal) type = "book";
  }

  const scholarly = Boolean(hasCitation || doi || ld.scholarly || known.scholarly || (known.authors?.length && known.title) || all("dc.creator").length && all("dc.title").length);
  const pdf = [known.pdfUrls, all("citation_pdf_url", "bepress_citation_pdf_url", "eprints.document_url"), page.pdfLink].flat().map((link) => cleanUrl(link, page.url)).filter(Boolean);
  const [first, last] = [firstText(known.firstPage, all("citation_firstpage", "prism.startingpage")), firstText(known.lastPage, all("citation_lastpage", "prism.endingpage"))];

  const item = compact({
    title,
    authors,
    year: known.year || firstYear(all("citation_publication_date", "citation_date", "citation_cover_date", "citation_year", "bepress_citation_date", "prism.publicationdate"), all("dc.date.issued", "dcterms.issued", "dc.issued", "dc.date", "dcterms.date"), all("citation_online_date"), ld.date, scholarly ? [] : all("article:published_time", "date")),
    journal: journal.replace(/^arxiv\.org$/i, "arXiv"),
    booktitle: ["inproceedings", "incollection"].includes(type) ? firstText(book, proceedings) : "",
    volume: firstText(known.volume, all("citation_volume", "prism.volume", "bepress_citation_volume"), ld.volume),
    issue: firstText(known.issue, all("citation_issue", "prism.number", "bepress_citation_issue")),
    pages: first && last && first !== last ? `${first}-${last}` : first,
    doi,
    url,
    abstract: clipAbstract(firstText(known.abstract, all("citation_abstract", "dc.description", "dcterms.abstract", "dcterms.description", "eprints.abstract"), ld.scholarly ? ld.abstract : "") || page.abstractBlock || firstText(all("og:description", "description")), title, authors),
    publisher: scholarly ? firstText(known.publisher, all("citation_publisher", "dc.publisher"), ld.publisher) : "",
    school: thesisAt,
    institution: reportAt,
    issn: firstText(known.issn, all("citation_issn", "prism.issn")),
    isbn,
    keywords: keywordList(known.keywords, all("citation_keywords"), all("dc.subject"), ld.scholarly ? ld.keywords : []),
    publication_type: type || (scholarly ? "article" : "misc"),
    pdf_url: pdf.find((link) => !isSignedUrl(link)) || "",
  });

  // A bot check in place of the page. Its address may still hold the DOI, and then the DOI's record
  // is enough to save the paper: only the check's own title and text have to go.
  const tab = cleanText(page.title);
  const onlySiteName = /^[\w-]+(\.[\w-]+)+$/.test(tab) && new URL(page.url).hostname.endsWith(tab.toLowerCase());
  const botCheck = !hasCitation && !known.title && (BOT_CHECK.test(tab) || BOT_CHECK.test(title) || onlySiteName);
  if (botCheck) { delete item.title; delete item.abstract; }
  return {
    item,
    pdfUrls: [...new Set(pdf)],
    // For the download only, whatever they look like: these never become part of the paper.
    privatePdfUrls: (known.privatePdfUrls || []).map((link) => cleanUrl(link, page.url)).filter(Boolean),
    scholarly,
    // Without a type of its own, the DOI record decides what kind of paper it is.
    typeKnown: Boolean(type),
    blockReason: botCheck ? (item.doi ? "" : NOT_READY) : !item.title || !item.url ? "this page has no title to save." : "",
  };
}

function usableCanonical(page) {
  // A canonical link to the site's front page says nothing about this page.
  const canonical = cleanUrl(page.canonical, page.url);
  return canonical && new URL(canonical).pathname !== "/" ? canonical : "";
}

function keywordList(...sources) {
  for (const source of sources) {
    const words = [source].flat().filter(Boolean).flatMap((value) => cleanText(value).split(/\s*[;,]\s*/)).filter((word) => word && word.length < 80);
    if (words.length) return [...new Map(words.map((word) => [word.toLowerCase(), word])).values()].slice(0, 30);
  }
  return [];
}

// ── filling gaps from a DOI record ──────────────────────────────────────────

const RECORD_TYPES = { thesis: "phdthesis", report: "techreport" };
// The API answers "book" for chapters too; only a chapter has a book it appears in.
const typeOfRecord = (record) => (record.type === "book" && record.journal ? "incollection" : RECORD_TYPES[record.type] || record.type);

/** True when a DOI lookup is worth one request: something a citation can't do without is missing. */
export function needsRecord(capture) {
  const { item } = capture;
  return Boolean(item.doi && (!item.authors?.length || !item.year || !item.journal));
}

/** Adds what the page didn't say. The page's own words always win. */
export function fillFromRecord(capture, record) {
  if (!record) return capture;
  const { item } = capture;
  const recordType = typeOfRecord(record);
  const type = capture.typeKnown || !recordType ? item.publication_type : recordType;
  const journal = item.journal || cleanText(record.journal);
  return {
    ...capture,
    filled: true,
    item: compact({
      ...item,
      title: item.title || cleanText(record.title),
      authors: item.authors?.length ? item.authors : authorList(record.authors || []),
      year: item.year || record.year,
      journal,
      booktitle: item.booktitle || (["inproceedings", "incollection"].includes(type) ? journal : ""),
      volume: item.volume || record.volume,
      issue: item.issue || record.issue,
      pages: item.pages || record.pages,
      abstract: item.abstract || cleanText(record.abstract),
      publication_type: type,
    }),
  };
}

/**
 * A page without citation data may still link to its own DOI. With exactly one DOI on the page it's
 * a candidate; the record's title must match the page before any of it is believed.
 */
export function candidateDoi(page, capture) {
  if (capture.item.doi || capture.item.authors?.length) return "";
  const dois = [...new Set(page.doiLinks.map((link) => firstDoi(link)).filter(Boolean))];
  return dois.length === 1 ? dois[0] : "";
}

export function recordMatchesPage(record, page) {
  const title = fold(record?.title);
  return title.length > 12 && [page.title, page.heading].some((text) => fold(text).includes(title));
}
