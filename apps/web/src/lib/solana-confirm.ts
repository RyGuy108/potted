/**
 * Waits for a Solana transaction by asking for its status over plain HTTP.
 *
 * web3.js's own confirmTransaction opens a websocket subscription. When the
 * RPC endpoint rate-limits (devnet does, often), the subscribe call fails
 * inside web3.js where nothing can catch it, and the server logs an
 * unhandledRejection for each one. Polling has no websocket: a rate limit
 * here is an ordinary error that the caller sees, or one more wait.
 */

export interface StatusConnection {
  getSignatureStatuses(signatures: string[]): Promise<{ value: ({ err: unknown; confirmationStatus?: string } | null)[] }>;
  getBlockHeight(commitment?: "confirmed"): Promise<number>;
}

export interface ConfirmOptions {
  /** The blockhash's last valid height: past it, the transaction can never land. */
  lastValidBlockHeight?: number;
  /** Gives up after this long (default 90 s). */
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export const isRateLimit = (err: unknown) => /\b429\b|too many requests/i.test(err instanceof Error ? err.message : String(err));

export async function confirmSignature(connection: StatusConnection, signature: string, opts: ConfirmOptions = {}): Promise<void> {
  const sleep = opts.sleep ?? pause;
  const now = opts.now ?? Date.now;
  const deadline = now() + (opts.timeoutMs ?? 90_000);
  let wait = 500;
  for (let round = 0; ; round++) {
    try {
      const status = (await connection.getSignatureStatuses([signature])).value[0];
      if (status?.err) throw new TransactionFailed(status.err);
      if (status && (status.confirmationStatus === "confirmed" || status.confirmationStatus === "finalized")) return;
      // Ask for the height only now and then: it is a second call each time.
      if (opts.lastValidBlockHeight !== undefined && round % 4 === 3 && (await connection.getBlockHeight("confirmed")) > opts.lastValidBlockHeight) {
        throw new Error(`Transaction ${signature} expired before it confirmed`);
      }
      wait = 500;
    } catch (err) {
      if (!isRateLimit(err)) throw err;
      wait = Math.min(wait * 2, 8000); // rate-limited: back off and ask again
    }
    if (now() >= deadline) throw new Error(`Transaction ${signature} not confirmed after ${Math.round((opts.timeoutMs ?? 90_000) / 1000)} s`);
    await sleep(wait);
  }
}

export class TransactionFailed extends Error {
  constructor(readonly detail: unknown) {
    super(`Transaction failed: ${JSON.stringify(detail)}`);
  }
}
