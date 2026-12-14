"use client";

import { GAMES } from "@potted/core";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { updateSettingsAction } from "@/app/actions";
import type { StreamSettings } from "@/lib/store";
import { LANGUAGES, VOICES, type VoiceKey } from "@/lib/voices";

const POSITIONS: [StreamSettings["overlayPosition"], string][] = [
  ["bottom-left", "Bottom left"],
  ["bottom-right", "Bottom right"],
  ["top-left", "Top left"],
  ["top-right", "Top right"],
];

/** The streamer's controls for pledges, suggestions and the overlay. */
export function SettingsForm({
  initial,
  bounties = true,
  parkedGames = [],
}: {
  initial: StreamSettings;
  /** Whether this ledger can hold bounty money. */
  bounties?: boolean;
  /** Games paused for new challenges on this server. */
  parkedGames?: string[];
}) {
  const router = useRouter();
  const [settings, setSettings] = useState(initial);
  const [blocked, setBlocked] = useState(initial.blockedWords.join(", "));
  const [minPledge, setMinPledge] = useState(String(initial.minPledgeUsd));
  const [causePct, setCausePct] = useState(String(initial.causePct));
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const toggle = (key: "acceptingSuggestions" | "acceptingBounties" | "announcer" | "overlayQr" | "overlayCommentary" | "causeOn", label: string) => (
    <label className="check">
      <input
        type="checkbox"
        checked={settings[key] !== false}
        onChange={(e) => setSettings({ ...settings, [key]: e.target.checked })}
      />
      {label}
    </label>
  );

  return (
    <form
      className="card settings"
      onSubmit={(e) => {
        e.preventDefault();
        setMessage(null);
        start(async () => {
          const result = await updateSettingsAction({ ...settings, minPledgeUsd: minPledge, blockedWords: blocked, causePct: Number(causePct) });
          setMessage(result.ok ? { ok: true, text: "Saved. The overlay picks this up within a couple of seconds." } : { ok: false, text: result.error });
          router.refresh();
        });
      }}
    >
      <h3>Stream settings</h3>
      <div className="grid">
        {toggle("acceptingSuggestions", "Let fans suggest challenges")}
        {bounties && toggle("acceptingBounties", "Let fans fund requests (paid when you start them)")}
        {toggle("announcer", "Read events aloud on stream")}
        {toggle("overlayQr", "Show a QR code on the overlay")}
        {toggle("overlayCommentary", "Grok's one-line reaction under pledge alerts")}
      </div>
      <div className="grid">
        <label className="field">
          <span>Smallest pledge ($)</span>
          <input inputMode="decimal" value={minPledge} onChange={(e) => setMinPledge(e.target.value)} required />
        </label>
        <label className="field">
          <span>Announcer voice</span>
          <select value={settings.voice} onChange={(e) => setSettings({ ...settings, voice: e.target.value as VoiceKey | "own" })}>
            {settings.ownVoice && <option value="own">Your own voice</option>}
            {VOICES.map((voice) => (
              <option key={voice.key} value={voice.key}>
                {voice.name} ({voice.note})
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Announcer language</span>
          <select value={settings.language} onChange={(e) => setSettings({ ...settings, language: e.target.value })}>
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Overlay position</span>
          <select
            value={settings.overlayPosition}
            onChange={(e) => setSettings({ ...settings, overlayPosition: e.target.value as StreamSettings["overlayPosition"] })}
          >
            {POSITIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Challenges shown on the overlay</span>
          <select
            value={settings.overlayCards}
            onChange={(e) => setSettings({ ...settings, overlayCards: Number(e.target.value) === 1 ? 1 : 2 })}
          >
            <option value={1}>One</option>
            <option value={2}>Two</option>
          </select>
        </label>
      </div>
      <h3 className="settings-sub">Challenge types you take</h3>
      <p className="muted small">Fans can only send ideas and bounties for these, and the scout only pitches them. Leave all off to take everything.</p>
      <div className="chip-picks" role="group" aria-label="Challenge types you take">
        {GAMES.filter((g) => !parkedGames.includes(g.id)).map((g) => {
          const on = settings.acceptedGames.includes(g.id);
          return (
            <label key={g.id} className={`chip-pick${on ? " on" : ""}`}>
              <input
                type="checkbox"
                checked={on}
                onChange={(e) =>
                  setSettings({ ...settings, acceptedGames: e.target.checked ? [...settings.acceptedGames, g.id] : settings.acceptedGames.filter((id) => id !== g.id) })
                }
              />
              {g.name}
            </label>
          );
        })}
      </div>
      <h3 className="settings-sub">Browser extension</h3>
      <p className="muted small">Link your channel so the Potted extension shows your challenges beside your stream.</p>
      <div className="grid">
        <label className="field">
          <span>Twitch channel</span>
          <input value={settings.twitchChannel} onChange={(e) => setSettings({ ...settings, twitchChannel: e.target.value })} placeholder="yourname" />
        </label>
        <label className="field">
          <span>YouTube handle</span>
          <input value={settings.youtubeChannel} onChange={(e) => setSettings({ ...settings, youtubeChannel: e.target.value })} placeholder="@yourname" />
        </label>
        <label className="field">
          <span>Kick channel</span>
          <input value={settings.kickChannel} onChange={(e) => setSettings({ ...settings, kickChannel: e.target.value })} placeholder="yourname" />
        </label>
      </div>
      <h3 className="settings-sub">Charity stream</h3>
      <p className="muted small">
        While this is on, every new challenge sends a share of its pot to the cause when it is completed. Missed challenges still refund
        fans in full. Challenges already open keep the terms they opened with.
      </p>
      <div className="grid">
        {toggle("causeOn", "Run this as a charity stream")}
        <label className="field">
          <span>Cause</span>
          <input value={settings.causeName} maxLength={60} onChange={(e) => setSettings({ ...settings, causeName: e.target.value })} placeholder="e.g. Austin Pets Alive" />
        </label>
        <label className="field">
          <span>Share of each completed pot (%)</span>
          <input inputMode="numeric" value={causePct} onChange={(e) => setCausePct(e.target.value)} />
        </label>
        <label className="field">
          <span>Link to the cause (optional)</span>
          <input value={settings.causeUrl} onChange={(e) => setSettings({ ...settings, causeUrl: e.target.value })} placeholder="https://" />
        </label>
        <label className="field">
          <span>Cause&apos;s Solana wallet (optional)</span>
          <input value={settings.causeWallet} onChange={(e) => setSettings({ ...settings, causeWallet: e.target.value })} placeholder="Paid straight from escrow on a win" />
        </label>
      </div>
      <label className="field">
        <span>Blocked words in suggestions (comma-separated)</span>
        <input value={blocked} onChange={(e) => setBlocked(e.target.value)} placeholder="e.g. spoiler, swat" />
      </label>
      <div className="row" style={{ marginTop: 14 }}>
        <button className="btn btn-primary" disabled={pending}>
          {pending ? "Saving…" : "Save settings"}
        </button>
        {message && (
          <span className={message.ok ? "success" : "error"} role="status">
            {message.text}
          </span>
        )}
      </div>
    </form>
  );
}
