import assert from "node:assert/strict";
import test from "node:test";
import { candidateDoi, fillFromRecord, needsRecord, parseHtml, readPaper, recordMatchesPage } from "../src/js/capture/metadata.js";

const page = (url, tags, extra = "") => parseHtml(`<html><head>${extra}${Object.entries(tags).flatMap(([name, values]) => [values].flat().map((value) => `<meta name="${name}" content="${value}">`)).join("")}</head></html>`, url);
const read = (url, tags, extra) => readPaper(page(url, tags, extra));

test("html: attribute order, quotes inside values, entities", () => {
  const parsed = parseHtml(`<title>T &amp; U</title><meta content="Don't Panic: a > b" name='citation_title'/><link href="/a" rel="canonical">`, "https://x.org/p");
  assert.deepEqual(parsed.metas, [["citation_title", "Don't Panic: a > b"]]);
  assert.equal(parsed.title, "T & U");
  assert.equal(parsed.canonical, "/a");
});

test("a journal article, complete", () => {
  const { item } = read("https://x.org/1", { citation_title: "A Paper", citation_author: ["Doe, Jane", "Roe, Max"], citation_journal_title: "J", citation_volume: "7", citation_issue: "2", citation_firstpage: "11", citation_lastpage: "29", citation_publication_date: "2019/02/01", citation_doi: "10.5555/ABC", citation_keywords: "a; b; A", citation_pdf_url: "/1.pdf" });
  assert.deepEqual(item, { title: "A Paper", authors: ["Jane Doe", "Max Roe"], year: 2019, journal: "J", volume: "7", issue: "2", pages: "11-29", doi: "10.5555/abc", url: "https://x.org/1", keywords: ["A", "b"], publication_type: "article", pdf_url: "https://x.org/1.pdf" });
});

test("year: citation_date is read (Open Journal Systems, PLOS), and first publication beats the latest revision (arXiv)", () => {
  assert.equal(read("https://x.org/1", { citation_title: "A", citation_date: "2017/10/18" }).item.year, 2017);
  assert.equal(read("https://arxiv.org/abs/1", { citation_title: "A", citation_date: "2017/06/12", citation_online_date: "2023/08/02" }).item.year, 2017);
});

test("types: conference paper, chapter, thesis, report, web page", () => {
  const type = (tags) => read("https://x.org/1", { citation_title: "A", ...tags }).item.publication_type;
  assert.equal(type({ citation_conference_title: "Proc. X" }), "inproceedings");
  assert.equal(type({ citation_inbook_title: "Book" }), "incollection");
  assert.equal(type({ citation_dissertation_institution: "TU Wien" }), "phdthesis");
  assert.equal(type({ citation_technical_report_institution: "CERN" }), "techreport");
  assert.equal(read("https://blog.org/p", {}, "<title>My post | Blog</title>").item.publication_type, "misc");
  assert.equal(read("https://blog.org/p", {}, "<title>My post | Blog</title>").item.title, "My post");
});

test("a bot check is never saved as a paper, but its address can still say which paper it is", () => {
  assert.match(read("https://x.org/1", {}, "<title>Just a moment...</title>").blockReason, /checking your browser/i);
  assert.match(read("https://www.x.org/1", {}, "<title>x.org</title>").blockReason, /checking your browser/i);
  const rescued = read("https://www.biorxiv.org/content/10.1101/2020.07.12.199554v2", {}, "<title>Just a moment...</title>");
  assert.equal(rescued.blockReason, "");
  assert.equal(rescued.item.title, undefined);
  assert.equal(rescued.item.doi, "10.1101/2020.07.12.199554");
});

test("a citation line or the title again is not an abstract", () => {
  assert.equal(read("https://x.org/1", { citation_title: "BERT", citation_author: "Jacob Devlin", description: "Jacob Devlin, Ming-Wei Chang. NAACL 2019." }).item.abstract, undefined);
});

test("a publisher's personal pdf link never becomes part of the paper, whatever it looks like", () => {
  const link = "https://dl.acm.org/doi/pdfdirect/10.1145/1.2?looks=harmless";
  const paper = readPaper(page("https://dl.acm.org/doi/10.1145/1.2", {}), { title: "A", doi: "10.1145/1.2", scholarly: true, privatePdfUrls: [link] });
  assert.deepEqual([paper.privatePdfUrls, paper.pdfUrls, paper.item.pdf_url], [[link], [], undefined]);
});

test("signed links found on the page are downloaded from, not saved", () => {
  const paper = read("https://x.org/1?token=abc", { citation_title: "A", citation_pdf_url: "/a.pdf?X-Amz-Signature=s" });
  assert.deepEqual([paper.pdfUrls.length, paper.item.pdf_url, paper.item.url], [1, undefined, "https://x.org/1"]);
});

test("a DOI record fills gaps, and the page's own words win", () => {
  const capture = read("https://dl.acm.org/doi/10.1145/1.2", {}, "<title>Page Title</title>");
  assert.ok(needsRecord(capture));
  const { item } = fillFromRecord(capture, { title: "Record Title", authors: ["Ada One"], year: 2023, journal: "Proc. IDC", pages: "1-9", type: "inproceedings" });
  assert.equal(item.title, "Page Title");
  assert.deepEqual([item.authors, item.year, item.booktitle, item.pages, item.publication_type], [["Ada One"], 2023, "Proc. IDC", "1-9", "inproceedings"]);
  assert.equal(fillFromRecord(capture, { type: "book", journal: "The Book" }).item.publication_type, "incollection");
});

test("a DOI linked from a page counts only when it's the only one and the titles match", () => {
  const blog = { ...parseHtml("<title>A Very Particular Title | Press</title>", "https://press.org/1"), doiLinks: ["https://doi.org/10.1/x1", "https://doi.org/10.1/x1"] };
  blog.doiLinks = ["https://doi.org/10.1234/abc"];
  assert.equal(candidateDoi(blog, readPaper(blog)), "10.1234/abc");
  assert.ok(recordMatchesPage({ title: "A very particular title" }, blog));
  assert.ok(!recordMatchesPage({ title: "Somebody else's paper" }, blog));
  blog.doiLinks.push("https://doi.org/10.1234/def");
  assert.equal(candidateDoi(blog, readPaper(blog)), "");
});

test("an error page is not a paper", () => {
  for (const title of ["404 Not Found", "Page not found", "403 Forbidden"]) assert.ok(read("https://x.org/1", {}, `<title>${title}</title>`).blockReason, title);
  assert.ok(readPaper(parseHtml("<h1>404 Not Found</h1>", "https://x.org/1")).blockReason);
  assert.equal(read("https://x.org/1", { citation_title: "Not Found: A Study", citation_author: "A B" }, "<title>Not Found: A Study</title>").blockReason, "");
});
