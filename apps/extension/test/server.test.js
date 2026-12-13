import assert from "node:assert/strict";
import { test } from "node:test";

globalThis.chrome = { storage: { local: {}, session: {} } };
const { BUSY_MESSAGE, callServer, oneAtATime } = await import("../shared.js");

const reply = (status, body = {}) => async () => new Response(JSON.stringify(body), { status });

test("callServer returns the JSON of a good answer", async () => {
  assert.deepEqual(await callServer("https://p.test/api/ext/me", {}, { fetchImpl: reply(200, { ok: 1 }) }), { ok: 1 });
});

test("a 502 while the server restarts is marked busy, with a plain message", async () => {
  await assert.rejects(callServer("https://p.test/api/ext/me", {}, { fetchImpl: reply(502) }), (e) => e.busy && e.status === 502 && e.message === BUSY_MESSAGE);
});

test("other errors keep the server's own message", async () => {
  await assert.rejects(callServer("https://p.test/api/ext/me", {}, { fetchImpl: reply(400, { error: "Too small" }) }), (e) => !e.busy && e.message === "Too small");
});

test("a request that hangs gives up after the timeout and is marked busy", async () => {
  const hang = (_url, { signal }) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))));
  const started = Date.now();
  await assert.rejects(callServer("https://p.test/api/ext/me", {}, { fetchImpl: hang, timeoutMs: 50 }), (e) => e.busy && e.message === BUSY_MESSAGE);
  assert.ok(Date.now() - started < 1000);
});

test("oneAtATime never runs two jobs at once and folds waiting calls into one", async () => {
  let running = 0;
  let most = 0;
  const runs = [];
  let release;
  const job = oneAtATime(async (force) => {
    running++;
    most = Math.max(most, running);
    runs.push(force);
    if (runs.length === 1) await new Promise((r) => (release = r));
    running--;
  });
  const first = job(false);
  await Promise.resolve();
  job(false);
  job(true);
  job(false);
  release();
  await first;
  assert.equal(most, 1);
  assert.deepEqual(runs, [false, true]);
});
