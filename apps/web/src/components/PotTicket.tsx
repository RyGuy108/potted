import Link from "next/link";
import { GAMES, formatUsd, growthOf, type Challenge } from "@potted/core";

/** The serial printed on a pot's ticket: its id, without the prefix. */
export function potSerial(id: string): string {
  return id.replace(/^c_/, "").slice(0, 6).toUpperCase();
}

/**
 * The stalk: the one vertical gauge every pot is read against. It fills
 * from the soil up as the pot grows toward its goal. The amount it stands
 * for is always printed beside it, so it carries no text of its own.
 */
export function StalkGauge({ ratio }: { ratio: number }) {
  const fill = `${Math.round(Math.min(1, Math.max(0, ratio)) * 100)}%`;
  return <span className="stalk" style={{ "--fill": fill } as React.CSSProperties} aria-hidden="true" />;
}

/** A live pot as a small ticket: who, what, how full, and its serial on the stub. */
export function PotTicket({ challenge, climber, planters }: { challenge: Challenge; climber: string; planters: number }) {
  const growth = growthOf(challenge.totalMicro, challenge.goalMicro);
  const game = GAMES.find((g) => g.id === challenge.gameId)?.name;
  return (
    <Link href={`/c/${challenge.id}`} className="ticket ticket-sm">
      <div className="ticket-body">
        <StalkGauge ratio={growth.ratio} />
        <div className="ticket-main">
          <p className="ticket-by">
            {climber}
            {game ? ` · ${game}` : ""}
          </p>
          <h3 className="ticket-name">{challenge.title}</h3>
          <p className="ticket-amount">
            <span className="amt">{formatUsd(challenge.totalMicro)}</span>
            <span>{challenge.goalMicro > 0 ? ` of ${formatUsd(challenge.goalMicro)}` : " in an open pot"}</span>
          </p>
        </div>
      </div>
      <div className="ticket-stub">
        <span className="serial">No. {potSerial(challenge.id)}</span>
        <span className="ticket-count">
          {planters} {planters === 1 ? "planter" : "planters"}
        </span>
      </div>
    </Link>
  );
}
