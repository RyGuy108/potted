import { beforeEach, describe, expect, it } from "vitest";
import { deleteAccount } from "../src/lib/delete-account";
import { dockKeyOf, dockPath, dockUser, handleDock, resetDockKey } from "../src/lib/dock";
import * as service from "../src/lib/service";
import { DEMO_STREAMER_ID, resetForTests } from "../src/lib/store";

beforeEach(() => {
  resetForTests();
  process.env.POTTED_ALLOW_SIMULATED_RESULTS = "true";
});

const CLIP = { gameId: "gta6", condition: { kind: "optimistic", game: "GTA VI", statement: "Finish the first heist", disputeWindowSecs: 60 }, goalUsd: 10, pledgeCapUsd: 10, minutes: 30 };

describe("OBS control dock", () => {
  it("signs in with the secret in its link, and a new link turns the old one off", async () => {
    const climber = service.getUser(DEMO_STREAMER_ID)!;
    const key = dockKeyOf(climber);
    expect(dockKeyOf(climber)).toBe(key);
    expect(dockPath(climber)).toBe(`/dock/${climber.handle}?key=${key}`);
    expect(dockUser(climber.handle!, key)?.id).toBe(climber.id);
    expect(dockUser(climber.handle!, `${key}x`)).toBeUndefined();
    expect(dockUser(climber.handle!, "")).toBeUndefined();
    expect(dockUser("nobody", key)).toBeUndefined();

    const fresh = resetDockKey(climber);
    expect(fresh).not.toBe(key);
    expect(dockUser(climber.handle!, key)).toBeUndefined();
    expect((await handleDock("GET", climber.handle!, ["mine"], {}, key)).status).toBe(401);
    expect((await handleDock("GET", climber.handle!, ["mine"], {}, fresh)).status).toBe(200);

    const fan = await service.signIn("Ana", "fan");
    expect(() => dockKeyOf(fan)).toThrow(/Only climbers/);
  });

  it("runs a pot from the dock but can't reach anything else", async () => {
    const climber = service.getUser(DEMO_STREAMER_ID)!;
    const key = dockKeyOf(climber);
    const fan = await service.signIn("Ana", "fan");
    const pot = await service.createChallenge(climber, CLIP);
    await service.pledge(fan, pot.id, 5);
    const dock = (method: string, path: string, body: Record<string, unknown> = {}) => handleDock(method, climber.handle!, path.split("/"), body, key);

    const mine = (await dock("GET", "mine")).json as { live: { id: string; totalMicro: number; planters: number }[] };
    expect(mine.live).toEqual([expect.objectContaining({ id: pot.id, totalMicro: 5_000_000, planters: 1 })]);
    expect((await dock("GET", "channel")).json).toMatchObject({ announcer: expect.any(Boolean), redemptions: [], ideas: [] });

    expect((await dock("POST", `challenges/${pot.id}/lock`)).json).toMatchObject({ status: "locked", needsClip: true });
    expect((await dock("POST", "announcer", { on: false })).json).toEqual({ announcer: false });

    // Pledging, new challenges, wallets and keeper rulings stay off the dock.
    for (const [method, path] of [
      ["GET", "me"],
      ["POST", `challenges/${pot.id}/pledge`],
      ["POST", "challenges"],
      ["POST", `challenges/${pot.id}/rule`],
      ["POST", `challenges/${pot.id}/simulate`],
      ["POST", "demo"],
      ["GET", "mine/extra/parts/here"],
    ] as const)
      expect((await dock(method, path)).status).toBe(404);
  });

  it("stops working once the account is deleted", async () => {
    const climber = service.getUser(DEMO_STREAMER_ID)!;
    const key = dockKeyOf(climber);
    const handle = climber.handle!;
    deleteAccount(climber);
    expect(climber.dockKey).toBeUndefined();
    expect(dockUser(handle, key)).toBeUndefined();
    expect((await handleDock("GET", handle, ["mine"], {}, key)).status).toBe(401);
  });
});
