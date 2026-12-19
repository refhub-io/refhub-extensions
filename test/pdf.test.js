import assert from "node:assert/strict";
import test from "node:test";
import { deflateSync } from "node:zlib";
import { isPdf, readPdf } from "../src/js/capture/pdf.js";

const pdf = (...parts) => new Uint8Array(Buffer.concat([Buffer.from("%PDF-1.7\n"), ...parts.map((part) => Buffer.from(part)), Buffer.from("\n%%EOF")]));

test("a login page is not a pdf, whatever its address says", () => {
  assert.ok(isPdf(pdf("x")));
  assert.ok(!isPdf(new TextEncoder().encode("<html>Sign in</html>")));
});

test("the DOI in the XMP packet", async () => {
  const found = await readPdf(pdf("<x:xmpmeta><prism:doi>10.1016/j.visinf.2021.01.001</prism:doi><dc:title><rdf:Alt><rdf:li>Entire document</rdf:li></rdf:Alt></dc:title></x:xmpmeta>"));
  assert.deepEqual(found, { doi: "10.1016/j.visinf.2021.01.001" });
});

test("the DOI link inside a compressed stream", async () => {
  const body = deflateSync("<</A<</S/URI/URI(https://doi.org/10.1111/cgf.14794)>>>>");
  const found = await readPdf(pdf("5 0 obj<</Filter/FlateDecode/Length 60>>stream\n", body, "\nendstream"));
  assert.equal(found.doi, "10.1111/cgf.14794");
});

test("a pdf that says nothing", async () => {
  assert.deepEqual(await readPdf(pdf("nothing here")), {});
});

test("a small file that unpacks to something huge is cut off", async () => {
  const bomb = deflateSync(Buffer.alloc(200 * 1024 * 1024));
  const started = Date.now();
  assert.deepEqual(await readPdf(pdf("5 0 obj<</Filter/FlateDecode>>stream\n", bomb, "\nendstream")), {});
  assert.ok(Date.now() - started < 2000);
});
