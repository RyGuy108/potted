import { beforeEach, describe, expect, it } from "vitest";
import * as bot from "../src/lib/chat-bot";
import { db, resetForTests } from "../src/lib/store";
import { botAccessToken, botAuthorizeUrl, botSignIn, checkBotToken, connectBot, refreshBotToken, WrongBotAccount } from "../src/lib/twitch-bot";

const env = { TWITCH_BOT_USERNAME: "PottedBot", TWITCH_CLIENT_ID: "cid", TWITCH_CLIENT_SECRET: "csecret" };

/** A fake Twitch: tokens are handed out in turn, and validate reports what each token was given. */
function fakeTwitch(opts: { login?: string; expiresIn?: number; invalid?: string[] } = {}) {
  const calls: { url: string; body?: string; auth?: string }[] = [];
  let n = 0;
  const f = (async (url: string, init?: RequestInit) => {
    const auth = (init?.headers as Record<string, string> | undefined)?.Authorization;
    calls.push({ url, body: init?.body?.toString(), auth });
    if (url.endsWith("/token")) {
      n++;
      return Response.json({ access_token: `at${n}`, refresh_token: `rt${n}`, expires_in: 14_000 });
    }
    if (opts.invalid?.some((t) => auth === `OAuth ${t}`)) return Response.json({ status: 401, message: "invalid access token" }, { status: 401 });
    return Response.json({ login: opts.login ?? "pottedbot", scopes: ["chat:read", "chat:edit"], expires_in: opts.expiresIn ?? 10_000 });
  }) as unknown as typeof fetch;
  return { f, calls };
}

beforeEach(() => resetForTests());

describe("the Potted bot's Twitch sign-in", () => {
  it("asks Twitch for the chat scopes and always shows the sign-in", () => {
    const url = new URL(botAuthorizeUrl("https://potted.example/api/twitch-bot/callback", "s1", env));
    expect(url.searchParams.get("scope")).toBe("chat:read chat:edit");
    expect(url.searchParams.get("force_verify")).toBe("true");
  });

  it("keeps a sign-in as the bot account, sealed, and refuses any other account", async () => {
    const { f } = fakeTwitch();
    expect(await connectBot("code", "https://x/cb", { fetch: f, env, now: () => 1000 })).toBe("pottedbot");
    expect(botAccessToken(env)).toBe("at1");
    expect(db().twitchBot!.tokens).not.toContain("at1");
    expect(botSignIn(env)).toMatchObject({ login: "pottedbot", connected: true, refreshedAt: 1000 });
    const other = fakeTwitch({ login: "someoneelse" });
    await expect(connectBot("code", "https://x/cb", { fetch: other.f, env, now: () => 2000 })).rejects.toBeInstanceOf(WrongBotAccount);
    expect(botAccessToken(env)).toBe("at1");
    // A different bot named on the server does not use the old account's tokens.
    expect(botAccessToken({ ...env, TWITCH_BOT_USERNAME: "otherbot" })).toBeUndefined();
  });

  it("refreshes only when the token is refused or nearly out, and keeps the new refresh token", async () => {
    const { f } = fakeTwitch();
    await connectBot("code", "https://x/cb", { fetch: f, env, now: () => 0 });
    expect(await checkBotToken({ fetch: f, env, now: () => 0 })).toBe(false);
    const soon = fakeTwitch({ expiresIn: 600 });
    expect(await checkBotToken({ fetch: soon.f, env, now: () => 0 })).toBe(true);
    expect(soon.calls.find((c) => c.url.endsWith("/token"))!.body).toContain("refresh_token=rt1");
    const dead = fakeTwitch({ invalid: ["at1"] });
    expect(await checkBotToken({ fetch: dead.f, env, now: () => 0 })).toBe(true);
    expect(dead.calls.find((c) => c.url.endsWith("/token"))!.body).toContain("refresh_token=rt1");
  });

  it("starts from TWITCH_BOT_REFRESH_TOKEN, and leaves a token with no refresh token alone", async () => {
    const { f } = fakeTwitch({ invalid: ["old"] });
    expect(await checkBotToken({ fetch: f, env: { ...env, TWITCH_BOT_TOKEN: "old" }, now: () => 0 })).toBe(false);
    expect(await refreshBotToken({ fetch: f, env: { ...env, TWITCH_BOT_TOKEN: "old", TWITCH_BOT_REFRESH_TOKEN: "seed" }, now: () => 0 })).toBe("at1");
    expect(botAccessToken({ ...env, TWITCH_BOT_TOKEN: "old" })).toBe("at1");
  });

  it("logs in with the current token after Twitch refuses the old one", async () => {
    let token = "old";
    let refreshed = 0;
    const sent: string[] = [];
    const socket = { send: (d: string) => sent.push(d), close() {}, onopen: null as null | (() => void), onmessage: null as null | ((e: { data: unknown }) => void), onclose: null };
    const chat = new bot.TwitchChat("PottedBot", () => token, () => {}, () => socket, async () => {
      refreshed++;
      token = "new";
    });
    chat.connect();
    socket.onopen!();
    expect(sent[0]).toBe("PASS oauth:old");
    socket.onmessage!({ data: ":tmi.twitch.tv NOTICE * :Login authentication failed\r\n" });
    await Promise.resolve();
    expect(refreshed).toBe(1);
    chat.connect();
    socket.onopen!();
    expect(sent.at(-2)).toBe("PASS oauth:new");
  });
});
