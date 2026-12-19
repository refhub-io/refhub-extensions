import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

for (const page of ["popup", "options"]) {
  test(`${page}.html has no capitals in its text`, async () => {
    const html = await readFile(new URL(`../src/${page}.html`, import.meta.url), "utf8");
    const texts = [...html.matchAll(/>([^<>]+)</g), ...html.matchAll(/(?:title|alt|aria-label|placeholder)="([^"]*)"/g)].map((match) => match[1]);
    assert.deepEqual(texts.filter((text) => /[A-Z]/.test(text)), []);
  });
}
