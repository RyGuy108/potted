import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { Challenge } from "@potted/core";
import { PotTicket } from "@/components/PotTicket";
import { PastRow } from "@/components/PastRow";
import { StretchGoals, doneAtText } from "@/components/StretchGoals";

// The Run again button asks for the app router, which only exists in a running app.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {}, push() {} }) }));

function challenge(over: Partial<Challenge> = {}): Challenge {
  return {
    id: "c-test",
    streamerId: "u-nobody",
    title: "Win three ranked games",
    gameId: "lichess",
    condition: { kind: "optimistic", description: "Win three" } as unknown as Challenge["condition"],
    status: "open",
    goalMicro: 100_000_000,
    pledgeCapMicro: 50_000_000,
    totalMicro: 40_000_000,
    createdAt: Date.UTC(2026, 0, 1),
    deadline: Date.UTC(2026, 0, 2),
    settleBy: Date.UTC(2026, 0, 3),
    ...over,
  } as Challenge;
}

describe("PotTicket", () => {
  it("says nothing about the money's terms for a plain pot", () => {
    const html = renderToStaticMarkup(<PotTicket challenge={challenge()} planters={2} />);
    expect(html).not.toContain("ticket-note");
  });

  it("says how much is paid up front, so a miss does not refund all of it", () => {
    const html = renderToStaticMarkup(<PotTicket challenge={challenge({ upfrontPct: 30 })} planters={2} />);
    expect(html).toContain("30% paid up front · only 70% comes back on a miss");
  });

  it("says what was paid up front once the attempt started", () => {
    const html = renderToStaticMarkup(<PotTicket challenge={challenge({ status: "locked", upfrontPct: 25, upfrontPaidMicro: 10_000_000 })} planters={2} />);
    expect(html).toContain("$10");
    expect(html).toContain("paid up front · only the rest comes back on a miss");
  });

  it("says who shares the pot", () => {
    const html = renderToStaticMarkup(<PotTicket challenge={challenge({ splits: [{ kind: "guest", name: "Rook", pct: 20 }] as Challenge["splits"] })} planters={2} />);
    expect(html).toContain("Collab with Rook 20% · host keeps 80%");
  });
});

describe("PastRow", () => {
  const settled = (over: Partial<Challenge>) => challenge({ status: "failed", settledAt: Date.UTC(2026, 0, 2), ...over });

  it("shows why a challenge settled the way it did", () => {
    const html = renderToStaticMarkup(<PastRow challenge={settled({ verdict: { outcome: "failure", reason: "No eligible game was finished before the deadline" } })} userId="u-nobody" />);
    expect(html).toContain('<span class="ledger-reason">No eligible game was finished before the deadline</span>');
  });

  it("shows no reason line when there is no verdict", () => {
    const html = renderToStaticMarkup(<PastRow challenge={settled({})} userId="u-nobody" />);
    expect(html).not.toContain("ledger-reason");
  });
});

describe("stretch goals", () => {
  const tiers = [
    { goalMicro: 60_000_000, text: "Win four" },
    { goalMicro: 150_000_000, text: "Win five" },
  ];

  it("name the next stretch goal on a live ticket, then the one attempted", () => {
    expect(renderToStaticMarkup(<PotTicket challenge={challenge({ tiers })} planters={2} />)).toContain("Stretch at $60: Win four");
    expect(renderToStaticMarkup(<PotTicket challenge={challenge({ tiers, status: "locked", tiersAtStart: 1 })} planters={2} />)).toContain("Going for stretch goal 1: Win four");
    expect(renderToStaticMarkup(<PotTicket challenge={challenge()} planters={2} />)).not.toContain("Stretch");
  });

  it("list each one with where it stands", () => {
    const open = renderToStaticMarkup(<StretchGoals challenge={challenge({ tiers, totalMicro: 70_000_000 })} />);
    expect(open).toContain("Reached");
    expect(open).toContain("$80 to go");
    const now = Date.UTC(2026, 0, 2);
    const paid = challenge({ tiers, status: "paid", tiersAtStart: 1, settledAt: now, stretchProof: { tier: 1, clipUrl: "https://clips.twitch.tv/x", postedAt: now, flaggedBy: [] } });
    expect(renderToStaticMarkup(<StretchGoals challenge={paid} now={now} />)).toContain("Clip in review");
    const later = now + 11 * 60_000;
    const html = renderToStaticMarkup(<StretchGoals challenge={paid} now={later} />);
    expect(html).toContain("stretch-done");
    expect(html).toContain("Not reached");
    expect(doneAtText(paid, later)).toBe("Stretch goal 1: Win four");
    expect(doneAtText({ ...paid, stretchProof: undefined }, later)).toBe("The base challenge");
    expect(renderToStaticMarkup(<StretchGoals challenge={challenge()} />)).toBe("");
  });
});
