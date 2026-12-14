import Link from "next/link";
import { hasPublicRecord } from "@/lib/chain";
import { Avatar } from "@/components/StreamHeader";
import { formatUsd } from "@potted/core";
import { redirect } from "next/navigation";
import { PageHead } from "@/components/DashHead";
import { Wallet } from "@/components/Wallet";
import { forYou } from "@/lib/discover";
import { gameOf } from "@/lib/format";
import { climberBoard, planterBoard } from "@/lib/leaderboard";
import { unreadCount } from "@/lib/notifications";
import { allPointsOf, redemptionsFor } from "@/lib/points";
import { scoutOf } from "@/lib/scout";
import {
  activeCampaign,
  bountiesBackedBy,
  campaignStats,
  disputesWaiting,
  invitesFor,
  listChallenges,
  liveStreams,
  openBounties,
  payoutsFor,
  pendingSuggestions,
  gardenOf,
  planterStats,
} from "@/lib/service";
import { currentUser } from "@/lib/session";

const DAY = 24 * 60 * 60_000;

type User = NonNullable<Awaited<ReturnType<typeof currentUser>>>;

/** One line of the account index: where it leads, what it says now, and a figure if it has one. */
interface Entry {
  id: string;
  label: string;
  title: string;
  note: string;
  href: string;
  value?: string;
}

/** Your account: a ruled index of everything that's yours, each line leading to its page. Different for planters, climbers and keepers. */
export default async function Me() {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (user.onboarded === false) redirect("/welcome");
  const entries = user.role === "streamer" ? climberEntries(user) : user.role === "mod" ? keeperEntries() : planterEntries(user);
  const unread = unreadCount(user);
  const role = user.role === "streamer" ? "Climber" : user.role === "mod" ? "Keeper" : "Planter";
  return (
    <>
      <PageHead
        title={
          <span className="me-title">
            <Avatar name={user.name} handle={user.id} src={user.profile?.avatarUrl} size={56} />
            {user.name}
          </span>
        }
        lede={[role, user.profile?.bio, unread > 0 ? `${unread} new ${unread === 1 ? "notification" : "notifications"} in the bell above` : null].filter(Boolean).join(" · ")}
        aside={
          <div className="me-aside">
            <Wallet user={user} />
            <Link href="/settings" className="btn btn-ghost">
              Edit profile and settings
            </Link>
          </div>
        }
      />
      <ul className="account-index">
        {entries.map((e) => (
          <li key={e.id}>
            <Link href={e.href} className="index-row">
              <span className="label index-label">{e.label}</span>
              <span className="index-what">
                <span className="index-title">{e.title}</span>
                <span className="index-note">{e.note}</span>
              </span>
              <span className="amt index-value">{e.value ?? ""}</span>
            </Link>
          </li>
        ))}
        <li>
          <Link href="/settings" className="index-row">
            <span className="label index-label">Your account</span>
            <span className="index-what">
              <span className="index-title">Profile and settings</span>
              <span className="index-note">Photo, bio, connected accounts and preferences</span>
            </span>
            <span className="amt index-value" />
          </Link>
        </li>
      </ul>
    </>
  );
}

function planterEntries(user: User): Entry[] {
  const stats = planterStats(user);
  const live = liveStreams();
  const pick = forYou(user, live, 1)[0];
  const row = planterBoard().find((r) => r.user.id === user.id);
  const requests = bountiesBackedBy(user).filter((r) => r.bounty.status === "open");
  const points = allPointsOf(user).reduce((sum, p) => sum + p.balance, 0);
  const next = stats.level.next;
  const growing = gardenOf(user).plots.filter((p) => p.challenge.status === "open" || p.challenge.status === "locked");
  const growingMicro = growing.reduce((sum, p) => sum + p.amountMicro, 0);
  return [
    {
      id: "garden",
      label: "Garden",
      title: growing.length ? `${growing.length} growing now` : `Level ${stats.level.index + 1}, ${stats.level.name}`,
      note: `${stats.backed} backed · ${stats.grown} completed · ${stats.badges.filter((b) => b.earned).length} badges · ${next ? `${(next.at - stats.xp).toLocaleString("en-US")} points to ${next.name}` : "top level"}`,
      href: "/garden",
      value: growing.length ? formatUsd(growingMicro) : undefined,
    },
    ...growing.slice(0, 3).map((p) => ({
      id: `pot-${p.challenge.id}`,
      label: p.challenge.status === "locked" ? "Attempt on" : "Growing",
      title: p.challenge.title,
      note: `${p.streamerName} · ${gameOf(p.challenge).name} · your pledge`,
      href: `/c/${p.challenge.id}`,
      value: formatUsd(p.amountMicro),
    })),
    {
      id: "live",
      label: "Browse",
      title: `${live.length} ${live.length === 1 ? "stream" : "streams"} live`,
      note: `${formatUsd(live.reduce((s, l) => s + l.potMicro, 0))} in live pots right now`,
      href: "/browse",
    },
    pick
      ? {
          id: "pick",
          label: "Picked for you",
          title: pick.headline.title,
          note: `${pick.streamer.name} · ${gameOf(pick.headline).name} · ${pick.reason} · ${pick.planters} planters`,
          href: `/s/${pick.streamer.handle}`,
          value: formatUsd(pick.potMicro),
        }
      : { id: "pick", label: "Picked for you", title: "Follow a few climbers", note: "Streams for you show up here", href: "/browse" },
    { id: "surprise", label: "Surprise me", title: "Find someone new", note: "A live creator you haven't backed yet", href: "/browse/random" },
    {
      id: "requests",
      label: "Requests",
      title: requests.length ? `${requests.length} waiting for an answer` : "No requests waiting",
      note: "Ask a climber for a challenge from their page",
      href: "/garden",
    },
    {
      id: "points",
      label: "Channel points",
      title: `${points.toLocaleString("en-US")} points`,
      note: "Spend them on rewards from each climber",
      href: "/garden",
    },
    {
      id: "rank",
      label: "Leaderboard",
      title: row ? `Ranked ${row.rank} of ${planterBoard().length}` : "Unranked",
      note: row ? `${row.xp.toLocaleString("en-US")} growth points` : "Back a challenge to get on the board",
      href: "/leaderboard",
    },
  ];
}

function climberEntries(user: User): Entry[] {
  const challenges = listChallenges(user.id);
  const live = challenges.filter((c) => c.status === "open" || c.status === "locked");
  const run = scoutOf(user.id);
  const waiting =
    pendingSuggestions(user.id).length +
    openBounties(user.id).length +
    invitesFor(user).incoming.length +
    redemptionsFor(user.id).filter((r) => r.status === "pending").length;
  const pitches = run ? run.pitches.filter((_, i) => !run.opened[i]).length : 0;
  const { rows, totalMicro } = payoutsFor(user, 500);
  const now = Date.now();
  const week = rows.filter((r) => r.at > now - 7 * DAY).reduce((s, r) => s + r.amountMicro, 0);
  const campaign = activeCampaign(user.id);
  const cStats = campaign ? campaignStats(campaign) : undefined;
  const row = climberBoard().find((r) => r.user.id === user.id);
  return [
    {
      id: "challenges",
      label: "Challenges",
      title: live.length ? `${live.length} live now` : "Nothing live",
      note: live.length ? "Start attempts, claim clips and open new ones" : "Open a challenge for your next stream",
      href: "/dashboard",
      value: live.length ? formatUsd(live.reduce((s, c) => s + c.totalMicro, 0)) : undefined,
    },
    {
      id: "waiting",
      label: "Waiting on you",
      title: waiting ? `${waiting} to answer` : "Nothing to answer",
      note: "Ideas, funded requests, invites, rewards",
      href: "/dashboard",
    },
    {
      id: "scout",
      label: "Scout",
      title: pitches ? `${pitches} pitches ready` : "Find new challenges",
      note: "Ideas from what your chat and X are talking about",
      href: "/dashboard#scout",
    },
    {
      id: "earnings",
      label: "Payouts",
      title: `${formatUsd(week)} this week`,
      note: `${formatUsd(totalMicro)} paid to you in all`,
      href: "/dashboard/channel#payouts",
      value: formatUsd(week),
    },
    {
      id: "campaign",
      label: "Campaign",
      title: campaign ? campaign.name : "No campaign running",
      note: campaign && cStats ? `${formatUsd(cStats.raisedMicro)}${campaign.goalMicro ? ` of ${formatUsd(campaign.goalMicro)}` : ""} raised` : "Group a run of challenges under one goal",
      href: "/dashboard/channel#campaign",
    },
    { id: "channel", label: "Channel", title: "Links, rewards and settings", note: "Overlay, channel points and stream settings", href: "/dashboard/channel" },
    { id: "page", label: "Stream page", title: `/s/${user.handle}`, note: "See it the way your fans do", href: `/s/${user.handle}` },
    {
      id: "analytics",
      label: "Analytics",
      title: row && row.completionRate !== null ? `${Math.round(row.completionRate * 100)}% completed` : "No results yet",
      note: row ? `${row.planters} planters have backed you` : "Your numbers after your first challenge",
      href: "/analytics",
    },
    {
      id: "rank",
      label: "Leaderboard",
      title: row ? `Ranked ${row.rank} of ${climberBoard().length} climbers` : "Unranked",
      note: "Ranked by how many planters have backed you",
      href: "/leaderboard?board=climbers",
    },
    { id: "overlay", label: "Overlay", title: "Preview your overlay", note: "The OBS browser source, on a dark background", href: `/overlay/${user.handle}?bg=1&muted=1` },
    {
      id: "record",
      label: "Record",
      title: "Every payout and refund",
      note: `${challenges.filter((c) => c.settledAt).length} settled · receipts from the escrow program`,
      href: "/activity",
    },
  ].filter((entry) => entry.id !== "record" || hasPublicRecord());
}

function keeperEntries(): Entry[] {
  const disputes = disputesWaiting();
  const live = liveStreams();
  return [
    {
      id: "reviews",
      label: "Reviews",
      title: disputes.length ? `${disputes.length} ${disputes.length === 1 ? "clip needs" : "clips need"} a ruling` : "Nothing needs a ruling",
      note: "Watch the clip, read the terms, rule",
      href: "/reviews",
    },
    { id: "live", label: "Browse", title: `${live.length} streams live`, note: "Clips can be disputed while their window is open", href: "/browse" },
    { id: "activity", label: "Record", title: "Every settlement", note: "Receipts for every payout and refund", href: "/activity" },
  ];
}
