import { formatUsd } from "@potted/core";
import Link from "next/link";
import { PageHead } from "@/components/DashHead";
import { Figures } from "@/components/Figures";
import { redirect } from "next/navigation";
import { ChallengeCard } from "@/components/ChallengeCard";
import { AutoRefresh } from "@/components/Live";
import { keeperStats } from "@/lib/service";
import { currentUser } from "@/lib/session";

/** A keeper's queue and record. */
export default async function Reviews() {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (user.role !== "mod") redirect(user.role === "streamer" ? "/analytics" : "/garden");
  const stats = keeperStats(user);
  return (
    <>
      <AutoRefresh everyMs={5000} />
      <PageHead
        art="lens"
        title={stats.waiting.length === 0 ? "No disputes waiting" : `${stats.waiting.length} waiting for a ruling`}
        lede="Clips that planters disputed come here. Watch the clip, then uphold it or reject it."
      />

      <Figures
        label="Your record"
        items={[
          { label: "Rulings", value: String(stats.ruled.length) },
          { label: "Upheld", value: String(stats.upheld), note: `${formatUsd(stats.paidOutMicro)} paid out` },
          { label: "Rejected", value: String(stats.rejected), note: `${formatUsd(stats.refundedMicro)} refunded` },
        ]}
      />

      {stats.waiting.length > 0 && (
        <section className="desk-section" aria-labelledby="waiting-title">
          <h2 id="waiting-title">Waiting</h2>
          <div className="pot-grid">
            {stats.waiting.map((c) => (
              <ChallengeCard key={c.id} challenge={c} showStreamer />
            ))}
          </div>
        </section>
      )}

      {stats.ruled.length > 0 && (
        <section className="desk-section" aria-labelledby="rulings-title">
          <h2 id="rulings-title">Your rulings</h2>
          <div className="desk-table-wrap" role="region" aria-labelledby="rulings-title" tabIndex={0}>
            <table className="desk-table">
              <thead>
                <tr>
                  <th>Challenge</th>
                  <th className="num">Disputes</th>
                  <th>Ruling</th>
                  <th className="num">Pot</th>
                </tr>
              </thead>
              <tbody>
                {stats.ruled.map((c) => {
                  const upheld = c.claim?.ruling === "upheld";
                  return (
                    <tr key={c.id}>
                      <td>
                        <Link href={`/c/${c.id}`}>{c.title}</Link>
                      </td>
                      <td className="num">{c.claim?.disputedBy.length}</td>
                      <td>
                        <span className={`pill ${upheld ? "pill-paid" : "pill-failed"}`}>{upheld ? "Upheld" : "Rejected"}</span>
                      </td>
                      <td className="num amt">{formatUsd(c.totalMicro)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
