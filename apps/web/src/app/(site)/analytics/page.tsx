import { formatUsd } from "@potted/core";
import Link from "next/link";
import { PageHead } from "@/components/DashHead";
import { Figures } from "@/components/Figures";
import { RankList } from "@/components/RankList";
import { redirect } from "next/navigation";
import { Wallet } from "@/components/Wallet";
import { climberStats, topPlanters } from "@/lib/service";
import { currentUser } from "@/lib/session";
import { giftTotals } from "@/lib/gifts";

/** A climber's numbers: what they earned, how often they deliver, and who backs them. */
export default async function Analytics() {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (user.role !== "streamer") redirect(user.role === "mod" ? "/reviews" : "/garden");
  const stats = climberStats(user);
  const gifts = giftTotals(user.id);
  const planters = topPlanters(user.id, 8);
  const tallest = Math.max(1, ...stats.history.map((h) => h.potMicro));
  const settled = stats.completed + stats.missed;
  return (
    <>
      <PageHead
        art="coins"
        title={stats.total === 0 ? "No challenges yet" : `${formatUsd(stats.earnedMicro)} earned from ${stats.completed} completed`}
        lede="What you earned, how often you deliver, and who backs you."
        aside={<Wallet user={user} />}
      />

      <Figures
        label="Your numbers"
        items={[
          { label: "Completion rate", value: `${stats.completionPct}%`, note: `${stats.completed} of ${settled}` },
          { label: "Average pot", value: formatUsd(stats.averagePotMicro) },
          { label: "Planters", value: String(stats.planters), note: `${stats.returning} came back` },
          { label: "Refunded", value: formatUsd(stats.refundedMicro), note: "to planters" },
          { label: "For causes", value: formatUsd(stats.raisedMicro) },
          { label: "Gifts", value: formatUsd(gifts.totalMicro), note: `from ${gifts.givers} ${gifts.givers === 1 ? "planter" : "planters"}` },
          { label: "Live now", value: String(stats.live) },
        ]}
      />

      {stats.history.length > 0 && (
        <section className="desk-section" aria-labelledby="history-title">
          <h2 id="history-title">Pots over time</h2>
          <div className="pot-chart" role="img" aria-label="Pot size of each settled challenge, oldest first">
            {stats.history.map((h) => (
              <Link key={h.id} href={`/c/${h.id}`} className="pot-chart-col" title={`${h.title}: ${formatUsd(h.potMicro)}, ${h.paid ? "completed" : "refunded"}`}>
                <span className="amt">{formatUsd(h.potMicro)}</span>
                <span className={h.paid ? "pot-chart-bar paid" : "pot-chart-bar refunded"} style={{ height: `${Math.max(4, (h.potMicro / tallest) * 120)}px` }} />
              </Link>
            ))}
          </div>
          <p className="section-note">Leaf bars were completed and paid. Brick bars were missed and refunded.</p>
        </section>
      )}

      {stats.byGame.length > 0 && (
        <section className="desk-section" aria-labelledby="games-title">
          <h2 id="games-title">By game</h2>
          <table className="desk-table">
            <thead>
              <tr>
                <th>Game</th>
                <th className="num">Challenges</th>
                <th className="num">Completed</th>
                <th className="num">Earned</th>
              </tr>
            </thead>
            <tbody>
              {stats.byGame.map((g) => (
                <tr key={g.gameId}>
                  <td>
                    <Link href={`/g/${g.gameId}`}>{g.name}</Link>
                  </td>
                  <td className="num">{g.challenges}</td>
                  <td className="num">{g.completed}</td>
                  <td className="num amt">{formatUsd(g.earnedMicro)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {planters.length > 0 && (
        <section className="desk-section" aria-labelledby="planters-title">
          <h2 id="planters-title">Your top planters</h2>
          <RankList
            label="Your top planters"
            entries={planters.map((p, i) => ({
              id: p.userId,
              rank: i + 1,
              name: p.name,
              value: formatUsd(p.amountMicro),
              lines: [`${p.challenges} ${p.challenges === 1 ? "challenge" : "challenges"}`],
            }))}
          />
        </section>
      )}
    </>
  );
}
