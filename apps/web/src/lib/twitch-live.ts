import { type Deps, defaults, helix, twitchConfigured } from "./twitch";
import { listStreamers, settingsOf } from "./service";

/**
 * "Live on Twitch" on Browse: streams live right now on Twitch in the games
 * and stream types Potted runs challenges for, from channels that have not
 * joined Potted. It shows only what Twitch's public directory shows (name,
 * title, game, viewers) and links out to the channel on Twitch. No player,
 * no thumbnails, no pages or pledges in their name: those wait until the
 * streamer joins and links their channel.
 *
 * POTTED_TWITCH_LIVE=off hides it. Otherwise it is on wherever the Twitch
 * keys are set.
 */

export interface TwitchLiveStream {
  login: string;
  displayName: string;
  title: string;
  gameName: string;
  viewers: number;
  url: string;
}

/** Twitch's category names for Potted's games and stream types. */
export const TWITCH_CATEGORIES = [
  "Chess",
  "Brawl Stars",
  "Fortnite",
  "Minecraft",
  "Grand Theft Auto VI",
  "Celeste",
  "Food & Drink",
  "Music",
  "Art",
  "Fitness & Health",
  "Software and Game Development",
] as const;

const CACHE_MS = 2 * 60_000;
const GAME_IDS_MS = 24 * 60 * 60_000;
const PER_CATEGORY = 3;

let gameIds: { at: number; ids: { id: string; name: string }[] } | null = null;
let cached: { at: number; byCategory: TwitchLiveStream[][] } | null = null;

export function twitchLiveOn(env: Record<string, string | undefined> = process.env): boolean {
  return env.POTTED_TWITCH_LIVE !== "off" && twitchConfigured(env);
}

/** Twitch channels already linked to a Potted climber, which Browse lists as Potted streams instead. */
function linkedChannels(): Set<string> {
  return new Set(listStreamers().map((s) => settingsOf(s).twitchChannel.trim().toLowerCase()).filter(Boolean));
}

/**
 * Picks the streams to show: a few from each category, taking turns so one
 * big category can't fill the row, then by viewers. Channels on Potted are
 * left out.
 */
export function pickLive(byCategory: TwitchLiveStream[][], linked: Set<string>, limit: number): TwitchLiveStream[] {
  const seen = new Set<string>();
  const out: TwitchLiveStream[] = [];
  const queues = byCategory.map((list) => [...list].sort((a, b) => b.viewers - a.viewers));
  while (out.length < limit && queues.some((q) => q.length > 0)) {
    for (const q of queues) {
      const next = q.shift();
      if (!next || seen.has(next.login) || linked.has(next.login)) continue;
      seen.add(next.login);
      out.push(next);
      if (out.length >= limit) break;
    }
  }
  return out.sort((a, b) => b.viewers - a.viewers);
}

/** Live Twitch streams for Browse, or [] when it is off or Twitch did not answer. */
export async function liveOnTwitch(limit = 8, deps: Deps = defaults()): Promise<TwitchLiveStream[]> {
  if (!twitchLiveOn(deps.env)) return [];
  if (cached && deps.now() - cached.at < CACHE_MS) return pickLive(cached.byCategory, linkedChannels(), limit);
  try {
    if (!gameIds || deps.now() - gameIds.at > GAME_IDS_MS) {
      const query = TWITCH_CATEGORIES.map((name) => `name=${encodeURIComponent(name)}`).join("&");
      gameIds = { at: deps.now(), ids: await helix<{ id: string; name: string }>(`games?${query}`, deps) };
    }
    const byCategory = await Promise.all(
      gameIds.ids.map(async (game) => {
        const streams = await helix<{ user_login: string; user_name: string; title: string; game_name: string; viewer_count: number; type: string }>(
          `streams?game_id=${game.id}&type=live&first=${PER_CATEGORY * 2}`,
          deps,
        );
        return streams
          .filter((s) => s.type === "live")
          .map((s) => ({
            login: s.user_login,
            displayName: s.user_name || s.user_login,
            title: s.title,
            gameName: s.game_name || game.name,
            viewers: s.viewer_count,
            url: `https://www.twitch.tv/${s.user_login}`,
          }))
          .slice(0, PER_CATEGORY);
      }),
    );
    cached = { at: deps.now(), byCategory };
    return pickLive(byCategory, linkedChannels(), limit);
  } catch (err) {
    console.warn("Twitch live list failed:", err instanceof Error ? err.message : err);
    return cached ? pickLive(cached.byCategory, linkedChannels(), limit) : [];
  }
}

/** For tests. */
export function resetTwitchLive(): void {
  gameIds = null;
  cached = null;
}
