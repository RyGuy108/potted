import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { EmailSignIn } from "@/components/EmailSignIn";
import { ProviderButtons } from "@/components/ProviderButtons";
import { Spot } from "@/components/Spot";
import { streamerByChannel } from "@/lib/service";
import { currentUser } from "@/lib/session";
import { twitchChannel } from "@/lib/twitch";

const LOGIN = /^[a-z0-9_]{2,25}$/;

export const metadata: Metadata = { title: "You're invited to Potted", robots: { index: false } };

/**
 * An invite for a Twitch streamer who isn't on Potted yet: what Potted is,
 * and a sign-up as a climber. Signing up with that Twitch account links the
 * channel by itself. A streamer already on Potted goes straight to their page.
 */
export default async function Invite({ params }: { params: Promise<{ login: string }> }) {
  const login = (await params).login.toLowerCase();
  if (!LOGIN.test(login)) notFound();
  const joined = streamerByChannel("twitch", login);
  if (joined?.handle) redirect(`/s/${joined.handle}`);
  const channel = await twitchChannel(login);
  const name = channel?.displayName ?? login;
  const user = await currentUser();
  return (
    <div className="login-page">
      <section className="card signin-panel">
        <div className="signin-pitch">
          <Spot name="mic" size={88} />
          <h2>{name}, you&apos;re invited to Potted</h2>
          <p className="muted">Viewers put money on the challenges you set. You get paid when you pull one off, and they get their pledge back if you don&apos;t.</p>
          <ul className="signin-points">
            <li>Set a challenge: a win streak, a speedrun time, a dish in 45 minutes</li>
            <li>Planters back it from your Potted page or the OBS overlay</li>
            <li>Game data or a clip decides it, and the pot pays out on its own</li>
          </ul>
          <p className="muted small">
            Sign up with the Twitch account <strong>{login}</strong> and your channel links by itself. <Link href="/about">How Potted works</Link>
          </p>
        </div>
        <div className="signin-ways">
          {user?.onboarded === false ? (
            <p className="muted">
              You&apos;re signed in as {user.name}. <Link href="/welcome?as=streamer">Finish setting up as a climber</Link>.
            </p>
          ) : user?.role === "streamer" ? (
            <p className="muted">
              You&apos;re signed in as the climber {user.name}. <Link href="/settings">Link the Twitch channel {login} in settings</Link>.
            </p>
          ) : user ? (
            <p className="muted">
              You&apos;re signed in as {user.name}, which is a planter account. Sign out with the button at the top, then sign up here with Twitch to make a climber account.
            </p>
          ) : (
            <>
              <ProviderButtons as="streamer" verb="Sign up" />
              <EmailSignIn as="streamer" verb="Sign up" />
            </>
          )}
        </div>
      </section>
    </div>
  );
}
