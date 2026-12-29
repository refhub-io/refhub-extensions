import assert from "node:assert/strict";
import { test } from "node:test";
import { INBOX_TARGET, inboxCapture } from "../src/js/inbox.js";

const page = {
  title: "FlashAttention-2: Faster Attention with Better Parallelism",
  authors: ["Tri Dao"],
  year: 2024,
  journal: "ICLR",
  doi: "10.48550/arXiv.2307.08691",
  url: "https://arxiv.org/abs/2307.08691",
  abstract: "Scaling Transformers to longer sequence lengths has been a major problem.",
  publication_type: "article",
};

test("the inbox is a target of its own, not a vault id", () => {
  assert.equal(INBOX_TARGET, "inbox");
});

test("a paper with a DOI goes in by DOI, keeping what the page said (its abstract too)", () => {
  assert.deepEqual(inboxCapture(page), { source_type: "doi", source_ref: "10.48550/arXiv.2307.08691", parsed_fields: page });
});

test("a paper without a DOI goes in by its title, with the rest of the page's fields", () => {
  const { doi, ...noDoi } = page;
  assert.equal(doi.length > 0, true);
  assert.deepEqual(inboxCapture(noDoi), { source_type: "manual", parsed_fields: noDoi });
});

test("fields the page left empty aren't sent", () => {
  const sent = inboxCapture({ title: " A title ", doi: "", authors: [], keywords: [], abstract: "  ", volume: undefined, pages: null, year: 2020 });
  assert.deepEqual(sent, { source_type: "manual", parsed_fields: { title: "A title", year: 2020 } });
});

test("a page with neither a title nor a DOI can't go in", () => {
  assert.throws(() => inboxCapture({ abstract: "words" }), /no title/);
});
