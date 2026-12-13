import { type Challenge, formatUsd } from "@potted/core";
import Link from "next/link";
import { STATUS_LABEL, gameOf } from "@/lib/format";
import { Countdown } from "./Live";
import { fundersOf, getUser } from "@/lib/service";
import { PotTicket } from "./PotTicket";

export function StatusPill({ challenge }: { challenge: Challenge }) {
  return <span className={`pill pill-${challenge.status}`}>{STATUS_LABEL[challenge.status]}</span>;
}

/**
 * A challenge in a list. A live pot is a ticket; a settled one is a line in
 * the ledger. `showStreamer` names the climber, for lists that mix streams.
 */
export function ChallengeCard({ challenge, showStreamer = false }: { challenge: Challenge; showStreamer?: boolean }) {
  const climber = showStreamer ? getUser(challenge.streamerId)?.name : undefined;
  if (challenge.status === "paid" || challenge.status === "failed") return <SettledRow challenge={challenge} climber={climber} />;
  return (
    <PotTicket
      challenge={challenge}
      climber={climber}
      planters={fundersOf(challenge.id).length}
      foot={
        <>
          {challenge.status === "open" ? "Pledges close in " : "Attempt on, ends in "}
          <Countdown until={challenge.deadline} />
        </>
      }
    />
  );
}

/** A settled challenge as one line of the ledger: its stamp, what it was, and the amount. */
export function SettledRow({ challenge, climber }: { challenge: Challenge; climber?: string }) {
  const when = new Date(challenge.settledAt ?? challenge.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return (
    <Link href={`/c/${challenge.id}`} className="ledger-row">
      <span className="ledger-what">
        <span className="ledger-title" title={challenge.title}>{challenge.title}</span>
        <span className="ledger-meta">{[climber, gameOf(challenge).name, when].filter(Boolean).join(" · ")}</span>
      </span>
      <StatusPill challenge={challenge} />
      <span className="amt ledger-amt">{formatUsd(challenge.totalMicro)}</span>
    </Link>
  );
}
