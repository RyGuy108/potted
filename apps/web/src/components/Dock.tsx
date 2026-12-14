"use client";

import { formatUsd, growthOf } from "@potted/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { Countdown } from "./Live";
import { StalkGauge } from "./PotTicket";
import "./Dock.css";

interface Pot {
  id: string;
  title: string;
  game: string;
  status: string;
  totalMicro: number;
  goalMicro: number;
  deadline: number;
  planters: number;
  needsClip: boolean;
  clipPosted: boolean;
  note: string | null;
}

interface Channel {
  watch: { platformName: string; url: string } | null;
  announcer: boolean;
  redemptions: { id: string; title: string; input?: string; fanName: string; cost: number }[];
  ideas: { id: string }[];
}

/** Opens in the person's browser, not inside the OBS dock. */
const out = { target: "_blank", rel: "noreferrer" } as const;

/**
 * The OBS control dock: the climber's running pots and what is waiting on
 * them, with the few actions they take mid-stream. OBS docks don't show
 * browser confirm dialogs, so risky actions ask again inline.
 */
export function Dock({ handle, name, dockKey }: { handle: string; name: string; dockKey: string }) {
  const [pots, setPots] = useState<Pot[] | null>(null);
  const [channel, setChannel] = useState<Channel | null>(null);
  const [gone, setGone] = useState(false);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clips, setClips] = useState<Record<string, string>>({});
  const stopped = useRef(false);

  const call = useCallback(
    async (method: "GET" | "POST", path: string, body?: Record<string, unknown>) => {
      const res = await fetch(`/api/dock/${encodeURIComponent(handle)}/${path}`, {
        method,
        cache: "no-store",
        headers: { "x-dock-key": dockKey, ...(body ? { "Content-Type": "application/json" } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (res.status === 401) {
        stopped.current = true;
        setGone(true);
      }
      if (!res.ok) throw new Error(typeof json.error === "string" ? json.error : "Something went wrong");
      return json;
    },
    [handle, dockKey],
  );

  const refresh = useCallback(async () => {
    if (stopped.current) return;
    try {
      const [mine, ch] = await Promise.all([call("GET", "mine"), call("GET", "channel")]);
      setPots((mine.live as Pot[]) ?? []);
      setChannel(ch as unknown as Channel);
      setOffline(false);
    } catch {
      // Keep the last view; a restart or a dropped connection clears on the next poll.
      setOffline(true);
    }
  }, [call]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 4000);
    return () => clearInterval(timer);
  }, [refresh]);

  async function act(id: string, method: "POST", path: string, body?: Record<string, unknown>) {
    setAsking(null);
    setError(null);
    setBusy(id);
    try {
      await call(method, path, body);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  }

  /** A button that asks once more, inline, before it acts. */
  function confirmed({ id, label, question, yes, variant, run }: { id: string; label: string; question: string; yes: string; variant: "primary" | "ghost" | "danger"; run: () => void }) {
    if (asking !== id)
      return (
        <button type="button" className={`btn btn-${variant}`} disabled={busy !== null} onClick={() => setAsking(id)}>
          {busy === id ? "Working…" : label}
        </button>
      );
    return (
      <div className="dock-ask" role="group" aria-label={question}>
        <span>{question}</span>
        <button type="button" className={`btn btn-${variant === "ghost" ? "primary" : variant}`} onClick={run}>
          {yes}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => setAsking(null)}>
          Back
        </button>
      </div>
    );
  }

  if (gone)
    return (
      <main className="dock dock-gone">
        <p className="dock-brand">Potted</p>
        <p>This dock link is old or wrong.</p>
        <p className="dock-note">Copy the current link from Your channel on Potted, then paste it into the dock&apos;s URL in OBS.</p>
      </main>
    );

  const firstOpen = pots?.find((p) => p.status === "open")?.id;
  const waiting = channel?.redemptions ?? [];
  const ideas = channel?.ideas.length ?? 0;

  return (
    <main className="dock">
      <header className="dock-head">
        <p className="dock-brand">
          Potted <span className="dock-name">{name}</span>
        </p>
        {channel?.watch ? (
          <span className="dock-live">
            <span className="dock-live-dot" aria-hidden /> Live on {channel.watch.platformName}
          </span>
        ) : (
          <span className="dock-note">Not live on Potted</span>
        )}
      </header>

      {offline && <p className="dock-note dock-offline">Reconnecting…</p>}
      {error && (
        <p className="dock-error" role="alert">
          {error}
        </p>
      )}

      <section className="dock-section" aria-labelledby="dock-pots">
        <h2 id="dock-pots">Pots</h2>
        {pots === null && <p className="dock-note">Loading…</p>}
        {pots?.length === 0 && (
          <p className="dock-note">
            No pot is running.{" "}
            <a href="/dashboard#new" {...out}>
              Open one on Potted
            </a>
          </p>
        )}
        {pots?.map((p) => (
          <article key={p.id} className="dock-pot">
            <div className="dock-pot-top">
              <StalkGauge ratio={growthOf(p.totalMicro, p.goalMicro).ratio} />
              <div className="dock-pot-main">
                <p className="dock-pot-title">{p.title}</p>
                <p className="dock-pot-amount">
                  <strong className="amt">{formatUsd(p.totalMicro)}</strong>
                  {p.goalMicro > 0 ? ` of ${formatUsd(p.goalMicro)}` : ""} · {p.planters} {p.planters === 1 ? "planter" : "planters"}
                </p>
                <p className={`dock-pot-state dock-${p.status}`}>
                  {p.status === "open" ? "Pledging open" : "Attempt in progress"} · ends in <Countdown until={p.deadline} />
                </p>
              </div>
            </div>
            {p.status === "locked" && p.note && <p className="dock-note">{p.note}</p>}
            {p.clipPosted && <p className="dock-note">Clip posted. It settles when the dispute window ends.</p>}
            <div className="dock-actions">
              {p.status === "open" && (
                <>
                  {confirmed({ id: `${p.id}:lock`, label: "Start the attempt", question: "Close pledging and start?", yes: "Start", variant: p.id === firstOpen ? "primary" : "ghost", run: () => void act(`${p.id}:lock`, "POST", `challenges/${p.id}/lock`) })}
                  {confirmed({ id: `${p.id}:cancel`, label: "Cancel", question: "Cancel and refund every fan?", yes: "Cancel pot", variant: "danger", run: () => void act(`${p.id}:cancel`, "POST", `challenges/${p.id}/cancel`) })}
                </>
              )}
              {p.status === "locked" && p.needsClip && (
                <form
                  className="dock-clip"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void act(`${p.id}:claim`, "POST", `challenges/${p.id}/claim`, { clipUrl: clips[p.id] ?? "" });
                  }}
                >
                  <label htmlFor={`clip-${p.id}`}>Clip link</label>
                  <input id={`clip-${p.id}`} type="url" required placeholder="https://clips.twitch.tv/…" value={clips[p.id] ?? ""} onChange={(e) => setClips({ ...clips, [p.id]: e.target.value })} />
                  <button type="submit" className="btn btn-primary" disabled={busy !== null}>
                    {busy === `${p.id}:claim` ? "Working…" : "Post clip"}
                  </button>
                </form>
              )}
              {p.status === "locked" && (
                <>
                  <button type="button" className="btn btn-ghost" disabled={busy !== null} onClick={() => void act(`${p.id}:check`, "POST", `challenges/${p.id}/check`)}>
                    {busy === `${p.id}:check` ? "Checking…" : "Check result"}
                  </button>
                  {confirmed({ id: `${p.id}:cancel`, label: "Give up", question: "Give up and refund every fan?", yes: "Give up", variant: "danger", run: () => void act(`${p.id}:cancel`, "POST", `challenges/${p.id}/cancel`) })}
                </>
              )}
            </div>
          </article>
        ))}
      </section>

      {(waiting.length > 0 || ideas > 0) && (
        <section className="dock-section" aria-labelledby="dock-waiting">
          <h2 id="dock-waiting">Waiting on you</h2>
          <ul className="dock-queue">
            {waiting.map((r) => (
              <li key={r.id}>
                <p>
                  <strong>{r.fanName}</strong> redeemed {r.title}
                  {r.input ? `: "${r.input}"` : ""}
                </p>
                <div className="dock-actions">
                  <button type="button" className="btn btn-ghost" disabled={busy !== null} onClick={() => void act(`${r.id}:done`, "POST", `redemptions/${r.id}`, { outcome: "fulfilled" })}>
                    Done
                  </button>
                  <button type="button" className="btn btn-danger" disabled={busy !== null} onClick={() => void act(`${r.id}:refund`, "POST", `redemptions/${r.id}`, { outcome: "refunded" })}>
                    Refund points
                  </button>
                </div>
              </li>
            ))}
            {ideas > 0 && (
              <li>
                <p>
                  {ideas} {ideas === 1 ? "idea" : "ideas"} from fans.{" "}
                  <a href="/dashboard#ideas" {...out}>
                    Review on Potted
                  </a>
                </p>
              </li>
            )}
          </ul>
        </section>
      )}

      {channel && (
        <section className="dock-section dock-controls" aria-label="Stream controls">
          <label className="dock-toggle">
            <input type="checkbox" checked={channel.announcer} disabled={busy !== null} onChange={(e) => void act("announcer", "POST", "announcer", { on: e.target.checked })} />
            Announcer reads pledges aloud
          </label>
          {channel.watch && confirmed({ id: "endstream", label: "End stream on Potted", question: "Mark your stream as ended?", yes: "End stream", variant: "danger", run: () => void act("endstream", "POST", "endstream") })}
        </section>
      )}

      <footer className="dock-foot">
        <a href="/dashboard" {...out}>
          Open your dashboard
        </a>
      </footer>
    </main>
  );
}
