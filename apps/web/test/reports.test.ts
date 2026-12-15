import { beforeEach, describe, expect, it } from "vitest";
import { noticesFor } from "../src/lib/notifications";
import { DAILY_LIMIT, closeReport, fileReport, openReports } from "../src/lib/reports";
import * as service from "../src/lib/service";
import { DEMO_STREAMER_ID, db, resetForTests } from "../src/lib/store";

const clip = { kind: "optimistic", game: "GTA VI", statement: "Finish the heist", disputeWindowSecs: 60 };

beforeEach(() => {
  resetForTests();
  process.env.POTTED_ALLOW_SIMULATED_RESULTS = "true";
});

async function setup() {
  const ryan = service.getUser(DEMO_STREAMER_ID)!;
  const maya = await service.signIn("Maya", "fan");
  const keeper = await service.signIn("Hazel", "mod");
  const c = await service.createChallenge(ryan, { gameId: "gta6", condition: clip, goalUsd: 10, pledgeCapUsd: 10, minutes: 30 });
  return { ryan, maya, keeper, c };
}

describe("reports", () => {
  it("sends a report to keepers and lets them close it", async () => {
    const { maya, keeper, c } = await setup();
    const r = fileReport(maya, { kind: "challenge", id: c.id }, "dangerous", "  goes   on the highway ");
    expect(r.note).toBe("goes on the highway");
    expect(noticesFor(keeper).some((n) => n.kind === "report" && n.href === "/reviews#reports")).toBe(true);
    const open = openReports();
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ title: c.title, href: `/c/${c.id}`, reporterName: "Maya", reasonLabel: "Dangerous or illegal" });

    expect(() => closeReport(maya, r.id, "resolved")).toThrow(/Only keepers/);
    closeReport(keeper, r.id, "resolved");
    expect(openReports()).toHaveLength(0);
    expect(db().reports![0]).toMatchObject({ status: "resolved", closedBy: keeper.id });
  });

  it("refuses your own things, unknown reasons, a bare 'other' and repeats", async () => {
    const { ryan, maya, c } = await setup();
    expect(() => fileReport(ryan, { kind: "challenge", id: c.id }, "scam", "")).toThrow(/your own/);
    expect(() => fileReport(maya, { kind: "user", id: maya.id }, "scam", "")).toThrow(/your own/);
    expect(() => fileReport(maya, { kind: "challenge", id: c.id }, "boring", "")).toThrow(/Pick a reason/);
    expect(() => fileReport(maya, { kind: "challenge", id: c.id }, "other", "   ")).toThrow(/few words/);
    expect(() => fileReport(maya, { kind: "challenge", id: "nope" }, "scam", "")).toThrow(/no longer exists/);
    fileReport(maya, { kind: "user", id: ryan.id }, "hateful", "");
    expect(() => fileReport(maya, { kind: "user", id: ryan.id }, "scam", "")).toThrow(/already reported/);
  });

  it("caps reports at 10 a day per person", async () => {
    const { maya } = await setup();
    const now = Date.now();
    for (let i = 0; i < DAILY_LIMIT; i++) {
      const u = await service.signIn(`Viewer ${i}`, "fan");
      fileReport(maya, { kind: "user", id: u.id }, "scam", "", now);
    }
    const extra = await service.signIn("One more", "fan");
    expect(() => fileReport(maya, { kind: "user", id: extra.id }, "scam", "", now)).toThrow(/a lot of reports/);
    expect(() => fileReport(maya, { kind: "user", id: extra.id }, "scam", "", now + 25 * 60 * 60_000)).not.toThrow();
  });
});
