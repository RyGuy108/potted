import { beforeEach, describe, expect, it } from "vitest";
import { resetTwitchCache } from "../src/lib/twitch";
import { type TwitchLiveStream, liveOnTwitch, pickLive, resetTwitchLive } from "../src/lib/twitch-live";
import { resetForTests } from "../src/lib/store";

const env = { TWITCH_CLIENT_ID: "id", TWITCH_CLIENT_SECRET: "secret" };
const s = (login: string, viewers: number, gameName = "Chess"): TwitchLiveStream => ({
  login,
  displayName: login,
  title: `${login} live`,
  gameName,
  viewers,
  url: `https://www.twitch.tv/${login}`,
});

beforeEach(() => {
  resetForTests();
  resetTwitchCache();
  resetTwitchLive();
});

describe("live on Twitch", () => {
  it("takes turns across categories so one big game can't fill the row", () => {
    const fortnite = [s("a", 90000, "Fortnite"), s("b", 80000, "Fortnite"), s("c", 70000, "Fortnite")];
    const chess = [s("d", 900), s("e", 800)];
    const picked = pickLive([fortnite, chess], new Set(), 3).map((x) => x.login);
    expect(picked).toEqual(["a", "b", "d"]);
  });

  it("leaves out channels already on Potted and repeats", () => {
    const picked = pickLive([[s("a", 5), s("b", 4)], [s("a", 5), s("c", 3)]], new Set(["b"]), 10).map((x) => x.login);
    expect(picked).toEqual(["a", "c"]);
  });

  it("reads Twitch's directory once per couple of minutes", async () => {
    const calls: string[] = [];
    const fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.startsWith("https://id.twitch.tv")) return Response.json({ access_token: "tok", expires_in: 3600 });
      if (url.includes("/games?")) return Response.json({ data: [{ id: "1", name: "Chess" }, { id: "2", name: "Minecraft" }] });
      const game = url.includes("game_id=1") ? "Chess" : "Minecraft";
      return Response.json({
        data: [{ user_login: `${game.toLowerCase()}fan`, user_name: `${game}Fan`, title: "hi", game_name: game, viewer_count: game === "Chess" ? 10 : 20, type: "live" }],
      });
    }) as typeof globalThis.fetch;
    const deps = { fetch, env, now: () => 1_000_000 };
    const live = await liveOnTwitch(8, deps);
    expect(live.map((x) => x.displayName)).toEqual(["MinecraftFan", "ChessFan"]);
    expect(live[0]!.url).toBe("https://www.twitch.tv/minecraftfan");
    await liveOnTwitch(8, deps);
    expect(calls.filter((u) => u.includes("/streams?"))).toHaveLength(2);
  });

  it("is off without Twitch keys, when switched off, or when Twitch fails", async () => {
    expect(await liveOnTwitch(8, { fetch: globalThis.fetch, env: {}, now: Date.now })).toEqual([]);
    expect(await liveOnTwitch(8, { fetch: globalThis.fetch, env: { ...env, POTTED_TWITCH_LIVE: "off" }, now: Date.now })).toEqual([]);
    const failing = (async () => new Response("no", { status: 500 })) as typeof globalThis.fetch;
    expect(await liveOnTwitch(8, { fetch: failing, env, now: Date.now })).toEqual([]);
  });
});
