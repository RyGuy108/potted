"use client";

import { UPFRONT_OPTIONS, conditionFromFields } from "@/lib/terms";
import { formatUsd, GAMES, MAX_STRETCH_TIERS } from "@potted/core";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { acceptBountyAction, inviteAction, createChallengeAction } from "@/app/actions";

type Fields = Record<string, string>;

const DEFAULTS: Fields = {
  username: "",
  speed: "bullet",
  minOpponentRating: "",
  playerTag: "",
  wins: "2",
  battles: "3",
  accountName: "",
  goal: "wins",
  count: "1",
  game: "",
  statement: "",
  proof: "",
  steamId: "",
  appId: "",
  gameName: "",
  achievement: "",
  achievementTitle: "",
  disputeWindowSecs: "120",
  goalUsd: "20",
  pledgeCapUsd: "10",
  upfrontPct: "0",
  minutes: "30",
};

const conditionFor = (gameId: string, f: Fields): unknown => conditionFromFields(gameId, f);

export interface SuggestionSeed {
  /** "bounty" when the idea came with money; accepting it then moves that money into the pot. */
  kind?: "idea" | "bounty";
  /** Already on the bounty, for the hint. */
  heldMicro?: number;
  id: string;
  fanName: string;
  gameId: string;
  text: string;
  customGame?: string;
}

/** Suggested terms from the coordinator. They only pre-fill the form. */
export interface DraftSeed {
  fields: Record<string, string>;
  note: string;
  source: "grok" | "rules";
  fallback?: string;
  /** The game the draft is for, when it did not come from a fan's idea. */
  gameId?: string;
}

export function CreateChallengeForm({
  warnings,
  suggestion,
  draft,
  partners = [],
  parkedGames = [],
}: {
  /** Games paused for new challenges on this server. */
  parkedGames?: string[];
  /** Other streamers who can be invited to share the challenge. */
  partners?: { handle: string; name: string }[];
  warnings: Record<string, string | null>;
  /** A fan idea the streamer chose to turn into a challenge. */
  suggestion?: SuggestionSeed;
  draft?: DraftSeed;
}) {
  const router = useRouter();
  const [gameId, setGameId] = useState(suggestion?.gameId ?? draft?.gameId ?? "chess");
  const [fields, setFields] = useState<Fields>({ ...DEFAULTS, statement: suggestion?.text ?? "", game: suggestion?.customGame ?? "", ...draft?.fields });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [partner, setPartner] = useState("");
  const [partnerPct, setPartnerPct] = useState("50");
  const [sent, setSent] = useState<string | null>(null);
  const [open, setOpen] = useState(draft?.fields?.open === "true");
  const [stretch, setStretch] = useState<{ goalUsd: string; text: string }[]>([]);
  const setStretchRow = (i: number, row: Partial<{ goalUsd: string; text: string }>) => setStretch(stretch.map((r, j) => (j === i ? { ...r, ...row } : r)));
  const game = GAMES.find((g) => g.id === gameId)!;
  const shown = GAMES.filter((g) => !parkedGames.includes(g.id) || g.id === gameId);
  const warning = warnings[game.verifier];

  const input = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="field">
      <span>{label}</span>
      <input value={fields[name]} onChange={(e) => setFields({ ...fields, [name]: e.target.value })} {...props} />
    </label>
  );
  const select = (name: string, label: string, options: [string, string][]) => (
    <label className="field">
      <span>{label}</span>
      <select value={fields[name]} onChange={(e) => setFields({ ...fields, [name]: e.target.value })}>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <form
      className="card create"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        setSent(null);
        start(async () => {
          const terms = {
            gameId,
            condition: conditionFor(gameId, fields),
            goalUsd: Number(fields.goalUsd),
            pledgeCapUsd: Number(fields.pledgeCapUsd),
            upfrontPct: Number(fields.upfrontPct),
            minutes: Number(fields.minutes),
            open,
            ...(open ? {} : { tiers: stretch.filter((r) => r.goalUsd.trim() || r.text.trim()).map((r) => ({ goalUsd: Number(r.goalUsd), text: r.text })) }),
          };
          const result =
            suggestion?.kind === "bounty"
              ? await acceptBountyAction(suggestion.id, terms)
              : partner
                ? await inviteAction(partner, Number(partnerPct), terms)
                : await createChallengeAction({ ...terms, ...(draft?.source === "grok" ? { draftedBy: "grok" as const } : {}) }, suggestion?.id);
          if (!result.ok) return setError(result.error);
          if (partner) {
            setSent(`Invite sent to ${partners.find((p) => p.handle === partner)?.name}. The challenge opens when they accept.`);
            setPartner("");
          }
          setFields({ ...fields, statement: "" });
          setStretch([]);
          // Drops ?use=… so the form goes back to a blank challenge.
          router.replace("/dashboard");
          router.refresh();
        });
      }}
    >
      <h3>New challenge</h3>
      {suggestion && (
        <p className="hint">
          {suggestion.kind === "bounty" ? "Bounty" : "From"} {suggestion.kind === "bounty" ? "posted by" : ""} {suggestion.fanName}: &ldquo;{suggestion.text}&rdquo;.{" "}
          {suggestion.kind === "bounty"
            ? `${formatUsd(suggestion.heldMicro ?? 0)} from fans is waiting. It's yours when you start the attempt, whatever the result; pledges added after you open it pay only if you complete it. Set the exact terms below.`
            : "Set the exact terms below; fans fund what you write, not the idea."}
          {draft && (
            <span className="draft-note">
              <span className="tag tag-quiet">{draft.source === "grok" ? "Drafted by Grok" : "Drafted by rules"}</span> {draft.note}
              {draft.fallback && <span className="muted small"> ({draft.fallback})</span>}
            </span>
          )}
        </p>
      )}
      {!suggestion && draft && (
        <p className="hint">
          <span className="draft-note">
            <span className="tag tag-quiet">{draft.source === "grok" ? "Pitched by Grok" : "Pitched by the scout"}</span> {draft.note} Check the terms below before you open it.
          </span>
        </p>
      )}
      <div className="create-group">
        <div className="game-tabs" role="tablist" aria-label="Game">
          {shown.filter((g) => g.featured || g.id === gameId).map((g) => (
            <button
              key={g.id}
              type="button"
              role="tab"
              aria-selected={g.id === gameId}
              className={g.id === gameId ? "tab tab-on" : "tab"}
              onClick={() => setGameId(g.id)}
            >
              {g.name}
            </button>
          ))}
        </div>
        {shown.some((g) => !g.featured) && (
          <label className="field more-types">
            <span>More stream types</span>
            <select value={game.featured ? "" : gameId} onChange={(e) => e.target.value && setGameId(e.target.value)}>
              <option value="">Choose…</option>
              {shown.filter((g) => !g.featured).map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <p className="muted small">{game.how}</p>
        {warning && <p className="warn small">{warning}</p>}
      </div>

      <div className="grid">
        {game.verifier === "steam" && (
          <>
            {input("gameName", "Game", { placeholder: "Hollow Knight", required: true })}
            {input("appId", "Steam app id (the number in the store URL)", { inputMode: "numeric", placeholder: "367520", required: true })}
            {input("steamId", "Your SteamID64 (17 digits)", { inputMode: "numeric", placeholder: "7656119…", required: true })}
            {input("achievementTitle", "Achievement title", { placeholder: "Steel Soul", required: true })}
            {input("achievement", "Achievement API name", { placeholder: "STEEL_SOUL", required: true })}
          </>
        )}
        {game.verifier === "lichess" && (
          <>
            {input("username", "Lichess username", { placeholder: "your_lichess_name", required: true })}
            {select("speed", "Time control", [
              ["bullet", "Bullet"],
              ["blitz", "Blitz"],
              ["rapid", "Rapid"],
              ["", "Any"],
            ])}
            {input("minOpponentRating", "Opponent rating floor (optional)", { inputMode: "numeric", placeholder: "e.g. 1500" })}
          </>
        )}
        {game.verifier === "brawlstars" && (
          <>
            {input("playerTag", "Player tag", { placeholder: "#2PP0LYQ", required: true })}
            {input("wins", "Wins needed", { inputMode: "numeric", required: true })}
            {input("battles", "Out of next battles", { inputMode: "numeric", required: true })}
          </>
        )}
        {game.verifier === "fortnite" && (
          <>
            {input("accountName", "Epic account name", { required: true })}
            {select("goal", "Goal", [
              ["wins", "Victory Royales"],
              ["kills", "Eliminations"],
            ])}
            {input("count", "How many", { inputMode: "numeric", required: true })}
          </>
        )}
        {game.verifier === "twitch" && (
          <>
            {input("channel", "Your Twitch channel", { placeholder: "ryan_plays", required: true })}
            {select("goal", "Goal", [
              ["live_minutes", "Stay live (minutes)"],
              ["peak_viewers", "Viewers at once"],
            ])}
            {input("count", "How many", { inputMode: "numeric", required: true })}
          </>
        )}
        {game.verifier === "optimistic" && (
          <>
            {gameId === "other" && input("game", "Game or activity", { placeholder: "Cooking stream", required: true })}
            {input("statement", "Challenge", { placeholder: game.example ?? "Something a viewer can confirm from a clip", required: true })}
            {input("disputeWindowSecs", "Dispute window (seconds)", { inputMode: "numeric", required: true })}
            {input("proof", "What the clip must show (optional)", { placeholder: "The end screen with the timer visible", maxLength: 160 })}
          </>
        )}
      </div>

      <div className="create-group">
        <label className="check open-pot-toggle">
          <input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} />
          <span>
            <strong>Open pot</strong>: no goal or per-fan limit. It still pays out only if you complete the challenge.
          </span>
        </label>

        <div className="grid">
          {!open && input("goalUsd", "Reaches the clouds at ($)", { inputMode: "decimal", required: true })}
          {!open && input("pledgeCapUsd", "Per-fan limit ($)", { inputMode: "decimal", required: true })}
          {input("minutes", "Deadline (minutes from now)", { inputMode: "numeric", required: true })}
        </div>

        {!open && (
          <fieldset className="stretch-fields">
            <legend>Stretch goals (optional)</legend>
            <p className="muted small">
              A bigger pot for a harder version, like $50 for one win and $100 for two. The pot at the start sets which one you go for. Payout and
              refunds still follow the base challenge.
            </p>
            {stretch.map((row, i) => (
              <div className="grid stretch-field" key={i}>
                <label className="field">
                  <span>Pot reaches ($)</span>
                  <input inputMode="decimal" value={row.goalUsd} onChange={(e) => setStretchRow(i, { goalUsd: e.target.value })} required />
                </label>
                <label className="field">
                  <span>Then I also</span>
                  <input value={row.text} placeholder="Win a second game" maxLength={80} onChange={(e) => setStretchRow(i, { text: e.target.value })} required />
                </label>
                <button type="button" className="btn btn-ghost" onClick={() => setStretch(stretch.filter((_, j) => j !== i))}>
                  Remove
                </button>
              </div>
            ))}
            {stretch.length < MAX_STRETCH_TIERS && (
              <button type="button" className="btn btn-ghost" onClick={() => setStretch([...stretch, { goalUsd: "", text: "" }])}>
                Add a stretch goal
              </button>
            )}
          </fieldset>
        )}
      </div>

      <div className="grid payout-fields">
        <label className="field upfront-field">
          <span>Paid to you when you start</span>
          <select value={fields.upfrontPct} onChange={(e) => setFields({ ...fields, upfrontPct: e.target.value })}>
            {UPFRONT_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <span className="muted small">
            {fields.upfrontPct === "0"
              ? "Pays out only if you complete it. A miss refunds every fan."
              : `${fields.upfrontPct}% comes to you at Start attempt. The rest pays only if you complete it.`}
          </span>
        </label>

        {partners.length > 0 && suggestion?.kind !== "bounty" && (
          <>
            <label className="field">
              <span>Collab with (optional)</span>
              <select value={partner} onChange={(e) => setPartner(e.target.value)}>
                <option value="">Just me</option>
                {partners.map((p) => (
                  <option key={p.handle} value={p.handle}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            {partner && (
              <label className="field">
                <span>Their share of the pot (%)</span>
                <input inputMode="numeric" value={partnerPct} onChange={(e) => setPartnerPct(e.target.value)} required />
              </label>
            )}
          </>
        )}
      </div>

      <div className="row create-actions">
        <button className="btn btn-primary" disabled={pending}>
          {pending ? (partner ? "Sending…" : "Creating…") : partner ? "Send invite" : suggestion?.kind === "bounty" ? "Take the request on" : "Open for pledges"}
        </button>
        {sent && (
          <span className="success" role="status">
            {sent}
          </span>
        )}
        {error && (
          <span className="error" role="alert">
            {error}
          </span>
        )}
      </div>
    </form>
  );
}
