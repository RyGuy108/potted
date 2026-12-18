import { type Challenge, type Pledge, formatUsd } from "@potted/core";
import { utcDay } from "./format";
import { type Bean, type Db, db, newId, save } from "./store";

/**
 * Beans: a keepsake for every planter who backed a challenge that was
 * completed. One per planter per challenge, recording the challenge, the
 * climber, the day it was completed and what the planter put in (all their
 * pledges on it added up). Beans live in the store and show in the garden
 * and on the challenge's page whatever the ledger.
 *
 * On Solana, with compressed badges on (POTTED_BADGES=compressed, the badge
 * tree and collection, and "badges" in POTTED_UNPARK), the background job
 * also puts each bean in the planter's wallet as a soulbound compressed NFT
 * in the badge collection (see badge-cnft.ts and mintBeansOnChain in
 * service.ts). While badges are parked, nothing goes on chain.
 */

const listOf = (state: Db): Bean[] => (state.beans ??= []);

/** What a pledge actually returned to the planter (none on a completed challenge, unless it was sent back on its own). */
const returned = (p: { amountMicro: number; refunded: boolean; refundMicro?: number }) => (p.refunded ? (p.refundMicro ?? p.amountMicro) : 0);

/**
 * Gives a bean to every planter of a completed challenge who does not have
 * one for it yet. Does nothing for a challenge that was not completed.
 * Returns the new beans; the caller saves. `pledges` narrows the search
 * when the caller already has this challenge's pledges to hand.
 */
export function awardBeans(challenge: Challenge, state: Db = db(), pledges: Pledge[] = state.pledges): Bean[] {
  if (challenge.status !== "paid") return [];
  const beans = listOf(state);
  const have = new Set(beans.filter((b) => b.challengeId === challenge.id).map((b) => b.userId));
  const put = new Map<string, number>();
  for (const p of pledges) {
    if (p.challengeId !== challenge.id) continue;
    put.set(p.userId, (put.get(p.userId) ?? 0) + p.amountMicro - returned(p));
  }
  const added: Bean[] = [];
  for (const [userId, amountMicro] of put) {
    if (have.has(userId) || amountMicro <= 0 || !state.users.some((u) => u.id === userId)) continue;
    const bean: Bean = {
      id: newId("bean"),
      challengeId: challenge.id,
      userId,
      climberId: challenge.streamerId,
      title: challenge.title,
      amountMicro,
      at: challenge.settledAt ?? Date.now(),
    };
    beans.push(bean);
    added.push(bean);
  }
  return added;
}

/** A planter's beans, newest first. */
export function beansOf(userId: string, state: Db = db()): Bean[] {
  return listOf(state)
    .filter((b) => b.userId === userId)
    .sort((a, b) => b.at - a.at);
}

/** The beans given for one challenge. */
export function beansFor(challengeId: string, state: Db = db()): Bean[] {
  return listOf(state).filter((b) => b.challengeId === challengeId);
}

export function getBean(id: string, state: Db = db()): Bean | undefined {
  return listOf(state).find((b) => b.id === id);
}

/** "3 planters got a bean", for a completed challenge's page. */
export function beanLine(count: number): string {
  return `${count} ${count === 1 ? "planter" : "planters"} got a bean`;
}

/**
 * A bean's public metadata, in the shape wallets and explorers read for an
 * NFT's `uri`. It names the challenge, the climber, the day and the amount,
 * never the planter.
 */
export function beanMetadata(bean: Bean, climber: string, base: string) {
  const image = `${base}/api/beans/${bean.id}/image`;
  return {
    name: `Potted · Bean for ${climber}`.slice(0, 32),
    symbol: "POTTED",
    description: `A bean from Potted, for backing "${bean.title}" with ${climber}. They completed it on ${utcDay(bean.at)}. Soulbound: it cannot be sold or moved.`,
    image,
    external_url: `${base}/c/${bean.challengeId}`,
    attributes: [
      { trait_type: "Challenge", value: bean.title },
      { trait_type: "Climber", value: climber },
      { trait_type: "Completed", value: utcDay(bean.at) },
      { trait_type: "Put in", value: formatUsd(bean.amountMicro) },
      { trait_type: "Transferable", value: "No" },
    ],
    properties: { category: "image", files: [{ uri: image, type: "image/svg+xml" }] },
  };
}

/** How long to wait after a failed try before putting a bean on Solana again. */
export const MINT_RETRY_MS = 10 * 60_000;

/** Beans that could go on Solana now: not there yet, with a real wallet, and not tried in the last few minutes. */
export function beansToMint(state: Db = db(), now = Date.now()): Bean[] {
  return listOf(state).filter((b) => {
    if (b.mint || (b.mintFailedAt && now - b.mintFailedAt < MINT_RETRY_MS)) return false;
    const wallet = state.users.find((u) => u.id === b.userId)?.wallet ?? "";
    return wallet !== "" && !wallet.startsWith("sim:");
  });
}

export type MintBean = (owner: string, meta: { id: string; name: string; uri: string }) => Promise<{ mint: string; tx: string }>;

/**
 * Puts waiting beans into planters' wallets, a few per call. `mint` sends
 * one compressed NFT; a failure is noted on the bean and tried again later.
 * Only call it when compressed badges are on (mintBeansOnChain checks).
 */
export async function mintWaitingBeans(mint: MintBean, base: string, opts: { limit?: number; now?: number; state?: Db } = {}): Promise<{ minted: number; failed: number }> {
  const state = opts.state ?? db();
  const now = opts.now ?? Date.now();
  let minted = 0;
  let failed = 0;
  for (const bean of beansToMint(state, now).slice(0, opts.limit ?? 10)) {
    const user = state.users.find((u) => u.id === bean.userId)!;
    const climber = state.users.find((u) => u.id === bean.climberId)?.name ?? "a climber";
    try {
      const result = await mint(user.wallet, { id: bean.id, name: `Bean for ${climber}`, uri: `${base}/api/beans/${bean.id}` });
      bean.mint = { ...result, at: Date.now(), kind: "compressed" };
      delete bean.mintFailedAt;
      minted++;
    } catch (err) {
      bean.mintFailedAt = now;
      failed++;
      console.error(`[beans] could not put ${bean.id} on Solana:`, err instanceof Error ? err.message : err);
    }
    if (state === db()) save();
  }
  return { minted, failed };
}
