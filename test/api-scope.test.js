import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createApi } from "../src/js/api.js";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

/** Answers every request with this status and error code, and records what was asked. */
function answer(status, code) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, method: init.method, body: init.body });
    return new Response(JSON.stringify({ error: { code, message: code } }), { status, headers: { "Content-Type": "application/json" } });
  };
  return calls;
}
const api = () => createApi({ apiBaseUrl: "https://api.example", apiKey: "k" });

test("a read-only key can't write: the API refuses an empty inbox capture for its scope", async () => {
  const calls = answer(403, "missing_scope");
  assert.equal(await api().canWrite(), false);
  assert.deepEqual(calls, [{ url: "https://api.example/api/v1/inbox", method: "POST", body: "{}" }]);
});

test("a key with vaults:write can: the empty capture gets past the scope and is refused as empty, so nothing is made", async () => {
  answer(400, "invalid_body");
  assert.equal(await api().canWrite(), true);
});

test("a rejected key is still reported as rejected, not as read-only", async () => {
  answer(401, "invalid_api_key");
  await assert.rejects(api().canWrite(), (error) => error.code === "key_rejected");
});

test("saving with a read-only key says so, and what to do", async () => {
  answer(403, "missing_scope");
  await assert.rejects(api().addItem("v", { title: "t" }), (error) => error.code === "missing_scope" && /read-only/.test(error.message) && /vaults:write/.test(error.message));
});
