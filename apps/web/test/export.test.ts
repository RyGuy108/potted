import { beforeEach, describe, expect, it } from "vitest";
import { exportFileName, exportFor } from "../src/lib/export";
import { fileReport } from "../src/lib/reports";
import * as service from "../src/lib/service";
import { DEMO_STREAMER_ID, resetForTests } from "../src/lib/store";

const clip = { kind: "optimistic", game: "GTA VI", statement: "Finish the heist", disputeWindowSecs: 60 };

beforeEach(() => {
  resetForTests();
  process.env.POTTED_ALLOW_SIMULATED_RESULTS = "true";
});

describe("data export", () => {
  it("holds the person's own records and leaves secrets and other people out", async () => {
    const ryan = service.getUser(DEMO_STREAMER_ID)!;
    const maya = await service.signIn("Maya", "fan");
    const zed = await service.signIn("Zed", "fan");
    const c = await service.createChallenge(ryan, { gameId: "gta6", condition: clip, goalUsd: 10, pledgeCapUsd: 10, minutes: 30 });
    await service.pledge(maya, c.id, 4);
    await service.pledge(zed, c.id, 3);
    fileReport(maya, { kind: "user", id: zed.id }, "scam", "");
    ryan.dockKey = "secret-dock-key";

    const mine = exportFor(maya);
    expect(mine.account.id).toBe(maya.id);
    expect(mine.pledges).toHaveLength(1);
    expect(mine.pledges[0]!.userId).toBe(maya.id);
    expect(mine.reportsFiled).toHaveLength(1);
    expect(JSON.stringify(mine)).not.toContain(zed.wallet);

    const theirs = exportFor(ryan);
    expect(theirs.challengesHosted.map((x) => x.id)).toContain(c.id);
    expect(JSON.stringify(theirs)).not.toContain("secret-dock-key");
    expect(exportFileName(new Date("2026-12-15T06:00:00Z"))).toBe("potted-data-2026-12-15.json");
  });
});
