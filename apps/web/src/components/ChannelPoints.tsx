import type { PointsConfig } from "@/lib/store";
import { RedeemButton } from "./RedeemButton";

/** A climber's channel points: how planters earn them, and the rewards they buy. */
export function ChannelPoints({
  streamerName,
  handle,
  config,
  mine,
  canRedeem,
}: {
  streamerName: string;
  handle: string;
  config: PointsConfig;
  /** The signed-in planter's points with this climber. */
  mine?: { balance: number; earned: number };
  canRedeem: boolean;
}) {
  const rewards = config.rewards.filter((r) => r.enabled);
  return (
    <section className="points" id="points" aria-labelledby="points-title">
      <div className="section-head">
        <h2 id="points-title">Channel points</h2>
        {mine && (
          <p className="points-balance">
            <span className="amt">{mine.balance.toLocaleString()}</span> <span className="muted small">your points</span>
          </p>
        )}
      </div>
      <p className="muted">
        Earn {config.perUsd.toLocaleString()} points for every $1 you put into {streamerName}&apos;s pots, then spend them on the rewards below.
      </p>
      {rewards.length === 0 ? (
        <p className="muted">{streamerName} hasn&apos;t added any rewards yet.</p>
      ) : (
        <ul className="rewards">
          {rewards.map((r) => (
            <li key={r.id} className="reward">
              <div className="reward-what">
                <strong>{r.title}</strong>
                {r.note && <span className="muted small">{r.note}</span>}
              </div>
              <span className="reward-cost">
                <span className="amt">{r.cost.toLocaleString()}</span> <span className="muted small">points</span>
              </span>
              {canRedeem ? (
                <RedeemButton handle={handle} rewardId={r.id} title={r.title} needsInput={r.needsInput} short={mine ? Math.max(0, r.cost - mine.balance) : r.cost} />
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {!canRedeem && <p className="muted small">Sign in as a planter to collect and spend points.</p>}
    </section>
  );
}
