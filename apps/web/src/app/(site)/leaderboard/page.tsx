import { formatUsd } from "@potted/core";
import Link from "next/link";
import { type ClimberRow, type PlanterRow, climberBoard, planterBoard } from "@/lib/leaderboard";
import { LEVELS } from "@/lib/planter-stats";
import { currentUser } from "@/lib/session";
import { Spot } from "@/components/Spot";
import "../browse/browse.css";
import "./leaderboard.css";

const pct = (n: number | null) => (n === null ? "—" : `${Math.round(n * 100)}%`);
const xp = (n: number) => `${n.toLocaleString("en-US")} XP`;
const planterCount = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "planter" : "planters"}`;

/** Planters ranked by garden XP, climbers by how many planters have backed them. No climber earnings are shown. */
export default async function Leaderboard({ searchParams }: { searchParams: Promise<{ board?: string }> }) {
  const user = await currentUser();
  const asked = (await searchParams).board;
  const board = asked === "climbers" || (!asked && user?.role === "streamer") ? "climbers" : "planters";
  const planters = board === "planters" ? planterBoard() : [];
  const climbers = board === "climbers" ? climberBoard() : [];
  const rows = board === "planters" ? planters : climbers;
  const mine = user ? rows.find((r) => r.user.id === user.id) : undefined;

  return (
    <>
      <header className="directory-head">
        <div className="page-head-art">
          <Spot name="trophy" size={96} />
          <div>
            <h1>Leaderboard</h1>
            <p className="directory-stats lb-how">
              {board === "planters"
                ? "Planters climb by taking part: XP for every challenge backed, more when it's completed, and extra for being first in or the pledge that fills a pot. Pledge size alone doesn't buy rank."
                : "Climbers rank by how many different planters have backed their challenges. Earnings stay private."}
            </p>
          </div>
        </div>
        <nav className="ledger-filter" aria-label="Which leaderboard">
          <Link href="/leaderboard?board=planters" className={`tab${board === "planters" ? " tab-on" : ""}`} aria-current={board === "planters" ? "page" : undefined}>
            Planters
          </Link>
          <Link href="/leaderboard?board=climbers" className={`tab${board === "climbers" ? " tab-on" : ""}`} aria-current={board === "climbers" ? "page" : undefined}>
            Climbers
          </Link>
        </nav>
      </header>

      <YourRank
        board={board}
        planter={board === "planters" ? (mine as PlanterRow | undefined) : undefined}
        climber={board === "climbers" ? (mine as ClimberRow | undefined) : undefined}
        signedIn={Boolean(user)}
        role={user?.role}
      />
      {board === "planters" && <LevelTrack current={(mine as PlanterRow | undefined)?.level.index} />}

      {rows.length === 0 ? (
        <p className="empty">Nobody on this board yet.</p>
      ) : (
        <table className="lb-table">
          <thead>
            {board === "planters" ? (
              <tr>
                <th scope="col">Rank</th>
                <th scope="col">Planter</th>
                <th scope="col" className="num">
                  Completed
                </th>
                <th scope="col" className="num">
                  Planted
                </th>
                <th scope="col" className="num">
                  XP
                </th>
              </tr>
            ) : (
              <tr>
                <th scope="col">Rank</th>
                <th scope="col">Climber</th>
                <th scope="col" className="num">
                  Completed
                </th>
                <th scope="col" className="num">
                  Challenges
                </th>
                <th scope="col" className="num">
                  Planters
                </th>
              </tr>
            )}
          </thead>
          <tbody>
            {board === "planters"
              ? planters.slice(0, 30).map((r) => (
                  <tr key={r.user.id} className={r.user.id === user?.id ? "me" : undefined}>
                    <td className="lb-rank">{r.rank}</td>
                    <td>
                      <span className="lb-who">
                        <strong>{r.user.profile?.publicProfile ? <Link href={`/u/${r.user.id}`}>{r.user.name}</Link> : r.user.name}</strong>
                        <span className="muted small">{r.level.name}</span>
                      </span>
                    </td>
                    <td className="num">{pct(r.hitRate)}</td>
                    <td className="num">{formatUsd(r.plantedMicro)}</td>
                    <td className="num lb-score">{xp(r.xp)}</td>
                  </tr>
                ))
              : climbers.slice(0, 30).map((r) => (
                  <tr key={r.user.id} className={r.user.id === user?.id ? "me" : undefined}>
                    <td className="lb-rank">{r.rank}</td>
                    <td>
                      <span className="lb-who">
                        <strong>
                          <Link href={`/s/${r.user.handle}`}>{r.user.name}</Link>
                        </strong>
                        <span className="muted small">@{r.user.handle}</span>
                      </span>
                    </td>
                    <td className="num">{pct(r.completionRate)}</td>
                    <td className="num">{r.challenges}</td>
                    <td className="num lb-score">{r.planters.toLocaleString("en-US")}</td>
                  </tr>
                ))}
          </tbody>
        </table>
      )}
    </>
  );
}

/** The planter levels in order, with the XP each starts at; yours is marked. */
function LevelTrack({ current }: { current?: number }) {
  return (
    <ol className="lb-levels" aria-label="Planter levels">
      {LEVELS.map((l, i) => (
        <li key={l.name} className={i === current ? "on" : undefined} aria-current={i === current ? "step" : undefined}>
          <span className="lb-level-name">{l.name}</span>
          <span className="lb-level-at mono">{xp(l.at)}</span>
        </li>
      ))}
    </ol>
  );
}

function YourRank({ board, planter, climber, signedIn, role }: { board: "planters" | "climbers"; planter?: PlanterRow; climber?: ClimberRow; signedIn: boolean; role?: string }) {
  if (board === "planters" && planter) {
    const next = planter.level.next;
    const progress = next ? (planter.xp - planter.level.floor) / (next.at - planter.level.floor) : 1;
    return (
      <section className="lb-me" aria-label="Your rank">
        <p className="muted small">
          Your rank: <strong className="ink">#{planter.rank}</strong> · {planter.level.name}
        </p>
        <p className="lb-me-xp mono">{xp(planter.xp)}</p>
        <div className="lb-me-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} aria-label="Progress to the next level">
          <span style={{ width: `${Math.max(3, progress * 100)}%` }} />
        </div>
        <p className="muted small">{next ? `${(next.at - planter.xp).toLocaleString("en-US")} XP to ${next.name}` : "Top level reached"}</p>
      </section>
    );
  }
  if (board === "climbers" && climber) {
    return (
      <section className="lb-me" aria-label="Your rank">
        <p className="muted small">
          Your rank: <strong className="ink">#{climber.rank}</strong>
        </p>
        <p className="lb-me-xp mono">{planterCount(climber.planters)}</p>
        <p className="muted small">
          {climber.completed} of {climber.challenges} challenges completed
        </p>
      </section>
    );
  }
  return (
    <section className="lb-me" aria-label="Your rank">
      <p className="muted small">Your rank: Unranked</p>
      <p className="muted small">
        {!signedIn ? (
          <>
            <Link href={board === "planters" ? "/signup/planter" : "/signup/climber"}>Sign up</Link> and {board === "planters" ? "back a challenge" : "open a challenge"} to get on the board.
          </>
        ) : (board === "planters" && role === "fan") || (board === "climbers" && role === "streamer") ? (
          board === "planters" ? "Back your first challenge to get on the board." : "Open your first challenge to get on the board."
        ) : (
          `This board is for ${board}.`
        )}
      </p>
    </section>
  );
}
