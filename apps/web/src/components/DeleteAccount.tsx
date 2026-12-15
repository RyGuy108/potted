"use client";
import { useState, useTransition } from "react";
import { deleteMyAccount } from "@/app/(site)/settings/actions";

/**
 * The last section of Settings. Deleting needs the word DELETE typed out,
 * and the server refuses while the account still has money in play.
 */
export function DeleteAccount({ streamer }: { streamer: boolean }) {
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
    <section id="data" className="settings-section">
      <div className="settings-section-heading">
        <div>
          <h2>Your data</h2>
        </div>
      </div>
      <p className="muted">
        A copy of everything Potted keeps about you: your account, {streamer ? "challenges, gifts, " : ""}pledges, follows, notifications and reports, as one JSON file.
      </p>
      <a href="/api/me/export" className="btn btn-ghost" download>
        Download my data
      </a>
    </section>
    <section id="delete" className="settings-section">
      <div className="settings-section-heading">
        <div>
          <h2>Delete account</h2>
        </div>
      </div>
      <p className="muted">
        This removes your name, email, sign-in methods, profile{streamer ? ", stream links and chat connections" : " and follows"}, and signs you
        out. Settled challenges and pledges stay in other people&rsquo;s history as &ldquo;Deleted account&rdquo;. Any test-money balance is lost. This
        can&rsquo;t be undone.
      </p>
      <form
        className="settings-delete"
        onSubmit={(e) => {
          e.preventDefault();
          setMessage(null);
          start(async () => {
            const answer = await deleteMyAccount(confirm);
            if (answer && !answer.ok) setMessage(answer.message);
          });
        }}
      >
        <label>
          Type DELETE to confirm
          <input value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" spellCheck={false} />
        </label>
        <button className="btn btn-danger" disabled={pending || confirm.trim().toUpperCase() !== "DELETE"}>
          {pending ? "Deleting…" : "Delete my account"}
        </button>
        {message && (
          <p className="settings-warning" role="alert">
            {message}
          </p>
        )}
      </form>
    </section>
    </>
  );
}
