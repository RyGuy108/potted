import { type Challenge, formatUsd, growthOf } from "@potted/core";
import Link from "next/link";
import { cancelAction, checkAction, lockAction, simulateAction } from "@/app/actions";
import { gameOf } from "@/lib/format";
import { fundersOf } from "@/lib/service";
import { ActionButton } from "./ActionButton";
import { StatusPill } from "./ChallengeCard";
import { ClaimForm } from "./ClaimForm";
import { Countdown } from "./Live";
import { StalkGauge } from "./PotTicket";

/**
 * A live challenge on the climber's desk: the pot printed as a ticket, with
 * what they can do next on its stub (start the attempt, check, post a
 * clip, or cancel and refund).
 */
export function RunTicket({ challenge: c, rehearsal }: { challenge: Challenge; rehearsal: boolean }) {
  const growth = growthOf(c.totalMicro, c.goalMicro);
  const planters = fundersOf(c.id).length;
  return (
    <article className="ticket run-ticket">
      <div className="ticket-body run-body">
        <StalkGauge ratio={growth.ratio} />
        <div className="ticket-main">
          <p className="ticket-by">
            {gameOf(c).name} · {c.status === "open" ? "pledges close in " : "attempt ends in "}
            <Countdown until={c.deadline} />
          </p>
          <h3 className="run-title">
            <Link href={`/c/${c.id}`}>{c.title}</Link>
          </h3>
          <p className="ticket-amount">
            <span className="amt">{formatUsd(c.totalMicro)}</span>
            <span>{c.goalMicro > 0 ? ` of ${formatUsd(c.goalMicro)}` : " in an open pot"}</span>
            <span className="ticket-count">
              {" · "}
              {planters} {planters === 1 ? "planter" : "planters"}
            </span>
          </p>
          {c.status === "locked" && <p className="ticket-foot">{c.claim ? "Clip posted. It settles when the dispute window ends." : (c.verdict?.reason ?? "Waiting for a result")}</p>}
        </div>
      </div>
      <div className="ticket-stub run-stub">
        <StatusPill challenge={c} />
        {c.status === "open" && (
          <>
            <ActionButton action={lockAction.bind(null, c.id)} confirm="Close pledging and start the attempt?">
              Start attempt
            </ActionButton>
            <ActionButton action={cancelAction.bind(null, c.id)} variant="danger" confirm="Cancel this challenge and refund every fan?">
              Cancel and refund
            </ActionButton>
          </>
        )}
        {c.status === "locked" && (
          <>
            {c.condition.kind === "optimistic" && !c.claim && <ClaimForm challengeId={c.id} />}
            <ActionButton action={checkAction.bind(null, c.id)} variant="ghost">
              Check now
            </ActionButton>
            {rehearsal && (
              <div className="run-rehearse">
                <ActionButton action={simulateAction.bind(null, c.id, true)} variant="ghost">
                  Rehearse a win
                </ActionButton>
                <ActionButton action={simulateAction.bind(null, c.id, false)} variant="ghost">
                  Rehearse a miss
                </ActionButton>
              </div>
            )}
            <ActionButton action={cancelAction.bind(null, c.id)} variant="danger" confirm="Give up on this attempt and refund every fan?">
              Give up and refund
            </ActionButton>
          </>
        )}
      </div>
    </article>
  );
}
