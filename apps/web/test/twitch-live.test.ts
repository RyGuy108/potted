import { beforeEach, describe, expect, it } from "vitest";
import { resetTwitchCache } from "../src/lib/twitch";
import { type TwitchLiveStream, fillFromTwitch, liveOnTwitch, pickBoard, resetTwitchLive } from "../src/lib/twitch-live";
import { resetForTests } from "../src/lib/store";

const env = { TWITCH_CLIENT_ID: "id", TWITCH_CLIENT_SECRET: "secret" };
const s = (login: string, viewers: number, gameName = "Chess"): TwitchLiveStream => ({
  login,
  userId: `id-${login}`,
  displayName: login,
  title: `${login} live`,
  gameName,
  viewers,
  url: `https://www.twitch.tv/${login}`,
  thumbnail: `https://static-cdn.jtvnw.net/previews-ttv/live_user_${login}-640x360.jpg`,
});
const sizes = { top: 2, perGame: 2 };

beforeEach(() => {
  resetForTests();
  resetTwitchCache();
  resetTwitchLive();
});

/** A fake Twitch: categories by id, streams per category, the overall top list, and content labels by login. */
function fakeTwitch(opts: {
  games: { id: string; name: string }[];
  streams: Record<string, { login: string; viewers: number; title?: string; tags?: string[] }[]>;
  top: { login: string; viewers: number; game: string }[];
  labels?: Record<string, string[]>;
}) {
  const calls: string[] = [];
  const fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (url.startsWith("https://id.twitch.tv")) return Response.json({ access_token: "tok", expires_in: 3600 });
    if (url.includes("/games?")) return Response.json({ data: opts.games });
    if (url.includes("/channels?")) {
      const ids = [...new URL(url).searchParams.getAll("broadcaster_id")];
      return Response.json({
        data: ids.map((id) => ({ broadcaster_id: id, content_classification_labels: opts.labels?.[id.replace("id-", "")] ?? [] })),
      });
    }
    const row = (login: string, viewers: number, game: string, title = "hi", tags: string[] = []) => ({
      user_id: `id-${login}`,
      user_login: login,
      user_name: login.toUpperCase(),
      title,
      game_name: game,
      viewer_count: viewers,
      type: "live",
      tags,
      thumbnail_url: `https://static-cdn.jtvnw.net/previews-ttv/live_user_${login}-{width}x{height}.jpg`,
    });
    const gameId = new URL(url).searchParams.get("game_id");
    if (!gameId) return Response.json({ data: opts.top.map((t) => row(t.login, t.viewers, t.game)) });
    const game = opts.games.find((g) => g.id === gameId)!;
    return Response.json({ data: (opts.streams[gameId] ?? []).map((t) => row(t.login, t.viewers, game.name, t.title, t.tags)) });
  }) as typeof globalThis.fetch;
  return { calls, deps: { fetch, env, now: () => 1_000_000 } };
}

describe("live on Twitch", () => {
  it("fills the most watched row first, then each game's row, showing each channel once", () => {
    const board = pickBoard(
      [s("big", 90000, "Just Chatting"), s("chessbig", 50000), s("third", 40000)],
      [
        { gameId: "chess", name: "Chess", streams: [s("chessbig", 50000), s("c1", 900), s("c2", 800), s("c3", 700)] },
        { gameId: "music", name: "Music", streams: [] },
      ],
      new Set(["c2"]),
      sizes,
    );
    expect(board.top.map((x) => x.login)).toEqual(["big", "chessbig"]);
    expect(board.rows).toHaveLength(1);
    expect(board.rows[0]!.streams.map((x) => x.login)).toEqual(["c1", "c3"]);
  });

  it("builds a row for each Potted game from its Twitch categories, keeping only real speedruns", async () => {
    const { deps } = fakeTwitch({
      games: [
        { id: "1", name: "Chess" },
        { id: "2", name: "Minecraft" },
        { id: "3", name: "Super Mario 64" },
      ],
      streams: {
        "1": [{ login: "magnus", viewers: 30 }],
        "2": [{ login: "builder", viewers: 50 }, { login: "runner", viewers: 40, title: "any% speedrun PB" }],
        "3": [{ login: "casual", viewers: 70 }, { login: "starrun", viewers: 60, tags: ["Speedrun"] }],
      },
      top: [{ login: "famous", viewers: 99999, game: "Just Chatting" }],
    });
    const board = await liveOnTwitch({ top: 4, perGame: 4 }, deps);
    expect(board.top.map((x) => x.displayName)).toEqual(["FAMOUS"]);
    const byGame = Object.fromEntries(board.rows.map((r) => [r.gameId, r.streams.map((x) => x.login)]));
    expect(byGame).toEqual({ chess: ["magnus"], speedrun: ["starrun", "runner"], minecraft: ["builder"] });
    expect(board.top[0]!.url).toBe("https://www.twitch.tv/famous");
    expect(board.top[0]!.thumbnail).toBe("https://static-cdn.jtvnw.net/previews-ttv/live_user_famous-640x360.jpg?t=16");
  });

  it("leaves out gambling and other flagged channels and fills their places", async () => {
    const { deps } = fakeTwitch({
      games: [{ id: "1", name: "Chess" }],
      streams: { "1": [{ login: "a", viewers: 3 }, { login: "b", viewers: 2 }, { login: "c", viewers: 1 }] },
      top: [
        { login: "casino", viewers: 900, game: "Just Chatting" },
        { login: "slotsguy", viewers: 800, game: "Slots" },
        { login: "ok", viewers: 700, game: "Just Chatting" },
      ],
      labels: { casino: ["Gambling"], a: ["SexualThemes"] },
    });
    const board = await liveOnTwitch({ top: 2, perGame: 2 }, deps);
    expect(board.top.map((x) => x.login)).toEqual(["ok"]);
    expect(board.rows[0]!.streams.map((x) => x.login)).toEqual(["b", "c"]);
  });

  it("reads Twitch's directory once per couple of minutes", async () => {
    const { calls, deps } = fakeTwitch({
      games: [{ id: "1", name: "Chess" }],
      streams: { "1": [{ login: "a", viewers: 3 }] },
      top: [{ login: "t", viewers: 9, game: "Music" }],
    });
    await liveOnTwitch(undefined, deps);
    await liveOnTwitch(undefined, deps);
    expect(calls.filter((u) => u.includes("/streams?"))).toHaveLength(2);
    expect(calls.filter((u) => u.includes("/channels?"))).toHaveLength(1);
  });

  it("is off without Twitch keys, when switched off, or when Twitch fails", async () => {
    const empty = { top: [], rows: [] };
    expect(await liveOnTwitch(undefined, { fetch: globalThis.fetch, env: {}, now: Date.now })).toEqual(empty);
    expect(await liveOnTwitch(undefined, { fetch: globalThis.fetch, env: { ...env, POTTED_TWITCH_LIVE: "off" }, now: Date.now })).toEqual(empty);
    const failing = (async () => new Response("no", { status: 500 })) as typeof globalThis.fetch;
    expect(await liveOnTwitch(undefined, { fetch: failing, env, now: Date.now })).toEqual(empty);
  });

  it("tops up rows from the fan's games, then the rest, using each channel once", () => {
    const board = {
      top: [s("big", 90000, "Just Chatting"), s("big2", 80000, "Just Chatting")],
      rows: [
        { gameId: "chess", name: "Chess", streams: [s("c1", 900), s("c2", 800)] },
        { gameId: "fortnite", name: "Fortnite", streams: [s("f1", 5000, "Fortnite"), s("f2", 4000, "Fortnite")] },
        { gameId: "music", name: "Music", streams: [s("m1", 300, "Music")] },
      ],
    };
    const used = new Set<string>();
    expect(fillFromTwitch(board, { want: 3, used, games: ["chess"] }).map((x) => x.login)).toEqual(["c1", "c2", "f1"]);
    expect(fillFromTwitch(board, { want: 2, used, topFirst: true }).map((x) => x.login)).toEqual(["big", "big2"]);
    expect(fillFromTwitch(board, { want: 5, used }).map((x) => x.login)).toEqual(["m1", "f2"]);
    expect(fillFromTwitch(board, { want: 0, used: new Set() })).toEqual([]);
  });
});
