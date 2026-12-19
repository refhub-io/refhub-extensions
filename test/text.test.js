import assert from "node:assert/strict";
import test from "node:test";
import { authorList, cleanText, cleanUrl, findDoi, firstAuthors, firstDoi, firstYear, isPrivateHost, isSignedUrl, publicUrl, sameHost } from "../src/js/capture/text.js";

test("text: entities, tags, double escapes and odd spaces become one plain line", () => {
  assert.equal(cleanText("R&amp;D and the Reader&#39;s&nbsp;Guide"), "R&D and the Reader's Guide");
  assert.equal(cleanText("  H<sub>2</sub>O &amp;amp; more\n text"), "H 2 O & more text");
  assert.equal(cleanText("Titre : sous-titre"), "Titre : sous-titre");
  assert.equal(cleanText("p < q and r > s"), "p < q and r > s");
});

test("doi: found in addresses and text, without what isn't part of it", () => {
  assert.equal(findDoi("https://doi.org/10.1145/3585088.3593891"), "10.1145/3585088.3593891");
  assert.equal(findDoi("(doi:10.1109/TVCG.2024.3514858)."), "10.1109/tvcg.2024.3514858");
  assert.equal(findDoi("10.1016/S0021-9681(67)90001-4"), "10.1016/s0021-9681(67)90001-4");
  assert.equal(findDoi("https://www.biorxiv.org/content/10.1101/2020.07.12.199554v2.full"), "10.1101/2020.07.12.199554");
  assert.equal(findDoi("https://x.org/articles/10.3389/fpsyg.2013.00863/full"), "10.3389/fpsyg.2013.00863");
  assert.equal(findDoi("10.1371%2Fjournal.pone.0185809"), "10.1371/journal.pone.0185809");
  assert.equal(findDoi("version 10.4 of 2020/21"), "");
});

test("doi: an internal id listed first doesn't hide the real one (ACM's dc.identifier)", () => {
  assert.equal(firstDoi(["3772643"], "https://dl.acm.org/doi/10.1145/3770762.3772643"), "10.1145/3770762.3772643");
});

test("year: the first real one", () => {
  assert.equal(firstYear("2017/06/12"), 2017);
  assert.equal(firstYear("", "n.d.", "May 1984"), 1984);
  assert.equal(firstYear("12345678"), undefined);
});

test("authors: one order of names, no page furniture, nobody twice", () => {
  assert.deepEqual(authorList(["Vaswani, Ashish", "Gomez, Aidan N."]), ["Ashish Vaswani", "Aidan N. Gomez"]);
  assert.deepEqual(authorList(["King, Martin L., Jr.", "Robert Downey, Jr."]), ["Martin L. King, Jr.", "Robert Downey, Jr."]);
  assert.deepEqual(authorList(["View Profile", "Ada One", "Ada One"]), ["Ada One"]);
  assert.deepEqual(authorList(["Žídek, Augustin; O'Brien, Flann"]), ["Augustin Žídek", "Flann O'Brien"]);
});

test("authors: two sources naming the same people are not added up", () => {
  assert.deepEqual(firstAuthors(["Lakens, Daniel"], ["Daniel Lakens"]), ["Daniel Lakens"]);
});

test("addresses: tracking goes, the rest is left as it was", () => {
  assert.equal(cleanUrl("https://x.org/a?id=10.1371/journal&utm_source=mail"), "https://x.org/a?id=10.1371%2Fjournal");
  assert.equal(cleanUrl("https://x.org/a?id=10.1371/journal"), "https://x.org/a?id=10.1371/journal");
  assert.equal(cleanUrl("/pdf/1", "https://x.org/abs/1"), "https://x.org/pdf/1");
  assert.equal(cleanUrl("javascript:alert(1)"), "");
});

test("signed links are recognised", () => {
  assert.ok(isSignedUrl("https://dl.acm.org/doi/pdfdirect/10.1145/1.2?hmac=1-x"));
  assert.ok(isSignedUrl("https://pdf.sciencedirectassets.com/a/main.pdf?X-Amz-Signature=x"));
  for (const key of ["sig", "X-Goog-Signature", "X-Goog-Credential", "Key-Pair-Id", "Policy", "access_token", "authToken", "sessionid"]) assert.ok(isSignedUrl(`https://x.org/a.pdf?${key}=1`), key);
  for (const url of ["https://arxiv.org/pdf/1706.03762", "https://openreview.net/pdf?id=abc", "https://x.org/a?download=true&isDTMRedir=true&arnumber=1&monkey=1", "not a url"]) assert.ok(!isSignedUrl(url), url);
  assert.equal(publicUrl("https://x.org/article/1?token=secret#top"), "https://x.org/article/1");
});

test("a page can't send the extension to the local network, or along with another site's login", () => {
  for (const host of ["localhost", "127.0.0.1", "10.0.0.8", "192.168.1.1", "172.20.0.1", "169.254.169.254", "[::1]", "[fd00::1]", "router.lan", "nas.local"]) assert.ok(isPrivateHost(host), host);
  for (const host of ["arxiv.org", "172.15.0.1", "8.8.8.8", "www.usenix.org", "10.example.org"]) assert.ok(!isPrivateHost(host), host);
  assert.ok(sameHost("https://arxiv.org/abs/1", "https://arxiv.org/pdf/1"));
  for (const [a, b] of [["https://evil.github.io/x", "https://victim.github.io/y"], ["https://a.ac.uk/x", "https://b.ac.uk/y"], ["http://8.8.1.1/", "http://9.9.1.1/"], ["https://x.org/", "nonsense"]]) assert.ok(!sameHost(a, b), b);
});
