import { type User, db } from "./store";

/** Planter progression is derived from persisted pledges and challenges. */

/** Levels are earned by taking part, not by the size of a pledge. */
export const LEVELS = [
  { name: "Seed", at: 0 },
  { name: "Sprout", at: 30 },
  { name: "Vine tender", at: 90 },
  { name: "Green thumb", at: 200 },
  { name: "Beanstalk keeper", at: 400 },
  { name: "Cloud walker", at: 800 },
] as const;

/** Every garden badge, in the order the garden shows them. */
const BADGE_LIST = [
  { id: "first-bean", name: "First bean", how: "Back your first challenge" },
  { id: "early-bird", name: "Early bird", how: "Be the first to back a challenge" },
  { id: "cloud-pusher", name: "Cloud pusher", how: "Make the pledge that takes a pot to its goal" },
  { id: "good-harvest", name: "Good harvest", how: "Back 3 challenges that were completed" },
  { id: "wide-garden", name: "Wide garden", how: "Back challenges in 3 different games" },
  { id: "good-cause", name: "Good cause", how: "Back a charity stream challenge" },
  { id: "matchmaker", name: "Matchmaker", how: "Back a collab between two climbers" },
  { id: "regular", name: "Regular", how: "Pledge three days in a row" },
  { id: "money-back", name: "Money back", how: "Get a pledge refunded after a missed challenge" },
  { id: "idea-planter", name: "Idea planter", how: "Have a climber open a challenge you suggested" },
  { id: "talent-scout", name: "Talent scout", how: "Back 3 different climbers" },
  { id: "hat-trick", name: "Hat-trick", how: "Be the first to back 3 challenges" },
  { id: "skyline", name: "Skyline", how: "Take 3 pots to their goal" },
  { id: "seasoned", name: "Seasoned", how: "Back 10 challenges" },
  { id: "bumper-crop", name: "Bumper crop", how: "Back 10 challenges that were completed" },
  { id: "evergreen", name: "Evergreen", how: "Pledge seven days in a row" },
] as const;

const XP = { backed: 10, grown: 15, firstIn: 5, cloudPush: 10 } as const;

export interface Badge {
  id: string;
  name: string;
  how: string;
  earned: boolean;
}

export interface PlanterStats {
  xp: number;
  level: { index: number; name: string; floor: number; next?: { name: string; at: number } };
  /** Days in a row with at least one pledge, counting today or yesterday as the latest. */
  streakDays: number;
  backed: number;
  grown: number;
  firstIn: number;
  cloudPushes: number;
  streamersBacked: number;
  badges: Badge[];
}

const DAY_MS = 24 * 60 * 60_000;

export function planterStats(fan: User, now = Date.now()): PlanterStats {
  const mine = db().pledges.filter((p) => p.userId === fan.id);
  const challengeIds = [...new Set(mine.map((p) => p.challengeId))];
  const challenges = challengeIds.flatMap((id) => db().challenges.find((c) => c.id === id) ?? []);
  const grown = challenges.filter((c) => c.status === "paid").length;

  let firstIn = 0;
  let cloudPushes = 0;
  let causes = 0;
  let collabs = 0;
  for (const c of challenges) {
    const all = db().pledges.filter((p) => p.challengeId === c.id).sort((a, b) => a.createdAt - b.createdAt);
    if (all[0]?.userId === fan.id) firstIn++;
    // The pledge that carried the pot past its goal.
    let running = 0;
    for (const p of all) {
      const before = running;
      running += p.amountMicro;
      if (before < c.goalMicro && running >= c.goalMicro) {
        if (p.userId === fan.id) cloudPushes++;
        break;
      }
    }
    if (c.splits?.some((s) => s.kind === "cause")) causes++;
    if (c.splits?.some((s) => s.kind === "guest")) collabs++;
  }

  const days = new Set(mine.map((p) => Math.floor(p.createdAt / DAY_MS)));
  const today = Math.floor(now / DAY_MS);
  let streakDays = 0;
  for (let day = days.has(today) ? today : today - 1; days.has(day); day--) streakDays++;

  const streamersBacked = new Set(challenges.map((c) => c.streamerId)).size;
  const games = new Set(challenges.map((c) => c.gameId)).size;
  const xp = challenges.length * XP.backed + grown * XP.grown + firstIn * XP.firstIn + cloudPushes * XP.cloudPush;
  const index = LEVELS.reduce((best, level, i) => (xp >= level.at ? i : best), 0);
  const next = LEVELS[index + 1];

  const earned: Record<string, boolean> = {
    "first-bean": challenges.length >= 1,
    "early-bird": firstIn >= 1,
    "cloud-pusher": cloudPushes >= 1,
    "good-harvest": grown >= 3,
    "wide-garden": games >= 3,
    "good-cause": causes >= 1,
    "matchmaker": collabs >= 1,
    "regular": streakDays >= 3,
    "money-back": mine.some((p) => p.refunded),
    "idea-planter": db().suggestions.some((s) => s.userId === fan.id && s.status === "used"),
    "talent-scout": streamersBacked >= 3,
    "hat-trick": firstIn >= 3,
    "skyline": cloudPushes >= 3,
    "seasoned": challenges.length >= 10,
    "bumper-crop": grown >= 10,
    "evergreen": streakDays >= 7,
  };
  const badges: Badge[] = BADGE_LIST.map((b) => ({ ...b, earned: Boolean(earned[b.id]) }));

  return {
    xp,
    level: { index, name: LEVELS[index]!.name, floor: LEVELS[index]!.at, ...(next ? { next: { name: next.name, at: next.at } } : {}) },
    streakDays,
    backed: challenges.length,
    grown,
    firstIn,
    cloudPushes,
    streamersBacked,
    badges,
  };
}

/** A badge by id, for its public metadata. */
export function badgeInfo(id: string): { id: string; name: string; how: string } | undefined {
  return BADGE_LIST.find((b) => b.id === id);
}
