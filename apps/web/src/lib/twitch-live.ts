import { GAMES } from "@potted/core";
import { type Deps, defaults, helix, twitchConfigured } from "./twitch";
import { listStreamers, settingsOf } from "./service";

/**
 * "Live on Twitch" on Browse: streams live right now on Twitch from channels
 * that have not joined Potted. One row of Twitch's most watched streams
 * overall, then a row for each Potted game and stream type. It shows only
 * what Twitch's public directory shows (name, title, game, viewers) and links
 * out to the channel on Twitch, with Twitch's own live preview picture. No
 * player, no pages or pledges in their name: those wait until the streamer
 * joins and links their channel.
 *
 * POTTED_TWITCH_LIVE=off hides it. Otherwise it is on wherever the Twitch
 * keys are set.
 */

export interface TwitchLiveStream {
  login: string;
  userId: string;
  displayName: string;
  title: string;
  gameName: string;
  viewers: number;
  url: string;
  /** Twitch's live preview picture of the stream, 640 by 360. */
  thumbnail: string;
}

export interface TwitchLiveRow {
  /** The Potted game id the row is for. */
  gameId: string;
  name: string;
  streams: TwitchLiveStream[];
}

export interface TwitchLiveBoard {
  /** Twitch's most watched live streams right now, in any category. */
  top: TwitchLiveStream[];
  /** One row per Potted game or stream type that has someone live. */
  rows: TwitchLiveRow[];
}

const EMPTY: TwitchLiveBoard = { top: [], rows: [] };

/**
 * Twitch's category names for each Potted game and stream type. A row whose
 * categories are broader than the stream type (speedruns) keeps only streams
 * tagged or titled with `match`.
 */
export const TWITCH_FOR_GAME: Record<string, { categories: string[]; match?: RegExp }> = {
  chess: { categories: ["Chess"] },
  brawlstars: { categories: ["Brawl Stars"] },
  fortnite: { categories: ["Fortnite"] },
  steam: { categories: ["Counter-Strike", "Dota 2", "Baldur's Gate 3"] },
  twitch: { categories: ["Just Chatting"] },
  gta6: { categories: ["Grand Theft Auto VI", "Grand Theft Auto V"] },
  speedrun: { categories: ["Super Mario 64", "Celeste", "Hollow Knight", "Minecraft"], match: /speed ?run/i },
  minecraft: { categories: ["Minecraft"] },
  fitness: { categories: ["Fitness & Health"] },
  cooking: { categories: ["Food & Drink"] },
  music: { categories: ["Music"] },
  art: { categories: ["Art", "Makers & Crafting"] },
  study: { categories: ["Software and Game Development", "Science & Technology"] },
  other: { categories: ["IRL", "Travel & Outdoors"] },
};

/** Formats a viewer count: 950, 12.4K, 1.2M. */
export function viewerCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(n);
}

/** Content labels and categories Potted doesn't send fans to. */
const BLOCKED_LABELS = new Set(["Gambling", "SexualThemes", "DrugsIntoxication", "ViolentGraphic"]);
const BLOCKED_CATEGORIES = new Set(["slots", "virtual casino", "pools, hot tubs, and beaches"]);

const CACHE_MS = 2 * 60_000;
const LABELS_MS = 10 * 60_000;
const GAME_IDS_MS = 24 * 60 * 60_000;

interface RawStream extends TwitchLiveStream {
  tags: string[];
}

interface Directory {
  at: number;
  top: RawStream[];
  /** Live streams by Twitch category name, lower case. */
  byCategory: Map<string, RawStream[]>;
}

let gameIds: { at: number; ids: { id: string; name: string }[] } | null = null;
let directory: Directory | null = null;
const labels = new Map<string, { at: number; blocked: boolean }>();

export function twitchLiveOn(env: Record<string, string | undefined> = process.env): boolean {
  return env.POTTED_TWITCH_LIVE !== "off" && twitchConfigured(env);
}

/** Twitch channels already linked to a Potted climber, which Browse lists as Potted streams instead. */
function linkedChannels(): Set<string> {
  return new Set(listStreamers().map((s) => settingsOf(s).twitchChannel.trim().toLowerCase()).filter(Boolean));
}

/**
 * Picks the board: the most watched first, then each Potted game's row.
 * A channel shows once, channels in `skip` are left out, and each row is
 * sorted by viewers.
 */
export function pickBoard(
  top: TwitchLiveStream[],
  byGame: { gameId: string; name: string; streams: TwitchLiveStream[] }[],
  skip: Set<string>,
  sizes: { top: number; perGame: number },
): TwitchLiveBoard {
  const seen = new Set(skip);
  const take = (list: TwitchLiveStream[], limit: number) => {
    const out: TwitchLiveStream[] = [];
    for (const stream of [...list].sort((a, b) => b.viewers - a.viewers)) {
      if (out.length >= limit) break;
      if (seen.has(stream.login)) continue;
      seen.add(stream.login);
      out.push(stream);
    }
    return out;
  };
  const picked = take(top, sizes.top);
  const rows = byGame
    .map((row) => ({ gameId: row.gameId, name: row.name, streams: take(row.streams, sizes.perGame) }))
    .filter((row) => row.streams.length > 0);
  return { top: picked, rows };
}

interface HelixStream {
  user_id: string;
  user_login: string;
  user_name: string;
  title: string;
  game_name: string;
  viewer_count: number;
  type: string;
  tags: string[] | null;
  thumbnail_url: string;
}

function toStream(s: HelixStream, at: number): RawStream {
  return {
    login: s.user_login,
    userId: s.user_id,
    displayName: s.user_name || s.user_login,
    title: s.title,
    gameName: s.game_name,
    viewers: s.viewer_count,
    url: `https://www.twitch.tv/${s.user_login}`,
    // Twitch caches previews; the stamp asks for a fresh frame each time the list is read.
    thumbnail: `${(s.thumbnail_url ?? "").replace("{width}", "640").replace("{height}", "360")}?t=${Math.floor(at / 60_000)}`,
    tags: s.tags ?? [],
  };
}

async function readDirectory(deps: Deps): Promise<Directory> {
  if (!gameIds || deps.now() - gameIds.at > GAME_IDS_MS) {
    const names = [...new Set(Object.values(TWITCH_FOR_GAME).flatMap((g) => g.categories))];
    const query = names.map((name) => `name=${encodeURIComponent(name)}`).join("&");
    gameIds = { at: deps.now(), ids: await helix<{ id: string; name: string }>(`games?${query}`, deps) };
  }
  // Speedrun categories are read deeper, since only some of their streams are runs.
  const deep = new Set(Object.values(TWITCH_FOR_GAME).filter((g) => g.match).flatMap((g) => g.categories.map((c) => c.toLowerCase())));
  const [top, ...lists] = await Promise.all([
    helix<HelixStream>("streams?type=live&first=40", deps),
    ...gameIds.ids.map((game) => helix<HelixStream>(`streams?game_id=${game.id}&type=live&first=${deep.has(game.name.toLowerCase()) ? 100 : 20}`, deps)),
  ]);
  const live = (list: HelixStream[]) => list.filter((s) => s.type === "live" && !BLOCKED_CATEGORIES.has((s.game_name ?? "").toLowerCase())).map((s) => toStream(s, deps.now()));
  const byCategory = new Map<string, RawStream[]>();
  gameIds.ids.forEach((game, i) => byCategory.set(game.name.toLowerCase(), live(lists[i] ?? [])));
  return { at: deps.now(), top: live(top ?? []), byCategory };
}

function rowsFrom(dir: Directory): { gameId: string; name: string; streams: RawStream[] }[] {
  return GAMES.filter((game) => TWITCH_FOR_GAME[game.id]).map((game) => {
    const { categories, match } = TWITCH_FOR_GAME[game.id]!;
    const streams = categories
      .flatMap((name) => dir.byCategory.get(name.toLowerCase()) ?? [])
      .filter((s) => !match || match.test(s.title) || s.tags.some((t) => match.test(t)));
    return { gameId: game.id, name: game.name, streams };
  });
}

/** Looks up the content labels of channels not checked in the last ten minutes. */
async function checkLabels(streams: TwitchLiveStream[], deps: Deps): Promise<void> {
  const unknown = [...new Set(streams.map((s) => s.userId))].filter((id) => {
    const hit = labels.get(id);
    return !hit || deps.now() - hit.at > LABELS_MS;
  });
  for (let i = 0; i < unknown.length; i += 100) {
    const ids = unknown.slice(i, i + 100);
    const channels = await helix<{ broadcaster_id: string; content_classification_labels: string[] | null }>(
      `channels?${ids.map((id) => `broadcaster_id=${encodeURIComponent(id)}`).join("&")}`,
      deps,
    );
    const found = new Map(channels.map((c) => [c.broadcaster_id, c.content_classification_labels ?? []]));
    // A channel Twitch didn't describe stays hidden until the next look.
    for (const id of ids) {
      const ccl = found.get(id);
      labels.set(id, { at: deps.now(), blocked: !ccl || ccl.some((l) => BLOCKED_LABELS.has(l)) });
    }
  }
}

/** Live Twitch streams for Browse, or an empty board when it is off or Twitch did not answer. */
export async function liveOnTwitch(sizes = { top: 8, perGame: 6 }, deps: Deps = defaults()): Promise<TwitchLiveBoard> {
  if (!twitchLiveOn(deps.env)) return EMPTY;
  try {
    if (!directory || deps.now() - directory.at >= CACHE_MS) directory = await readDirectory(deps);
    const rows = rowsFrom(directory);
    const skip = linkedChannels();
    // Pick, check the picks' content labels, and pick again without any that
    // are flagged, until every channel shown has been checked.
    for (let round = 0; round < 4; round++) {
      const board = pickBoard(directory.top, rows, skip, sizes);
      const shown = [...board.top, ...board.rows.flatMap((r) => r.streams)];
      await checkLabels(shown, deps);
      const flagged = shown.filter((s) => labels.get(s.userId)?.blocked !== false);
      if (flagged.length === 0) return board;
      for (const s of flagged) skip.add(s.login);
    }
    const board = pickBoard(directory.top, rows, skip, sizes);
    const clean = (list: TwitchLiveStream[]) => list.filter((s) => labels.get(s.userId)?.blocked === false);
    return { top: clean(board.top), rows: board.rows.map((r) => ({ ...r, streams: clean(r.streams) })).filter((r) => r.streams.length > 0) };
  } catch (err) {
    console.warn("Twitch live list failed:", err instanceof Error ? err.message : err);
    return EMPTY;
  }
}

/**
 * Live Twitch streams to top up a Browse row that has few pots: from the
 * fan's games first when given, else Twitch's most watched (topFirst) or the
 * game rows. Skips channels in `used` and adds the ones it picks, so a
 * channel fills one row only.
 */
export function fillFromTwitch(
  board: TwitchLiveBoard,
  opts: { want: number; used: Set<string>; games?: string[]; topFirst?: boolean },
): TwitchLiveStream[] {
  if (opts.want <= 0) return [];
  const games = new Set(opts.games ?? []);
  const fromGames = board.rows.filter((r) => games.has(r.gameId)).flatMap((r) => r.streams);
  const others = board.rows.filter((r) => !games.has(r.gameId));
  // Take turns across the other games so one game can't fill the row.
  const turns: TwitchLiveStream[] = [];
  for (let i = 0; others.some((r) => r.streams[i]); i++) for (const r of others) if (r.streams[i]) turns.push(r.streams[i]!);
  const order = opts.topFirst ? [...fromGames, ...board.top, ...turns] : [...fromGames, ...turns, ...board.top];
  const out: TwitchLiveStream[] = [];
  for (const s of order) {
    if (out.length >= opts.want) break;
    if (opts.used.has(s.login)) continue;
    opts.used.add(s.login);
    out.push(s);
  }
  return out;
}

/** For tests. */
export function resetTwitchLive(): void {
  gameIds = null;
  directory = null;
  labels.clear();
}
