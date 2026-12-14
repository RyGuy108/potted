import { parkedGames } from "@/lib/parked";
import { DashHead, NotAClimber } from "@/components/DashHead";
import { ActionButton } from "@/components/ActionButton";
import { CopyField } from "@/components/Live";
import { newDockLinkAction } from "@/app/actions";
import { dockPath } from "@/lib/dock";
import { PointsPanel } from "@/components/PointsPanel";
import { SettingsForm } from "@/components/SettingsForm";
import { VoiceCard } from "@/components/VoiceCard";
import { ChatBotCard } from "@/components/ChatBotCard";
import { KickCard } from "@/components/KickCard";
import { botStatus } from "@/lib/chat-bot";
import { kickStatus, refreshKickLive } from "@/lib/kick";
import { elevenLabsKey } from "@/lib/elevenlabs";
import { CampaignPanel, PayoutsPanel } from "@/components/StreamerPanels";
import { pointsConfig, redemptionsFor } from "@/lib/points";
import { bountiesSupported, settingsOf } from "@/lib/service";
import { currentUser } from "@/lib/session";

/** The climber's Channel page: links, campaign, payouts, points and redemptions, settings. */
export default async function Channel({ searchParams }: { searchParams: Promise<{ bot?: string }> }) {
  const user = await currentUser();
  if (user?.role !== "streamer") return <NotAClimber user={user} />;
  const { bot } = await searchParams;
  // Kick's live status, read again when it is older than two minutes; a slow Kick shows "unknown", not "offline".
  await Promise.race([refreshKickLive(user), new Promise((r) => setTimeout(r, 2500))]);
  const now = Date.now();
  return (
    <>
      <DashHead art="screen" user={user} title="Your channel" lede="Your links, campaign, payouts, channel point redemptions and rewards, and stream settings." />

      <section className="desk-section links" aria-labelledby="links-title">
        <h2 id="links-title">Links</h2>
        <div className="link-fields">
          <CopyField label="Fan page (put this in chat)" value={`/s/${user.handle}`} />
          <CopyField label="Overlay (OBS browser source)" value={`/overlay/${user.handle}`} />
          <CopyField label="Control dock (OBS custom browser dock)" value={dockPath(user)} />
        </div>
        <p className="section-note">
          Add <code>?bg=1</code> to preview the overlay on a dark background, or <code>?muted=1</code> to silence the announcer.
        </p>
        <p className="section-note">
          The control dock lets you start attempts, check results and answer redemptions from inside OBS. In OBS, open Docks, then Custom Browser Docks, and paste the link. Keep it private: anyone with it can run your pots.
        </p>
        <ActionButton action={newDockLinkAction} variant="ghost" confirm="Make a new dock link? The old one stops working, so you'll need to paste the new one into OBS.">
          Make a new dock link
        </ActionButton>
      </section>

      <CampaignPanel user={user} />
      <PayoutsPanel user={user} />
      <PointsPanel config={pointsConfig(user.id)} redemptions={redemptionsFor(user.id)} />

      <section className="desk-section" id="settings" aria-labelledby="settings-title">
        <h2 id="settings-title">Settings and connections</h2>
        <div className="desk-panels">
          <SettingsForm initial={settingsOf(user)} bounties={bountiesSupported()} parkedGames={parkedGames()} />
          <ChatBotCard status={botStatus(user)} />
          <KickCard status={kickStatus(user, now)} flash={bot} now={now} />
          <VoiceCard own={Boolean(settingsOf(user).ownVoice)} consentAt={settingsOf(user).ownVoice?.consentAt ?? null} ready={Boolean(elevenLabsKey())} />
        </div>
      </section>
    </>
  );
}
