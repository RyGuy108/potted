"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { chooseRoleAction } from "@/app/actions";
import { Spot } from "./Spot";

interface RoleText {
  label: string;
  blurb: string;
}

type Choice = "fan" | "streamer" | "mod";

export function RoleChoice({
  planter,
  climber,
  keeper,
  only,
  suggested,
}: {
  planter: RoleText;
  climber: RoleText;
  /** Offered only when the server has a keeper invite code set. */
  keeper?: RoleText;
  /** Skip the choice: the person already picked on the sign-up page. */
  only?: Choice;
  /** A free stream address to start the field with. */
  suggested?: string;
}) {
  const router = useRouter();
  const [role, setRole] = useState<Choice>(only ?? "fan");
  const [handle, setHandle] = useState(suggested ?? "");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const option = (value: Choice, text: RoleText, detail: string) => (
    <button type="button" role="radio" aria-checked={role === value} className={role === value ? "choice choice-art choice-on" : "choice choice-art"} onClick={() => setRole(value)}>
      <Spot name={value === "fan" ? "seeds" : value === "streamer" ? "mic" : "lens"} size={64} />
      <span className="choice-name">{text.label}</span>
      <span className="choice-what">
        <span>{text.blurb}</span>
        <span className="choice-note">{detail}</span>
      </span>
    </button>
  );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const result = await chooseRoleAction(role, handle, code);
          if (!result.ok) return setError(result.error);
          router.push(role === "streamer" ? "/dashboard" : role === "mod" ? "/reviews" : "/");
          router.refresh();
        });
      }}
    >
      {!only && <div className="choice-list" role="radiogroup" aria-label="Account type">
        {option("fan", planter, "Pledge to challenges, earn levels and badges, get refunded on a miss.")}
        {option("streamer", climber, "Open challenges, share your page and overlay, get paid when you deliver.")}
        {keeper && option("mod", keeper, "Settle disputed clips. Needs an invite code from the Potted team.")}
      </div>}
      {role === "mod" && (
        <label className="field">
          <span>Keeper invite code</span>
          <input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" maxLength={100} required />
        </label>
      )}
      {role === "streamer" && (
        <label className="field">
          <span>Your stream address</span>
          <input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="yourname" maxLength={20} required />
          <span className="muted small">Fans will find you at /s/{handle.trim().toLowerCase() || "yourname"}</span>
        </label>
      )}
      <div className="row" style={{ marginTop: 16 }}>
        <button className="btn btn-primary btn-lg" disabled={pending}>
          {pending ? "Setting up…" : role === "fan" ? "Start planting" : role === "mod" ? "Start keeping" : "Start climbing"}
        </button>
        {error && (
          <span className="error" role="alert">
            {error}
          </span>
        )}
      </div>
    </form>
  );
}
