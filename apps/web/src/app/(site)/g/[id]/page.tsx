import { GAMES } from "@potted/core";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SettledRow } from "@/components/ChallengeCard";
import { AutoRefresh } from "@/components/Live";
import { StreamGrid } from "@/components/StreamCard";
import { type SettledSort, getUser, liveStreams, settledIn } from "@/lib/service";
import "../../browse/browse.css";

/** Everyone running Potted challenges in one game or stream type. */
const SORTS: [SettledSort, string][] = [
  ["recent", "Most recent"],
  ["pot", "Biggest pot"],
  ["popular", "Most planters"],
  ["completed", "Completed first"],
];

export default async function GamePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ sort?: string }> }) {
  const { id } = await params;
  const asked = (await searchParams).sort;
  const sort: SettledSort = SORTS.some(([key]) => key === asked) ? (asked as SettledSort) : "recent";
  const game = GAMES.find((g) => g.id === id);
  if (!game) notFound();
  const live = liveStreams(game.id);
  const recent = settledIn(game.id, sort);
  return (
    <>
      <AutoRefresh everyMs={5000} />
      <p className="crumbs small">
        <Link href="/browse">← Browse</Link>
      </p>
      <header className="directory-head">
        <div>
          <h1>{game.name}</h1>
          <p className="lede">{game.how}</p>
          <p className="directory-stats">
            {live.length > 0 && <span className="live-dot" aria-hidden="true" />}
            {live.length} {live.length === 1 ? "stream" : "streams"} live with Potted
          </p>
        </div>
      </header>

      <section className="directory-row" aria-labelledby="live-in">
        <div className="section-head">
          <h2 id="live-in">Live in {game.name}</h2>
        </div>
        <StreamGrid listings={live} empty={`No one is running a ${game.name} challenge right now. Streams appear here the moment a climber opens one.`} />
      </section>

      {recent.length > 0 && (
        <section className="directory-row" aria-labelledby="settled-title">
          <div className="section-head">
            <h2 id="settled-title">Recently settled</h2>
            <nav className="ledger-filter" aria-label="Sort settled challenges">
              {SORTS.map(([key, label]) => (
                <Link
                  key={key}
                  href={`/g/${game.id}?sort=${key}#settled`}
                  className={`tab${key === sort ? " tab-on" : ""}`}
                  aria-current={key === sort ? "true" : undefined}
                  scroll={false}
                >
                  {label}
                </Link>
              ))}
            </nav>
          </div>
          <div className="ledger" id="settled">
            {recent.map((c) => (
              <SettledRow key={c.id} challenge={c} climber={getUser(c.streamerId)?.name} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
