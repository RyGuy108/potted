import { offsiteStatus } from "./offsite";
import { opsStatus } from "./ops";
import { schedulerStatus } from "./scheduler";

/**
 * What /api/health reports as wrong, in plain words. Empty when all is
 * well. An uptime checker pointed at /api/health?strict=1 gets a 503
 * whenever this is not empty (docs/backups.md).
 */

const START_GRACE_MS = 5 * 60_000;
const PASS_STALE_MS = 5 * 60_000;
const LOCAL_BACKUP_STALE_MS = 2 * 60 * 60_000 + 10 * 60_000;
const OFFSITE_STALE_MS = 26 * 60 * 60_000;
const OFFSITE_FIRST_MS = 30 * 60_000;

export interface HealthInput {
  now: number;
  upMs: number;
  schedulerWanted: boolean;
  scheduler: ReturnType<typeof schedulerStatus>;
  ops: ReturnType<typeof opsStatus>;
  offsite: ReturnType<typeof offsiteStatus>;
}

const ago = (ms: number) => (ms >= 2 * 60 * 60_000 ? `${Math.round(ms / (60 * 60_000))} hours` : `${Math.round(ms / 60_000)} minutes`);

export function healthIssues(h: HealthInput): string[] {
  const issues: string[] = [];
  const settled = h.upMs >= START_GRACE_MS;
  if (h.schedulerWanted) {
    if (!h.scheduler.on) issues.push("The background job is not running.");
    else if (settled && !h.scheduler.running) {
      const lastAt = h.scheduler.last?.at ?? null;
      if (lastAt === null || h.now - lastAt > PASS_STALE_MS) issues.push(`The background job has not finished a pass in ${lastAt === null ? "since start" : ago(h.now - lastAt)}.`);
    } else if (settled && h.scheduler.running && h.scheduler.last && h.now - h.scheduler.last.at > PASS_STALE_MS) {
      issues.push(`The background job's current pass has run for over ${ago(h.now - h.scheduler.last.at)}.`);
    }
  }
  if (h.ops.otherServer) issues.push("Another server is using the same data folder.");
  if (h.ops.lastBackupError) issues.push(`The hourly backup failed: ${h.ops.lastBackupError}`);
  else if (settled && h.ops.lastBackupAt !== null && h.now - h.ops.lastBackupAt > LOCAL_BACKUP_STALE_MS) issues.push(`No hourly backup in ${ago(h.now - h.ops.lastBackupAt)}.`);
  if (h.ops.databaseFailedAt !== null) issues.push("Saving to the database failed; the server log has the reason.");
  if (h.offsite.problem) issues.push(h.offsite.problem);
  if (h.offsite.on) {
    if (h.offsite.lastError) issues.push(`The off-site backup failed: ${h.offsite.lastError}`);
    else if (h.offsite.lastCheckError) issues.push(`The off-site backup's restore check failed: ${h.offsite.lastCheckError}`);
    else if (h.offsite.lastUploadAt === null ? h.upMs > OFFSITE_FIRST_MS : h.now - h.offsite.lastUploadAt > OFFSITE_STALE_MS)
      issues.push(h.offsite.lastUploadAt === null ? "No off-site backup since the server started." : `No off-site backup in ${ago(h.now - h.offsite.lastUploadAt)}.`);
  }
  return issues;
}

const startedAt = ((globalThis as { __pottedStartedAt?: number }).__pottedStartedAt ??= Date.now());

export function health(now = Date.now()) {
  const scheduler = schedulerStatus();
  const ops = opsStatus();
  const offsite = offsiteStatus();
  const issues = healthIssues({ now, upMs: now - startedAt, schedulerWanted: process.env.POTTED_SCHEDULER !== "off", scheduler, ops, offsite });
  return { scheduler, ops, offsite, issues };
}
