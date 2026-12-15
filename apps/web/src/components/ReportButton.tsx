"use client";

import { useState, useTransition } from "react";
import { reportAction } from "@/app/actions";

const REASONS: [string, string][] = [
  ["dangerous", "Dangerous or illegal"],
  ["hateful", "Hateful or harassing"],
  ["sexual", "Sexual content"],
  ["scam", "Scam or misleading"],
  ["rules", "Breaks the streaming platform's rules"],
  ["other", "Something else"],
];

/** A quiet "Report" link that opens a short form. Keepers see what it sends. */
export function ReportButton({ kind, id, what }: { kind: "challenge" | "user"; id: string; what: string }) {
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  if (message?.ok) return <p className="report-done small muted" role="status">{message.text}</p>;
  return (
    <details className="report">
      <summary className="small muted">Report {what}</summary>
      <form
        className="report-form"
        onSubmit={(e) => {
          e.preventDefault();
          setMessage(null);
          start(async () => {
            const result = await reportAction(kind, id, reason, note);
            setMessage(result.ok ? { ok: true, text: "Thanks. A keeper will take a look." } : { ok: false, text: result.error });
          });
        }}
      >
        <fieldset>
          <legend className="small">What&rsquo;s wrong?</legend>
          {REASONS.map(([value, label]) => (
            <label key={value} className="small">
              <input type="radio" name="reason" value={value} checked={reason === value} onChange={() => setReason(value)} /> {label}
            </label>
          ))}
        </fieldset>
        <label className="small">
          Anything a keeper should know <span className="muted">(optional)</span>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} />
        </label>
        <button className="btn btn-ghost" disabled={pending || !reason}>
          {pending ? "Sending…" : "Send report"}
        </button>
        {message && !message.ok && (
          <p className="report-error small" role="alert">
            {message.text}
          </p>
        )}
      </form>
    </details>
  );
}
