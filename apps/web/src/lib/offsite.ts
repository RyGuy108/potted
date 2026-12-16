import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { deleteObject, listKeys, putObject, type S3Target } from "./s3";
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

interface OffsiteState {
  started: boolean;
  lastUploadAt: number | null;
  lastKey: string | null;
  lastBytes: number | null;
  lastError: string | null;
  lastErrorAt: number | null;
}
const g = globalThis as { __pottedOffsite?: OffsiteState };
const state = (g.__pottedOffsite ??= { started: false, lastUploadAt: null, lastKey: null, lastBytes: null, lastError: null, lastErrorAt: null });

export function resetOffsiteForTests(): void {
  Object.assign(state, { started: false, lastUploadAt: null, lastKey: null, lastBytes: null, lastError: null, lastErrorAt: null });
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
  try {
    const files = readFiles(opts.dir ?? dataDir());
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
  return true;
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
  };
}
