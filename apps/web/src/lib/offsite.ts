import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { deleteObject, getObject, listKeys, putObject, type S3Target } from "./s3";
import { dataDir } from "./store";

/**
 * Off-site backups. The hourly copies in ops.ts sit on the same volume as
 * the data, so they go if the volume goes. This sends an encrypted copy of
 * the data file and the wallet keys to an S3-compatible bucket (a Railway
 * bucket, Cloudflare R2 or S3) every 6 hours, as one file per UTC day
 * (potted/2026-12-14.pbak), and deletes days older than
 * POTTED_BACKUP_KEEP_DAYS (30).
 *
 * The file is gzipped JSON sealed with AES-256-GCM under POTTED_BACKUP_KEY
 * (32 random bytes, base64 or hex). Keep a copy of that key outside
 * Railway: without it the backups cannot be opened. Restore with
 * `pnpm --filter @potted/web backup` (see docs/backups.md).
 *
 * After each upload the server downloads the file again and runs a restore
 * check on it (restoreCheck): it must decrypt with the key, hold exactly the
 * files that were sent, parse as Potted data, and every wallet key in it must
 * match its address. A failure shows on /api/health and in error reports.
 */

const MAGIC = Buffer.from("PBAK1");
const FILES = ["potted.json", "wallets.json"] as const;
const PREFIX = "potted/";
const FIRST_MS = 2 * 60_000;
const EVERY_MS = 6 * 60 * 60_000;

export interface OffsiteConfig {
  target: S3Target;
  key: Buffer;
  keepDays: number;
}

/** null when off (no bucket set); a problem string when half set up. */
export function offsiteConfig(env: NodeJS.ProcessEnv = process.env): { config: OffsiteConfig | null; problem: string | null } {
  const bucket = env.POTTED_BACKUP_BUCKET?.trim();
  if (!bucket) return { config: null, problem: null };
  const missing = ["POTTED_BACKUP_ENDPOINT", "POTTED_BACKUP_ACCESS_KEY_ID", "POTTED_BACKUP_SECRET_ACCESS_KEY", "POTTED_BACKUP_KEY"].filter((n) => !env[n]?.trim());
  if (missing.length) return { config: null, problem: `Off-site backups need ${missing.join(", ")}` };
  let key: Buffer;
  try {
    key = backupKey(env.POTTED_BACKUP_KEY!);
  } catch (err) {
    return { config: null, problem: err instanceof Error ? err.message : String(err) };
  }
  return {
    config: {
      target: {
        endpoint: env.POTTED_BACKUP_ENDPOINT!.trim(),
        bucket,
        region: env.POTTED_BACKUP_REGION?.trim() || "auto",
        accessKeyId: env.POTTED_BACKUP_ACCESS_KEY_ID!.trim(),
        secretAccessKey: env.POTTED_BACKUP_SECRET_ACCESS_KEY!.trim(),
        pathStyle: env.POTTED_BACKUP_PATH_STYLE === "1",
      },
      key,
      keepDays: Math.max(1, Number(env.POTTED_BACKUP_KEEP_DAYS) || 30),
    },
    problem: null,
  };
}

export function backupKey(raw: string): Buffer {
  const v = raw.trim();
  const key = /^[0-9a-f]{64}$/i.test(v) ? Buffer.from(v, "hex") : Buffer.from(v, "base64");
  if (key.length !== 32) throw new Error("POTTED_BACKUP_KEY must be 32 bytes (base64 or hex)");
  return key;
}

export interface Bundle {
  v: 1;
  createdAt: string;
  files: Record<string, string>;
}

export function pack(files: Record<string, string>, key: Buffer, now = new Date()): Buffer {
  const bundle: Bundle = { v: 1, createdAt: now.toISOString(), files };
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(MAGIC);
  const body = Buffer.concat([cipher.update(gzipSync(JSON.stringify(bundle))), cipher.final()]);
  return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), body]);
}

/** Throws on a wrong key or a damaged file. */
export function unpack(buf: Buffer, key: Buffer): Bundle {
  if (!buf.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error("Not a Potted backup file");
  const at = MAGIC.length;
  const decipher = createDecipheriv("aes-256-gcm", key, buf.subarray(at, at + 12));
  decipher.setAAD(MAGIC);
  decipher.setAuthTag(buf.subarray(at + 12, at + 28));
  const plain = Buffer.concat([decipher.update(buf.subarray(at + 28)), decipher.final()]);
  return JSON.parse(gunzipSync(plain).toString("utf8")) as Bundle;
}

export const dayKey = (now: Date) => `${PREFIX}${now.toISOString().slice(0, 10)}.pbak`;

/** Daily files older than keepDays (today counts as day 0). Other keys are left alone. */
export function expiredKeys(keys: string[], keepDays: number, now = new Date()): string[] {
  const cutoff = Date.parse(now.toISOString().slice(0, 10)) - keepDays * 86_400_000;
  return keys.filter((k) => {
    const m = /^potted\/(\d{4}-\d{2}-\d{2})\.pbak$/.exec(k);
    return m?.[1] ? Date.parse(m[1]) < cutoff : false;
  });
}

export interface RestoreReport {
  createdAt: string;
  users: number;
  challenges: number;
  pledges: number;
  walletKeys: number;
}

/**
 * What a restore from this backup would bring back. Throws, in plain words,
 * if the file could not be restored: wrong key, damage, files that differ
 * from `expected`, data that is not Potted's, or a wallet key that does not
 * match its address (funds in that wallet could not be moved).
 */
export async function restoreCheck(buf: Buffer, key: Buffer, expected?: Record<string, string>): Promise<RestoreReport> {
  let bundle: Bundle;
  try {
    bundle = unpack(buf, key);
  } catch (err) {
    throw new Error(`it does not open with POTTED_BACKUP_KEY (${err instanceof Error ? err.message : String(err)})`);
  }
  if (expected) {
    const names = (o: Record<string, string>) => Object.keys(o).sort().join(",");
    if (names(bundle.files) !== names(expected)) throw new Error(`it holds ${names(bundle.files) || "no files"}, not ${names(expected)}`);
    for (const [name, text] of Object.entries(expected)) if (bundle.files[name] !== text) throw new Error(`its ${name} differs from what was sent`);
  }
  const dataText = bundle.files["potted.json"];
  if (!dataText) throw new Error("it has no potted.json");
  let data: { users?: unknown; challenges?: unknown; pledges?: unknown };
  try {
    data = JSON.parse(dataText);
  } catch {
    throw new Error("its potted.json is not valid JSON");
  }
  if (!Array.isArray(data.users) || !Array.isArray(data.challenges)) throw new Error("its potted.json is not Potted data");
  let walletKeys = 0;
  if (bundle.files["wallets.json"] !== undefined) {
    let saved: Record<string, unknown>;
    try {
      saved = JSON.parse(bundle.files["wallets.json"]);
    } catch {
      throw new Error("its wallets.json is not valid JSON");
    }
    const { PublicKey } = await import("@solana/web3.js");
    for (const [address, secret] of Object.entries(saved)) {
      const ok = Array.isArray(secret) && secret.length === 64 && secret.every((n) => Number.isInteger(n) && n >= 0 && n < 256);
      if (!ok || new PublicKey(Uint8Array.from(secret.slice(32) as number[])).toBase58() !== address) throw new Error(`its wallet key for ${address.slice(0, 6)}… does not match the address`);
      walletKeys++;
    }
  }
  return {
    createdAt: bundle.createdAt,
    users: data.users.length,
    challenges: data.challenges.length,
    pledges: Array.isArray(data.pledges) ? data.pledges.length : 0,
    walletKeys,
  };
}

interface OffsiteState {
  started: boolean;
  lastUploadAt: number | null;
  lastKey: string | null;
  lastBytes: number | null;
  lastError: string | null;
  lastErrorAt: number | null;
  lastCheckedAt: number | null;
  lastCheck: RestoreReport | null;
  lastCheckError: string | null;
}
const EMPTY: OffsiteState = { started: false, lastUploadAt: null, lastKey: null, lastBytes: null, lastError: null, lastErrorAt: null, lastCheckedAt: null, lastCheck: null, lastCheckError: null };
const g = globalThis as { __pottedOffsite?: OffsiteState };
const state = (g.__pottedOffsite ??= { ...EMPTY });

export function resetOffsiteForTests(): void {
  Object.assign(state, EMPTY);
}

function readFiles(dir: string): Record<string, string> {
  const files: Record<string, string> = {};
  for (const name of FILES) {
    const file = path.join(/*turbopackIgnore: true*/ dir, name);
    if (fs.existsSync(/*turbopackIgnore: true*/ file)) files[name] = fs.readFileSync(/*turbopackIgnore: true*/ file, "utf8");
  }
  return files;
}

/** One upload plus clean-up. Records the outcome for /api/health; never throws. */
export async function uploadOffsite(opts: { config?: OffsiteConfig; now?: Date; fetchFn?: typeof fetch; dir?: string } = {}): Promise<boolean> {
  const config = opts.config ?? offsiteConfig().config;
  if (!config) return false;
  const now = opts.now ?? new Date();
  const fetchFn = opts.fetchFn ?? fetch;
  let files: Record<string, string>;
  try {
    files = readFiles(opts.dir ?? dataDir());
    if (!files["potted.json"]) throw new Error("no data file to back up yet");
    const body = pack(files, config.key, now);
    const key = dayKey(now);
    await putObject(config.target, key, body, fetchFn);
    Object.assign(state, { lastUploadAt: now.getTime(), lastKey: key, lastBytes: body.length, lastError: null, lastErrorAt: null });
    if (!process.env.VITEST) console.log(`[potted] off-site backup saved: ${key} (${Math.ceil(body.length / 1024)} KB)`);
  } catch (err) {
    state.lastError = err instanceof Error ? err.message : String(err);
    state.lastErrorAt = now.getTime();
    console.error("[potted] off-site backup failed:", state.lastError);
    void import("./error-reports").then((m) => m.reportError(new Error(`Off-site backup failed: ${state.lastError}`), { where: "offsite-backup" }));
    return false;
  }
  try {
    for (const old of expiredKeys(await listKeys(config.target, PREFIX, fetchFn), config.keepDays, now)) await deleteObject(config.target, old, fetchFn);
  } catch (err) {
    // The new copy is safe; old ones just linger until the next run.
    console.error("[potted] off-site backup clean-up failed:", err instanceof Error ? err.message : err);
  }
  await checkUploaded(config, dayKey(now), files, now, fetchFn);
  return true;
}

/** Downloads what was just uploaded and runs restoreCheck on it. Never throws. */
async function checkUploaded(config: OffsiteConfig, key: string, sent: Record<string, string>, now: Date, fetchFn: typeof fetch): Promise<void> {
  try {
    const report = await restoreCheck(await getObject(config.target, key, fetchFn), config.key, sent);
    Object.assign(state, { lastCheckedAt: now.getTime(), lastCheck: report, lastCheckError: null });
    if (!process.env.VITEST) console.log(`[potted] off-site backup restore check passed: ${report.users} accounts, ${report.challenges} challenges, ${report.walletKeys} wallet keys`);
  } catch (err) {
    state.lastCheckError = `${key} could not be restored: ${err instanceof Error ? err.message : String(err)}`;
    state.lastCheckedAt = now.getTime();
    state.lastCheck = null;
    console.error(`[potted] off-site backup restore check failed: ${state.lastCheckError}`);
    void import("./error-reports").then((m) => m.reportError(new Error(`Off-site restore check failed: ${state.lastCheckError}`), { where: "offsite-restore-check" }));
  }
}

export function startOffsite(): void {
  if (state.started || process.env.VITEST) return;
  const { config, problem } = offsiteConfig();
  if (problem) console.error(`[potted] ${problem}; off-site backups are off.`);
  if (!config) return;
  state.started = true;
  setTimeout(() => void uploadOffsite(), FIRST_MS).unref?.();
  setInterval(() => void uploadOffsite(), EVERY_MS).unref?.();
}

/** The last restore check's counts; kept off /api/health, which anyone can read. */
export function lastRestoreCheck(): RestoreReport | null {
  return state.lastCheck;
}

export function offsiteStatus(env: NodeJS.ProcessEnv = process.env) {
  const { config, problem } = offsiteConfig(env);
  return {
    on: Boolean(config),
    problem,
    lastUploadAt: state.lastUploadAt,
    lastFile: state.lastKey,
    lastBytes: state.lastBytes,
    lastError: state.lastError,
    lastErrorAt: state.lastErrorAt,
    lastCheckedAt: state.lastCheckedAt,
    lastCheckError: state.lastCheckError,
  };
}
