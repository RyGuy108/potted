import Link from "next/link";
import { ChallengeCard } from "@/components/ChallengeCard";
import { EmptySpot } from "@/components/Spot";
import { search } from "@/lib/service";
import "../browse/browse.css";

export default async function Search({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? "").slice(0, 60);
  const results = search(q);
  const total = results.games.length + results.streamers.length + results.challenges.length;
  const live = results.challenges.filter((c) => c.status === "open" || c.status === "locked");
  const settled = results.challenges.filter((c) => c.status === "paid" || c.status === "failed");
  return (
    <>
      <h1>{q.trim().length < 2 ? "Search streams and climbers" : total === 0 ? `Nothing found for “${q}”` : `Results for “${q}”`}</h1>
      {q.trim().length < 2 && <p className="lede">Type a climber&apos;s name, a game, or part of a challenge.</p>}
      {q.trim().length >= 2 && total === 0 && (
        <EmptySpot art="lens">
          Only climbers who have set up a challenge show up here. <Link href="/browse">Browse what is live</Link>.
        </EmptySpot>
      )}

      {results.streamers.length > 0 && (
        <section className="directory-row" aria-labelledby="climbers">
          <div className="section-head">
            <h2 id="climbers">Climbers</h2>
          </div>
          <ul className="game-list">
            {results.streamers.map(({ streamer, challenges, live: liveCount }) => (
              <li key={streamer.id}>
                <Link href={`/s/${streamer.handle}`}>
                  <span>{streamer.name}</span>
                  <span className={liveCount > 0 ? "game-live" : "muted"}>
                    {liveCount > 0 ? `${liveCount} live` : `${challenges} ${challenges === 1 ? "challenge" : "challenges"}`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {results.games.length > 0 && (
        <section className="directory-row" aria-labelledby="games">
          <div className="section-head">
            <h2 id="games">Games and stream types</h2>
          </div>
          <ul className="game-list">
            {results.games.map((game) => (
              <li key={game.id}>
                <Link href={`/g/${game.id}`}>
                  <span>{game.name}</span>
                  <span className="muted">See streams</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {live.length > 0 && (
        <section className="directory-row" aria-labelledby="live-challenges">
          <div className="section-head">
            <h2 id="live-challenges">Live challenges</h2>
          </div>
          <div className="pot-grid">
            {live.map((c) => (
              <ChallengeCard key={c.id} challenge={c} showStreamer />
            ))}
          </div>
        </section>
      )}

      {settled.length > 0 && (
        <section className="directory-row" aria-labelledby="settled-challenges">
          <div className="section-head">
            <h2 id="settled-challenges">Settled challenges</h2>
          </div>
          <div className="ledger">
            {settled.map((c) => (
              <ChallengeCard key={c.id} challenge={c} showStreamer />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
