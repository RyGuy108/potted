import { Keypair } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import { reportFailure } from "../src/lib/demo-seed";
import { MIN_SERVER_LAMPORTS, type FeeFundsConnection, topUpServerSol } from "../src/lib/solana-ledger";

const address = Keypair.generate().publicKey;

function fake(lamports: number, airdrop: () => Promise<string> = async () => "sig") {
  const calls: number[] = [];
  const connection: FeeFundsConnection = {
    getBalance: async () => lamports,
    requestAirdrop: async (_a, amount) => {
      calls.push(amount);
      return airdrop();
    },
    getSignatureStatuses: async () => ({ value: [{ err: null, confirmationStatus: "confirmed" }] }),
    getBlockHeight: async () => 1,
  };
  return { connection, calls };
}

describe("server SOL top-up", () => {
  it("does nothing when the server has enough", async () => {
    const { connection, calls } = fake(MIN_SERVER_LAMPORTS);
    expect(await topUpServerSol(connection, address, "devnet")).toEqual({ lamports: MIN_SERVER_LAMPORTS, airdropped: false });
    expect(calls).toEqual([]);
  });

  it("asks the devnet faucet when it runs low", async () => {
    const { connection, calls } = fake(1000);
    const result = await topUpServerSol(connection, address, "devnet");
    expect(result.airdropped).toBe(true);
    expect(calls).toEqual([1_000_000_000]);
  });

  it("names the address to top up when the faucet says no", async () => {
    const { connection } = fake(1000, async () => {
      throw new Error("429 Too Many Requests");
    });
    await expect(topUpServerSol(connection, address, "devnet")).rejects.toThrow(address.toBase58());
    await expect(topUpServerSol(connection, address, "devnet")).rejects.toThrow("faucet.solana.com");
  });

  it("never airdrops on mainnet", async () => {
    const { connection, calls } = fake(1000);
    await expect(topUpServerSol(connection, address, "mainnet-beta")).rejects.toThrow("Send it SOL");
    expect(calls).toEqual([]);
  });
});

describe("demo seed failures", () => {
  it("logs the same failure once an hour", () => {
    const lines: string[] = [];
    const print = (line: string) => lines.push(line);
    expect(reportFailure("low on SOL", 0, print)).toBe(true);
    expect(reportFailure("low on SOL", 5 * 60_000, print)).toBe(false);
    expect(reportFailure("something else", 6 * 60_000, print)).toBe(true);
    expect(reportFailure("something else", 70 * 60_000, print)).toBe(true);
    expect(lines).toHaveLength(3);
  });
});
