import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startOffsite } from "./offsite";
import { dataDir, lastSavedAt } from "./store";
import { postgresConfigured, postgresStatus } from "./postgres";
import { supabaseConfigured } from "./supabase";

/**
 * Running Potted as one server. All live state is in one process and one
 * data folder (the JSON file and the custodial wallet keys), so exactly one
 * server may use a data folder. On Railway that is the service with its
 * volume and one replica. This module:
 *
 * - claims the data folder with a lock file and a heartbeat, and warns
 *   loudly if another live server keeps using it past a redeploy's overlap;
 * - snapshots the data file and wallet keys every hour, keeping 48;
 * - starts the encrypted off-site copy (offsite.ts) when a bucket is set;
 * - reports both on /api/health.
 *
 * With Supabase set up, every save is also mirrored there and loaded back
 * on start, so a lost volume can be rebuilt (wallet keys excepted: keep
 * the backups, or use Privy wallets).
 */

const BEAT_MS = 15_000;
const STALE_MS = 45_000;
/** How long two servers may overlap before it counts as a conflict (redeploys overlap for seconds). */
const OVERLAP_MS = 30_000;
const KEEP_BACKUPS = 48;

interface Lock {
  id: string;
  host: string;
  pid: number;
  startedAt: number;
  beat: number;
}

const me: Lock = { id: `${os.hostname()}:${process.pid}:${Date.now()}`, host: os.hostname(), pid: process.pid, startedAt: Date.now(), beat: Date.now() };
interface OpsState {
  started: boolean;
  conflict: Lock | null;
  conflictSince: { id: string; at: number } | null;
  lastBackup: string | null;
  lastBackupAt: number | null;
  lastBackupError: string | null;
}
const g = globalThis as { __pottedOps?: OpsState };
const state = (g.__pottedOps ??= { started: false, conflict: null, conflictSince: null, lastBackup: null, lastBackupAt: null, lastBackupError: null });

const lockFile = () => path.join(dataDir(), "server.lock");

function readLock(): Lock | null {
  try {
    return JSON.parse(fs.readFileSync(lockFile(), "utf8")) as Lock;
  } catch {
    return null;
  }
}

function writeLock(): void {
  me.beat = Date.now();
  fs.mkdirSync(dataDir(), { recursive: true });
  const tmp = `${lockFile()}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(me));
  fs.renameSync(tmp, lockFile());
}

/**
 * Claims the data folder. The newest server always takes the lock. A fresh
 * lock held by someone else at start is normal during a redeploy (the old
 * server stops a few seconds later), so it is only a note here.
 */
export function claimDataDir(now = Date.now()): Lock | null {
  const held = readLock();
  const previous = held && held.id !== me.id && now - held.beat < STALE_MS ? held : null;
  if (previous) {
    console.log(`[potted] Taking over the data folder ${dataDir()} from the previous server (${previous.host}, pid ${previous.pid}); normal during a redeploy.`);
  }
  writeLock();
  return previous;
}

/**
 * Heartbeat: keeps our claim fresh. If a newer server took the folder over,
 * we stop writing the lock. If we are still running OVERLAP_MS after that,
 * this is not a redeploy: two servers share the data and saves will be lost.
 */
export function beat(now = Date.now()): void {
  const held = readLock();
  if (held && held.id !== me.id && now - held.beat < STALE_MS) {
    if (state.conflictSince?.id !== held.id) state.conflictSince = { id: held.id, at: now };
    if (now - state.conflictSince.at >= OVERLAP_MS && state.conflict?.id !== held.id) {
      state.conflict = held;
      console.error(
        `[potted] Another server (${held.host}, pid ${held.pid}) is using the data folder ${dataDir()}. Run exactly one server per data folder, or saves will be lost.`,
      );
    }
    return;
  }
  state.conflictSince = null;
  state.conflict = null;
  writeLock();
}

/** Copies the data file and wallet keys into backups/, keeping the newest 48 of each. */
export function backup(now = new Date()): string | null {
  const dir = dataDir();
  const out = path.join(dir, "backups");
  const stamp = now.toISOString().slice(0, 13).replace(/[-T:]/g, "");
  let made: string | null = null;
  for (const name of ["potted.json", "wallets.json"]) {
    const from = path.join(dir, name);
    if (!fs.existsSync(from)) continue;
    fs.mkdirSync(out, { recursive: true, mode: 0o700 });
    const to = path.join(out, `${name.replace(".json", "")}-${stamp}.json`);
    fs.copyFileSync(from, to);
    if (name === "wallets.json") fs.chmodSync(to, 0o600);
    made = to;
    const old = fs
      .readdirSync(out)
      .filter((f) => f.startsWith(`${name.replace(".json", "")}-`))
      .sort();
    for (const f of old.slice(0, Math.max(0, old.length - KEEP_BACKUPS))) fs.rmSync(path.join(out, f));
  }
  state.lastBackup = made ? path.basename(made) : state.lastBackup;
  if (made) {
    state.lastBackupAt = now.getTime();
    state.lastBackupError = null;
  }
  return made;
}

export function startOps(): void {
  if (state.started || process.env.VITEST) return;
  state.started = true;
  claimDataDir();
  setInterval(() => beat(), BEAT_MS).unref?.();
  const hourly = () => {
    try {
      backup();
    } catch (error) {
      state.lastBackupError = error instanceof Error ? error.message : String(error);
      console.error("[potted] backup failed:", state.lastBackupError);
    void import("./error-reports").then((m) => m.reportError(new Error(`Backup failed: ${state.lastBackupError}`), { where: "backup" }));
    }
  };
  hourly();
  setInterval(hourly, 60 * 60_000).unref?.();
  // A copy off the volume too, when a bucket is set up (offsite.ts).
  startOffsite();
}

export function opsStatus() {
  return {
    store: supabaseConfigured() ? "file, mirrored to Supabase" : postgresConfigured() ? "file, mirrored to Postgres" : "file",
    lastSavedAt: lastSavedAt(),
    lastBackup: state.lastBackup,
    lastBackupAt: state.lastBackupAt,
    lastBackupError: state.lastBackupError,
    otherServer: state.conflict ? { host: state.conflict.host, pid: state.conflict.pid, lastSeen: state.conflict.beat } : null,
    /** When the latest write to Postgres (DATABASE_URL) failed, cleared by the next one that works. The reason is only in the server log, since this is public. */
    databaseFailedAt: postgresConfigured() && postgresStatus().lastError ? postgresStatus().lastErrorAt : null,
  };
}
