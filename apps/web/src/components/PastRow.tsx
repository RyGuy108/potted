import { type Challenge, formatUsd } from "@potted/core";
import Link from "next/link";
import { runAgainAction } from "@/app/actions";
import { gameOf, splitText } from "@/lib/format";
import { challengeStats } from "@/lib/service";
import { ActionButton } from "./ActionButton";
import { StatusPill } from "./ChallengeCard";

/**
 * One of the climber's settled challenges as a line of the ledger: its
 * stamp, what it raised, what they took home, why it settled the way it
 * did, and a button to run it again.
 */
export function PastRow({ challenge: c, userId }: { challenge: Challenge; userId: string }) {
  const stats = challengeStats(c, userId);
  const paid = c.status === "paid";
  const when = new Date(c.settledAt ?? c.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const meta = [
    gameOf(c).name,
    when,
    `${stats.planters} ${stats.planters === 1 ? "planter" : "planters"}`,
    stats.pctOfGoal === null ? "open pot" : `${stats.pctOfGoal}% of goal`,
    paid ? `you took home ${formatUsd(stats.shareMicro)}` : "refunded",
    (c.splits ?? []).length > 0 ? splitText(c) : null,
  ];
  return (
    <div className="ledger-row past-row">
      <span className="ledger-what">
        <Link href={`/c/${c.id}`} className="ledger-title" title={c.title}>
          {c.title}
        </Link>
        <span className="ledger-meta">{meta.filter(Boolean).join(" · ")}</span>
        {c.verdict?.reason && <span className="ledger-reason">{c.verdict.reason}</span>}
      </span>
      <StatusPill challenge={c} />
      <span className="amt ledger-amt">{formatUsd(c.totalMicro)}</span>
      <span className="past-again">
        <ActionButton action={runAgainAction.bind(null, c.id)} variant="ghost">
          Run again
        </ActionButton>
      </span>
    </div>
  );
}
