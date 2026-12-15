import { parkedGames } from "@/lib/parked";
import { AccountProfile } from "@/components/AccountProfile";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChallengeCard, SettledRow } from "@/components/ChallengeCard";
import { AutoRefresh } from "@/components/Live";
import { SignInPanel } from "@/components/SignInPanel";
import { BountyBoard } from "@/components/BountyBoard";
import { SuggestForm } from "@/components/SuggestForm";
import { formatUsd } from "@potted/core";
import { activeCampaign, bountiesSupported, campaignStats, expireBounties, getStreamer, liveSessionOf, openBounties, raisedFor, settingsOf, stageChallenges, topPlanters } from "@/lib/service";
import { currentUser } from "@/lib/session";
import { ReportButton } from "@/components/ReportButton";
import { pointsConfig, pointsOf } from "@/lib/points";
import { twitchCategoryUrl, twitchChannel } from "@/lib/twitch";
import { gameNameOf } from "@/lib/format";
import { ChannelPoints } from "@/components/ChannelPoints";
import { FollowButton } from "@/components/FollowButton";
import { GiveForm } from "@/components/GiveForm";
import { RankList } from "@/components/RankList";
import { GroupedByGame } from "@/components/GroupedByGame";
import { followersOf, isFollowing } from "@/lib/notifications";
import { CategoryPreview, StreamHeader, StreamPreview } from "@/components/StreamHeader";
import { ShareButtons } from "@/components/ShareButtons";
import { EmptySpot, Spot } from "@/components/Spot";
import type { Metadata } from "next";
import "./stream.css";

/** A shared streamer link unfurls as their card: what is live and their record. */
export async function generateMetadata({ params }: { params: Promise<{ handle: string }> }): Promise<Metadata> {
  const { handle } = await params;
  const streamer = getStreamer(handle);
  if (!streamer) return {};
  const title = `${streamer.name} on Potted`;
  const description = `Back ${streamer.name}'s challenges. A pledge pays out only if they pull it off, and comes back if they miss.`;
  const image = { url: `/api/cards/streamer/${handle}`, width: 1200, height: 630, alt: title };
  return { title, description, openGraph: { title, description, images: [image] }, twitter: { card: "summary_large_image", title, description, images: [image.url] } };
}

export default async function StreamerPage({ params, searchParams }: { params: Promise<{ handle: string }>; searchParams: Promise<{ from?: string }> }) {
  const { handle } = await params;
  const fromSurprise = (await searchParams).from === "surprise";
  const streamer = getStreamer(handle);
  if (!streamer) notFound();
  const user = await currentUser();
  const challenges = stageChallenges(streamer.id);
  const live = challenges.filter((c) => c.status === "open" || c.status === "locked");
  const past = challenges.filter((c) => c.status === "paid" || c.status === "failed");

  const planters = topPlanters(streamer.id);
  const cause = settingsOf(streamer);
  const campaign = activeCampaign(streamer.id);
  const campaignNow = campaign ? campaignStats(campaign) : undefined;
  await expireBounties();
  const takesBounties = bountiesSupported() && cause.acceptingBounties;
  const canSuggest = Boolean(user?.role === "fan" && streamer.handle && (takesBounties || cause.acceptingSuggestions));
  const bounties = bountiesSupported() ? openBounties(streamer.id) : [];
  const raised = raisedFor(streamer, cause.causeName);
  const twitch = cause.twitchChannel ? await twitchChannel(cause.twitchChannel) : null;
  const pointsSetup = pointsConfig(streamer.id);
  // Without a Twitch channel, the preview points at the game the climber is playing now, or played last.
  const featured = live[0] ?? past[0];
  const featuredName = featured ? gameNameOf(featured) : undefined;
  return (
    <>
      <AutoRefresh pollIds={live.filter((c) => c.status === "locked").map((c) => c.id)} />
      {fromSurprise && (
        <div className="surprise-bar" role="status">
          <span>
            Picked at random for you: <strong>{streamer.name}</strong>
          </span>
          <a href={`/browse/random?skip=${streamer.handle}`} className="btn btn-ghost">
            Spin again
          </a>
        </div>
      )}
      <div className="stream-top">
        <div>
          <StreamHeader
            avatarUrl={streamer.profile?.avatarUrl}
            name={streamer.name}
            handle={streamer.handle!}
            twitch={twitch}
            twitchLogin={cause.twitchChannel}
            session={liveSessionOf(streamer)}
            follow={
              user?.role === "fan" ? (
                <div className="row follow-row">
                  <FollowButton handle={streamer.handle!} name={streamer.name} following={isFollowing(user, streamer.id)} />
                  <span className="muted small">{followersOf(streamer.id).length} following</span>
                </div>
              ) : undefined
            }
          />
          <p className="lede">Pick a challenge and add to its pot. If {streamer.name} misses it, you get your pledge back.</p>
          <ShareButtons
            path={`/s/${streamer.handle}`}
            text={user?.id === streamer.id ? "Back my challenges on Potted. Every pledge pays only if I pull it off:" : `Back ${streamer.name}'s challenges on Potted. It only pays if they pull it off:`}
            card={`/api/cards/streamer/${streamer.handle}`}
            cardName={`potted-${streamer.handle}.png`}
          />
          {user && user.id !== streamer.id && <ReportButton kind="user" id={streamer.id} what={`${streamer.name}'s profile`} />}
        </div>
        {twitch ? (
          <StreamPreview twitch={twitch} name={streamer.name} />
        ) : (
          <CategoryPreview name={streamer.name} gameId={featured?.gameId} gameName={featuredName} url={twitchCategoryUrl(featured?.gameId, featuredName)} />
        )}
      </div>

      <section aria-labelledby="live-title">
        <div className="section-head">
          <h2 id="live-title">Live now</h2>
        </div>
        {live.length === 0 ? (
          <EmptySpot art="flag">No open challenges right now. New ones show up here the moment {streamer.name} posts them.</EmptySpot>
        ) : (
          <div className="pot-grid">
            {live.map((c) => (
              <ChallengeCard key={c.id} challenge={c} />
            ))}
          </div>
        )}
      </section>

      {cause.causeOn && (
        <section className="cause" aria-labelledby="cause-title">
          <h2 id="cause-title">
            {cause.causePct}% of every completed pot goes to{" "}
            {cause.causeUrl ? (
              <a href={cause.causeUrl} target="_blank" rel="noreferrer">
                {cause.causeName}
              </a>
            ) : (
              cause.causeName
            )}
          </h2>
          <p>
            <span className="amt">{formatUsd(raised.raisedMicro)}</span> raised so far
            {raised.inPlayMicro > 0 && <> · {formatUsd(raised.inPlayMicro)} more if the live challenges are completed</>}
            {raised.confirmedMicro > 0 && (
              <span className="cause-confirmed" title="Seen arriving at the cause's wallet by a QuickNode Stream">
                {" "}
                · {formatUsd(raised.confirmedMicro)} confirmed arriving
              </span>
            )}
          </p>
          <p className="muted small">The cause is named by {streamer.name}. Potted does not verify charities.</p>
        </section>
      )}

      {campaign && campaignNow && (
        <section className="campaign" aria-labelledby="campaign-title">
          <div className="section-head">
            <h2 id="campaign-title">{campaign.name}</h2>
            <p className="campaign-total">
              <span className="amt">{formatUsd(campaignNow.raisedMicro)}</span>
              <span className="muted">{campaign.goalMicro > 0 ? ` of ${formatUsd(campaign.goalMicro)}` : " raised"}</span>
            </p>
          </div>
          <p className="muted small">
            A campaign of {campaignNow.challenges} {campaignNow.challenges === 1 ? "challenge" : "challenges"}: {campaignNow.completed} completed, {campaignNow.planters}{" "}
            {campaignNow.planters === 1 ? "planter" : "planters"}.
          </p>
          {campaign.goalMicro > 0 && (
            <div className="bar" role="img" aria-label={`${Math.round(Math.min(100, (campaignNow.raisedMicro / campaign.goalMicro) * 100))}% of the campaign goal`}>
              <span style={{ width: `${Math.min(100, (campaignNow.raisedMicro / campaign.goalMicro) * 100)}%` }} />
            </div>
          )}
        </section>
      )}

      {!user && <SignInPanel />}

      <section className={`support${canSuggest || bounties.length > 0 ? "" : " support-solo"}`} aria-label={`Ways to support ${streamer.name}`}>
        {(bounties.length > 0 || canSuggest) && (
          <div className="support-ask">
            <h2 className="with-spot">
              <Spot name="ask" size={52} />
              {bounties.length > 0 ? "Requests from fans" : "Got an idea?"}
            </h2>
            {bounties.length > 0 && <BountyBoard bounties={bounties} canBack={user?.role === "fan"} minUsd={cause.minPledgeUsd} />}
            {canSuggest && <SuggestForm handle={streamer.handle!} streamerName={streamer.name} bounties={takesBounties} ideas={cause.acceptingSuggestions} games={cause.acceptedGames} parkedGames={parkedGames()} />}
          </div>
        )}
        <div className="support-tip" id="give">
          <h2 className="with-spot">
            <Spot name="coins" size={52} />
            Tip {streamer.name}
          </h2>
          <p className="muted">A tip goes straight to {streamer.name}, with no challenge attached. It is not refundable.</p>
          {user?.role === "fan" ? <GiveForm handle={streamer.handle!} name={streamer.name} minUsd={cause.minPledgeUsd} /> : <p className="muted small">Sign in as a planter to tip.</p>}
        </div>
      </section>

      {pointsSetup.on && (
        <ChannelPoints
          streamerName={streamer.name}
          handle={streamer.handle!}
          config={pointsSetup}
          mine={user?.role === "fan" ? pointsOf(user, streamer.id) : undefined}
          canRedeem={user?.role === "fan"}
        />
      )}

      {(planters.length > 0 || past.length > 0) && (
        <div className="stream-record">
          {past.length > 0 && (
            <section aria-labelledby="settled-title">
              <h2 id="settled-title">Settled</h2>
              <GroupedByGame rows={past.map((c) => ({ key: c.id, game: gameNameOf(c), node: <SettledRow challenge={c} /> }))} />
            </section>
          )}
          {planters.length > 0 && (
            <section aria-labelledby="planters-title">
              <div className="section-head">
                <h2 id="planters-title">Top planters</h2>
                <Link href="/leaderboard" className="more-link">
                  Leaderboard
                </Link>
              </div>
              <RankList
                label={`Top planters for ${streamer.name}`}
                entries={planters.map((p, i) => ({
                  id: p.userId,
                  rank: i + 1,
                  name: p.name,
                  value: formatUsd(p.amountMicro),
                  lines: [`${p.challenges} ${p.challenges === 1 ? "challenge" : "challenges"} backed`],
                  me: p.userId === user?.id,
                }))}
              />
            </section>
          )}
        </div>
      )}

      <section className="stream-about" aria-label={`About ${streamer.name}`}>
        <AccountProfile user={streamer} />
      </section>
    </>
  );
}
