import { health } from "@/lib/health";

export const dynamic = "force-dynamic";

/**
 * For the host's health check and for an uptime checker: whether the
 * background job is running, when data was last saved and backed up (on the
 * volume and off-site), and anything wrong, in `issues`. Nothing secret.
 *
 * Plain /api/health always answers 200, so a redeploy (old and new server
 * briefly overlapping) never fails Railway's health check.
 * /api/health?strict=1 answers 503 when `issues` is not empty: point an
 * uptime checker there (docs/backups.md).
 */
export function GET(req: Request) {
  const { scheduler, ops, offsite, issues } = health();
  const strict = new URL(req.url).searchParams.get("strict") === "1";
  return Response.json(
    {
      ok: issues.length === 0,
      now: Date.now(),
      issues,
      scheduler,
      ...ops,
      offsite,
      ...(ops.otherServer ? { warning: "Another server is using the same data folder. Run exactly one." } : {}),
    },
    { status: strict && issues.length ? 503 : 200, headers: { "cache-control": "no-store" } },
  );
}
