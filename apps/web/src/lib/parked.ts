import { GAMES } from "@potted/core";

/**
 * Services kept in the code but switched off for the launch. Each one stays
 * off until POTTED_UNPARK names it (a comma list, or "all"), on top of
 * whatever keys or switches it needed before. See docs/parked.md.
 */
export const PARKED = [
  "x-posts",
  "brawlstars",
  "fortnite",
  "youtube-bot",
  "kick",
  "privy",
  "resend",
  "blinks",
  "badges",
  "charity-stream",
  "demo-seed",
] as const;

export type Parked = (typeof PARKED)[number];

type Env = Record<string, string | undefined>;

/** True when POTTED_UNPARK turns this service back on. */
export function unparked(name: Parked, env: Env = process.env): boolean {
  const list = (env.POTTED_UNPARK ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes("all") || list.includes(name);
}

/** Games whose new challenges and ideas are paused while parked. Existing ones still settle. */
const PARKED_GAMES: readonly string[] = ["brawlstars", "fortnite"] satisfies Parked[];

export function gameParked(gameId: string, env: Env = process.env): boolean {
  return PARKED_GAMES.includes(gameId) && !unparked(gameId as Parked, env);
}

/** Ids of the games hidden from pickers right now. */
export function parkedGames(env: Env = process.env): string[] {
  return PARKED_GAMES.filter((id) => gameParked(id, env));
}

/** The games a streamer can start new challenges in. */
export function offeredGames(env: Env = process.env) {
  return GAMES.filter((g) => !gameParked(g.id, env));
}
