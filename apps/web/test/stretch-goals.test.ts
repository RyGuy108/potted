import { STRETCH_PROOF_WINDOW_MS, STRETCH_REVIEW_MS, tierReached } from "@potted/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as service from "../src/lib/service";
import { DEMO_STREAMER_ID, db, resetForTests } from "../src/lib/store";

const clip = { kind: "optimistic", game: "GTA VI", statement: "Finish the heist", disputeWindowSecs: 60 };
const tiers = [
  { goalUsd: 20, text: "Finish it without dying" },
  { goalUsd: 30, text: "Finish it on hard" },
];
const terms = { gameId: "gta6", condition: clip, goalUsd: 10, pledgeCapUsd: 10, minutes: 30, tiers };

beforeEach(() => {
  resetForTests();
  process.env.POTTED_ALLOW_SIMULATED_RESULTS = "true";
});
afterEach(() => vi.restoreAllMocks());

/** A completed challenge whose pot reached the first stretch goal before the start. */
async function paidWithOneStretch() {
  const ryan = service.getUser(DEMO_STREAMER_ID)!;
  const maya = await service.signIn("Maya", "fan");
  const sam = await service.signIn("Sam", "fan");
  const c = await service.createChallenge(ryan, terms);
  await service.pledge(maya, c.id, 10);
  await service.pledge(sam, c.id, 10);
  await service.lock(ryan, c.id);
  await service.simulateResult(ryan, c.id, true);
  return { ryan, maya, sam, c: service.getChallenge(c.id) };
}

describe("stretch goals", () => {
  it("are fixed when the challenge opens and checked against the goal", async () => {
    const ryan = service.getUser(DEMO_STREAMER_ID)!;
    const c = await service.createChallenge(ryan, terms);
    expect(c.tiers).toEqual([
      { goalMicro: 20_000_000, text: "Finish it without dying" },
      { goalMicro: 30_000_000, text: "Finish it on hard" },
    ]);
    await expect(service.createChallenge(ryan, { ...terms, tiers: [{ goalUsd: 10, text: "Same as the goal" }] })).rejects.toThrow("bigger pot");
    await expect(service.createChallenge(ryan, { ...terms, tiers: [tiers[1]!, tiers[0]!] })).rejects.toThrow("bigger pot");
    await expect(service.createChallenge(ryan, { ...terms, tiers: [{ goalUsd: 20, text: "x" }] })).rejects.toThrow("3 to 80");
    await expect(service.createChallenge(ryan, { ...terms, tiers: [...tiers, { goalUsd: 40, text: "Three" }, { goalUsd: 50, text: "Four" }] })).rejects.toThrow("Up to 3");
    await expect(service.createChallenge(ryan, { ...terms, goalUsd: 0, pledgeCapUsd: 0, open: true })).rejects.toThrow("open pot");
    // Without stretch goals a challenge is as before.
    expect((await service.createChallenge(ryan, { ...terms, tiers: [] })).tiers).toBeUndefined();
  });

  it("announce each one the pot reaches, and the start fixes the one attempted", async () => {
    const { c } = await paidWithOneStretch();
    const messages = db().events.filter((e) => e.challengeId === c.id).map((e) => e.message);
    expect(messages.some((m) => m.includes("Stretch goal 1 unlocked at $20: Finish it without dying"))).toBe(true);
    expect(messages.some((m) => m.includes("Stretch goal 2"))).toBe(false);
    expect(messages.some((m) => m.includes("Going for stretch goal 1: Finish it without dying"))).toBe(true);
    expect(c.tiersAtStart).toBe(1);
  });

  it("never change the money: the whole pot pays on the base result, and a miss refunds every pledge", async () => {
    const { ryan, c } = await paidWithOneStretch();
    expect(c.status).toBe("paid");
    expect(c.totalMicro).toBe(20_000_000);
    expect(tierReached(c, Date.now())).toBe(0);

    const maya = await service.signIn("Maya", "fan");
    const missed = await service.createChallenge(ryan, terms);
    await service.pledge(maya, missed.id, 10);
    await service.lock(ryan, missed.id);
    await service.simulateResult(ryan, missed.id, false);
    expect(service.pledgesFor(missed.id).every((p) => p.refunded)).toBe(true);
    expect(tierReached(service.getChallenge(missed.id), Date.now())).toBeNull();
  });

  it("count a stretch goal once its clip has passed the funders' review", async () => {
    const { ryan, maya, c } = await paidWithOneStretch();
    const balance = await service.balanceOf(ryan);
    await expect(service.postStretchProof(maya, c.id, 1, "https://clips.twitch.tv/x")).rejects.toThrow();
    await expect(service.postStretchProof(ryan, c.id, 2, "https://clips.twitch.tv/x")).rejects.toThrow("from 1 to 1");
    await expect(service.postStretchProof(ryan, c.id, 1, "http://clips.twitch.tv/x")).rejects.toThrow("https://");
    await service.postStretchProof(ryan, c.id, 1, "https://clips.twitch.tv/x");
    await expect(service.postStretchProof(ryan, c.id, 1, "https://clips.twitch.tv/y")).rejects.toThrow("already posted");
    expect(tierReached(service.getChallenge(c.id), Date.now())).toBe(0);
    const later = Date.now() + STRETCH_REVIEW_MS + 1;
    expect(tierReached(service.getChallenge(c.id), later)).toBe(1);
    // Nobody can flag it once the review is over, and no money moved.
    vi.spyOn(Date, "now").mockReturnValue(later);
    await expect(service.flagStretch(maya, c.id)).rejects.toThrow("closed");
    expect(await service.balanceOf(ryan)).toBe(balance);
  });

  it("do not count when a funder flags the clip, and only funders can flag", async () => {
    const { ryan, sam, c } = await paidWithOneStretch();
    await service.postStretchProof(ryan, c.id, 1, "https://clips.twitch.tv/x");
    const stranger = await service.signIn("Lee", "fan");
    await expect(service.flagStretch(stranger, c.id)).rejects.toThrow("Only funders");
    await service.flagStretch(sam, c.id);
    expect(tierReached(service.getChallenge(c.id), Date.now() + STRETCH_REVIEW_MS + 1)).toBe(0);
  });

  it("take a clip only after a completed result, from a pot that reached one, within a day", async () => {
    const ryan = service.getUser(DEMO_STREAMER_ID)!;
    const maya = await service.signIn("Maya", "fan");
    const small = await service.createChallenge(ryan, terms);
    await service.pledge(maya, small.id, 10);
    await expect(service.postStretchProof(ryan, small.id, 1, "https://clips.twitch.tv/x")).rejects.toThrow("completed");
    await service.lock(ryan, small.id);
    await service.simulateResult(ryan, small.id, true);
    await expect(service.postStretchProof(ryan, small.id, 1, "https://clips.twitch.tv/x")).rejects.toThrow("did not reach");

    const { c } = await paidWithOneStretch();
    vi.spyOn(Date, "now").mockReturnValue((c.settledAt ?? 0) + STRETCH_PROOF_WINDOW_MS + 1);
    await expect(service.postStretchProof(ryan, c.id, 1, "https://clips.twitch.tv/x")).rejects.toThrow("for a day");
  });

  it("carry over to a rerun and to a collab invite", async () => {
    const { ryan, c } = await paidWithOneStretch();
    const again = await service.runAgain(ryan, c.id);
    expect(again.tiers).toEqual(c.tiers);
    expect(again.tiersAtStart).toBeUndefined();
    expect(again.stretchProof).toBeUndefined();

    const guest = service.getStreamer("kai")!;
    const invite = await service.invite(ryan, "kai", 50, terms);
    const opened = await service.respondInvite(guest, invite.id, true);
    expect(opened?.tiers?.map((t) => t.text)).toEqual(tiers.map((t) => t.text));
  });
});
