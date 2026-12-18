import { formatUsd } from "@potted/core";
import Link from "next/link";
import { GroupedByGame } from "@/components/GroupedByGame";
import { StatusPill } from "@/components/ChallengeCard";
import { PotTicket } from "@/components/PotTicket";
import { Countdown } from "@/components/Live";
import { SignInPanel } from "@/components/SignInPanel";
import { PageHead } from "@/components/DashHead";
import { Figures } from "@/components/Figures";
import { gameOf } from "@/lib/format";
import { BadgeGrid } from "@/components/BadgeGrid";
import { BeanList } from "@/components/Beans";
import { beansOf } from "@/lib/beans";
import { allPointsOf } from "@/lib/points";
import { Wallet } from "@/components/Wallet";
import { type PlanterStats, badgeMintsOf, bountiesBackedBy, expireBounties, fundersOf, gardenOf, planterActivity, planterStats } from "@/lib/service";
import { badgeExplorerUrl } from "@/lib/badge-mint";
import { ledger } from "@/lib/ledger";
import { currentUser } from "@/lib/session";

/** Every pot a planter has backed, across all climbers, with their level and badges. */
export default async function Garden() {
  const user = await currentUser();
  if (!user) {
    return (
      <>
        <PageHead title="Sign in to see what you have grown" art="can" />
        <SignInPanel />
      </>
    );
  }
  const garden = gardenOf(user);
  const stats = planterStats(user);
  const earned = stats.badges.filter((b) => b.earned).length;
  // The nearest thing to aim for, so the page always suggests a next step.
  const nextBadge = stats.badges.find((b) => !b.earned);
  const activity = planterActivity(user);
  await expireBounties();
  const bounties = bountiesBackedBy(user);
  const myPoints = allPointsOf(user);
  const growing = garden.plots.filter((p) => p.challenge.status === "open" || p.challenge.status === "locked");
  const settled = garden.plots.filter((p) => p.challenge.status !== "open" && p.challenge.status !== "locked");
  const beans = beansOf(user.id);
  return (
    <>
      <PageHead
        title={garden.plots.length === 0 ? "Nothing planted yet" : `${garden.plots.length} planted, ${garden.grown} grown`}
        lede="Every pot you have backed, across every climber."
        aside={<Wallet user={user} />}
        art={garden.plots.length === 0 ? "can" : "sprout"}
      />

      <Level stats={stats} next={nextBadge} />

      <Figures
        label="What you have grown"
        items={[
          { label: "Backed", value: String(stats.backed), note: "challenges" },
          { label: "Completed", value: String(stats.grown), note: "by the climber" },
          { label: "First in", value: String(stats.firstIn) },
          { label: "To the clouds", value: String(stats.cloudPushes) },
          { label: "Climbers", value: String(stats.streamersBacked) },
          { label: "Pledged", value: formatUsd(garden.pledgedMicro), note: `${formatUsd(garden.returnedMicro)} returned` },
        ]}
      />

      <section className="desk-section" aria-labelledby="growing-title">
        <h2 id="growing-title">Growing now</h2>
        {growing.length === 0 ? (
          <p className="empty">
            Nothing growing. Back a challenge on any <Link href="/browse">live stream</Link> and it shows up here.
          </p>
        ) : (
          <div className="pot-grid">
            {growing.map(({ challenge, streamerName, amountMicro }) => (
              <PotTicket
                key={challenge.id}
                challenge={challenge}
                climber={streamerName}
                planters={fundersOf(challenge.id).length}
                foot={
                  <>
                    You put in {formatUsd(amountMicro)} · {challenge.status === "open" ? "pledges close in " : "ends in "}
                    <Countdown until={challenge.deadline} />
                  </>
                }
              />
            ))}
          </div>
        )}
      </section>

      {settled.length > 0 && (
        <section className="desk-section" aria-labelledby="settled-title">
          <h2 id="settled-title">Settled</h2>
          <GroupedByGame
            all={<Settled plots={settled} showGame />}
            groups={byGame(settled).map(([label, plots]) => ({ label, count: plots.length, node: <Settled plots={plots} /> }))}
          />
        </section>
      )}

      <section className="desk-section" aria-labelledby="beans-title">
        <div className="section-head">
          <h2 id="beans-title">Beans</h2>
          <span className="count">{beans.length}</span>
        </div>
        <p className="section-note">A bean for every challenge you backed that was completed: the challenge, the climber, the day and what you put in.</p>
        {beans.length === 0 ? (
          <p className="empty">No beans yet. When a climber completes a challenge you backed, its bean shows up here.</p>
        ) : (
          <BeanList beans={beans} />
        )}
      </section>

      <section className="desk-section" aria-labelledby="badges-title">
        <div className="section-head">
          <h2 id="badges-title">Badges</h2>
          <span className="count">
            {earned} of {stats.badges.length}
          </span>
        </div>
        <BadgeGrid
          badges={stats.badges}
          canMint={ledger().kind === "solana"}
          onChain={Object.fromEntries(Object.entries(badgeMintsOf(user)).map(([id, m]) => [id, badgeExplorerUrl(m.mint)]))}
        />
      </section>

      {myPoints.length > 0 && (
        <section className="desk-section" aria-labelledby="points-title">
          <h2 id="points-title">Channel points</h2>
          <ul className="queue">
            {myPoints.map((p) => (
              <li key={p.streamer.id} className="queue-row">
                <div className="queue-what">
                  <p className="queue-title">
                    <Link href={`/s/${p.streamer.handle}#points`}>{p.streamer.name}</Link>
                  </p>
                  <p className="queue-meta">{p.earned.toLocaleString()} earned in all</p>
                </div>
                <span>
                  <span className="amt">{p.balance.toLocaleString()}</span> <span className="muted small">to spend</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {bounties.length > 0 && (
        <section className="desk-section" aria-labelledby="requests-title">
          <h2 id="requests-title">Your requests</h2>
          <ul className="queue">
            {bounties.map(({ bounty, mineMicro, totalMicro, streamerName }) => (
              <li key={bounty.id} className="queue-row">
                <div className="queue-what">
                  <p className="queue-title">{bounty.text}</p>
                  <p className="queue-meta">
                    For {streamerName} · yours {formatUsd(mineMicro)} of {formatUsd(totalMicro)} ·{" "}
                    {bounty.status === "open" ? (
                      `waiting for ${streamerName}`
                    ) : bounty.status === "accepted" ? (
                      <Link href={`/c/${bounty.challengeId}`}>taken on: paid when they start</Link>
                    ) : (
                      `${bounty.status === "declined" ? "passed" : "expired"}, returned to you`
                    )}
                  </p>
                </div>
                <span className="amt">{formatUsd(totalMicro)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {activity.length > 0 && (
        <section className="desk-section" aria-labelledby="activity-title">
          <h2 id="activity-title">Recent activity</h2>
          <ul className="queue">
            {activity.map((row, i) => (
              <li key={i} className="queue-row">
                <div className="queue-what">
                  <p className="queue-title">{row.text}</p>
                  <p className="queue-meta">
                    <Link href={`/c/${row.challenge.id}`}>{row.challenge.title}</Link>
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** The planter's level, how far to the next, and the nearest badge to aim for. */
function Level({ stats, next }: { stats: PlanterStats; next?: PlanterStats["badges"][number] }) {
  const { level, xp } = stats;
  const span = level.next ? level.next.at - level.floor : 1;
  const ratio = level.next ? Math.min(1, (xp - level.floor) / span) : 1;
  return (
    <section className="level" aria-labelledby="level-title">
      <div className="level-main">
        <p className="label">Level {level.index + 1}</p>
        <h2 id="level-title">{level.name}</h2>
        <div className="bar" role="img" aria-label={`${Math.round(ratio * 100)}% of the way to the next level`}>
          <span style={{ width: `${ratio * 100}%` }} />
        </div>
        <p className="level-points">
          <span className="amt">{xp.toLocaleString()}</span> growth points
          {level.next ? ` · ${(level.next.at - xp).toLocaleString()} to ${level.next.name}` : " · top level"}
          {stats.streakDays > 0 && ` · ${stats.streakDays}-day planting streak`}
        </p>
      </div>
      <div className="level-next">
        <p className="label">Next badge</p>
        <p className="level-next-name">{next ? next.name : "Every badge earned"}</p>
        <p className="section-note">{next ? `${next.how}.` : "Keep the streak going."}</p>
        <p className="section-note">
          Growth points: 10 for each challenge you back, 15 more when it is completed, 5 for being first in, 10 for the pledge that reaches the goal. Points do not
          depend on how much you pledge.
        </p>
      </div>
    </section>
  );
}

type Plot = ReturnType<typeof gardenOf>["plots"][number];

/** Plots grouped by game, biggest group first. */
function byGame(plots: Plot[]): [string, Plot[]][] {
  const groups = new Map<string, Plot[]>();
  for (const p of plots) {
    const name = gameOf(p.challenge).name;
    groups.set(name, [...(groups.get(name) ?? []), p]);
  }
  return [...groups.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
}

/** Settled pots as ledger lines: what it was, its stamp, and what you put in. */
function Settled({ plots, showGame = false }: { plots: Plot[]; showGame?: boolean }) {
  return (
    <div className="ledger">
      {plots.map(({ challenge, streamerName, amountMicro, refunded }) => (
        <Link key={challenge.id} href={`/c/${challenge.id}`} className="ledger-row">
          <span className="ledger-what">
            <span className="ledger-title" title={challenge.title}>{challenge.title}</span>
            <span className="ledger-meta">{[streamerName, showGame ? gameOf(challenge).name : null, refunded ? "yours came back" : "your pledge"].filter(Boolean).join(" · ")}</span>
          </span>
          <StatusPill challenge={challenge} />
          <span className="amt ledger-amt">{formatUsd(amountMicro)}</span>
        </Link>
      ))}
    </div>
  );
}
