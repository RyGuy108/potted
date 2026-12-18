import { describe, expect, it } from "vitest";
import {
  canSettle,
  describeCondition,
  formatUsd,
  growthOf,
  normalizeBrawlTag,
  parseCondition,
  pledgeError,
  refundReason,
  toMicro,
} from "../src";

describe("money", () => {
  it("converts and formats", () => {
    expect(toMicro(2.5)).toBe(2_500_000);
    expect(formatUsd(5_000_000)).toBe("$5");
    expect(formatUsd(2_500_000)).toBe("$2.50");
    expect(() => toMicro(-1)).toThrow();
  });
});

describe("conditions", () => {
  it("parses a Lichess condition with defaults", () => {
    const c = parseCondition({ kind: "lichess", username: "ryan_plays", speed: "bullet" });
    expect(c).toMatchObject({ kind: "lichess", goal: "win_next_rated", minPlies: 20 });
    expect(describeCondition(c)).toBe("ryan_plays wins their next rated bullet game on Lichess");
  });

  it("normalizes Brawl Stars tags and bounds wins by battles", () => {
    expect(normalizeBrawlTag("#2pol0")).toBe("2P0L0");
    expect(() => parseCondition({ kind: "brawlstars", playerTag: "2PP", wins: 4, battles: 3 })).toThrow();
    const c = parseCondition({ kind: "brawlstars", playerTag: "#2pp", wins: 3, battles: 5 });
    expect(describeCondition(c)).toBe("#2PP wins 3 of their next 5 Brawl Stars battles");
  });

  it("rejects unknown kinds and bad usernames", () => {
    expect(() => parseCondition({ kind: "nope" })).toThrow("Unknown verifier kind");
    expect(() => parseCondition({ kind: "lichess", username: "a b" })).toThrow();
  });
});

describe("challenge rules", () => {
  const base = { status: "open" as const, deadline: 1000, settleBy: 2000, pledgeCapMicro: toMicro(10) };

  it("enforces the per-fan cap and the deadline", () => {
    expect(pledgeError(base, toMicro(8), toMicro(2), 500)).toBeNull();
    expect(pledgeError(base, toMicro(8), toMicro(3), 500)).toMatch(/limit/);
    expect(pledgeError(base, 0, toMicro(1), 1000)).toMatch(/no longer/);
  });

  it("only refunds failed or expired challenges", () => {
    expect(refundReason(base, 1500)).toBeNull();
    expect(refundReason(base, 2001)).toBe("expired");
    expect(refundReason({ ...base, status: "failed" }, 10)).toBe("failed");
    expect(refundReason({ ...base, status: "paid" }, 9999)).toBeNull();
  });

  it("stops settlement after settleBy so it cannot race refunds", () => {
    expect(canSettle({ ...base, status: "locked" }, 2000)).toBe(true);
    expect(canSettle({ ...base, status: "locked" }, 2001)).toBe(false);
    expect(canSettle({ ...base, status: "paid" }, 10)).toBe(false);
  });
});

describe("growth", () => {
  it("moves through the five stages", () => {
    const goal = toMicro(30);
    expect(growthOf(0, goal).stage).toBe("bean");
    expect(growthOf(toMicro(1), goal).stage).toBe("sprout");
    expect(growthOf(toMicro(10), goal).stage).toBe("vine");
    expect(growthOf(toMicro(20), goal).stage).toBe("beanstalk");
    expect(growthOf(toMicro(45), goal)).toMatchObject({ stage: "clouds", ratio: 1 });
  });
});

describe("payout splits", () => {
  it("rounds shares down and gives the host the remainder", async () => {
    const { splitPot } = await import("../src/challenge");
    const splits = [
      { kind: "guest" as const, userId: "u2", name: "Kai", pct: 33 },
      { kind: "cause" as const, name: "Fund", pct: 33 },
    ];
    const { hostMicro, parts } = splitPot(1_000_001, splits);
    expect(parts).toEqual([330_000, 330_000]);
    expect(hostMicro + parts[0]! + parts[1]!).toBe(1_000_001);
    expect(splitPot(5_000_000)).toEqual({ hostMicro: 5_000_000, parts: [] });
  });

  it("rejects fractional shares and splits that leave the host under 10%", async () => {
    const { splitsError } = await import("../src/challenge");
    const guest = (pct: number) => ({ kind: "guest" as const, userId: "u2", name: "Kai", pct });
    expect(splitsError([guest(50)])).toBeNull();
    expect(splitsError([guest(12.5)])).toContain("whole percent");
    expect(splitsError([guest(0)])).toContain("whole percent");
    expect(splitsError([guest(60), guest(40)])).toContain("90%");
  });
});

describe("up-front share", () => {
  it("pays up front rounded down and keeps on refund rounded up, so the vault always covers refunds", async () => {
    const { upfrontOf, keptOnRefund } = await import("../src/challenge");
    expect(upfrontOf(1_000_004, 25)).toBe(250_001);
    expect(keptOnRefund(1_000_001, 25)).toBe(250_001);
    expect(keptOnRefund(3, 25)).toBe(1);
    // For any split of a pot among fans, refunds never exceed what is left.
    for (const pledges of [[1, 1, 1], [3, 1_000_001], [7, 9, 11, 13], [5_000_000]]) {
      for (const pct of [10, 25, 33, 50]) {
        const total = pledges.reduce((a, b) => a + b, 0);
        const refunds = pledges.reduce((sum, p) => sum + p - keptOnRefund(p, pct), 0);
        expect(refunds).toBeLessThanOrEqual(total - upfrontOf(total, pct));
      }
    }
  });
});

describe("stretch goals", () => {
  it("must climb above the base goal, one after another, up to three", async () => {
    const { stretchTiersError } = await import("../src/challenge");
    const tier = (usd: number, text = "Win two games") => ({ goalMicro: toMicro(usd), text });
    expect(stretchTiersError(toMicro(50), [])).toBeNull();
    expect(stretchTiersError(toMicro(50), [tier(100), tier(150, "Win three games")])).toBeNull();
    expect(stretchTiersError(toMicro(50), [tier(50)])).toMatch("bigger pot");
    expect(stretchTiersError(toMicro(50), [tier(150), tier(100)])).toMatch("bigger pot");
    expect(stretchTiersError(0, [tier(100)])).toMatch("open pot");
    expect(stretchTiersError(toMicro(50), [tier(60), tier(70), tier(80), tier(90)])).toMatch("Up to 3");
    expect(stretchTiersError(toMicro(50), [tier(100, "no")])).toMatch("3 to 80");
  });

  it("counts the stretch goal reached only when the pot got there by the start and its clip was not flagged", async () => {
    const { STRETCH_REVIEW_MS, stretchState, tierReached, tiersUnlocked } = await import("../src/challenge");
    const tiers = [
      { goalMicro: toMicro(100), text: "Win two games" },
      { goalMicro: toMicro(150), text: "Win three games" },
    ];
    expect(tiersUnlocked(tiers, toMicro(99))).toBe(0);
    expect(tiersUnlocked(tiers, toMicro(100))).toBe(1);
    expect(tiersUnlocked(tiers, toMicro(400))).toBe(2);
    expect(tiersUnlocked(undefined, toMicro(400))).toBe(0);

    const now = 1_000_000_000;
    const proof = (tier: number, flaggedBy: string[] = []) => ({ tier, clipUrl: "https://clips.example.com/x", postedAt: now, flaggedBy });
    // A missed or unsettled challenge reached nothing; a paid one at least the base.
    expect(tierReached({ status: "failed", tiersAtStart: 2, stretchProof: proof(2) }, now + STRETCH_REVIEW_MS)).toBeNull();
    expect(tierReached({ status: "locked", tiersAtStart: 2 }, now)).toBeNull();
    expect(tierReached({ status: "paid", tiersAtStart: 1 }, now)).toBe(0);
    // A clip counts after the review window, if no funder flagged it.
    expect(stretchState({ stretchProof: proof(1) }, now + 1)).toBe("reviewing");
    expect(tierReached({ status: "paid", tiersAtStart: 1, stretchProof: proof(1) }, now + 1)).toBe(0);
    expect(tierReached({ status: "paid", tiersAtStart: 1, stretchProof: proof(1) }, now + STRETCH_REVIEW_MS)).toBe(1);
    expect(stretchState({ stretchProof: proof(1, ["u1"]) }, now + STRETCH_REVIEW_MS)).toBe("flagged");
    expect(tierReached({ status: "paid", tiersAtStart: 1, stretchProof: proof(1, ["u1"]) }, now + STRETCH_REVIEW_MS)).toBe(0);
    // A stretch goal the pot had not reached by the start never counts, whatever the clip shows.
    expect(tierReached({ status: "paid", tiersAtStart: 1, stretchProof: proof(2) }, now + STRETCH_REVIEW_MS)).toBe(0);
  });

  it("say the next stretch goal while open and the one attempted once started", async () => {
    const { stretchNote } = await import("../src/challenge");
    const tiers = [
      { goalMicro: toMicro(50), text: "Win one" },
      { goalMicro: toMicro(100), text: "Win two" },
    ];
    expect(stretchNote({ status: "open", totalMicro: toMicro(40), tiers })).toBe("Stretch at $50: Win one");
    expect(stretchNote({ status: "open", totalMicro: toMicro(60), tiers })).toBe("Stretch at $100: Win two");
    expect(stretchNote({ status: "open", totalMicro: toMicro(100), tiers })).toBe("Every stretch goal reached: Win two");
    expect(stretchNote({ status: "locked", totalMicro: toMicro(60), tiers, tiersAtStart: 1 })).toBe("Going for stretch goal 1: Win one");
    expect(stretchNote({ status: "locked", totalMicro: toMicro(40), tiers, tiersAtStart: 0 })).toBeNull();
    expect(stretchNote({ status: "paid", totalMicro: toMicro(60), tiers, tiersAtStart: 1 })).toBeNull();
    expect(stretchNote({ status: "open", totalMicro: 0 })).toBeNull();
  });
});
