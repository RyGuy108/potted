import { GAMES, formatUsd } from "@potted/core";
import Link from "next/link";
import { AutoRefresh } from "@/components/Live";
import { EmptySpot, Spot } from "@/components/Spot";
import { StreamRow } from "@/components/StreamCard";
import { forYou, trending } from "@/lib/discover";
import { liveCountsByGame, liveStreams } from "@/lib/service";
import { currentUser } from "@/lib/session";
import { type TwitchLiveStream, liveOnTwitch } from "@/lib/twitch-live";
import "./browse.css";

/** Every stream with a live challenge, then every game and stream type. */
export default async function Browse({ searchParams }: { searchParams: Promise<{ surprise?: string }> }) {
  const { surprise } = await searchParams;
  const user = await currentUser();
  const live = liveStreams();
  const picks = user?.role === "fan" ? forYou(user, live) : [];
  const hot = trending(live);
  const counts = liveCountsByGame();
  const onTwitch = await liveOnTwitch();
  // Games with live streams first, then the rest in their usual order.
  const games = [...GAMES].sort((a, b) => (counts[b.id] ?? 0) - (counts[a.id] ?? 0));
  // Every number here is counted from the live challenges themselves.
  const potMicro = live.reduce((sum, l) => sum + l.potMicro, 0);
  const planters = live.reduce((sum, l) => sum + l.planters, 0);
  const challenges = live.reduce((sum, l) => sum + l.liveCount, 0);
  return (
    <>
      <AutoRefresh everyMs={5000} />
      <header className="directory-head">
        <div className="page-head-art">
          <Spot name="screen" size={96} />
          <div>
            <h1>Live now</h1>
            {live.length > 0 ? (
              <p className="directory-stats">
                <span className="live-dot" aria-hidden="true" />
                {live.length} {live.length === 1 ? "stream" : "streams"} · {challenges} live {challenges === 1 ? "challenge" : "challenges"} · {planters}{" "}
                {planters === 1 ? "planter" : "planters"} backing · {formatUsd(potMicro)} in live pots
              </p>
            ) : (
              <p className="directory-stats">Nobody is live right now.</p>
            )}
          </div>
        </div>
        <a href="/browse/random" className="btn btn-ghost" data-testid="surprise">
          <Dice /> Surprise me
        </a>
      </header>
      {surprise === "none" && <p className="muted">Nobody is live right now, so there&apos;s nothing to pick from. Try again soon.</p>}

      {user?.role === "fan" && (
        <section className="directory-row" aria-labelledby="for-you">
          <div className="section-head">
            <h2 id="for-you">For you</h2>
            <span className="muted small">From the climbers you follow and back, and the games you play along with</span>
          </div>
          <StreamRow listings={picks.slice(0, 4)} label="Streams for you" empty="Follow or back a few climbers and streams picked for you show up here." />
        </section>
      )}

      {hot.length > 0 && (
        <section className="directory-row" aria-labelledby="trending">
          <div className="section-head">
            <h2 id="trending">Trending</h2>
            <span className="muted small">Most pledges and new planters in the last hour</span>
          </div>
          <StreamRow listings={hot.slice(0, 4)} label="Trending streams" empty="" ranked />
        </section>
      )}

      <section className="directory-row" aria-labelledby="all-live">
        <div className="section-head">
          <h2 id="all-live">Every live stream</h2>
          <span className="muted small">{live.length} with a live challenge</span>
        </div>
        {live.length === 0 ? (
          <EmptySpot art="can">No challenges are live right now. Streams appear here the moment a climber opens one.</EmptySpot>
        ) : (
          <StreamRow listings={live} label="All live streams" empty="" />
        )}
      </section>

      {(onTwitch.top.length > 0 || onTwitch.rows.length > 0) && (
        <section className="directory-row" aria-labelledby="on-twitch">
          <div className="section-head">
            <h2 id="on-twitch">Live on Twitch</h2>
            <span className="muted small">Not on Potted yet, so there&apos;s nothing to back. Each one opens on Twitch.</span>
          </div>
          {onTwitch.top.length > 0 && (
            <div className="twitch-group">
              <h3 className="twitch-group-head">Most watched on Twitch</h3>
              <ul className="twitch-live">
                {onTwitch.top.map((stream) => (
                  <TwitchTile key={stream.login} stream={stream} />
                ))}
              </ul>
            </div>
          )}
          {onTwitch.rows.map((row) => (
            <div className="twitch-group" key={row.gameId}>
              <h3 className="twitch-group-head">
                <Link href={`/g/${row.gameId}`}>{row.name}</Link>
              </h3>
              <ul className="twitch-live twitch-strip" aria-label={`${row.name} live on Twitch`}>
                {row.streams.map((stream) => (
                  <TwitchTile key={stream.login} stream={stream} />
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      <section className="directory-row" aria-labelledby="games">
        <div className="section-head">
          <h2 id="games">Games and stream types</h2>
        </div>
        <ul className="game-list">
          {games.map((game) => (
            <li key={game.id}>
              <Link href={`/g/${game.id}`}>
                <span>{game.name}</span>
                <span className={counts[game.id] ? "game-live" : "muted"}>{counts[game.id] ? `${counts[game.id]} live` : "No one live"}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

/** A live Twitch stream from a channel not on Potted: what Twitch's directory shows, and a link out. */
function TwitchTile({ stream }: { stream: TwitchLiveStream }) {
  return (
    <li>
      <a href={stream.url} target="_blank" rel="noopener noreferrer">
        <span className="twitch-live-name">
          <strong>{stream.displayName}</strong>
          <span className="twitch-live-viewers">
            <span className="live-dot" aria-hidden="true" />
            {viewerCount(stream.viewers)} watching
          </span>
        </span>
        <span className="twitch-live-title">{stream.title}</span>
        <span className="twitch-live-foot">
          <span>{stream.gameName}</span>
          <span className="twitch-live-out">
            Watch on Twitch <span aria-hidden="true">↗</span>
          </span>
        </span>
      </a>
    </li>
  );
}

function viewerCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(n);
}

/** A die, for the surprise button. */
function Dice() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="8.5" cy="8.5" r="1.5" fill="currentColor" />
      <circle cx="15.5" cy="15.5" r="1.5" fill="currentColor" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" />
      <circle cx="15.5" cy="8.5" r="1.5" fill="currentColor" />
      <circle cx="8.5" cy="15.5" r="1.5" fill="currentColor" />
    </svg>
  );
}
