import Link from "next/link";
import { GAMES, formatUsd, growthOf } from "@potted/core";
import { Icon } from "@/components/Icon";
import { PotTicket, StalkGauge } from "@/components/PotTicket";
import { fundersOf, liveStreams, pledgesFor } from "@/lib/service";
import { currentUser } from "@/lib/session";
import "./Marketing.css";

/** The three kinds of money, and exactly when each one pays. */
const WAYS = [
  {
    title: "Request",
    what: "Ask for something specific and put money on it.",
    pays: "When the streamer takes it on and starts",
    otherwise: "Refunded if they pass or never start",
  },
  {
    title: "Back",
    what: "Add to the pot for a challenge that's open.",
    pays: "Only if they complete it",
    otherwise: "Refunded if they miss",
  },
  {
    title: "Tip",
    what: "Support the streamer directly, no challenge attached.",
    pays: "Straight away",
    otherwise: "Not refundable",
  },
] as const;

/** What keeps a pledge safe, in plain words. */
const GUARANTEES = [
  [
    "Held until the result is in",
    "A normal donation is gone the moment you send it. A pledge waits in escrow, and neither the streamer nor Potted can touch it early.",
  ],
  [
    "Only the result releases it",
    "It pays out once, when the game's own data or an undisputed clip shows they did it, and only to the people set when the challenge opened.",
  ],
  [
    "Refunds happen on their own",
    "A miss, or no result by the deadline, refunds every backer. Anyone can trigger the refund, so it still happens if Potted is offline.",
  ],
] as const;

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
  const dataGames = GAMES.filter((g) => g.verifier !== "optimistic");

  return (
    <div className="landing">
      <section className="landing-hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <h1 id="hero-title">Donations give fans nothing to do. Potted gives them a say.</h1>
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
            <div className="pot-amount">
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
              <PotTicket key={listing.headline.id} challenge={listing.headline} climber={listing.streamer.name} planters={fundersOf(listing.headline.id).length} />
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="money-title">
        <div className="section-head">
          <h2 id="money-title">Every kind of support says when it pays</h2>
        </div>
        <div className="ways">
          {WAYS.map((way) => (
            <div key={way.title} className="way">
              <h3>{way.title}</h3>
              <p className="muted">{way.what}</p>
              <dl>
                <div>
                  <dt>Pays</dt>
                  <dd>{way.pays}</dd>
                </div>
                <div>
                  <dt>Otherwise</dt>
                  <dd>{way.otherwise}</dd>
                </div>
              </dl>
            </div>
          ))}
        </div>
        <ul className="guarantees">
          {GUARANTEES.map(([title, text]) => (
            <li key={title}>
              <strong>{title}.</strong> <span className="muted">{text}</span>
            </li>
          ))}
        </ul>
        <p className="checked-by small muted">
          Results are checked against the game&rsquo;s own data for{" "}
          {dataGames.map((game, i) => (
            <span key={game.id}>
              <Link href={`/g/${game.id}`}>{game.name}</Link>
              {i < dataGames.length - 2 ? ", " : i === dataGames.length - 2 ? " and " : ""}
            </span>
          ))}
          . Anything else is settled by a clip that planters can dispute.
        </p>
      </section>

      <p className="colophon small muted">
        Every pledge, payout and refund has a receipt in the <Link href="/activity">public record</Link>. Built on Solana, QuickNode Streams, Grok and
        ElevenLabs.
      </p>
    </div>
  );
}
