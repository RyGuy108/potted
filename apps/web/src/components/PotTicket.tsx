import type { ReactNode } from "react";
import Link from "next/link";
import { GAMES, formatUsd, growthOf, type Challenge } from "@potted/core";
import "./Pot.css";

/**
 * The stalk: the one vertical gauge every pot is read against. It fills
 * from the soil up as the pot grows toward its goal. The amount it stands
 * for is always printed beside it, so it carries no text of its own.
 */
export function StalkGauge({ ratio }: { ratio: number }) {
  const fill = `${Math.round(Math.min(1, Math.max(0, ratio)) * 100)}%`;
  return <span className="stalk" style={{ "--fill": fill } as React.CSSProperties} aria-hidden="true" />;
}

/**
 * A live pot as a small ticket: who, what, and how full. `foot` adds a
 * line under the amount, such as when pledging closes. It opens the pot,
 * or `href` when given, like the climber's page in a directory.
 */
export function PotTicket({ challenge, climber, planters, foot, href }: { challenge: Challenge; climber?: string; planters: number; foot?: ReactNode; href?: string }) {
  const growth = growthOf(challenge.totalMicro, challenge.goalMicro);
  const game = GAMES.find((g) => g.id === challenge.gameId)?.name;
  const by = [climber, game].filter(Boolean).join(" · ");
  return (
    <Link href={href ?? `/c/${challenge.id}`} className="ticket ticket-sm">
      <div className="ticket-body">
        <StalkGauge ratio={growth.ratio} />
        <div className="ticket-main">
          {by && <p className="ticket-by">{by}</p>}
          <h3 className="ticket-name">{challenge.title}</h3>
          <p className="ticket-amount">
            <span className="amt">{formatUsd(challenge.totalMicro)}</span>
            <span>{challenge.goalMicro > 0 ? ` of ${formatUsd(challenge.goalMicro)}` : " in an open pot"}</span>
            <span className="ticket-count">
              {" · "}
              {planters} {planters === 1 ? "planter" : "planters"}
            </span>
          </p>
          {foot && <p className="ticket-foot">{foot}</p>}
        </div>
      </div>
    </Link>
  );
}
