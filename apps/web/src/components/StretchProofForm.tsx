"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { stretchProofAction } from "@/app/actions";

/** After a completed result, the climber posts a clip of the stretch goal they reached. */
export function StretchProofForm({ challengeId, tiers }: { challengeId: string; /** The stretch goals the pot reached by the start, lowest first. */ tiers: string[] }) {
  const router = useRouter();
  const [tier, setTier] = useState(String(tiers.length));
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <form
      className="row stretch-proof"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const result = await stretchProofAction(challengeId, Number(tier), url);
          if (!result.ok) setError(result.error);
          router.refresh();
        });
      }}
    >
      <label className="field">
        <span>Stretch goal</span>
        <select value={tier} onChange={(e) => setTier(e.target.value)}>
          {tiers.map((text, i) => (
            <option key={text} value={String(i + 1)}>
              {i + 1}: {text}
            </option>
          ))}
        </select>
      </label>
      <input aria-label="Clip link" placeholder="https://clips.twitch.tv/…" value={url} onChange={(e) => setUrl(e.target.value)} />
      <button className="btn btn-primary" disabled={pending || url.trim() === ""}>
        {pending ? "Posting…" : "Post clip"}
      </button>
      {error && (
        <span className="error" role="alert">
          {error}
        </span>
      )}
    </form>
  );
}
