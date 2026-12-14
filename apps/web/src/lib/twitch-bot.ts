import { open, seal } from "./secret-box";
import { db, save } from "./store";

/**
 * The Potted bot's own Twitch sign-in. Twitch user tokens last about four
 * hours, so a token pasted into TWITCH_BOT_TOKEN stops working the same
 * day. Instead the bot account is connected once at /twitch-bot (or a
 * refresh token is given in TWITCH_BOT_REFRESH_TOKEN), the tokens are kept
 * sealed in the store, and the server refreshes them: when Twitch's hourly
 * validation shows under 20 minutes left, and when chat refuses the login.
 */

export const BOT_SCOPES = "chat:read chat:edit";
const ID = "https://id.twitch.tv/oauth2";
const REFRESH_BEFORE_MS = 20 * 60_000;

export interface TwitchBotRecord {
  login: string;
  /** Access and refresh token, sealed with secret-box. */
  tokens: string;
  expiresAt: number;
  refreshedAt: number;
}

type Tokens = { accessToken: string; refreshToken: string };
type Env = Record<string, string | undefined>;
export type BotDeps = { fetch: typeof fetch; env: Env; now: () => number };
const defaults = (): BotDeps => ({ fetch, env: process.env, now: Date.now });

/** The bot account's Twitch login, from TWITCH_BOT_USERNAME. */
export function botLogin(env: Env = process.env): string {
  return (env.TWITCH_BOT_USERNAME ?? "").trim().toLowerCase();
}

const aad = (login: string) => `twitch-bot:${login}`;

function record(env: Env = process.env): TwitchBotRecord | undefined {
  const r = db().twitchBot;
  return r && r.login === botLogin(env) ? r : undefined;
}

function storedTokens(env: Env = process.env): Tokens | undefined {
  const r = record(env);
  if (!r) return undefined;
  try {
    return JSON.parse(open(r.tokens, aad(r.login))) as Tokens;
  } catch {
    return undefined;
  }
}

function keep(login: string, tokens: Tokens, expiresIn: number, now: number): void {
  db().twitchBot = { login, tokens: seal(JSON.stringify(tokens), aad(login)), expiresAt: now + expiresIn * 1000, refreshedAt: now };
  save();
}

/** The token the chat connection logs in with: the kept one, or TWITCH_BOT_TOKEN until one is kept. */
export function botAccessToken(env: Env = process.env): string | undefined {
  return storedTokens(env)?.accessToken ?? (env.TWITCH_BOT_TOKEN?.replace(/^oauth:/, "") || undefined);
}

export function botHasToken(env: Env = process.env): boolean {
  return Boolean(botLogin(env) && botAccessToken(env));
}

function refreshTokenOf(env: Env): string | undefined {
  return storedTokens(env)?.refreshToken || env.TWITCH_BOT_REFRESH_TOKEN || undefined;
}

async function tokenRequest(body: Record<string, string>, deps: BotDeps) {
  const { TWITCH_CLIENT_ID: id, TWITCH_CLIENT_SECRET: secret } = deps.env;
  if (!id || !secret) throw new Error("TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET are needed for the bot's token");
  const res = await deps.fetch(`${ID}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: id, client_secret: secret, ...body }),
  });
  const t = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; message?: string };
  if (!res.ok || !t.access_token) throw new Error(`Twitch refused the bot's token (${res.status}${t.message ? `: ${t.message}` : ""})`);
  return { accessToken: t.access_token, refreshToken: t.refresh_token ?? "", expiresIn: t.expires_in ?? 14_400 };
}

/** Trades the refresh token for a new access token and keeps both. */
export async function refreshBotToken(deps: BotDeps = defaults()): Promise<string> {
  const login = botLogin(deps.env);
  const refresh = refreshTokenOf(deps.env);
  if (!login || !refresh) throw new Error("The Twitch bot has no refresh token; connect the bot account at /twitch-bot");
  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: refresh }, deps);
  keep(login, { accessToken: t.accessToken, refreshToken: t.refreshToken || refresh }, t.expiresIn, deps.now());
  return t.accessToken;
}

/**
 * Twitch asks apps to validate tokens at start and hourly. Refreshes when the
 * token is refused or has under 20 minutes left, if there is a refresh token.
 * Returns true when it fetched a new token.
 */
export async function checkBotToken(deps: BotDeps = defaults()): Promise<boolean> {
  const token = botAccessToken(deps.env);
  if (!token || !refreshTokenOf(deps.env)) return false;
  const res = await deps.fetch(`${ID}/validate`, { headers: { Authorization: `OAuth ${token}` } });
  if (res.ok) {
    const v = (await res.json().catch(() => ({}))) as { expires_in?: number };
    if ((v.expires_in ?? 0) * 1000 > REFRESH_BEFORE_MS) return false;
  } else if (res.status !== 401) {
    // Twitch is having trouble; try again at the next check.
    return false;
  }
  await refreshBotToken(deps);
  return true;
}

export function botAuthorizeUrl(redirectUri: string, state: string, env: Env = process.env): string {
  const q = new URLSearchParams({
    client_id: env.TWITCH_CLIENT_ID ?? "",
    redirect_uri: redirectUri,
    response_type: "code",
    scope: BOT_SCOPES,
    state,
    // Always show Twitch's sign-in, so the bot account is the one that signs in.
    force_verify: "true",
  });
  return `${ID}/authorize?${q}`;
}

export class WrongBotAccount extends Error {}

/** Finishes /twitch-bot's connect: only a sign-in as TWITCH_BOT_USERNAME with both chat scopes is kept. */
export async function connectBot(code: string, redirectUri: string, deps: BotDeps = defaults()): Promise<string> {
  const login = botLogin(deps.env);
  if (!login) throw new Error("Set TWITCH_BOT_USERNAME first");
  const t = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri }, deps);
  const res = await deps.fetch(`${ID}/validate`, { headers: { Authorization: `OAuth ${t.accessToken}` } });
  const v = (await res.json().catch(() => ({}))) as { login?: string; scopes?: string[] };
  if (!res.ok || String(v.login ?? "").toLowerCase() !== login) throw new WrongBotAccount(`Signed in as ${v.login ?? "someone else"}, not ${login}`);
  if (!BOT_SCOPES.split(" ").every((s) => v.scopes?.includes(s))) throw new Error("Twitch did not grant the chat permissions");
  keep(login, { accessToken: t.accessToken, refreshToken: t.refreshToken }, t.expiresIn, deps.now());
  return login;
}

/** What /twitch-bot shows. */
export function botSignIn(env: Env = process.env): { login: string; connected: boolean; refreshedAt?: number; envToken: boolean } {
  const r = storedTokens(env) ? record(env) : undefined;
  return { login: botLogin(env), connected: Boolean(r), refreshedAt: r?.refreshedAt, envToken: Boolean(env.TWITCH_BOT_TOKEN) };
}
