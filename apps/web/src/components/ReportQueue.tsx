"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { closeReportAction } from "@/app/actions";

export type QueueItem = { id: string; title: string; href: string; kind: "challenge" | "user"; reasonLabel: string; note: string; reporterName: string; at: number };

/** Open reports on the keeper's Reviews page, each closed as handled or dismissed. */
export function ReportQueue({ items }: { items: QueueItem[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const close = (id: string, outcome: "resolved" | "dismissed") =>
    start(async () => {
      await closeReportAction(id, outcome);
      router.refresh();
    });
  return (
    <div className="desk-table-wrap" role="region" aria-labelledby="reports-title" tabIndex={0}>
      <table className="desk-table">
        <thead>
          <tr>
            <th>Reported</th>
            <th>Reason</th>
            <th>From</th>
            <th aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {items.map((r) => (
            <tr key={r.id}>
              <td>
                {r.href ? <Link href={r.href}>{r.title}</Link> : r.title}
                <span className="muted small"> · {r.kind === "challenge" ? "challenge" : "profile"}</span>
              </td>
              <td>
                {r.reasonLabel}
                {r.note && <span className="muted small"> · {r.note}</span>}
              </td>
              <td>{r.reporterName}</td>
              <td className="row wrap">
                <button type="button" className="btn btn-ghost" disabled={pending} onClick={() => close(r.id, "resolved")}>
                  Handled
                </button>
                <button type="button" className="btn btn-ghost" disabled={pending} onClick={() => close(r.id, "dismissed")}>
                  Dismiss
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
