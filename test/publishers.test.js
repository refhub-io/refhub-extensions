import assert from "node:assert/strict";
import test from "node:test";
import { readReaderMetadata } from "../src/js/publishers/atypon.js";
import { readAuthors } from "../src/js/publishers/elsevier.js";
import { readXplore } from "../src/js/publishers/ieee.js";
import { publisherFor } from "../src/js/publishers/index.js";
import { assignedJson } from "../src/js/publishers/page-data.js";

// [address, publisher, what it is, its article page]
const ADDRESSES = [
  ["https://dl.acm.org/doi/10.1145/3585088.3593891", "atypon", "page", "https://dl.acm.org/doi/10.1145/3585088.3593891"], // refhub-extensions#10
  ["https://dl.acm.org/doi/epdf/10.1145/3585088.3593891", "atypon", "viewer", "https://dl.acm.org/doi/10.1145/3585088.3593891"],
  ["https://dl.acm.org/doi/pdf/10.1145/3585088.3593891?download=true", "atypon", "pdf", "https://dl.acm.org/doi/10.1145/3585088.3593891"],
  ["https://onlinelibrary.wiley.com/doi/epdf/10.1111/cgf.70654", "atypon", "viewer", "https://onlinelibrary.wiley.com/doi/10.1111/cgf.70654"], // #13
  ["https://onlinelibrary.wiley.com/doi/pdfdirect/10.1111/cgf.70654?hmac=x", "atypon", "pdf", "https://onlinelibrary.wiley.com/doi/10.1111/cgf.70654"],
  ["https://www.tandfonline.com/doi/pdf/10.1080/1.2", "atypon", "pdf", "https://www.tandfonline.com/doi/10.1080/1.2"],
  ["https://ieeexplore.ieee.org/stamp/stamp.jsp?tp=&arnumber=10787140", "ieee", "viewer", "https://ieeexplore.ieee.org/document/10787140"],
  ["https://ieeexplore.ieee.org/ielx8/2945/10858457/10787140.pdf?arnumber=10787140", "ieee", "pdf", "https://ieeexplore.ieee.org/document/10787140"],
  ["https://pdf.sciencedirectassets.com/1/main.pdf?X-Amz-Signature=x&pii=S2468502X21000012", "elsevier", "pdf", "https://www.sciencedirect.com/science/article/pii/S2468502X21000012"],
  ["https://arxiv.org/pdf/2308.12628v3", "arxiv", "pdf", "https://arxiv.org/abs/2308.12628"],
  ["https://arxiv.org/pdf/cs/0309040", "arxiv", "pdf", "https://arxiv.org/abs/cs/0309040"],
  ["https://arxiv.org/html/2308.12628v3", "arxiv", "viewer", "https://arxiv.org/abs/2308.12628"],
  ["https://link.springer.com/content/pdf/10.1007/s11263-015-0816-y.pdf", "springer", "pdf", "https://link.springer.com/article/10.1007/s11263-015-0816-y"],
  ["https://link.springer.com/article/10.1007/s11263-015-0816-y", "springer", "page", ""],
  ["https://www.nature.com/articles/s41586-021-03819-2.pdf", "nature", "pdf", "https://www.nature.com/articles/s41586-021-03819-2"],
  ["https://openreview.net/pdf?id=YicbFdNTTy", "openreview", "pdf", "https://openreview.net/forum?id=YicbFdNTTy"],
  ["https://aclanthology.org/N19-1423.pdf", "acl", "pdf", "https://aclanthology.org/N19-1423/"],
  ["https://proceedings.mlr.press/v139/radford21a/radford21a.pdf", "pmlr", "pdf", "https://proceedings.mlr.press/v139/radford21a.html"],
  ["https://proceedings.neurips.cc/paper_files/paper/2017/file/3f5e-Paper.pdf".replace("3f5e", "3f5ee243"), "neurips", "pdf", "https://proceedings.neurips.cc/paper_files/paper/2017/hash/3f5ee243-Abstract.html"],
  ["https://www.biorxiv.org/content/10.1101/2020.07.12.199554v2.full.pdf", "rxiv", "pdf", "https://www.biorxiv.org/content/10.1101/2020.07.12.199554v2"],
  ["https://hal.inrae.fr/hal-05579012v1/file/Bioresource%20Technology.pdf", "hal", "pdf", "https://hal.inrae.fr/hal-05579012v1"],
  ["https://journal.example.org/index.php/x/article/view/12/34", "ojs", "viewer", "https://journal.example.org/index.php/x/article/view/12"],
  ["https://example.org/paper.pdf", "generic", "pdf", ""],
  ["https://example.org/blog", "generic", "page", ""],
];

for (const [url, name, kind, landing] of ADDRESSES) {
  test(`${name}: ${url.slice(8, 90)} is a ${kind}`, () => {
    const publisher = publisherFor(url);
    assert.equal(publisher.name, name);
    assert.equal(publisher.isViewer(url) ? "viewer" : publisher.isPdf(url) ? "pdf" : "page", kind);
    if (kind !== "page" || landing) assert.equal(publisher.landing(url), landing);
  });
}

test("look-alike hosts don't get a publisher's rules", () => {
  assert.equal(publisherFor("https://arxiv.org.evil.example/pdf/1").name, "generic");
  assert.equal(publisherFor("https://evil.example/?x=https://ieeexplore.ieee.org/").name, "generic");
});

test("the pdf addresses to try are files, not readers", () => {
  for (const url of ["https://dl.acm.org/doi/10.1145/3585088.3593891", "https://onlinelibrary.wiley.com/doi/full/10.1111/cgf.70654", "https://ieeexplore.ieee.org/document/10787140/", "https://www.sciencedirect.com/science/article/pii/S2468502X21000012", "https://arxiv.org/abs/2308.12628v3"]) {
    const addresses = publisherFor(url).pdfUrls(url);
    assert.ok(addresses.length, url);
    for (const address of addresses) assert.ok(publisherFor(address).isPdf(address) && !publisherFor(address).isViewer(address), address);
  }
});

test("script data: braces and quotes inside strings don't confuse it", () => {
  assert.deepEqual(assignedJson('x; a.b = {"t":"} \\" {","n":{"m":1}}; y = {}', "a.b"), { t: '} " {', n: { m: 1 } });
  assert.equal(assignedJson("a.b = {broken", "a.b"), null);
});

test("ieee: journal and conference papers", () => {
  const html = (meta) => `<script>xplGlobal.document.metadata=${JSON.stringify(meta)};</script>`;
  const journal = readXplore(html({ title: "T", doi: "10.1109/x", authors: [{ name: "Ada One" }], publicationTitle: "TVCG", publicationYear: "2025", volume: "31", issue: "3", startPage: "1", endPage: "9", isJournal: true }));
  assert.deepEqual([journal.type, journal.volume, journal.year, journal.authors], ["article", "31", 2025, ["Ada One"]]);
  const paper = readXplore(html({ title: "T", publicationTitle: "2020 IEEE VIS", isConference: true, volume: "1" }));
  assert.deepEqual([paper.type, paper.booktitle, paper.volume], ["inproceedings", "2020 IEEE VIS", ""]);
});

test("acm and wiley: the reader's metadata service", () => {
  assert.deepEqual(readReaderMetadata({ itemInfo: { metadata: '<h4 class="title">A Title</h4><span class="author">Ada One, </span><span class="author">Ben Two and </span>', abstract: "<h2>Abstract</h2><p>Text.</p>" } }), { title: "A Title", authors: ["Ada One", "Ben Two"], abstract: "<p>Text.</p>" });
  assert.deepEqual(readReaderMetadata(null), { title: "", authors: [], abstract: "" });
});

test("sciencedirect: authors from the page", () => {
  assert.deepEqual(readAuthors('<div id="author-group"><span class="given-name">Silvia</span> <span class="text surname">Miksch</span></div>'), ["Silvia Miksch"]);
});

test("a publisher's name in someone else's address doesn't count", async () => {
  const asked = [];
  await publisherFor("https://evil.example/doi/10.1111/x.wiley.com/y").read({ html: "", url: "https://evil.example/doi/10.1111/x.wiley.com/y", fetchJson: async (address) => { asked.push(address); } });
  assert.deepEqual(asked, []);
});
