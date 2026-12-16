"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { becomeClimberAction } from "@/app/actions";

/** Settings, planters only: start streaming on the same account. */
export function BecomeClimber({ suggested }: { suggested: string }) {
  const router = useRouter();
  const [handle, setHandle] = useState(suggested);
  const [sure, setSure] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <section id="climb" className="settings-section">
      <div className="settings-section-heading">
        <div>
          <h2>Start streaming</h2>
        </div>
      </div>
      <p className="muted">
        Turn this account into a climber to open challenges on your own stream. Your garden, past pledges and badges stay on record, and pledges
        still waiting on a result refund to you as usual. After the switch you can&rsquo;t back other climbers&rsquo; pots from this account, and
        you can&rsquo;t switch back here.
      </p>
      <form
        className="settings-delete settings-climb"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          start(async () => {
            const answer = await becomeClimberAction(handle);
            if (!answer.ok) return setError(answer.error);
            router.push("/dashboard");
            router.refresh();
          });
        }}
      >
        <label className="field">
          <span>Your stream address</span>
          <input value={handle} onChange={(e) => setHandle(e.target.value)} autoComplete="off" spellCheck={false} maxLength={20} placeholder="yourname" />
          <span className="muted small">Fans will find you at /s/{handle.trim().toLowerCase().replace(/^@/, "") || "yourname"}</span>
        </label>
        <label className="check">
          <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
          I want to switch this account to a climber
        </label>
        <button className="btn btn-primary" disabled={pending || !sure || handle.trim().length < 3}>
          {pending ? "Switching…" : "Become a climber"}
        </button>
        {error && (
          <p className="settings-warning" role="alert">
            {error}
          </p>
        )}
      </form>
    </section>
  );
}
