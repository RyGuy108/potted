import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { Keypair } from "@solana/web3.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET } from "../src/app/api/health/route";
import { healthIssues, type HealthInput } from "../src/lib/health";
import { dayKey, expiredKeys, offsiteConfig, offsiteStatus, lastRestoreCheck, pack, resetOffsiteForTests, restoreCheck, unpack, uploadOffsite, type OffsiteConfig } from "../src/lib/offsite";
import { signV4 } from "../src/lib/s3";

describe("S3 signing", () => {
  // AWS's published Signature Version 4 examples for S3.
  const creds = { region: "us-east-1", accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", now: new Date("2013-05-24T00:00:00Z") };
  const sig = (h: Record<string, string>) => (h.authorization ?? "").split("Signature=")[1];

  it("matches AWS's GET object example", () => {
    const h = signV4({ ...creds, method: "GET", url: new URL("https://examplebucket.s3.amazonaws.com/test.txt"), headers: { Range: "bytes=0-9" } });
    expect(sig(h)).toBe("f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41");
  });
  it("matches AWS's list objects example", () => {
    const h = signV4({ ...creds, method: "GET", url: new URL("https://examplebucket.s3.amazonaws.com/?max-keys=2&prefix=J") });
    expect(sig(h)).toBe("34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7");
  });
  it("matches AWS's PUT object example", () => {
    const h = signV4({
      ...creds,
      method: "PUT",
      url: new URL("https://examplebucket.s3.amazonaws.com/test$file.text"),
      headers: { Date: "Fri, 24 May 2013 00:00:00 GMT", "x-amz-storage-class": "REDUCED_REDUNDANCY" },
      body: "Welcome to Amazon S3.",
    });
    expect(sig(h)).toBe("98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd");
  });
});

describe("backup files", () => {
  const key = randomBytes(32);
  it("round-trips and refuses a wrong key or a changed byte", () => {
    const buf = pack({ "potted.json": '{"a":1}', "wallets.json": "[]" }, key, new Date("2026-12-14T00:00:00Z"));
    expect(unpack(buf, key)).toEqual({ v: 1, createdAt: "2026-12-14T00:00:00.000Z", files: { "potted.json": '{"a":1}', "wallets.json": "[]" } });
    expect(buf.toString("latin1")).not.toContain("wallets");
    expect(() => unpack(buf, randomBytes(32))).toThrow();
    const bad = Buffer.from(buf);
    bad[bad.length - 1] = (bad[bad.length - 1] ?? 0) ^ 1;
    expect(() => unpack(bad, key)).toThrow();
  });

  it("keeps the last 30 days and leaves other files alone", () => {
    const now = new Date("2026-12-31T12:00:00Z");
    const keys = ["potted/2026-11-30.pbak", "potted/2026-12-01.pbak", "potted/2026-12-31.pbak", "potted/notes.txt"];
    expect(expiredKeys(keys, 30, now)).toEqual(["potted/2026-11-30.pbak"]);
    expect(dayKey(now)).toBe("potted/2026-12-31.pbak");
  });
});

describe("off-site settings", () => {
  const full = {
    POTTED_BACKUP_BUCKET: "bkt",
    POTTED_BACKUP_ENDPOINT: "https://t3.storageapi.dev",
    POTTED_BACKUP_ACCESS_KEY_ID: "id",
    POTTED_BACKUP_SECRET_ACCESS_KEY: "secret",
    POTTED_BACKUP_KEY: randomBytes(32).toString("base64"),
  } as unknown as NodeJS.ProcessEnv;

  it("is off with no bucket, names what is missing, and checks the key", () => {
    expect(offsiteConfig({} as NodeJS.ProcessEnv)).toEqual({ config: null, problem: null });
    expect(offsiteConfig({ POTTED_BACKUP_BUCKET: "bkt" } as unknown as NodeJS.ProcessEnv).problem).toMatch(/POTTED_BACKUP_KEY/);
    expect(offsiteConfig({ ...full, POTTED_BACKUP_KEY: "short" }).problem).toMatch(/32 bytes/);
    const { config } = offsiteConfig(full);
    expect(config?.target).toMatchObject({ bucket: "bkt", region: "auto", pathStyle: false });
    expect(config?.keepDays).toBe(30);
  });
});

const pair = Keypair.generate();
const DATA = JSON.stringify({ users: [{ id: "u1", wallet: pair.publicKey.toBase58() }], challenges: [], pledges: [] });
const WALLETS = JSON.stringify({ [pair.publicKey.toBase58()]: Array.from(pair.secretKey) });

describe("restore check", () => {
  const key = randomBytes(32);
  it("reports what a restore brings back", async () => {
    expect(await restoreCheck(pack({ "potted.json": DATA, "wallets.json": WALLETS }, key, new Date("2026-12-17T00:00:00Z")), key)).toEqual({
      createdAt: "2026-12-17T00:00:00.000Z",
      users: 1,
      challenges: 0,
      pledges: 0,
      walletKeys: 1,
    });
  });
  it("refuses a wrong key, data that isn't Potted's and a wallet key for another address", async () => {
    await expect(restoreCheck(pack({ "potted.json": DATA }, key), randomBytes(32))).rejects.toThrow(/does not open with POTTED_BACKUP_KEY/);
    await expect(restoreCheck(pack({ "potted.json": '{"users":[]}' }, key), key)).rejects.toThrow(/not Potted data/);
    const other = Keypair.generate();
    const swapped = JSON.stringify({ [pair.publicKey.toBase58()]: Array.from(other.secretKey) });
    await expect(restoreCheck(pack({ "potted.json": DATA, "wallets.json": swapped }, key), key)).rejects.toThrow(/does not match the address/);
  });
});

describe("uploading", () => {
  let dir: string;
  const key = randomBytes(32);
  const config: OffsiteConfig = {
    target: { endpoint: "https://t3.storageapi.dev", bucket: "bkt", region: "auto", accessKeyId: "id", secretAccessKey: "secret" },
    key,
    keepDays: 30,
  };
  beforeEach(() => {
    resetOffsiteForTests();
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "potted-offsite-"));
    fs.writeFileSync(path.join(dir, "potted.json"), DATA);
    fs.writeFileSync(path.join(dir, "wallets.json"), WALLETS);
  });

  it("puts today's encrypted file, then deletes days past the limit", async () => {
    const calls: { method: string; url: string; body?: Uint8Array; auth?: string }[] = [];
    let stored: Buffer | undefined;
    const fetchFn = (async (url: URL, init: RequestInit) => {
      const headers = init.headers as Record<string, string>;
      calls.push({ method: init.method!, url: String(url), body: init.body as Uint8Array | undefined, auth: headers.authorization });
      if (init.method === "PUT") stored = Buffer.from(init.body as Uint8Array);
      if (init.method === "GET" && String(url).endsWith(".pbak")) return new Response(new Uint8Array(stored!));
      if (init.method === "GET") return new Response("<ListBucketResult><Contents><Key>potted/2026-10-01.pbak</Key></Contents><Contents><Key>potted/2026-12-14.pbak</Key></Contents></ListBucketResult>");
      return new Response(null, { status: 200 });
    }) as unknown as typeof fetch;
    const now = new Date("2026-12-14T18:00:00Z");
    expect(await uploadOffsite({ config, now, fetchFn, dir })).toBe(true);
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      "PUT https://bkt.t3.storageapi.dev/potted/2026-12-14.pbak",
      "GET https://bkt.t3.storageapi.dev/?list-type=2&prefix=potted%2F",
      "DELETE https://bkt.t3.storageapi.dev/potted/2026-10-01.pbak",
      "GET https://bkt.t3.storageapi.dev/potted/2026-12-14.pbak",
    ]);
    expect(calls[0]?.auth).toMatch(/^AWS4-HMAC-SHA256 Credential=id\/\d{8}\/auto\/s3\/aws4_request/);
    expect(unpack(Buffer.from(calls[0]!.body!), key).files).toEqual({ "potted.json": DATA, "wallets.json": WALLETS });
    expect(offsiteStatus({} as NodeJS.ProcessEnv)).toMatchObject({
      lastFile: "potted/2026-12-14.pbak",
      lastUploadAt: now.getTime(),
      lastError: null,
      lastCheckedAt: now.getTime(),
      lastCheckError: null,
    });
    expect(lastRestoreCheck()).toMatchObject({ users: 1, challenges: 0, pledges: 0, walletKeys: 1 });
  });

  it("flags an upload that comes back different as not restorable", async () => {
    const fetchFn = (async (url: URL, init: RequestInit) => {
      if (init.method === "GET" && String(url).endsWith(".pbak")) return new Response(new Uint8Array(pack({ "potted.json": DATA }, key)));
      if (init.method === "GET") return new Response("<ListBucketResult></ListBucketResult>");
      return new Response(null, { status: 200 });
    }) as unknown as typeof fetch;
    expect(await uploadOffsite({ config, fetchFn, dir })).toBe(true);
    const status = offsiteStatus({} as NodeJS.ProcessEnv);
    expect(status.lastCheckError).toMatch(/could not be restored: it holds potted\.json, not potted\.json,wallets\.json/);
    expect(lastRestoreCheck()).toBeNull();
  });

  it("records a refused upload without throwing", async () => {
    const fetchFn = (async () => new Response("denied", { status: 403 })) as unknown as typeof fetch;
    expect(await uploadOffsite({ config, fetchFn, dir })).toBe(false);
    expect(offsiteStatus({} as NodeJS.ProcessEnv).lastError).toBe("storage PUT failed: HTTP 403");
  });
});

describe("health", () => {
  const now = Date.parse("2026-12-14T18:00:00Z");
  const base = (): HealthInput => ({
    now,
    upMs: 60 * 60_000,
    schedulerWanted: true,
    scheduler: { on: true, running: false, last: { at: now - 10_000, ms: 50, streamers: 2, errors: 0 }, lastError: null },
    ops: { store: "file", lastSavedAt: now, lastBackup: "potted-x.json", lastBackupAt: now - 30 * 60_000, lastBackupError: null, otherServer: null, databaseFailedAt: null },
    offsite: { on: true, problem: null, lastUploadAt: now - 60 * 60_000, lastFile: "potted/2026-12-14.pbak", lastBytes: 100, lastError: null, lastErrorAt: null, lastCheckedAt: null, lastCheckError: null },
  });

  it("is clean when everything ran recently", () => {
    expect(healthIssues(base())).toEqual([]);
  });

  it("names a stalled background job, a failed or missing backup", () => {
    const h = base();
    h.scheduler.last!.at = now - 20 * 60_000;
    h.offsite.lastError = "storage PUT failed: HTTP 403";
    expect(healthIssues(h)).toEqual(["The background job has not finished a pass in 20 minutes.", "The off-site backup failed: storage PUT failed: HTTP 403"]);
    const old = base();
    old.offsite.lastUploadAt = now - 30 * 60 * 60_000;
    old.ops.lastBackupAt = now - 3 * 60 * 60_000;
    expect(healthIssues(old)).toEqual(["No hourly backup in 3 hours.", "No off-site backup in 30 hours."]);
    const bad = base();
    bad.offsite.lastCheckError = "potted/2026-12-14.pbak could not be restored: its potted.json is not valid JSON";
    expect(healthIssues(bad)).toEqual(["The off-site backup's restore check failed: potted/2026-12-14.pbak could not be restored: its potted.json is not valid JSON"]);
  });

  it("gives a fresh server a few minutes before calling things late", () => {
    const h = base();
    h.upMs = 60_000;
    h.scheduler.last = null;
    h.offsite.lastUploadAt = null;
    expect(healthIssues(h)).toEqual([]);
  });

  describe("the route", () => {
    afterEach(() => {
      delete process.env.POTTED_BACKUP_BUCKET;
      delete process.env.POTTED_SCHEDULER;
    });
    it("answers 200 always, and 503 with ?strict=1 when something is wrong", async () => {
      process.env.POTTED_SCHEDULER = "off";
      const fine = await GET(new Request("http://x/api/health?strict=1"));
      expect(fine.status).toBe(200);
      expect(await fine.json()).toMatchObject({ ok: true, issues: [] });

      process.env.POTTED_BACKUP_BUCKET = "bkt";
      const plain = await GET(new Request("http://x/api/health"));
      expect(plain.status).toBe(200);
      const strict = await GET(new Request("http://x/api/health?strict=1"));
      expect(strict.status).toBe(503);
      const body = await strict.json();
      expect(body.ok).toBe(false);
      expect(body.issues[0]).toMatch(/^Off-site backups need POTTED_BACKUP_ENDPOINT/);
    });
  });
});
