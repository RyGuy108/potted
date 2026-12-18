import { type Challenge, GAMES, formatUsd, tierOf } from "@potted/core";

export const STATUS_LABEL: Record<Challenge["status"], string> = {
  open: "Open for pledges",
  locked: "Attempt in progress",
  paid: "Paid out",
  failed: "Refunded",
};

export function gameOf(challenge: Pick<Challenge, "gameId">) {
  return GAMES.find((g) => g.id === challenge.gameId) ?? GAMES[GAMES.length - 1]!;
}

/** The actual game's name where the challenge names one (a Steam game, a clip-checked game), else the stream type's. */
export function gameNameOf(challenge: Pick<Challenge, "gameId" | "condition">): string {
  const c = challenge.condition;
  if (c.kind === "steam" && c.gameName) return c.gameName;
  if (c.kind === "optimistic" && c.game && challenge.gameId !== "gta6") return c.game;
  return gameOf(challenge).name;
}

/** The split in words: who shares a successful pot, and what the host keeps. */
export function splitText(challenge: Challenge): string {
  const splits = challenge.splits ?? [];
  const host = 100 - splits.reduce((sum, s) => sum + s.pct, 0);
  return [...splits.map((s) => `${s.kind === "guest" ? `Collab with ${s.name}` : `For ${s.name}`} ${s.pct}%`), `host keeps ${host}%`].join(" · ");
}

/** The up-front share in words, or nothing when there is none. */
export function upfrontText(challenge: Challenge, name?: string): string | null {
  const pct = challenge.upfrontPct ?? 0;
  if (pct === 0) return null;
  const who = name ?? "the climber";
  return challenge.upfrontPaidMicro !== undefined
    ? `${formatUsd(challenge.upfrontPaidMicro)} went to ${who} when the attempt started. The rest pays out only on completion; a miss returns it to fans.`
    : `${pct}% of the pot goes to ${who} when the attempt starts. The other ${100 - pct}% pays out only if it is completed; on a miss you get that part back.`;
}

/** The up-front share as a short note for a ticket, or nothing when there is none. */
export function upfrontNote(challenge: Challenge): string | null {
  const pct = challenge.upfrontPct ?? 0;
  if (pct === 0) return null;
  return challenge.upfrontPaidMicro !== undefined
    ? `${formatUsd(challenge.upfrontPaidMicro)} paid up front · only the rest comes back on a miss`
    : `${pct}% paid up front · only ${100 - pct}% comes back on a miss`;
}

export function tierLabel(challenge: Challenge): string {
  return tierOf(challenge.condition.kind) === "data" ? "Data-verified" : "Clip + dispute window";
}

/** How long ago, as "3h ago". Relative, so a server in another time zone can't shift the day. */
export function timeAgo(at: number, now = Date.now()): string {
  const mins = Math.round((now - at) / 60_000);
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  const hours = Math.round(mins / 60);
  return hours < 48 ? `${hours}h ago` : `${Math.round(hours / 24)}d ago`;
}

/** The absolute moment in UTC, as "Dec 13, 2026, 21:04 UTC", so the server's time zone can't shift it. */
export function utcStamp(at: number): string {
  const d = new Date(at).toLocaleString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return `${d} UTC`;
}

/** The day in UTC, as "Dec 13, 2026", so the server's time zone can't shift it. */
export function utcDay(at: number): string {
  return new Date(at).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
}

export function clock(ms: number): string {
  return new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

/** Which data adapters have the keys they need. */
export function adapterStatus(): Record<string, string | null> {
  return {
    lichess: null,
    brawlstars: process.env.BRAWLSTARS_API_KEY ? null : "Needs BRAWLSTARS_API_KEY in .env.local",
    fortnite: process.env.FORTNITE_API_KEY ? null : "Needs FORTNITE_API_KEY in .env.local",
    steam: process.env.STEAM_API_KEY ? null : "Needs STEAM_API_KEY in .env.local",
    optimistic: null,
  };
}

/** Challenges grouped by game name, biggest group first. */
export function groupByGame(list: Challenge[]): [string, Challenge[]][] {
  const groups = new Map<string, Challenge[]>();
  for (const c of list) {
    const name = gameOf(c).name;
    groups.set(name, [...(groups.get(name) ?? []), c]);
  }
  return [...groups.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
}
