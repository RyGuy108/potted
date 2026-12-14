import { parkedGames } from "@/lib/parked";
import { type Draft, draftTerms, usesGrok } from "@potted/coordinator";

import { GAMES, formatUsd } from "@potted/core";
import Link from "next/link";
import { declineBountyAction, recapAction, respondInviteAction, withdrawInviteAction, dismissSuggestionAction } from "@/app/actions";
import { ActionButton } from "@/components/ActionButton";
import { StatusPill } from "@/components/ChallengeCard";
import { CreateChallengeForm, type SuggestionSeed } from "@/components/CreateChallengeForm";
import { DashHead, NotAClimber } from "@/components/DashHead";
import { AutoRefresh, Countdown } from "@/components/Live";
import { GroupedByGame } from "@/components/GroupedByGame";
import { PastRow } from "@/components/PastRow";
import { RunTicket } from "@/components/RunTicket";
import { ScoutPanel } from "@/components/ScoutPanel";
import { GoLiveCard } from "@/components/GoLiveCard";
import { ApprovalQueue } from "@/components/StreamerPanels";
import { adapterStatus, gameOf } from "@/lib/format";
import { redemptionsFor } from "@/lib/points";
import { pitchFields, scoutOf } from "@/lib/scout";
import { backersOf, bountiesSupported, bountyTotal, expireBounties, getSuggestion, getUser, invitesFor, listChallenges, listStreamers, liveSessionOf, openBounties, pendingSuggestions, settingsOf, shareOf, simulatedResultsAllowed, stageChallenges } from "@/lib/service";
import { currentUser } from "@/lib/session";
import { publicBase } from "@/lib/url";

/** One Grok draft per idea, so reopening the same idea (or a page refresh) is instant. */
const drafts = new Map<string, Promise<Draft>>();
function cachedDraft(gameId: string, text: string): Promise<Draft> {
  const key = `${gameId}:${text}`;
  let draft = drafts.get(key);
  if (!draft) {
    draft = draftTerms({ gameId, text });
    drafts.set(key, draft);
    // A fallback is not kept, so the next try asks Grok again.
    void draft.then((d) => d.source !== "grok" && drafts.delete(key));
    if (drafts.size > 200) drafts.delete(drafts.keys().next().value!);
  }
  return draft;
}


/** The climber's Challenges page: running challenges, everything waiting on them, a new challenge, and past ones to run again. Setup, money and rewards are on /dashboard/channel. */
export default async function Dashboard({ searchParams }: { searchParams: Promise<{ use?: string; bounty?: string; pitch?: string }> }) {
  const user = await currentUser();
  if (user?.role !== "streamer") return <NotAClimber user={user} />;
  const challenges = listChallenges(user.id);
  const rehearsal = simulatedResultsAllowed();
  const suggestions = pendingSuggestions(user.id);
  const { use, bounty: bountyParam, pitch: pitchParam } = await searchParams;
  const scoutRun = scoutOf(user.id);
  const pickedPitch = pitchParam !== undefined ? scoutRun?.pitches[Number(pitchParam)] : undefined;
  await expireBounties();
  const bounties = bountiesSupported() ? openBounties(user.id) : [];
  const picked = use ? getSuggestion(use) : undefined;
  const pickedBounty = bountyParam ? bounties.find((b) => b.id === bountyParam) : undefined;
  const seed: SuggestionSeed | undefined = pickedBounty
    ? {
        kind: "bounty",
        id: pickedBounty.id,
        fanName: getUser(pickedBounty.creatorId)?.name ?? "a planter",
        gameId: pickedBounty.gameId,
        text: pickedBounty.text,
        ...(pickedBounty.customGame ? { customGame: pickedBounty.customGame } : {}),
        heldMicro: bountyTotal(pickedBounty.id),
      }
    : picked && picked.streamerId === user.id && picked.status === "pending"
      ? picked
      : undefined;
  const live = challenges.filter((c) => c.status === "open" || c.status === "locked");
  const past = challenges.filter((c) => c.status === "paid" || c.status === "failed");
  const invites = invitesFor(user);
  const guesting = stageChallenges(user.id).filter((c) => c.streamerId !== user.id);
  const partners = listStreamers().filter((s) => s.id !== user.id).map((s) => ({ handle: s.handle!, name: s.name }));
  const session = liveSessionOf(user) ?? null;
  const sessionGame = session && session.gameId !== "other" ? GAMES.find((g) => g.id === session.gameId) : undefined;
  const draft = pickedPitch
    ? { gameId: pickedPitch.gameId, fields: pitchFields(user, pickedPitch), note: `From the scout: ${pickedPitch.why}`, source: scoutRun!.source }
    : seed
      ? await cachedDraft(seed.gameId, seed.text)
      : session
        ? {
            gameId: session.gameId,
            fields: session.customGame ? { game: session.customGame } : {},
            note: `From your ${session.platform === "youtube" ? "YouTube" : session.platform === "kick" ? "Kick" : "Twitch"} stream${session.title ? `: "${session.title}"` : ""}.`,
            source: "rules" as const,
          }
        : undefined;
  const fanPage = `${await publicBase()}/s/${user.handle}`;
  const redemptions = redemptionsFor(user.id);

  return (
    <>
      <AutoRefresh pollIds={challenges.filter((c) => c.status === "locked").map((c) => c.id)} />
      <DashHead art="mic" user={user} title="Run your challenges" lede="What's running, what's waiting on you, a new challenge, and past ones to run again." />

      <div className="desk-top">
        <GoLiveCard session={session} gameName={session ? (session.customGame ?? sessionGame?.name ?? null) : null} />
        <ApprovalQueue
          items={[
            { label: ["fan idea to review", "fan ideas to review"], count: suggestions.length, href: "#ideas" },
            { label: ["funded request", "funded requests"], count: bounties.length, href: "#bounties" },
            { label: ["invite to collab", "invites to collab"], count: invites.incoming.length, href: "#invites" },
            { label: ["reward redemption to fulfil", "reward redemptions to fulfil"], count: redemptions.filter((r) => r.status === "pending").length, href: "/dashboard/channel#points" },
            { label: ["scout pitch not opened yet", "scout pitches not opened yet"], count: scoutRun ? scoutRun.pitches.filter((_, i) => !scoutRun.opened[i]).length : 0, href: "#scout" },
          ]}
        />
      </div>

      <section className="desk-section" aria-labelledby="live-title">
        <div className="section-head">
          <h2 id="live-title">Your challenges</h2>
          {challenges.length > 0 && (
            <ActionButton action={recapAction} variant="ghost">
              Read stream recap
            </ActionButton>
          )}
        </div>
        {challenges.length === 0 && <p className="empty">Nothing yet. Create your first challenge below.</p>}
        {challenges.length > 0 && live.length === 0 && (
          <p className="empty">
            Nothing live. Open a challenge below, or rerun one from <a href="#history">your previous challenges</a>.
          </p>
        )}
        {live.length > 0 && (
          <div className="run-list">
            {live.map((c) => (
              <RunTicket key={c.id} challenge={c} rehearsal={rehearsal} />
            ))}
          </div>
        )}
      </section>

      {bounties.length > 0 && (
        <section className="desk-section" id="bounties" aria-labelledby="bounties-title">
          <h2 id="bounties-title">
            Funded requests <span className="count">{bounties.length}</span>
          </h2>
          <p className="section-note">
            Fans put this money on things they want to see. Take one on and the money is yours when you start the attempt, whether or not you pull it off. Pass and they get it back.
          </p>
          <ul className="queue">
            {bounties.map((b) => {
              const backers = backersOf(b.id);
              return (
                <li key={b.id} className="queue-row">
                  <div className="queue-what">
                    <p className="queue-title">{b.text}</p>
                    <p className="queue-meta">
                      <span className="amt">{formatUsd(bountyTotal(b.id))}</span> from {backers.length} {backers.length === 1 ? "planter" : "planters"} · {b.customGame ?? GAMES.find((g) => g.id === b.gameId)?.name} ·
                      closes in <Countdown until={b.expiresAt} />
                    </p>
                  </div>
                  <div className="row">
                    <Link href={`/dashboard?bounty=${b.id}#new`} className="btn btn-ghost">
                      Take it on
                    </Link>
                    <ActionButton action={declineBountyAction.bind(null, b.id)} variant="ghost" confirm="Pass on this request and refund every fan who funded it?">
                      Decline
                    </ActionButton>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {suggestions.length > 0 && (
        <section className="desk-section" id="ideas" aria-labelledby="ideas-title">
          <h2 id="ideas-title">
            Ideas from fans <span className="count">{suggestions.length}</span>
          </h2>
          <ul className="queue">
            {suggestions.map((s) => (
              <li key={s.id} className="queue-row">
                <div className="queue-what">
                  <p className="queue-title">{s.text}</p>
                  <p className="queue-meta">
                    {s.fanName} · {s.customGame ?? GAMES.find((g) => g.id === s.gameId)?.name}
                  </p>
                </div>
                <div className="row">
                  <Link href={`/dashboard?use=${s.id}#new`} className="btn btn-ghost">
                    Use this
                  </Link>
                  <ActionButton action={dismissSuggestionAction.bind(null, s.id)} variant="ghost">
                    Dismiss
                  </ActionButton>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(invites.incoming.length > 0 || invites.outgoing.length > 0) && (
        <section className="desk-section" id="invites" aria-labelledby="invites-title">
          <h2 id="invites-title">Collab invites</h2>
          <ul className="queue">
            {invites.incoming.map((i) => (
              <li key={i.id} className="queue-row">
                <div className="queue-what">
                  <p className="queue-title">{i.title}</p>
                  <p className="queue-meta">
                    From {getUser(i.hostId)?.name}. You get {i.guestPct}% of the pot if it is completed · goal {formatUsd(i.input.goalUsd * 1_000_000)} · {i.input.minutes} minutes once you accept
                    {i.input.upfrontPct ? ` · ${i.input.upfrontPct}% paid when the attempt starts` : ""}
                  </p>
                </div>
                <div className="row">
                  <ActionButton action={respondInviteAction.bind(null, i.id, true)}>Accept and open</ActionButton>
                  <ActionButton action={respondInviteAction.bind(null, i.id, false)} variant="ghost">
                    Decline
                  </ActionButton>
                </div>
              </li>
            ))}
            {invites.outgoing.map((i) => (
              <li key={i.id} className="queue-row">
                <div className="queue-what">
                  <p className="queue-title">{i.title}</p>
                  <p className="queue-meta">
                    Waiting for {getUser(i.guestId)?.name} · their share {i.guestPct}%
                  </p>
                </div>
                <div className="row">
                  <ActionButton action={withdrawInviteAction.bind(null, i.id)} variant="ghost">
                    Withdraw
                  </ActionButton>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {guesting.length > 0 && (
        <section className="desk-section" aria-labelledby="guesting-title">
          <h2 id="guesting-title">Collabs you are a guest on</h2>
          <ul className="queue">
            {guesting.map((c) => (
              <li key={c.id} className="queue-row">
                <div className="queue-what">
                  <p className="queue-title">
                    <Link href={`/c/${c.id}`}>{c.title}</Link>
                  </p>
                  <p className="queue-meta">
                    Hosted by {getUser(c.streamerId)?.name} · your share of the current pot: <span className="amt">{formatUsd(shareOf(c, user.id))}</span>
                  </p>
                </div>
                <StatusPill challenge={c} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <ScoutPanel run={scoutRun} settings={settingsOf(user)} fanPage={fanPage} grok={usesGrok()} />

      <div id="new" className="desk-section">
        <CreateChallengeForm key={seed?.id ?? (pickedPitch ? `pitch-${pitchParam}-${scoutRun?.at}` : "blank")} warnings={adapterStatus()} suggestion={seed} draft={draft} partners={partners} parkedGames={parkedGames()} />
      </div>

      <section id="history" className="desk-section" aria-labelledby="history-title">
        <h2 id="history-title">Previous challenges</h2>
        {past.length === 0 ? (
          <p className="empty">Nothing settled yet. Finished challenges collect here, ready to run again.</p>
        ) : (
          <GroupedByGame rows={past.map((c) => ({ key: c.id, game: gameOf(c).name, node: <PastRow challenge={c} userId={user.id} /> }))} />
        )}
      </section>
    </>
  );
}
