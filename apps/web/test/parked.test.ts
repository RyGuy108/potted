import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as actionsJson } from "../src/app/actions.json/route";
import { POST as causesStream } from "../src/app/api/webhooks/quicknode/causes/route";
import { compressedBadgesOn } from "../src/lib/badge-cnft";
import { youtubeConfigured } from "../src/lib/chat-bot";
import { demoSeedMode } from "../src/lib/demo-seed";
import { emailConfigured } from "../src/lib/email-auth";
import { kickConfigured } from "../src/lib/kick";
import { gameParked, offeredGames, PARKED, parkedGames, unparked } from "../src/lib/parked";
import { privyConfigured } from "../src/lib/privy";
import * as service from "../src/lib/service";
import { DEMO_STREAMER_ID, resetForTests } from "../src/lib/store";
import { autoPosting, postMoment } from "../src/lib/x-posts";

const saved = { ...process.env };
beforeEach(() => {
  resetForTests();
  delete process.env.POTTED_UNPARK;
});
afterEach(() => {
  process.env = { ...saved };
});

const keys = {
  NODE_ENV: "test",
  KICK_CLIENT_ID: "k",
  KICK_CLIENT_SECRET: "k",
  GOOGLE_CLIENT_ID: "g",
  GOOGLE_CLIENT_SECRET: "g",
  PRIVY_APP_ID: "p",
  PRIVY_APP_SECRET: "p",
  RESEND_API_KEY: "r",
  POTTED_BADGES: "compressed",
  BADGE_TREE: "t",
  BADGE_COLLECTION: "c",
} as NodeJS.ProcessEnv;

describe("parked services", () => {
  it("reads POTTED_UNPARK as a comma list or all", () => {
    expect(unparked("kick", {})).toBe(false);
    expect(unparked("kick", { POTTED_UNPARK: "blinks, Kick" })).toBe(true);
    expect(unparked("privy", { POTTED_UNPARK: "blinks,kick" })).toBe(false);
    expect(PARKED.every((name) => unparked(name, { POTTED_UNPARK: "all" }))).toBe(true);
  });

  it("keeps every parked service off even when its keys are set", () => {
    expect(kickConfigured(keys)).toBe(false);
    expect(youtubeConfigured(keys)).toBe(false);
    expect(privyConfigured(keys)).toBe(false);
    expect(compressedBadgesOn(keys)).toBe(false);
    expect(emailConfigured(keys)).toBe(false);
    // Brevo is not parked.
    expect(emailConfigured({ ...keys, BREVO_API_KEY: "b" })).toBe(true);
    process.env.POTTED_UNPARK = "kick,youtube-bot,privy,badges,resend";
    expect(kickConfigured(keys)).toBe(true);
    expect(youtubeConfigured(keys)).toBe(true);
    expect(privyConfigured(keys)).toBe(true);
    expect(compressedBadgesOn(keys)).toBe(true);
    expect(emailConfigured(keys)).toBe(true);
  });

  it("turns off Blinks and the charity Stream's webhook", async () => {
    expect(actionsJson().status).toBe(404);
    process.env.QUICKNODE_CAUSES_SECRET = "s";
    expect((await causesStream(new Request("http://x/", { method: "POST", body: "[]" }))).status).toBe(404);
    process.env.POTTED_UNPARK = "blinks";
    expect(actionsJson().status).toBe(200);
  });

  it("drafts nothing for X while parked", async () => {
    process.env.POTTED_X_POSTS = "auto";
    expect(autoPosting()).toBe(false);
    expect(await postMoment("c1", { kind: "goal" } as never)).toBeUndefined();
  });

  it("loads no demo sample unless unparked, but still removes one", () => {
    expect(demoSeedMode({ POTTED_DEMO_SEED: "on" })).toBe("off");
    expect(demoSeedMode({ RAILWAY_ENVIRONMENT_NAME: "production" })).toBe("off");
    expect(demoSeedMode({ POTTED_DEMO_SEED: "remove" })).toBe("remove");
    process.env.POTTED_UNPARK = "demo-seed";
    expect(demoSeedMode({ POTTED_DEMO_SEED: "on" })).toBe("on");
  });

  it("pauses new Brawl Stars and Fortnite challenges", async () => {
    expect(parkedGames()).toEqual(["brawlstars", "fortnite"]);
    expect(gameParked("chess")).toBe(false);
    expect(offeredGames().map((g) => g.id)).not.toContain("fortnite");
    const streamer = service.getUser(DEMO_STREAMER_ID)!;
    const fortnite = { gameId: "fortnite", condition: { kind: "fortnite", accountName: "x", goal: "wins", count: 1 }, goalUsd: 20, pledgeCapUsd: 10, minutes: 30 };
    await expect(service.createChallenge(streamer, fortnite)).rejects.toThrow("paused");
    expect(service.takesGame(service.settingsOf(streamer), "brawlstars")).toBe(false);
    expect(service.search("fortnite").games).toHaveLength(0);
    process.env.POTTED_UNPARK = "fortnite";
    expect(parkedGames()).toEqual(["brawlstars"]);
    expect(service.takesGame(service.settingsOf(streamer), "fortnite")).toBe(true);
  });
});
