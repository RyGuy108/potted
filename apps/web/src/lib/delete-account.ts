import { type Db, type User, db, save } from "./store";

/**
 * Deleting an account from Settings.
 *
 * Money first: while anything the account is part of can still move money
 * (a live pot, a pledge waiting on a result or a refund, an open request,
 * a reward waiting to be fulfilled), deleting is refused with the reason,
 * so nobody's pledge or refund is left without an owner.
 *
 * Otherwise the account is emptied in place rather than removed: name,
 * email, sign-in methods, profile, stream links and chat connections go,
 * along with follows, notices, suggestions and points. Settled challenges,
 * pledges and tips stay, credited to "Deleted account", because other
 * people's history and pot totals point at them. The custodial wallet keys
 * stay too, as the purges do, so no test funds are stranded.
 */

export const DELETED_NAME = "Deleted account";

type Holder = User & { deletedAt?: number; chatLinks?: unknown };

export function isDeleted(user: User | undefined): boolean {
  return Boolean((user as Holder | undefined)?.deletedAt);
}

/** Why this account can't be deleted yet, in words for the person. Empty when it can. */
export function deleteBlockers(user: User, state: Db = db()): string[] {
  const reasons: string[] = [];
  const settled = (id: string) => {
    const c = state.challenges.find((x) => x.id === id);
    return !c || c.status === "paid" || c.status === "failed";
  };
  const own = state.challenges.filter((c) => c.streamerId === user.id);
  const live = own.filter((c) => c.status === "open" || c.status === "locked").length;
  if (live) reasons.push(`You have ${live === 1 ? "a challenge" : `${live} challenges`} still running. Finish or cancel ${live === 1 ? "it" : "them"} first.`);
  const ownIds = new Set(own.map((c) => c.id));
  const owed = state.pledges.filter((p) => ownIds.has(p.challengeId) && !p.refunded && state.challenges.find((c) => c.id === p.challengeId)?.status === "failed");
  if (owed.length) reasons.push("Refunds to your fans are still being sent. Try again in a few minutes.");
  const mine = state.pledges.filter((p) => p.userId === user.id);
  if (mine.some((p) => !settled(p.challengeId))) reasons.push("You have pledges waiting on a result.");
  if (mine.some((p) => !p.refunded && state.challenges.find((c) => c.id === p.challengeId)?.status === "failed"))
    reasons.push("A refund to you is still being sent. Try again in a few minutes.");
  const openBounties = new Set(state.bounties.filter((b) => b.status === "open").map((b) => b.id));
  if (state.bounties.some((b) => b.status === "open" && (b.creatorId === user.id || b.streamerId === user.id)) || state.backings.some((k) => k.userId === user.id && openBounties.has(k.bountyId)))
    reasons.push("You have a funded request still waiting for an answer.");
  if ((state.redemptions ?? []).some((r) => r.status === "pending" && (r.userId === user.id || r.streamerId === user.id)))
    reasons.push("You have a channel reward waiting to be fulfilled.");
  return reasons;
}

/** Empties the account in place. Throws with the reasons if money is still in play. */
export function deleteAccount(user: User, now = Date.now(), state: Db = db()): void {
  const blockers = deleteBlockers(user, state);
  if (blockers.length) throw new Error(blockers.join(" "));
  const u = user as Holder;
  const id = u.id;
  u.name = DELETED_NAME;
  u.deletedAt = now;
  if (u.handle) u.handle = `deleted-${id.replace(/[^a-z0-9]/gi, "").slice(-8).toLowerCase()}`;
  for (const key of ["email", "emailVerified", "identities", "disconnectedProviders", "profile", "settings", "liveSession", "awarded", "chatLinks", "dockKey"] as const) {
    delete (u as unknown as Record<string, unknown>)[key];
  }
  u.onboarded = true;
  state.suggestions = state.suggestions.filter((s) => s.userId !== id && s.streamerId !== id);
  state.invites = state.invites.filter((i) => i.status !== "pending" || (i.hostId !== id && i.guestId !== id));
  if (state.follows) state.follows = state.follows.filter((f) => f.fanId !== id && f.streamerId !== id);
  if (state.notices) state.notices = state.notices.filter((n) => n.userId !== id);
  if (state.campaigns) state.campaigns = state.campaigns.filter((c) => c.streamerId !== id);
  delete state.points?.[id];
  delete state.scouts?.[id];
  delete state.liveAnnounced?.[id];
  save();
}
