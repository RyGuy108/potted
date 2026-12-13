import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

// A stand-in for the chrome.storage areas shared.js uses.
function area() {
  let data = {};
  return {
    data: () => data,
    async get(keys) {
      const list = typeof keys === "string" ? [keys] : keys;
      return Object.fromEntries(list.filter((k) => k in data).map((k) => [k, data[k]]));
    },
    async set(values) {
      data = { ...data, ...values };
    },
    async remove(keys) {
      for (const k of typeof keys === "string" ? [keys] : keys) delete data[k];
    },
  };
}

let local;
let session;
beforeEach(() => {
  local = area();
  session = area();
  globalThis.chrome = { storage: { local, session } };
});

const { DEFAULT_BASE, saveBase, startConnect, takeConnectToken, tokenFromConnectUrl } = await import("../shared.js");

test("a token is taken only from the connect page the panel opened", async () => {
  const opened = await startConnect(DEFAULT_BASE);
  const nonce = new URL(opened).searchParams.get("nonce");
  assert.ok(nonce);
  assert.equal(await takeConnectToken(`${opened}#potted-token=good.token`), "good.token");
  assert.equal(local.data().token, "good.token");
  assert.equal(session.data().connectNonce, undefined, "the nonce is used once");
  // Replaying the same address after the flow finished does nothing.
  await local.remove("token");
  assert.equal(await takeConnectToken(`${opened}#potted-token=good.token`), null);
});

test("a connect link the panel did not start is ignored", async () => {
  await startConnect(DEFAULT_BASE);
  for (const url of [
    `${DEFAULT_BASE}/ext/connect#potted-token=attacker`,
    `${DEFAULT_BASE}/ext/connect?nonce=guess#potted-token=attacker`,
  ]) {
    assert.equal(await takeConnectToken(url), null, url);
  }
  assert.equal(local.data().token, undefined);
});

test("with no flow started, no connect link is accepted", async () => {
  assert.equal(await takeConnectToken(`${DEFAULT_BASE}/ext/connect?nonce=undefined#potted-token=x`), null);
  assert.equal(tokenFromConnectUrl(`${DEFAULT_BASE}/ext/connect?nonce=#potted-token=x`, DEFAULT_BASE, ""), null);
});

test("the connect page must be on the configured server", () => {
  const n = "abc";
  assert.equal(tokenFromConnectUrl(`${DEFAULT_BASE}/ext/connect?nonce=${n}#potted-token=t`, DEFAULT_BASE, n), "t");
  assert.equal(tokenFromConnectUrl(`https://evil.example/ext/connect?nonce=${n}#potted-token=t`, DEFAULT_BASE, n), null);
  assert.equal(tokenFromConnectUrl(`${DEFAULT_BASE}.evil.example/ext/connect?nonce=${n}#potted-token=t`, DEFAULT_BASE, n), null);
  assert.equal(tokenFromConnectUrl(`${DEFAULT_BASE}/ext/connectx?nonce=${n}#potted-token=t`, DEFAULT_BASE, n), null);
});

test("changing the server address drops the saved token", async () => {
  await local.set({ token: "old-server-token" });
  assert.equal(await saveBase("http://localhost:3000"), true);
  assert.deepEqual(local.data(), { base: "http://localhost:3000" });
});

test("saving the same server address keeps the token", async () => {
  await local.set({ base: "http://localhost:3000", token: "t" });
  assert.equal(await saveBase("http://localhost:3000"), false);
  assert.equal(local.data().token, "t");
});
