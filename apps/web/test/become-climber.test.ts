import { beforeEach, describe, expect, it } from "vitest";
import * as service from "../src/lib/service";
import { DEMO_STREAMER_ID, resetForTests } from "../src/lib/store";

const clip = { kind: "optimistic", game: "GTA VI", statement: "Finish the heist", disputeWindowSecs: 60 };

beforeEach(() => {
  resetForTests();
  process.env.POTTED_ALLOW_SIMULATED_RESULTS = "true";
});

describe("planter to climber", () => {
  it("switches role, keeps the wallet and past pledges, and lets them host", async () => {
    const ryan = service.getUser(DEMO_STREAMER_ID)!;
    const maya = await service.signIn("Maya", "fan");
    const c = await service.createChallenge(ryan, { gameId: "gta6", condition: clip, goalUsd: 10, pledgeCapUsd: 10, minutes: 30 });
    await service.pledge(maya, c.id, 4);
    const wallet = maya.wallet;

    const after = await service.becomeClimber(maya, "@Maya_Plays");
    expect(after.role).toBe("streamer");
    expect(after.handle).toBe("maya_plays");
    expect(after.wallet).toBe(wallet);
    const mine = await service.createChallenge(after, { gameId: "gta6", condition: clip, goalUsd: 10, pledgeCapUsd: 10, minutes: 30 });
    expect(service.listChallenges(maya.id).map((x) => x.id)).toContain(mine.id);
  });

  it("refuses a taken address, a climber and a second switch", async () => {
    const ryan = service.getUser(DEMO_STREAMER_ID)!;
    const maya = await service.signIn("Maya", "fan");
    await expect(service.becomeClimber(maya, ryan.handle!)).rejects.toThrow(/taken/);
    expect(maya.role).toBe("fan");
    await expect(service.becomeClimber(maya, "x")).rejects.toThrow(/3 to 20/);
    await expect(service.becomeClimber(ryan, "anything_new")).rejects.toThrow(/already a climber/);
    await service.becomeClimber(maya, "maya_live");
    await expect(service.becomeClimber(maya, "maya_two")).rejects.toThrow(/already a climber/);
  });
});
