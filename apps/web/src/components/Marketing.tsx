import Link from "next/link";
import { GAMES, formatUsd, growthOf } from "@potted/core";
import { Icon } from "@/components/Icon";
import { Beanstalk } from "@/components/Beanstalk";
import { PotTicket, StalkGauge, potSerial } from "@/components/PotTicket";
import { liveStreams, pledgesFor } from "@/lib/service";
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

/** From a message in chat to a moment on stream. */
const STEPS = [
  ["Ask", "A fan suggests a challenge and can fund it."],
  ["Answer", "The streamer takes it on or passes. A pass refunds everyone."],
  ["Back", "Fans back it, paid only if they pull it off."],
  ["Play", "It's played live, and the game or a clip decides."],
] as const;

const GUARANTEES = [
  [
    "Your money waits in escrow, not in anyone's pocket",
    "A normal donation is gone the moment you send it. Here your pledge is held in escrow until the result is in. The streamer can't touch it early, and neither can Potted.",
  ],
  [
    "Only the result can release it",
    "The escrow pays out only when the challenge is confirmed complete, from the game's own data or a clip fans had time to dispute. It can pay out once, and only to the people set when the challenge opened.",
  ],
  [
    "A miss sends it back on its own",
    "If the challenge fails, or no result arrives by the deadline, every backer is refunded. Anyone can trigger the refund, so it still happens even if Potted goes offline.",
  ],
  [
    "You can check every step",
    "Each pledge, payout and refund has a public receipt, next to the game record or clip that decided it.",
  ],
] as const;

/** Which service does what, credited in the fine print. */
const BUILT_ON = [
  ["Solana", "holds every pot in escrow; only a verified result pays the climber."],
  ["QuickNode Streams", "carries the escrow's transactions to Potted, so alerts and the public record come from the chain."],
  ["Grok", "turns a fan's loose idea into exact terms that can be checked. It never moves money."],
  ["ElevenLabs", "reads pledges, milestones and results out on stream in the climber's chosen voice."],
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
  const rail = live.slice(1, 5);

  const pot = top
    ? {
        id: top.headline.id,
        title: top.headline.title,
        by: `${top.streamer.name} · ${top.planters} ${top.planters === 1 ? "planter" : "planters"}`,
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
  const clipGames = GAMES.filter((g) => g.verifier === "optimistic");

  return (
    <div className="landing">
      <section className="ticket hero-ticket" aria-labelledby="hero-title">
        <div className="ticket-body">
          <p className="hero-by">
            <span className={`pill ${pot.locked ? "pill-locked" : "pill-open"}`}>{top ? (pot.locked ? "Attempt on" : "Live now") : "Example"}</span>
            <span>{pot.by}</span>
          </p>
          <h1 id="hero-title">Donations give fans nothing to do. Potted gives them a say.</h1>
          <p className="hero-lede">Fans ask for the challenge they want to see and back it. The streamer takes it on or passes, and a pass sends the money back.</p>

          <div className="hero-pot">
            <Beanstalk stage={growth.index} size={64} label={`The beanstalk at stage ${growth.index + 1} of 5`} />
            <StalkGauge ratio={growth.ratio} />
            <div>
              <p className="hero-pot-title">
                {pot.id ? <Link href={`/c/${pot.id}`}>{pot.title}</Link> : pot.title}
              </p>
              <p className="hero-pot-amount">
                <span className="amt">{formatUsd(pot.totalMicro)}</span>
                <span>{pot.goalMicro > 0 ? ` of ${formatUsd(pot.goalMicro)}` : " in an open pot"}</span>
              </p>
            </div>
          </div>

          <dl className="ticket-fields">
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

        <div className="ticket-stub">
          <p className="stub-serial">
            <span className="label">Pot no.</span>
            <span className="serial">{pot.id ? potSerial(pot.id) : "EXAMPLE"}</span>
          </p>
          {pot.beans.length > 0 && (
            <div className="beans">
              <p className="label" id="beans-title">
                Latest beans
              </p>
              <ul aria-labelledby="beans-title">
                {pot.beans.map(([name, amount], i) => (
                  <li key={`${name}-${i}`}>
                    <span>{name}</span>
                    <span className="mono">+{formatUsd(amount)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="stub-actions">
            {user ? (
              <Link href={pot.id ? `/c/${pot.id}` : "/browse"} className="btn btn-primary btn-lg">
                {pot.id ? "Back this pot" : "Browse streams"} <Icon name="arrow" size={16} />
              </Link>
            ) : (
              <>
                <Link href="/signup" className="btn btn-primary btn-lg">
                  Sign up free <Icon name="arrow" size={16} />
                </Link>
                <Link href="/browse" className="btn btn-ghost">
                  Browse live streams
                </Link>
              </>
            )}
          </div>
        </div>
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
              <PotTicket key={listing.headline.id} challenge={listing.headline} climber={listing.streamer.name} planters={listing.planters} />
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="ways-title">
        <div className="section-head">
          <h2 id="ways-title">Every kind of support says when it pays</h2>
        </div>
        <div className="way-tickets">
          {WAYS.map((way) => (
            <article key={way.title} className="ticket way-ticket">
              <div className="ticket-body">
                <h3>{way.title}</h3>
                <p>{way.what}</p>
                <dl className="ticket-fields">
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
            </article>
          ))}
        </div>
      </section>

      <section aria-labelledby="steps-title">
        <h2 id="steps-title">From a message in chat to a moment on stream</h2>
        <ol className="step-row">
          {STEPS.map(([word, detail]) => (
            <li key={word}>
              <span className="step-word">{word}</span>
              <span className="muted">{detail}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="fine-print" aria-labelledby="terms-title">
        <div>
          <h2 id="terms-title">Nobody holds your money but the rules</h2>
          <p className="muted">The fine print on every pot ticket, in plain words.</p>
        </div>
        <div className="terms">
          {GUARANTEES.map(([title, text], i) => (
            <details key={title} open={i === 0}>
              <summary>{title}</summary>
              <p className="muted">{text}</p>
            </details>
          ))}
        </div>
      </section>

      <section aria-labelledby="checks-title">
        <div className="section-head">
          <h2 id="checks-title">What a result can be checked against</h2>
        </div>
        <div className="check-groups">
          <div className="check-group">
            <h3>
              <Icon name="data" size={15} /> The game&rsquo;s own data
            </h3>
            <ul className="check-list">
              {dataGames.map((game) => (
                <li key={game.id}>
                  <Link href={`/g/${game.id}`}>{game.name}</Link>
                  <span className="muted small">{game.how}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="check-group">
            <h3>
              <Icon name="clip" size={15} /> A clip fans can dispute
            </h3>
            <p className="muted small">The climber posts a clip of the attempt, and planters get time to dispute it before it settles.</p>
            <p className="clip-games">
              {clipGames.map((game, i) => (
                <span key={game.id}>
                  <Link href={`/g/${game.id}`}>{game.name}</Link>
                  {i < clipGames.length - 1 ? ", " : ""}
                </span>
              ))}
            </p>
          </div>
        </div>
      </section>

      <section className="colophon" aria-labelledby="colophon-title">
        <h2 id="colophon-title" className="label">
          Built on
        </h2>
        <ul>
          {BUILT_ON.map(([name, text]) => (
            <li key={name}>
              <strong>{name}</strong> {text}
            </li>
          ))}
        </ul>
        <p className="small muted">
          Every move is public: see the <Link href="/activity">public record</Link>.
        </p>
      </section>

      {!user && (
        <section className="closing" aria-labelledby="closing-title">
          <h2 id="closing-title">Ask for your first challenge</h2>
          <p className="muted">Sign up free, or try it with test money first.</p>
          <div className="row">
            <Link href="/signup" className="btn btn-primary btn-lg">
              Sign up free <Icon name="arrow" size={16} />
            </Link>
            <Link href="/login" className="btn btn-ghost btn-lg">
              Log in
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}
