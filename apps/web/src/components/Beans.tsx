import Link from "next/link";
import { formatUsd } from "@potted/core";
import { utcDay } from "@/lib/format";
import { getUser, namesOf } from "@/lib/service";
import { type Bean, db } from "@/lib/store";
import "./Pot.css";

/** Shown before "Show more". */
const FIRST = 6;

/** Who climbed it: everyone on stage for the challenge, or the host the bean was given for. */
function climberOf(bean: Bean): string {
  const challenge = db().challenges.find((c) => c.id === bean.challengeId);
  return (challenge ? namesOf(challenge) : "") || getUser(bean.climberId)?.name || "A climber";
}

/**
 * One bean on card stock: a planter's keepsake for backing a challenge that
 * was completed. `amount` leaves out what they put in, for public pages.
 */
export function BeanTicket({ bean, amount = true }: { bean: Bean; amount?: boolean }) {
  return (
    <Link href={`/c/${bean.challengeId}`} className="ticket ticket-sm bean-ticket">
      <div className="ticket-body">
        <span className="bean-mark" aria-hidden="true" />
        <div className="ticket-main">
          <p className="ticket-by">
            {climberOf(bean)} · completed {utcDay(bean.at)}
          </p>
          <h3 className="ticket-name">{bean.title}</h3>
          {amount && (
            <p className="ticket-amount">
              <span className="amt">{formatUsd(bean.amountMicro)}</span> <span>you put in</span>
            </p>
          )}
          {amount && bean.mint && <p className="ticket-foot">Also in your wallet, for keeps</p>}
        </div>
      </div>
    </Link>
  );
}

/** A planter's beans, newest first; past the first few, the rest open with "Show more". */
export function BeanList({ beans, amount = true }: { beans: Bean[]; amount?: boolean }) {
  const first = beans.slice(0, FIRST);
  const rest = beans.slice(FIRST);
  return (
    <>
      <div className="pot-grid">
        {first.map((bean) => (
          <BeanTicket key={bean.id} bean={bean} amount={amount} />
        ))}
      </div>
      {rest.length > 0 && (
        <details className="bean-more">
          <summary className="btn btn-ghost show-more">Show {rest.length} more</summary>
          <div className="pot-grid">
            {rest.map((bean) => (
              <BeanTicket key={bean.id} bean={bean} amount={amount} />
            ))}
          </div>
        </details>
      )}
    </>
  );
}
