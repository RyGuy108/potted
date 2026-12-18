import { toMicro } from "@potted/core";
import type { Deps } from "@potted/verifier";
import { Keypair } from "@solana/web3.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as beanImage } from "../src/app/api/beans/[id]/image/route";
import { GET as beanMeta } from "../src/app/api/beans/[id]/route";
import { backfillBeans } from "../src/lib/backfill";
import { awardBeans, beanLine, beansFor, beansOf, beansToMint, MINT_RETRY_MS, mintWaitingBeans } from "../src/lib/beans";
import { exportFor } from "../src/lib/export";
import { noticesFor } from "../src/lib/notifications";
import { runPass } from "../src/lib/scheduler";
import * as service from "../src/lib/service";
import { DEMO_STREAMER_ID, db, resetForTests } from "../src/lib/store";

const streamer = () => service.getUser(DEMO_STREAMER_ID)!;
const chess = { kind: "lichess", username: "ryan", speed: "bullet" };
const base = { gameId: "chess", condition: chess, goalUsd: 20, pledgeCapUsd: 10, minutes: 30 };

/** A Lichess reply holding one finished game, started just after "now". */
function lichess(winner: "white" | "black"): Deps {
  const game = {
    id: "game0001",
    rated: true,
    variant: "standard",
    speed: "bullet",
    source: "pool",
    status: "mate",
    createdAt: Date.now() + 1_000,
    lastMoveAt: Date.now() + 60_000,
    winner,
    moves: Array(40).fill("e4").join(" "),
    players: { white: { user: { name: "ryan" }, rating: 1800 }, black: { user: { name: "opp" }, rating: 1800 } },
  };
  const fetch = (async () => new Response(JSON.stringify(game) + "\n")) as unknown as typeof globalThis.fetch;
  return { fetch, env: {} };
}

const saved = { ...process.env };
beforeEach(() => {
  resetForTests();
  vi.useRealTimers();
});
afterEach(() => {
  process.env = { ...saved };
});

/** A challenge Ana backed twice and Ben once, started and then settled with this game. */
async function settled(winner: "white" | "black") {
  const ana = await service.signIn("Ana", "fan");
  const ben = await service.signIn("Ben", "fan");
  const c = await service.createChallenge(streamer(), base);
  await service.pledge(ana, c.id, 4);
  await service.pledge(ben, c.id, 2.5);
  await service.pledge(ana, c.id, 3);
  await service.lock(streamer(), c.id);
  await service.check(c.id, { force: true, deps: lichess(winner) });
  return { ana, ben, c: service.getChallenge(c.id) };
}

describe("beans", () => {
  it("go to every planter of a completed challenge, one each, with their pledges added up", async () => {
    const { ana, ben, c } = await settled("white");
    expect(c.status).toBe("paid");
    const beans = beansFor(c.id);
    expect(beans).toHaveLength(2);
    const anas = beansOf(ana.id);
    expect(anas).toHaveLength(1);
    expect(anas[0]).toMatchObject({ challengeId: c.id, climberId: DEMO_STREAMER_ID, title: c.title, amountMicro: toMicro(7), at: c.settledAt });
    expect(beansOf(ben.id)[0]!.amountMicro).toBe(toMicro(2.5));
    expect(beanLine(beans.length)).toBe("2 planters got a bean");
    expect(beanLine(1)).toBe("1 planter got a bean");
    // The completion notice points the planter at it.
    expect(noticesFor(ana).find((n) => n.title === "Challenge completed!")?.body).toContain("A bean for it is in your garden");
    // And it is part of the planter's own data download.
    expect(exportFor(ana).beans).toHaveLength(1);
  });

  it("are not given for a missed challenge", async () => {
    const { ana, c } = await settled("black");
    expect(c.status).toBe("failed");
    expect(beansFor(c.id)).toEqual([]);
    expect(beansOf(ana.id)).toEqual([]);
    expect(backfillBeans()).toBe(0);
  });

  it("are not given for a cancelled challenge", async () => {
    const ana = await service.signIn("Ana", "fan");
    const c = await service.createChallenge(streamer(), base);
    await service.pledge(ana, c.id, 4);
    await service.cancel(streamer(), c.id);
    expect(service.getChallenge(c.id).status).toBe("failed");
    expect(backfillBeans()).toBe(0);
    expect(beansOf(ana.id)).toEqual([]);
  });

  it("are not given when time runs out and everyone is refunded", async () => {
    const ana = await service.signIn("Ana", "fan");
    const c = await service.createChallenge(streamer(), { ...base, minutes: 1 });
    await service.pledge(ana, c.id, 4);
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 2 * 24 * 60 * 60_000);
    const after = await service.check(c.id, { force: true });
    expect(after.status).toBe("failed");
    expect(service.pledgesFor(c.id).every((p) => p.refunded)).toBe(true);
    expect(backfillBeans()).toBe(0);
    expect(beansOf(ana.id)).toEqual([]);
  });

  it("are not given for a challenge that is still running", async () => {
    const ana = await service.signIn("Ana", "fan");
    const c = await service.createChallenge(streamer(), base);
    await service.pledge(ana, c.id, 4);
    expect(awardBeans(service.getChallenge(c.id))).toEqual([]);
    await service.lock(streamer(), c.id);
    expect(awardBeans(service.getChallenge(c.id))).toEqual([]);
  });

  it("are backfilled for challenges completed before beans existed, once", async () => {
    const { ana, ben, c } = await settled("white");
    // As a store from before beans: the challenge is paid, nobody has a bean.
    db().beans = [];
    expect(backfillBeans()).toBe(2);
    expect(beansOf(ana.id)[0]).toMatchObject({ challengeId: c.id, amountMicro: toMicro(7), at: c.settledAt });
    expect(beansOf(ben.id)).toHaveLength(1);
    // Running it again, or awarding again, adds nothing.
    expect(backfillBeans()).toBe(0);
    expect(awardBeans(c)).toEqual([]);
    expect(beansFor(c.id)).toHaveLength(2);
    // A planter who lost theirs gets exactly one back.
    db().beans = db().beans!.filter((b) => b.userId !== ben.id);
    expect(backfillBeans()).toBe(1);
    expect(beansOf(ben.id)).toHaveLength(1);
    expect(beansFor(c.id)).toHaveLength(2);
  });

  it("are backfilled by the background job", async () => {
    const { c } = await settled("white");
    db().beans = [];
    await runPass();
    expect(beansFor(c.id)).toHaveLength(2);
  });

  it("leave out money that went back to the planter", async () => {
    const { ana, c } = await settled("white");
    db().beans = [];
    // One of Ana's pledges was sent back on its own.
    const pledge = db().pledges.find((p) => p.challengeId === c.id && p.userId === ana.id && p.amountMicro === toMicro(3))!;
    pledge.refunded = true;
    expect(backfillBeans()).toBe(2);
    expect(beansOf(ana.id)[0]!.amountMicro).toBe(toMicro(4));
  });
});

describe("beans on Solana", () => {
  const wallet = () => Keypair.generate().publicKey.toBase58();

  it("stay off chain while badges are parked", async () => {
    delete process.env.POTTED_UNPARK;
    Object.assign(process.env, { POTTED_BADGES: "compressed", BADGE_TREE: "t", BADGE_COLLECTION: "c" });
    await settled("white");
    expect(await service.mintBeansOnChain("https://potted.example")).toBeUndefined();
    expect(db().beans!.every((b) => !b.mint)).toBe(true);
  });

  it("stay off chain on the simulated ledger, even with compressed badges on", async () => {
    Object.assign(process.env, { POTTED_UNPARK: "badges", POTTED_BADGES: "compressed", BADGE_TREE: "t", BADGE_COLLECTION: "c" });
    await settled("white");
    expect(await service.mintBeansOnChain("https://potted.example")).toBeUndefined();
  });

  it("go to each planter's wallet once, with a link to their metadata", async () => {
    const { ana, ben } = await settled("white");
    ana.wallet = wallet();
    ben.wallet = wallet();
    const mint = vi.fn(async (owner: string) => ({ mint: `asset-${owner.slice(0, 4)}`, tx: "sig" }));
    expect(beansToMint()).toHaveLength(2);
    expect(await mintWaitingBeans(mint, "https://potted.example")).toEqual({ minted: 2, failed: 0 });
    const bean = beansOf(ana.id)[0]!;
    expect(mint).toHaveBeenCalledWith(ana.wallet, { id: bean.id, name: "Bean for Ryan", uri: `https://potted.example/api/beans/${bean.id}` });
    expect(bean.mint).toMatchObject({ mint: `asset-${ana.wallet.slice(0, 4)}`, tx: "sig", kind: "compressed" });
    // Nothing left to mint, so a second run sends nothing.
    expect(await mintWaitingBeans(mint, "https://potted.example")).toEqual({ minted: 0, failed: 0 });
    expect(mint).toHaveBeenCalledTimes(2);
  });

  it("skip simulated wallets and wait a while after a failed try", async () => {
    const { ana, ben } = await settled("white");
    ana.wallet = wallet();
    // Ben still has a simulated wallet, so only Ana's bean can go on chain.
    expect(ben.wallet.startsWith("sim:")).toBe(true);
    const now = Date.now();
    const failing = vi.fn(async () => {
      throw new Error("RPC down");
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await mintWaitingBeans(failing, "https://potted.example", { now })).toEqual({ minted: 0, failed: 1 });
    expect(beansToMint(db(), now + 1_000)).toEqual([]);
    expect(beansToMint(db(), now + MINT_RETRY_MS)).toHaveLength(1);
  });
});

describe("bean metadata route", () => {
  const request = (id: string) => [new Request(`https://potted.example/api/beans/${id}`), { params: Promise.resolve({ id }) }] as const;

  it("describes the bean for wallets and explorers, without naming the planter", async () => {
    const { ana, c } = await settled("white");
    const bean = beansOf(ana.id)[0]!;
    const res = await beanMeta(...request(bean.id));
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    const body = (await res.json()) as { name: string; symbol: string; description: string; image: string; external_url: string; attributes: { trait_type: string; value: string }[] };
    expect(body.name).toBe("Potted · Bean for Ryan");
    expect(body.name.length).toBeLessThanOrEqual(32);
    expect(body.symbol).toBe("POTTED");
    expect(body.image).toBe(`https://potted.example/api/beans/${bean.id}/image`);
    expect(body.external_url).toBe(`https://potted.example/c/${c.id}`);
    expect(body.attributes).toEqual(
      expect.arrayContaining([
        { trait_type: "Challenge", value: c.title },
        { trait_type: "Climber", value: "Ryan" },
        { trait_type: "Put in", value: "$7" },
        { trait_type: "Transferable", value: "No" },
      ]),
    );
    expect(JSON.stringify(body)).not.toContain("Ana");
    expect(body.description).not.toMatch(/crypto|token|USDC/i);
  });

  it("draws the bean's picture", async () => {
    const { ana, c } = await settled("white");
    const bean = beansOf(ana.id)[0]!;
    const res = await beanImage(...request(bean.id));
    expect(res.headers.get("content-type")).toBe("image/svg+xml");
    const svg = await res.text();
    expect(svg).toContain("$7 put in");
    expect(svg).toContain("POTTED · BEAN");
    expect(svg).not.toContain("Ana");
    expect(svg).toContain(c.title.slice(0, 10).replace(/&/g, "&amp;"));
  });

  it("answers 404 for a bean that does not exist", async () => {
    expect((await beanMeta(...request("bean_nope"))).status).toBe(404);
    expect((await beanImage(...request("bean_nope"))).status).toBe(404);
  });
});
