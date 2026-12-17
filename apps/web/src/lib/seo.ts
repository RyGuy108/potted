import type { MetadataRoute } from "next";
import { isDeleted } from "./delete-account";
import { offeredGames } from "./parked";
import { type Db, db } from "./store";

/**
 * robots.txt and sitemap.xml. Search engines get the public pages: the
 * landing page, Browse, the leaderboard, game pages, each real climber's
 * page and each challenge. Signed-in pages, the API, the OBS dock and
 * overlays, and sample, demo and test accounts stay out.
 */

const PRIVATE = ["/api/", "/dock/", "/overlay/", "/dashboard", "/settings", "/me", "/garden", "/reviews", "/analytics", "/activity", "/welcome", "/ext/", "/twitch-bot", "/invite/", "/u/", "/login", "/signup", "/j/", "/c/*/planted/"];

/** Sample (u_s_), demo (u_demo) and test (u_t_) accounts are not real people. */
const notReal = (id: string) => /^u_(s|t|demo)_/.test(id);

export function robotsFor(base: string): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: PRIVATE }, sitemap: `${base}/sitemap.xml` };
}

export function sitemapFor(base: string, state: Db = db(), env: NodeJS.ProcessEnv = process.env): MetadataRoute.Sitemap {
  const page = (path: string, lastModified?: number, changeFrequency?: "hourly" | "daily" | "weekly" | "monthly", priority?: number) => ({
    url: `${base}${path}`,
    ...(lastModified ? { lastModified: new Date(lastModified) } : {}),
    ...(changeFrequency ? { changeFrequency } : {}),
    ...(priority !== undefined ? { priority } : {}),
  });
  const climbers = state.users.filter((u) => u.role === "streamer" && u.handle && !isDeleted(u) && !notReal(u.id));
  const real = new Set(climbers.map((u) => u.id));
  const challenges = state.challenges.filter((c) => real.has(c.streamerId));
  return [
    page("/", undefined, "daily", 1),
    page("/browse", undefined, "hourly", 0.9),
    page("/leaderboard", undefined, "daily", 0.6),
    page("/about", undefined, "monthly", 0.5),
    page("/privacy", undefined, "monthly", 0.2),
    page("/terms", undefined, "monthly", 0.2),
    ...offeredGames(env).map((g) => page(`/g/${g.id}`, undefined, "daily", 0.6)),
    ...climbers.map((u) => page(`/s/${u.handle}`, u.createdAt, "daily", 0.7)),
    ...challenges.map((c) => page(`/c/${c.id}`, c.settledAt ?? c.lockedAt ?? c.createdAt, c.status === "open" || c.status === "locked" ? "hourly" : "monthly", 0.5)),
  ];
}
