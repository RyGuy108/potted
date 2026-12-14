import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { restartTwitchBot } from "@/lib/chat-bot";
import { connectBot, WrongBotAccount } from "@/lib/twitch-bot";
import { publicBase } from "@/lib/url";

export const dynamic = "force-dynamic";

function sameState(saved: string | undefined, got: string | null): boolean {
  if (!saved || !got) return false;
  const a = Buffer.from(saved);
  const b = Buffer.from(got);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Twitch sends the bot's sign-in back here. Only a sign-in as TWITCH_BOT_USERNAME is kept. */
export async function GET(request: Request) {
  const base = await publicBase();
  const back = (why: string) => NextResponse.redirect(`${base}/twitch-bot?bot=${why}`);
  const url = new URL(request.url);
  const jar = await cookies();
  const saved = jar.get("potted_twitch_bot")?.value;
  jar.delete({ name: "potted_twitch_bot", path: "/api/twitch-bot" });
  if (url.searchParams.get("error")) return back("declined");
  const code = url.searchParams.get("code");
  if (!code || !sameState(saved, url.searchParams.get("state"))) return back("failed");
  try {
    await connectBot(code, `${base}/api/twitch-bot/callback`);
    restartTwitchBot();
    return back("connected");
  } catch (error) {
    console.warn("[chat-bot] bot connect:", error instanceof Error ? error.message : error);
    return back(error instanceof WrongBotAccount ? "wrong-account" : "failed");
  }
}
