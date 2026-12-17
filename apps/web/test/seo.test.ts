import { beforeEach, describe, expect, it } from "vitest";
import { robotsFor, sitemapFor } from "../src/lib/seo";
import * as service from "../src/lib/service";
import { DEMO_STREAMER_ID, db, resetForTests } from "../src/lib/store";

const base = "https://potted.example";
const clip = { kind: "optimistic", game: "GTA VI", statement: "Finish the heist", disputeWindowSecs: 60 };

beforeEach(() => {
  resetForTests();
  process.env.POTTED_ALLOW_SIMULATED_RESULTS = "true";
});

describe("search basics", () => {
  it("keeps signed-in pages and the API out of robots.txt and points at the sitemap", () => {
    const r = robotsFor(base);
    expect(r.sitemap).toBe(`${base}/sitemap.xml`);
    const rule = Array.isArray(r.rules) ? r.rules[0]! : r.rules;
    expect(rule.disallow).toEqual(expect.arrayContaining(["/api/", "/settings", "/dock/", "/c/*/planted/"]));
  });

  it("lists public pages, real climbers and their challenges, and leaves out demo and deleted accounts", async () => {
    const maya = await service.signIn("Maya", "fan");
    const climber = await service.becomeClimber(maya, "maya_live");
    const mine = await service.createChallenge(climber, { gameId: "gta6", condition: clip, goalUsd: 10, pledgeCapUsd: 10, minutes: 30 });
    const demo = service.getUser(DEMO_STREAMER_ID)!;
    const demoChallenge = await service.createChallenge(demo, { gameId: "gta6", condition: clip, goalUsd: 10, pledgeCapUsd: 10, minutes: 30 });
    const gone = await service.becomeClimber(await service.signIn("Zed", "fan"), "zed_gone");
    (gone as { deletedAt?: number }).deletedAt = Date.now();

    const urls = sitemapFor(base, db(), { ...process.env, POTTED_UNPARK: "all" }).map((e) => e.url);
    expect(urls).toEqual(expect.arrayContaining([`${base}/`, `${base}/browse`, `${base}/leaderboard`, `${base}/s/maya_live`, `${base}/c/${mine.id}`, `${base}/g/gta6`]));
    expect(urls).not.toContain(`${base}/s/${demo.handle}`);
    expect(urls).not.toContain(`${base}/c/${demoChallenge.id}`);
    expect(urls).not.toContain(`${base}/s/zed_gone`);
    expect(urls.some((u) => u.includes("testclimber"))).toBe(false);
  });
});
