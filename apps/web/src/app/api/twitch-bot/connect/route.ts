import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { botAuthorizeUrl, botLogin } from "@/lib/twitch-bot";
import { publicBase } from "@/lib/url";

export const dynamic = "force-dynamic";

/** Sends the site owner to Twitch to sign in as the bot account. The state goes in a short-lived cookie. */
export async function GET() {
  const base = await publicBase();
  if (!botLogin() || !process.env.TWITCH_CLIENT_ID || !process.env.TWITCH_CLIENT_SECRET) return NextResponse.redirect(`${base}/twitch-bot?bot=not-set-up`);
  const state = randomBytes(16).toString("hex");
  (await cookies()).set("potted_twitch_bot", state, { httpOnly: true, secure: base.startsWith("https://"), sameSite: "lax", path: "/api/twitch-bot", maxAge: 600 });
  // Must match a redirect URL registered on the Twitch app exactly.
  return NextResponse.redirect(botAuthorizeUrl(`${base}/api/twitch-bot/callback`, state));
}
