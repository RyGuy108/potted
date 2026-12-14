import type { ReactNode } from "react";
import Link from "next/link";
import { formatUsd, growthOf } from "@potted/core";
import { Icon } from "@/components/Icon";
import { PotTicket, StalkGauge } from "@/components/PotTicket";
import { Spot, type SpotName } from "@/components/Spot";
import { hasPublicRecord } from "@/lib/chain";
import { offeredGames } from "@/lib/parked";
import { fundersOf, liveStreams, pledgesFor } from "@/lib/service";
import { currentUser } from "@/lib/session";
import "./Marketing.css";

/**
 * How a challenge runs, in the order a fan meets it. Each step says what
 * happens to the money at that point, so the rules sit where they apply.
 */
function steps(checked: ReactNode): { title: string; art: SpotName; text: ReactNode; money: string }[] {
  return [
    {
      title: "Ask for a challenge",
      art: "ask",
      text: "Tell a streamer what you want to see them try, like winning the next ranked game without taking a hit. You can put money on the request to show you mean it.",
      money: "Request money goes to the streamer only once they take the challenge on and start. If they pass, or never start, it comes back to you.",
    },
    {
      title: "The streamer takes it on, or passes",
      art: "flag",
      text: "If they take it on, a pot opens for the challenge on their page, with its terms and deadline posted for everyone to read.",
      money: "Nothing has been paid out yet. A pass sends every request back.",
    },
    {
      title: "Back the pot",
      art: "jar",
      text: "Anyone watching can add to the pot while it is open, and every pledge shows on the pot as it comes in.",
      money: "Your pledge is held in escrow until the result is in. Neither the streamer nor Potted can touch it early.",
    },
    {
      title: "Watch them go for it",
      art: "trophy",
      text: checked,
      money:
        "If they do it, the pot pays out to the streamer. If they miss, or no result arrives by the deadline, every planter is refunded automatically. Anyone can trigger the refund, so it happens even if Potted is offline.",
    },
  ];
}

/** The worked example, shown only when nothing is live. Labelled as an example on the page. */
const EXAMPLE = {
  title: "Beat the next boss without taking a hit",
  by: "Example pot",
  totalMicro: 28_000_000,
  goalMicro: 40_000_000,
  beans: [
    ["Maya", 5_000_000],
    ["Jay", 8_000_000],
    ["Priya", 2_000_000],
  ] as [string, number][],
};

/** The explanation of Potted, shown to visitors who are not signed in and on /about. */
export async function Marketing() {
  const user = await currentUser();
  const live = liveStreams().sort((a, b) => b.headline.totalMicro - a.headline.totalMicro);
  const top = live[0];
  const rail = live.slice(1, 4);

  const topPlanters = top ? fundersOf(top.headline.id).length : 0;
  const pot = top
    ? {
        id: top.headline.id,
        title: top.headline.title,
        by: `${top.streamer.name} · ${topPlanters} ${topPlanters === 1 ? "planter" : "planters"}`,
        totalMicro: top.headline.totalMicro,
        goalMicro: top.headline.goalMicro,
        locked: top.headline.status === "locked",
        beans: pledgesFor(top.headline.id)
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(0, 3)
          .map((p) => [p.fanName, p.amountMicro] as [string, number]),
      }
    : { ...EXAMPLE, id: null, locked: false };
  const growth = growthOf(pot.totalMicro, pot.goalMicro);
  const dataGames = offeredGames().filter((g) => g.verifier !== "optimistic");

  return (
    <div className="landing">
      <section className="landing-hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <h1 id="hero-title">Donations give fans nothing to do. Potted gives them <span className="hero-mark">a say.</span></h1>
          <p className="hero-lede">
            Fans ask for the challenge they want to see and back it. The streamer takes it on or passes, and a pass sends the money back.
          </p>
          <div className="hero-actions">
            {user ? (
              <Link href="/browse" className="btn btn-primary btn-lg">
                Browse live streams <Icon name="arrow" size={16} />
              </Link>
            ) : (
              <>
                <Link href="/signup" className="btn btn-primary btn-lg">
                  Sign up free <Icon name="arrow" size={16} />
                </Link>
                <Link href="/browse" className="quiet-link">
                  or browse live streams
                </Link>
              </>
            )}
          </div>
        </div>

        <article className="ticket pot-preview" aria-labelledby="pot-title">
          <div className="ticket-body">
            <p className="ticket-by">
              <span className={`pill ${pot.locked ? "pill-locked" : "pill-open"}`}>{top ? (pot.locked ? "Attempt on" : "Live now") : "Example"}</span>
              <span>{pot.by}</span>
            </p>
            <h2 id="pot-title" className="pot-title">
              {pot.title}
            </h2>
            <div className="pot-figure">
              <StalkGauge ratio={growth.ratio} />
              <p>
                <span className="amt">{formatUsd(pot.totalMicro)}</span>
                <span>{pot.goalMicro > 0 ? ` of ${formatUsd(pot.goalMicro)}` : " in an open pot"}</span>
              </p>
            </div>
            <dl className="pot-terms">
              <div>
                <dt>Held</dt>
                <dd>In escrow until the result is in</dd>
              </div>
              <div>
                <dt>Paid out</dt>
                <dd>When the game or a clip shows they did it</dd>
              </div>
              <div>
                <dt>If they miss</dt>
                <dd>Every planter gets their money back</dd>
              </div>
            </dl>
          </div>
          {(pot.beans.length > 0 || pot.id) && (
            <div className="ticket-stub">
              {pot.beans.length > 0 && (
                <ul className="beans" aria-label="Latest pledges in this pot">
                  {pot.beans.map(([name, amount], i) => (
                    <li key={`${name}-${i}`}>
                      <span>{name}</span>
                      <span className="mono">+{formatUsd(amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {pot.id && (
                <Link href={`/c/${pot.id}`} className="pot-open">
                  {user ? "Back this pot" : "See this pot"} <Icon name="arrow" size={14} />
                </Link>
              )}
            </div>
          )}
        </article>
      </section>

      {rail.length > 0 && (
        <section aria-labelledby="rail-title">
          <div className="section-head">
            <h2 id="rail-title">Also live right now</h2>
            <Link href="/browse" className="more-link">
              Every live stream <Icon name="arrow" size={14} />
            </Link>
          </div>
          <div className="rail-tickets">
            {rail.map((listing) => (
              <PotTicket
                key={listing.headline.id}
                challenge={listing.headline}
                climber={listing.streamer.name}
                planters={fundersOf(listing.headline.id).length}
              />
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="how-title">
        <div className="section-head">
          <h2 id="how-title">How it works</h2>
        </div>
        <ol className="flow">
          {steps(
            <>
              The result is checked against the game&rsquo;s own data for{" "}
              {dataGames.map((game, i) => (
                <span key={game.id}>
                  <Link href={`/g/${game.id}`}>{game.name}</Link>
                  {i < dataGames.length - 2 ? ", " : i === dataGames.length - 2 ? " and " : ""}
                </span>
              ))}
              . Anything else is settled by a clip that planters can dispute.
            </>,
          ).map((step, i) => (
            <li key={step.title} className="flow-step">
              <span className="flow-no" aria-hidden="true">
                <Spot name={step.art} size={80} />
                <span className="flow-num">{i + 1}</span>
              </span>
              <h3>{step.title}</h3>
              <div className="flow-copy">
                <p>{step.text}</p>
                <p className="flow-money">
                  <strong>Your money.</strong> {step.money}
                </p>
              </div>
            </li>
          ))}
        </ol>
        <p className="flow-after">Just want to support someone? Send a tip from their page. A tip goes straight to the streamer and is not refundable.</p>
      </section>

      {hasPublicRecord() && (
        <p className="colophon small muted">
          Every pledge, payout and refund has a receipt in the <Link href="/activity">public record</Link>.
        </p>
      )}
    </div>
  );
}
