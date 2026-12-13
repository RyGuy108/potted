import { type Challenge, formatUsd } from "@potted/core";
import Link from "next/link";
import { STATUS_LABEL, gameOf } from "@/lib/format";
import { Countdown } from "./Live";
import { fundersOf, getUser } from "@/lib/service";
import { PotTicket } from "./PotTicket";

export function StatusPill({ challenge }: { challenge: Challenge }) {
  return <span className={`pill pill-${challenge.status}`}>{STATUS_LABEL[challenge.status]}</span>;
}

/** Says who else is paid from a successful pot. Renders nothing for a solo challenge. */
export function SplitLine({ challenge }: { challenge: Challenge }) {
  const splits = challenge.splits ?? [];
  if (splits.length === 0) return null;
  return <p className="split-line small muted">{splitText(challenge)}</p>;
}

/** The split in words: who shares a successful pot, and what the host keeps. */
export function splitText(challenge: Challenge): string {
  const splits = challenge.splits ?? [];
  const host = 100 - splits.reduce((sum, s) => sum + s.pct, 0);
  return [...splits.map((s) => `${s.kind === "guest" ? `Collab with ${s.name}` : `For ${s.name}`} ${s.pct}%`), `host keeps ${host}%`].join(" · ");
}

/** Says how much of the pot goes to the streamer at the start, and what that means for a miss. */
export function UpfrontLine({ challenge, name }: { challenge: Challenge; name?: string }) {
  const text = upfrontText(challenge, name);
  return text ? <p className="upfront-line small muted">{text}</p> : null;
}

/** The up-front share in words, or nothing when there is none. */
export function upfrontText(challenge: Challenge, name?: string): string | null {
  const pct = challenge.upfrontPct ?? 0;
  if (pct === 0) return null;
  const who = name ?? "the climber";
  return challenge.upfrontPaidMicro !== undefined
    ? `${formatUsd(challenge.upfrontPaidMicro)} went to ${who} when the attempt started. The rest pays out only on completion; a miss returns it to fans.`
    : `${pct}% of the pot goes to ${who} when the attempt starts. The other ${100 - pct}% pays out only if it is completed; on a miss you get that part back.`;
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
