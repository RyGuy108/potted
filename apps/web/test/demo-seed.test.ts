import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkCode, sendCode } from "../src/lib/email-auth";
import { DEMO_RESETS, KEPT_ACCOUNT_CLEANUPS, clearKeptAccount, demoSeedMode, ensureDemoSeed, needsFreshLive, rebuildSample } from "../src/lib/demo-seed";
import { DEMO_LOGINS, isSampleId } from "../src/lib/sample-data";
import * as service from "../src/lib/service";
import { db, resetForTests } from "../src/lib/store";

const saved = { ...process.env };
beforeEach(() => resetForTests());
afterEach(() => {
  process.env = { ...saved };
});

describe("demo seed", () => {
  it("rebuilds the sample once per reset, keeping the demo climber's own setup", async () => {
    process.env.POTTED_DEMO_SEED = "on";
    await ensureDemoSeed(() => {});
    const state = db();
    expect(state.demoResets).toEqual([...DEMO_RESETS, ...KEPT_ACCOUNT_CLEANUPS]);
    const moss = service.getUser("u_s_moss")!;
    expect(moss.profile?.history?.length).toBeGreaterThan(10);
    expect(service.climberStats(moss).total).toBeGreaterThan(15);
    expect((state.gifts ?? []).some((g) => g.streamerId === "u_s_moss")).toBe(true);
    // Ryan connects his Twitch to Moss and tests a pledge.
    Object.assign(moss, { settings: { ...moss.settings, twitchChannel: "psychedterror" }, wallet: "keep-wallet", profile: { ...moss.profile, bio: "mine" } });
    const maya = service.getUser("u_s_maya")!;
    const live = state.challenges.find((c) => state.sample!.challengeIds.includes(c.id) && c.status === "open")!;
    await service.pledge(maya, live.id, 1);
    const pledges = state.pledges.length;
    rebuildSample(state);
    const after = service.getUser("u_s_moss")!;
    expect(after.settings?.twitchChannel).toBe("psychedterror");
    expect(after.handle).toBe("mossbyte");
    expect(after.wallet).toBe("keep-wallet");
    expect(after.profile?.bio).toBe("mine");
    expect(after.profile?.history?.length).toBeGreaterThan(10);
    expect(db().users.filter((u) => u.id === "u_s_moss")).toHaveLength(1);
    expect(db().pledges.length).toBeLessThan(pledges);

    // A server that loaded the sample before resets existed runs the reset once on its next check.
    db().demoResets = [...KEPT_ACCOUNT_CLEANUPS];
    await ensureDemoSeed(() => {});
    expect(db().demoResets).toEqual([...KEPT_ACCOUNT_CLEANUPS, ...DEMO_RESETS]);
    expect(service.getUser("u_s_moss")?.settings?.twitchChannel).toBe("psychedterror");
    expect(db().challenges.some((c) => db().sample!.challengeIds.includes(c.id) && c.status === "open")).toBe(true);
  });

  it("takes a tester's sign-ins, photo and Twitch off the demo climber once, keeping the sample", async () => {
    process.env.POTTED_DEMO_SEED = "on";
    await ensureDemoSeed(() => {});
    const state = db();
    const moss = service.getUser("u_s_moss")!;
    const history = moss.profile?.history?.length ?? 0;
    // A tester connected their Twitch to Moss.
    Object.assign(moss, {
      identities: [{ provider: "twitch", subject: "123" }],
      email: "someone@example.com",
      emailVerified: true,
      settings: { ...moss.settings, twitchChannel: "psychedterror" },
      profile: { ...moss.profile, avatarUrl: "https://example.com/me.png", source: "twitch", bio: "mine", twitch: { subject: "123", login: "psychedterror", syncedAt: 1, schedule: [], history: [] } },
    });
    state.demoResets = [...DEMO_RESETS];
    const logs: string[] = [];
    await ensureDemoSeed((line) => logs.push(line));
    const after = service.getUser("u_s_moss")!;
    expect(after.identities).toEqual([]);
    expect(after.email).toBeUndefined();
    expect(after.settings?.twitchChannel).toBe("");
    expect(after.profile?.avatarUrl).toBeUndefined();
    expect(after.profile?.twitch).toBeUndefined();
    expect(after.profile?.bio).not.toBe("mine");
    expect(after.profile?.history?.length).toBe(history);
    expect(after.handle).toBe("mossbyte");
    expect(db().demoResets).toEqual([...DEMO_RESETS, ...KEPT_ACCOUNT_CLEANUPS]);
    expect(logs.some((l) => l.startsWith("cleared the demo climber"))).toBe(true);
    // It runs once: a second check leaves a new connection alone.
    after.settings!.twitchChannel = "later";
    await ensureDemoSeed(() => {});
    expect(service.getUser("u_s_moss")!.settings?.twitchChannel).toBe("later");
    expect(clearKeptAccount({ ...state, users: [] })).toBe(false);
  });

  it("is on by default only on Railway production", () => {
    expect(demoSeedMode({})).toBe("off");
    expect(demoSeedMode({ RAILWAY_ENVIRONMENT_NAME: "production" })).toBe("on");
    expect(demoSeedMode({ RAILWAY_ENVIRONMENT_NAME: "production", POTTED_DEMO_SEED: "off" })).toBe("off");
    expect(demoSeedMode({ POTTED_DEMO_SEED: "remove" })).toBe("remove");
  });

  it("loads history and live pots once, reopens pots when they close, and comes back out cleanly", async () => {
    process.env.POTTED_DEMO_SEED = "on";
    const real = await service.signIn("Real Person", "fan");
    await ensureDemoSeed(() => {});
    const state = db();
    expect(state.sample).toBeDefined();
    const live = state.challenges.filter((c) => state.sample!.challengeIds.includes(c.id));
    expect(live.filter((c) => c.status === "open").length).toBeGreaterThan(5);
    expect(needsFreshLive(state)).toBe(false);
    // Every demo login exists with its address.
    for (const login of DEMO_LOGINS) expect(service.getUser(login.id)).toMatchObject({ email: login.email, role: login.role });

    // A second call adds nothing.
    const users = state.users.length;
    await ensureDemoSeed(() => {});
    expect(db().users.length).toBe(users);

    // Once every live pot has closed, a fresh set opens and the old one stays as history.
    for (const c of live) if (c.status === "open") c.deadline = Date.now() - 1;
    expect(needsFreshLive(db())).toBe(true);
    await ensureDemoSeed(() => {});
    expect(needsFreshLive(db())).toBe(false);
    expect(db().sample!.challengeIds.length).toBeGreaterThan(live.length);

    process.env.POTTED_DEMO_SEED = "remove";
    const lines: string[] = [];
    await ensureDemoSeed((line) => lines.push(line));
    expect(lines.join("\n")).toMatch(/removed the demo sample .*backup at .*pre-purge-demo-remove\.json/);
    expect(db().sample).toBeUndefined();
    expect(db().users.some((u) => isSampleId(u.id))).toBe(false);
    expect(db().challenges.some((c) => isSampleId(c.streamerId))).toBe(false);
    expect(service.getUser(real.id)).toBeDefined();
  });
});

describe("demo seed on the live server", () => {
  it("works without the demo climbers Ryan and Kai", async () => {
    process.env.RAILWAY_ENVIRONMENT_NAME = "production";
    resetForTests();
    expect(service.getUser("u_demo_streamer")).toBeUndefined();
    await ensureDemoSeed(() => {});
    const state = db();
    const ids = new Set(state.users.map((u) => u.id));
    expect(state.challenges.length).toBeGreaterThan(40);
    for (const c of state.challenges) expect(ids.has(c.streamerId)).toBe(true);
    for (const p of state.pledges) expect(ids.has(p.userId)).toBe(true);
    for (const f of state.follows ?? []) expect(ids.has(f.fanId) && ids.has(f.streamerId)).toBe(true);
    expect(needsFreshLive(state)).toBe(false);
  });
});

describe("demo sign-in", () => {
  const env = { NODE_ENV: "production", BREVO_API_KEY: "k", EMAIL_FROM: "a@b.co" };
  const noFetch = (() => {
    throw new Error("no mail should be sent");
  }) as unknown as typeof fetch;

  it("signs into a seeded account with the server's demo code and sends no mail", async () => {
    process.env.POTTED_DEMO_SEED = "on";
    await ensureDemoSeed(() => {});
    process.env.POTTED_DEMO_CODE = "246810";
    await expect(sendCode("Planter@Demo.Potted", { fetch: noFetch, env: { ...env, POTTED_DEMO_CODE: "246810" } })).resolves.toEqual({});
    expect(() => checkCode("planter@demo.potted", "111111")).toThrow("not right");
    expect(checkCode("planter@demo.potted", "246810")).toBe("planter@demo.potted");
    const user = await service.signInWith("email", { subject: "planter@demo.potted", name: "planter", email: "planter@demo.potted" });
    expect(user.id).toBe("u_s_maya");
  });

  it("is closed without a demo code or without the seed", async () => {
    await expect(sendCode("keeper@demo.potted", { fetch: noFetch, env: { ...env, POTTED_DEMO_CODE: "246810" } })).rejects.toThrow("not loaded");
    process.env.POTTED_DEMO_SEED = "on";
    await ensureDemoSeed(() => {});
    await expect(sendCode("keeper@demo.potted", { fetch: noFetch, env })).rejects.toThrow("not set up");
    delete process.env.POTTED_DEMO_CODE;
    expect(() => checkCode("keeper@demo.potted", "246810")).toThrow("not set up");
  });
});
