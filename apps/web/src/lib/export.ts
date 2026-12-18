import { type Db, type User, db } from "./store";

/**
 * "Download my data" from Settings: everything Potted keeps that is the
 * person's own, as one JSON file. Secrets are left out (the OBS dock key,
 * chat-bot tokens, sign-in codes); so is anyone else's account data, beyond
 * the ids that tie a record together.
 */
export function exportFor(user: User, state: Db = db(), now = new Date()) {
  const id = user.id;
  const { dockKey: _dock, identities, ...account } = user;
  const mine = <T,>(list: T[] | undefined, test: (x: T) => boolean) => (list ?? []).filter(test);
  return {
    exportedAt: now.toISOString(),
    about: "Your Potted data. Amounts ending in Micro are millionths of a test dollar (1000000 = $1.00).",
    account: {
      ...account,
      signInMethods: (identities ?? []).map((i) => i.provider),
      testBalanceMicro: state.balances[user.wallet] ?? null,
    },
    challengesHosted: mine(state.challenges, (c) => c.streamerId === id),
    pledges: mine(state.pledges, (p) => p.userId === id),
    beans: mine(state.beans, (b) => b.userId === id),
    giftsGiven: mine(state.gifts, (g) => g.fanId === id),
    giftsReceived: mine(state.gifts, (g) => g.streamerId === id),
    suggestions: mine(state.suggestions, (s) => s.userId === id),
    requests: mine(state.bounties, (b) => b.creatorId === id),
    requestsBacked: mine(state.backings, (b) => b.userId === id),
    following: mine(state.follows, (f) => f.fanId === id).map((f) => ({ streamerId: f.streamerId, at: f.at })),
    followers: mine(state.follows, (f) => f.streamerId === id).length,
    rewardsRedeemed: mine(state.redemptions, (r) => r.userId === id),
    channelPoints: state.points?.[id] ?? null,
    campaigns: mine(state.campaigns, (c) => c.streamerId === id),
    collabInvites: mine(state.invites, (i) => i.hostId === id || i.guestId === id),
    reportsFiled: mine(state.reports, (r) => r.reporterId === id).map(({ closedBy: _k, ...r }) => r),
    notifications: mine(state.notices, (n) => n.userId === id),
  };
}

export function exportFileName(now = new Date()): string {
  return `potted-data-${now.toISOString().slice(0, 10)}.json`;
}
