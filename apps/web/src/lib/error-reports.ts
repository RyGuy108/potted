import { randomBytes } from "node:crypto";

/**
 * Error reports to Sentry, with no SDK: one small POST per error to the
 * project's envelope endpoint. Off unless SENTRY_DSN is set. What is sent:
 * the error's type, message and stack, the request's method and path (no
 * query string, cookies or headers), and the deploy's commit. Nothing about
 * who was signed in. Never throws, and gives up quietly if Sentry is slow.
 */

type Env = Record<string, string | undefined>;

interface Dsn {
  url: string;
  key: string;
  dsn: string;
}

export function parseDsn(raw: string | undefined): Dsn | null {
  if (!raw) return null;
  try {
    const u = new URL(raw.trim());
    const parts = u.pathname.split("/").filter(Boolean);
    const project = parts.pop();
    if (u.protocol !== "https:" || !u.username || !project || !/^\d+$/.test(project)) return null;
    const prefix = parts.length ? `/${parts.join("/")}` : "";
    return { url: `https://${u.host}${prefix}/api/${project}/envelope/`, key: u.username, dsn: raw.trim() };
  } catch {
    return null;
  }
}

export function errorReportsOn(env: Env = process.env): boolean {
  return parseDsn(env.SENTRY_DSN) !== null;
}

type Frame = { function?: string; filename?: string; lineno?: number; colno?: number; in_app?: boolean };

/** Node stack lines to Sentry frames, oldest call first as Sentry expects. */
export function framesFrom(stack: string | undefined): Frame[] {
  const frames: Frame[] = [];
  for (const line of (stack ?? "").split("\n").slice(1, 40)) {
    const m = line.match(/^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?$/);
    if (!m) continue;
    const filename = m[2]!;
    frames.push({ function: m[1] || "<anonymous>", filename, lineno: Number(m[3]), colno: Number(m[4]), in_app: !filename.includes("node_modules") && !filename.startsWith("node:") });
  }
  return frames.reverse();
}

export interface ErrorContext {
  /** Where it happened, e.g. "request", "backup", "unhandledRejection". */
  where: string;
  method?: string;
  /** A URL or path; only the path is kept. */
  path?: string;
}

export function buildEvent(err: unknown, ctx: ErrorContext, env: Env = process.env, now = Date.now()) {
  const e = err instanceof Error ? err : new Error(typeof err === "string" ? err : JSON.stringify(err) ?? String(err));
  let pathOnly: string | undefined;
  if (ctx.path) {
    try {
      pathOnly = new URL(ctx.path, "http://x").pathname;
    } catch {
      pathOnly = undefined;
    }
  }
  return {
    event_id: randomBytes(16).toString("hex"),
    timestamp: now / 1000,
    platform: "node",
    level: "error",
    environment: env.RAILWAY_ENVIRONMENT_NAME || env.NODE_ENV || "development",
    release: env.RAILWAY_GIT_COMMIT_SHA?.slice(0, 12),
    tags: { where: ctx.where, ...(e.name === "Error" ? {} : { error_type: e.name }) },
    exception: { values: [{ type: e.name || "Error", value: e.message.slice(0, 2000), stacktrace: { frames: framesFrom(e.stack) } }] },
    ...(ctx.method || pathOnly ? { request: { method: ctx.method, url: pathOnly } } : {}),
  };
}

const HOUR = 60 * 60_000;
const MAX_PER_HOUR = 30;
const REPEAT_MS = 10 * 60_000;
const g = globalThis as { __pottedErrors?: { sent: number[]; seen: Map<string, number> } };
const sent = () => (g.__pottedErrors ??= { sent: [], seen: new Map() });

/** Sends one error to Sentry. The same error at most every 10 minutes, and 30 an hour in all. */
export async function reportError(err: unknown, ctx: ErrorContext, env: Env = process.env, now = Date.now()): Promise<boolean> {
  const dsn = parseDsn(env.SENTRY_DSN);
  if (!dsn) return false;
  try {
    const event = buildEvent(err, ctx, env, now);
    const s = sent();
    const key = `${ctx.where}:${event.exception.values[0]!.type}:${event.exception.values[0]!.value}`;
    if (now - (s.seen.get(key) ?? -Infinity) < REPEAT_MS) return false;
    s.sent = s.sent.filter((t) => now - t < HOUR);
    if (s.sent.length >= MAX_PER_HOUR) return false;
    s.seen.set(key, now);
    s.sent.push(now);
    if (s.seen.size > 500) s.seen.clear();
    const body = [JSON.stringify({ event_id: event.event_id, sent_at: new Date(now).toISOString(), dsn: dsn.dsn }), JSON.stringify({ type: "event" }), JSON.stringify(event)].join("\n");
    const res = await fetch(dsn.url, {
      method: "POST",
      headers: { "content-type": "application/x-sentry-envelope", "x-sentry-auth": `Sentry sentry_version=7, sentry_key=${dsn.key}, sentry_client=potted/1.0` },
      body,
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Reports errors nothing else caught. Watches only: Node's own handling (and Next's) is unchanged. */
export function watchProcessErrors(): void {
  const flags = globalThis as { __pottedErrorWatch?: boolean };
  if (flags.__pottedErrorWatch || !errorReportsOn()) return;
  flags.__pottedErrorWatch = true;
  process.on("unhandledRejection", (reason) => void reportError(reason, { where: "unhandledRejection" }));
  process.on("uncaughtExceptionMonitor", (err) => void reportError(err, { where: "uncaughtException" }));
}
