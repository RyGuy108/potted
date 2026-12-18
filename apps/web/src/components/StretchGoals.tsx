import { type Challenge, formatUsd, stretchState, tierReached } from "@potted/core";

type Row = { label: string; tone: "done" | "current" | "waiting" | "flagged" | "quiet" };

/** Where one stretch goal stands, counting from 1. */
function rowFor(challenge: Challenge, tier: number, now: number): Row {
  const goal = challenge.tiers![tier - 1]!.goalMicro;
  const atStart = challenge.tiersAtStart ?? 0;
  if (challenge.status === "open") {
    return challenge.totalMicro >= goal ? { label: "Reached", tone: "current" } : { label: `${formatUsd(goal - challenge.totalMicro)} to go`, tone: "quiet" };
  }
  if (tier > atStart) return { label: "Not reached", tone: "quiet" };
  if (challenge.status === "locked") return { label: tier === atStart ? "In play" : "Reached", tone: "current" };
  if (challenge.status === "failed") return { label: "Not done", tone: "quiet" };
  const reached = tierReached(challenge, now) ?? 0;
  if (tier <= reached) return { label: "Done", tone: "done" };
  const proof = challenge.stretchProof;
  if (proof?.tier === tier) {
    const state = stretchState(challenge, now);
    if (state === "reviewing") return { label: "Clip in review", tone: "waiting" };
    if (state === "flagged") return { label: "Flagged", tone: "flagged" };
  }
  return { label: "No clip", tone: "quiet" };
}

/**
 * A pot's stretch goals on its ticket: each bigger pot and what it adds,
 * with where it stands. They never change who is paid, so the ticket says so.
 */
export function StretchGoals({ challenge, now = Date.now() }: { challenge: Challenge; now?: number }) {
  const tiers = challenge.tiers ?? [];
  if (tiers.length === 0) return null;
  return (
    <div className="stretch">
      <h3 className="stretch-head">Stretch goals</h3>
      <ol className="stretch-list">
        {tiers.map((tier, i) => {
          const row = rowFor(challenge, i + 1, now);
          return (
            <li key={tier.goalMicro} className={`stretch-row stretch-${row.tone}`}>
              <span className="amt-sm">{formatUsd(tier.goalMicro)}</span>
              <span className="stretch-text">{tier.text}</span>
              <span className="stretch-state">{row.label}</span>
            </li>
          );
        })}
      </ol>
      <p className="ticket-foot">The pot reached by the start sets what is attempted. Money moves on the base result alone: paid out when it is verified, refunded on a miss.</p>
    </div>
  );
}

/** The receipt's line for the level a completed challenge was done at. */
export function doneAtText(challenge: Challenge, now = Date.now()): string | null {
  const reached = tierReached(challenge, now);
  if (reached === null || !challenge.tiers?.length) return null;
  return reached === 0 ? "The base challenge" : `Stretch goal ${reached}: ${challenge.tiers[reached - 1]!.text}`;
}
