/**
 * Runs once when the server starts, before any request. With a database set
 * up (Supabase or DATABASE_URL), the app's state is loaded from it here.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Error reports to Sentry, when SENTRY_DSN is set (see error-reports.ts).
  const { watchProcessErrors } = await import("./lib/error-reports");
  watchProcessErrors();
  const { hydrate } = await import("./lib/store");
  try {
    const from = await hydrate();
    if (from === "supabase" || from === "postgres") console.log(`[${from}] state loaded`);
    else if (from === "pushed") console.log("[database] first run: pushed the local data");
  } catch (err) {
    // Serving from the local file beats not serving at all; say so loudly.
    console.error("[database] could not load state, using the local file:", err instanceof Error ? err.message : err);
  }
  // One-time clean slates on the live server (backed up first).
  const { onRailwayProduction } = await import("./lib/demo-mode");
  if (onRailwayProduction() || process.env.POTTED_PURGE === "force") {
    const { runAccountRemovals, runPurges } = await import("./lib/purge");
    try {
      for (const r of [...runPurges(), ...runAccountRemovals()]) {
        console.log(`[purge] ${r.id}: removed ${r.removedUsers.length} accounts, ${r.removedChallenges} challenges, ${r.removedPledges} pledges; backup at ${r.backup}`);
        for (const u of r.removedUsers) console.log(`[purge]   ${u.id} ${u.name}${u.providers.length ? ` (${u.providers.join(", ")})` : ""}`);
      }
    } catch (err) {
      console.error("[purge] failed, nothing removed:", err instanceof Error ? err.message : err);
    }
  }
  // Beans for challenges completed before beans existed (the scheduler keeps doing this on each pass).
  const { backfillBeans } = await import("./lib/backfill");
  const beans = backfillBeans();
  if (beans > 0) console.log(`[beans] gave ${beans} ${beans === 1 ? "bean" : "beans"} for challenges completed earlier`);
  // One server per data folder: claim it, and back it up hourly.
  const { startOps } = await import("./lib/ops");
  startOps();
  // The demo seed: clearly marked sample accounts and live pots (POTTED_DEMO_SEED, see demo-seed.ts).
  const { startDemoSeed } = await import("./lib/demo-seed");
  startDemoSeed();
  // The background job: deadlines, result checks, request expiry.
  const { startScheduler } = await import("./lib/scheduler");
  startScheduler();
  // The !potted chat bot: Twitch's chat connection and the YouTube readers.
  const { startChatBots } = await import("./lib/chat-bot");
  startChatBots();
}

/** Next calls this for errors thrown while rendering a page or running a route. */
export async function onRequestError(err: unknown, request: { path: string; method: string }, context: { routeType?: string }) {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reportError } = await import("./lib/error-reports");
  await reportError(err, { where: context.routeType ?? "request", method: request.method, path: request.path });
}
