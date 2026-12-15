import { formatUsd } from "@potted/core";
import Link from "next/link";
import { PageHead } from "@/components/DashHead";
import { Figures } from "@/components/Figures";
import { redirect } from "next/navigation";
import { ChallengeCard } from "@/components/ChallengeCard";
import { AutoRefresh } from "@/components/Live";
import { keeperStats } from "@/lib/service";
import { currentUser } from "@/lib/session";
import { openReports } from "@/lib/reports";
import { ReportQueue } from "@/components/ReportQueue";

/** A keeper's queue and record. */
export default async function Reviews() {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (user.role !== "mod") redirect(user.role === "streamer" ? "/analytics" : "/garden");
  const stats = keeperStats(user);
  const reports = openReports();
  return (
    <>
      <AutoRefresh everyMs={5000} />
      <PageHead
        art="lens"
        title={stats.waiting.length === 0 ? "No disputes waiting" : `${stats.waiting.length} waiting for a ruling`}
        lede="Clips that planters disputed come here, and reports of challenges and profiles. Watch the clip, then uphold it or reject it."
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

      <section className="desk-section" id="reports" aria-labelledby="reports-title">
        <h2 id="reports-title">{reports.length ? `Reports (${reports.length})` : "Reports"}</h2>
        {reports.length ? (
          <ReportQueue
            items={reports.map((r) => ({ id: r.id, title: r.title, href: r.href, kind: r.target.kind, reasonLabel: r.reasonLabel, note: r.note, reporterName: r.reporterName, at: r.at }))}
          />
        ) : (
          <p className="muted">No open reports. When someone reports a challenge or a profile, it shows up here and in your notifications.</p>
        )}
      </section>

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
