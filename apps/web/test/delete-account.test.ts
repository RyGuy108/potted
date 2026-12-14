import { beforeEach, describe, expect, it } from "vitest";
import { DELETED_NAME, deleteAccount, deleteBlockers, isDeleted } from "../src/lib/delete-account";
import { activeUser } from "../src/lib/session";
import * as service from "../src/lib/service";
import { DEMO_STREAMER_ID, db, resetForTests } from "../src/lib/store";

beforeEach(() => resetForTests());

const CHESS = { gameId: "chess", condition: { kind: "lichess", username: "ryan", speed: "bullet" }, goalUsd: 20, pledgeCapUsd: 15, minutes: 30 };

describe("deleting an account", () => {
  it("refuses while a pledge waits on a result, then empties the account once it settles", async () => {
    const climber = service.getUser(DEMO_STREAMER_ID)!;
    const fan = await service.signIn("Ana", "fan");
    const challenge = await service.createChallenge(climber, CHESS);
    await service.pledge(fan, challenge.id, 5);
    expect(deleteBlockers(fan)).toEqual(["You have pledges waiting on a result."]);
    expect(deleteBlockers(climber)[0]).toMatch(/still running/);
    expect(() => deleteAccount(fan)).toThrow(/waiting on a result/);

    challenge.status = "paid";
    Object.assign(fan, { email: "fan@example.com", identities: [{ provider: "google", subject: "g1" }], profile: { bio: "hi" } });
    db().follows = [{ fanId: fan.id, streamerId: climber.id, at: 1 }];
    deleteAccount(fan, 123);

    expect(isDeleted(fan)).toBe(true);
    expect(fan).toMatchObject({ name: DELETED_NAME });
    expect(fan.email).toBeUndefined();
    expect(fan.identities).toBeUndefined();
    expect(fan.profile).toBeUndefined();
    expect(db().follows).toEqual([]);
    // History stays for the climber's pot.
    expect(db().pledges.some((p) => p.userId === fan.id)).toBe(true);
    // Old sessions stop working.
    expect(activeUser(fan.id)).toBeUndefined();
  });

  it("frees a deleted climber's stream address", async () => {
    const climber = service.getUser(DEMO_STREAMER_ID)!;
    const handle = climber.handle!;
    expect(deleteBlockers(climber)).toEqual([]);
    deleteAccount(climber);
    expect(service.getStreamer(handle)).toBeUndefined();
    expect(climber.handle).toMatch(/^deleted-/);
  });
});
