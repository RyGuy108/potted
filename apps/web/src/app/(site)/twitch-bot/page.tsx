import type { Metadata } from "next";
import { botSignIn } from "@/lib/twitch-bot";

export const metadata: Metadata = { title: "Twitch bot · Potted", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const OK = new Set(["connected"]);

const NOTES: Record<string, string> = {
  connected: "The bot account is connected. It keeps its own sign-in from now on.",
  "wrong-account": "That was not the bot account. Sign out of Twitch, then connect again and sign in as the bot.",
  declined: "Twitch was not given access, so nothing changed.",
  failed: "Twitch did not finish the connection. Try again.",
  "not-set-up": "This server needs TWITCH_BOT_USERNAME, TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET first.",
};

/**
 * Where the site owner connects the Potted bot's Twitch account once. Only a
 * sign-in as TWITCH_BOT_USERNAME is kept, so the page needs no other guard.
 */
export default async function TwitchBotPage({ searchParams }: { searchParams: Promise<{ bot?: string }> }) {
  const said = (await searchParams).bot ?? "";
  const note = NOTES[said];
  const bot = botSignIn();
  const ready = Boolean(bot.login && process.env.TWITCH_CLIENT_ID && process.env.TWITCH_CLIENT_SECRET);
  return (
    <article className="legal">
      <h1>The Potted bot on Twitch</h1>
      {note && (
        <p className={OK.has(said) ? "success" : "error"} role="status">
          {note}
        </p>
      )}
      <p>
        One Twitch account answers <code>!potted</code> in every linked channel. Twitch sign-ins last a few hours, so the bot keeps a refresh token
        and renews its own sign-in.
      </p>
      {!bot.login ? (
        <p className="muted">No bot account is named on this server yet (TWITCH_BOT_USERNAME).</p>
      ) : bot.connected ? (
        <p>
          Connected as <strong>{bot.login}</strong>
          {bot.refreshedAt ? <span className="muted"> · sign-in renewed {new Date(bot.refreshedAt).toUTCString()}</span> : null}.
        </p>
      ) : (
        <p>
          The bot account is <strong>{bot.login}</strong>, and it is not connected yet{bot.envToken ? ", so it uses a token that runs out within hours" : ""}.
        </p>
      )}
      {ready && (
        <p>
          <a className="btn btn-primary" href="/api/twitch-bot/connect">
            {bot.connected ? "Connect again" : "Connect the bot account"}
          </a>
        </p>
      )}
      {ready && <p className="muted small">Twitch will ask you to sign in. Sign in as {bot.login}, not your own account.</p>}
    </article>
  );
}
