import { describe, expect, it } from "vitest";
import { type StatusConnection, confirmSignature } from "../src/lib/solana-confirm";

type Status = { err: unknown; confirmationStatus?: string } | null;

function fake(answers: (Status | Error)[], height = 10) {
  let i = 0;
  const waits: number[] = [];
  const connection: StatusConnection = {
    getSignatureStatuses: async () => {
      const a = answers[Math.min(i++, answers.length - 1)]!;
      if (a instanceof Error) throw a;
      return { value: [a] };
    },
    getBlockHeight: async () => height,
  };
  let t = 0;
  const opts = {
    sleep: async (ms: number) => {
      waits.push(ms);
      t += ms;
    },
    now: () => t,
  };
  return { connection, waits, opts };
}

describe("confirming without a websocket", () => {
  it("waits until the transaction is confirmed", async () => {
    const { connection, waits, opts } = fake([null, { err: null, confirmationStatus: "processed" }, { err: null, confirmationStatus: "confirmed" }]);
    await confirmSignature(connection, "sig", opts);
    expect(waits).toEqual([500, 500]);
  });

  it("backs off on a rate limit instead of failing", async () => {
    const limit = new Error("429 Too Many Requests");
    const { connection, waits, opts } = fake([limit, limit, { err: null, confirmationStatus: "finalized" }]);
    await confirmSignature(connection, "sig", opts);
    expect(waits).toEqual([1000, 2000]);
  });

  it("fails on a program error, an expired blockhash, any other error and a timeout", async () => {
    await expect(confirmSignature(fake([{ err: { InstructionError: [0, "Custom"] } }]).connection, "sig", fake([]).opts)).rejects.toThrow(/Transaction failed/);
    const expired = fake([null], 99);
    await expect(confirmSignature(expired.connection, "sig", { ...expired.opts, lastValidBlockHeight: 50 })).rejects.toThrow(/expired/);
    const broken = fake([new Error("socket hang up")]);
    await expect(confirmSignature(broken.connection, "sig", broken.opts)).rejects.toThrow(/socket hang up/);
    const slow = fake([null]);
    await expect(confirmSignature(slow.connection, "sig", { ...slow.opts, timeoutMs: 3000 })).rejects.toThrow(/not confirmed after 3 s/);
  });
});
