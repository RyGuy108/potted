import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { AnchorProvider, BN, Program, type Idl, Wallet } from "@coral-xyz/anchor";
import {
  createAssociatedTokenAccountIdempotent,
  createAssociatedTokenAccountIdempotentInstruction,
  createMintToInstruction,
  createTransferInstruction,
  getAccount,
  getAssociatedTokenAddressSync,
  getMint,
  mintTo,
  TokenAccountNotFoundError,
} from "@solana/spl-token";
import { Connection, Keypair, PublicKey, Transaction } from "@solana/web3.js";
import type { Challenge, Evidence } from "@potted/core";
import { decodeLogs } from "@potted/chain";
import baseIdl from "./escrow-idl.json";
import legacyIdl from "./escrow-idl-legacy.json";
import type { Escrow } from "./escrow-types";
import type { Ledger, Payout, RequestHold } from "./ledger";
import { privySign, privyWalletId } from "./privy";
import { type StatusConnection, confirmSignature } from "./solana-confirm";

/**
 * The ledger backed by the escrow program on Solana.
 *
 * Wallets here are custodial: the server makes a keypair for each account
 * and signs for it, so fans need no wallet app and pay no fees. That suits
 * a devnet demo with test tokens and nothing more. Replacing it with
 * wallets the user controls (an embedded wallet) changes only how a
 * transaction is signed, not which instructions are sent.
 *
 * One server key does three jobs: it pays every fee and rent, it is the
 * verifier the program accepts results from, and it is the mint authority
 * of the test USDC that the faucet hands out.
 */

const VERIFIER_KINDS: Record<string, number> = { lichess: 0, brawlstars: 1, fortnite: 2, optimistic: 3, steam: 4, twitch: 5 };

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. See docs/keys.md.`);
  return value;
}

/** Accepts a keypair as solana-keygen writes it: a JSON array of 64 numbers. */
export function keypairFromEnv(name: string): Keypair {
  const raw = required(name).trim();
  try {
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw) as number[]));
  } catch {
    throw new Error(`${name} must be the contents of a keypair file, e.g. [12,34,...]`);
  }
}

/** The program's u64 challenge id, derived from the app's id so the account address is stable. */
export function chainId(challengeId: string): BN {
  return new BN(createHash("sha256").update(challengeId).digest().subarray(0, 8), "le");
}

const sha256 = (text: string) => [...createHash("sha256").update(text).digest()];
const seconds = (ms: number) => new BN(Math.floor(ms / 1000));

const LAMPORTS_PER_SOL = 1_000_000_000;
/** Below this the server tops itself up: enough for a day of demo pots (token accounts, challenges, pledges). */
export const MIN_SERVER_LAMPORTS = 0.5 * LAMPORTS_PER_SOL;
const AIRDROP_LAMPORTS = 1 * LAMPORTS_PER_SOL;

export interface FeeFundsConnection extends StatusConnection {
  getBalance(address: PublicKey, commitment?: "confirmed"): Promise<number>;
  requestAirdrop(address: PublicKey, lamports: number): Promise<string>;
}

/**
 * The server key pays every fee and rent, so on devnet it runs dry after a
 * while ("insufficient funds for rent"). Below the minimum it asks the
 * devnet faucet for more; when the faucet says no (it limits how often),
 * the error names the address to top up by hand. Never on mainnet.
 */
export async function topUpServerSol(
  connection: FeeFundsConnection,
  address: PublicKey,
  cluster: string | undefined = process.env.SOLANA_CLUSTER,
): Promise<{ lamports: number; airdropped: boolean }> {
  const lamports = await connection.getBalance(address, "confirmed");
  if (lamports >= MIN_SERVER_LAMPORTS) return { lamports, airdropped: false };
  const sol = (lamports / LAMPORTS_PER_SOL).toFixed(3);
  const short = `The server wallet ${address.toBase58()} has ${sol} SOL, too little to pay rent and fees.`;
  if (cluster === "mainnet-beta") throw new Error(`${short} Send it SOL.`);
  try {
    const signature = await connection.requestAirdrop(address, AIRDROP_LAMPORTS);
    await confirmSignature(connection, signature, { timeoutMs: 60_000 });
    return { lamports: lamports + AIRDROP_LAMPORTS, airdropped: true };
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    throw new Error(`${short} The devnet faucet refused a top-up (${why}). Add devnet SOL at https://faucet.solana.com.`);
  }
}

export class SolanaLedger implements Ledger {
  readonly kind = "solana" as const;
  readonly connection: Connection;
  readonly server: Keypair;
  readonly mint: PublicKey;
  readonly program: Program<Escrow>;
  private readonly legacy: Program<Escrow>;
  private featureCheck?: { at: number; result: Promise<{ splits: boolean; requests: boolean }> };
  /** Request ids paid in a lock transaction, with that transaction's signature. */
  private paidRequests = new Map<string, string>();
  private keys = new Map<string, Keypair>();
  private keyFile: string;

  constructor() {
    this.connection = new Connection(process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com", "confirmed");
    this.server = keypairFromEnv("VERIFIER_SECRET_KEY");
    this.mint = new PublicKey(required("USDC_MINT"));
    // The IDL is generated by `anchor idl build`; the address is whatever you deployed.
    const idl = { ...(baseIdl as Idl), address: required("POTTED_PROGRAM_ID") } as unknown as Escrow;
    const provider = new AnchorProvider(this.connection, new Wallet(this.server), { commitment: "confirmed" });
    this.program = new Program(idl, provider);
    // The same program before splits were added, for a deployment that has not been updated yet.
    this.legacy = new Program({ ...(legacyIdl as Idl), address: required("POTTED_PROGRAM_ID") } as unknown as Escrow, provider);
    this.keyFile = path.join(process.env.POTTED_DATA_DIR || path.join(process.cwd(), ".data"), "wallets.json");
    this.loadKeys();
  }

  /**
   * Whether the deployed escrow program pays splits itself (has
   * `set_splits`). A program deployed before that change takes the old
   * accounts on lock and settle, so the app reads the deployed binary and
   * talks to whichever version is there. Checked again every few minutes, so
   * redeploying needs no restart.
   */
  async supportsSplits(): Promise<boolean> {
    return (await this.features()).splits;
  }

  /**
   * Whether the deployed program holds fan requests itself (has
   * `create_request`). Without it, request money is held in the server's
   * token account as before. Read from the binary like `supportsSplits`.
   */
  async supportsRequests(): Promise<boolean> {
    return (await this.features()).requests;
  }

  private features(): Promise<{ splits: boolean; requests: boolean }> {
    if (!this.featureCheck || Date.now() - this.featureCheck.at > 5 * 60_000) {
      this.featureCheck = { at: Date.now(), result: this.readProgramFeatures() };
    }
    return this.featureCheck.result;
  }

  private async readProgramFeatures(): Promise<{ splits: boolean; requests: boolean }> {
    const all = { splits: true, requests: true };
    try {
      const account = await this.connection.getAccountInfo(this.program.programId, "confirmed");
      if (!account) return all;
      const UPGRADEABLE = "BPFLoaderUpgradeab1e11111111111111111111111";
      let binary: Buffer = account.data;
      if (account.owner.toBase58() === UPGRADEABLE) {
        // An upgradeable program's account points at the account holding its code.
        const data = await this.connection.getAccountInfo(new PublicKey(account.data.subarray(4, 36)), "confirmed");
        if (!data) return all;
        binary = data.data;
      }
      return {
        splits: binary.includes(Buffer.from("Instruction: SetSplits")),
        requests: binary.includes(Buffer.from("Instruction: CreateRequest")),
      };
    } catch {
      return all;
    }
  }

  async ensureFeeFunds(): Promise<void> {
    await topUpServerSol(this.connection, this.server.publicKey);
  }

  // --- Custodial wallets ---------------------------------------------------

  private loadKeys() {
    if (!fs.existsSync(this.keyFile)) return;
    const saved = JSON.parse(fs.readFileSync(this.keyFile, "utf8")) as Record<string, number[]>;
    for (const [address, secret] of Object.entries(saved)) {
      if (!this.keys.has(address)) this.keys.set(address, Keypair.fromSecretKey(Uint8Array.from(secret)));
    }
  }

  /**
   * Adds this process's keys to the file. Another process (the dev server
   * and the sample script, say) may have added keys since this one loaded,
   * so the file is read and merged first: a key is never dropped.
   */
  private saveKeys() {
    fs.mkdirSync(path.dirname(this.keyFile), { recursive: true });
    this.loadKeys();
    const out = Object.fromEntries([...this.keys].map(([address, key]) => [address, [...key.secretKey]]));
    // Owner-only: these keys move the accounts' test tokens. Written through a temp file so a crash cannot truncate it.
    const tmp = `${this.keyFile}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(out), { mode: 0o600 });
    fs.renameSync(tmp, this.keyFile);
  }

  /** Whether this server can sign for a wallet (itself or through Privy), after checking the file for keys another process added. */
  hasKey(wallet: string): boolean {
    if (privyWalletId(wallet)) return true;
    if (!this.keys.has(wallet)) this.loadKeys();
    return this.keys.has(wallet);
  }

  newWallet(): string {
    const key = Keypair.generate();
    this.keys.set(key.publicKey.toBase58(), key);
    this.saveKeys();
    return key.publicKey.toBase58();
  }

  private signer(wallet: string): Keypair {
    if (!this.keys.has(wallet)) this.loadKeys();
    const key = this.keys.get(wallet);
    if (!key) throw new Error(`No key on this server for wallet ${wallet}`);
    return key;
  }

  /**
   * Signs and sends a transaction an account has to approve. The server
   * pays the fee. Each account signs with its key on this server, or Privy
   * signs for it when Privy holds the wallet.
   */
  private async sendAs(tx: Transaction, wallets: string[]): Promise<string> {
    const { blockhash, lastValidBlockHeight } = await this.connection.getLatestBlockhash("confirmed");
    tx.feePayer = this.server.publicKey;
    tx.recentBlockhash = blockhash;
    const held = wallets.filter((w) => privyWalletId(w));
    tx.partialSign(this.server, ...wallets.filter((w) => !privyWalletId(w)).map((w) => this.signer(w)));
    let signed = tx;
    for (const wallet of held) {
      const wire = signed.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
      signed = Transaction.from(Buffer.from(await privySign(wallet, wire), "base64"));
    }
    const signature = await this.connection.sendRawTransaction(signed.serialize());
    await confirmSignature(this.connection, signature, { lastValidBlockHeight });
    return signature;
  }

  /** Sends one of the escrow program's instructions that only the server signs (in place of Anchor's .rpc(), which waits over a websocket). */
  private async sendServer(builder: { transaction(): Promise<Transaction> }): Promise<string> {
    return this.sendAs(await builder.transaction(), []);
  }

  private tokenAccount(wallet: string | PublicKey): PublicKey {
    return getAssociatedTokenAddressSync(this.mint, new PublicKey(wallet), true);
  }

  private async ensureTokenAccount(wallet: string): Promise<PublicKey> {
    return createAssociatedTokenAccountIdempotent(this.connection, this.server, this.mint, new PublicKey(wallet), { commitment: "confirmed" });
  }

  // --- Addresses -----------------------------------------------------------

  private accountsFor(challenge: Challenge, streamerWallet?: string) {
    const streamer = new PublicKey(streamerWallet ?? challenge.ledgerRef?.split(":")[1] ?? "");
    const programId = this.program.programId;
    const [account] = PublicKey.findProgramAddressSync([Buffer.from("challenge"), streamer.toBuffer(), chainId(challenge.id).toArrayLike(Buffer, "le", 8)], programId);
    const [vault] = PublicKey.findProgramAddressSync([Buffer.from("vault"), account.toBuffer()], programId);
    return { streamer, account, vault };
  }

  private pledgeAddress(account: PublicKey, fan: PublicKey): PublicKey {
    return PublicKey.findProgramAddressSync([Buffer.from("pledge"), account.toBuffer(), fan.toBuffer()], this.program.programId)[0];
  }

  // --- Ledger ---------------------------------------------------------------

  async faucet(wallet: string, amountMicro: number): Promise<string> {
    const mint = await getMint(this.connection, this.mint);
    if (!mint.mintAuthority?.equals(this.server.publicKey)) {
      throw new Error("The faucet needs a test USDC mint that the server key controls. Run `pnpm --filter @potted/web solana:setup`.");
    }
    const to = await this.ensureTokenAccount(wallet);
    return mintTo(this.connection, this.server, this.mint, to, this.server, amountMicro, [], { commitment: "confirmed" });
  }

  async balanceOf(wallet: string): Promise<number> {
    if (wallet.startsWith("sim:")) return 0;
    try {
      return Number((await getAccount(this.connection, this.tokenAccount(wallet))).amount);
    } catch (error) {
      if (error instanceof TokenAccountNotFoundError) return 0;
      throw error;
    }
  }

  async createChallenge(challenge: Challenge, streamerWallet: string, shareWallets: string[] = [], request?: RequestHold) {
    const { account, vault } = this.accountsFor(challenge, streamerWallet);
    const splits = challenge.splits ?? [];
    if (splits.length !== shareWallets.length) throw new Error("Every share needs a wallet");
    const tx = await this.program.methods
      .createChallenge(
        chainId(challenge.id),
        VERIFIER_KINDS[challenge.condition.kind] ?? 3,
        sha256(JSON.stringify(challenge.condition)),
        seconds(challenge.deadline),
        seconds(challenge.settleBy),
        new BN(challenge.pledgeCapMicro),
        challenge.upfrontPct ?? 0,
      )
      .accountsPartial({
        payer: this.server.publicKey,
        streamer: new PublicKey(streamerWallet),
        verifier: this.server.publicKey,
        mint: this.mint,
        challenge: account,
        vault,
      })
      .transaction();
    // Guest and cause shares are fixed in the same transaction, before anyone can pledge.
    if (splits.length > 0 && (await this.supportsSplits())) {
      tx.add(
        await this.program.methods
          .setSplits(splits.map((split, i) => ({ wallet: new PublicKey(shareWallets[i]!), pct: split.pct })))
          .accountsPartial({ payer: this.server.publicKey, streamer: new PublicKey(streamerWallet), challenge: account, splits: this.splitsAddress(account) })
          .instruction(),
      );
    }
    // A request the program holds is tied to this challenge in the same
    // transaction, so it can only be paid once this challenge has started.
    if (request?.ledgerRef) {
      const held = this.requestAccounts(request);
      if (!held.streamer.equals(new PublicKey(streamerWallet))) throw new Error("This request was made for another wallet");
      tx.add(await this.program.methods.acceptRequest().accountsPartial({ authority: this.server.publicKey, request: held.account, challenge: account }).instruction());
    }
    const sent = await this.sendAs(tx, [streamerWallet]);
    // "<challenge account>:<streamer wallet>", so later calls can rebuild the addresses.
    return { ref: `${account.toBase58()}:${streamerWallet}`, tx: sent };
  }

  async pledge(challenge: Challenge, fanWallet: string, amountMicro: number): Promise<string> {
    const { account, vault } = this.accountsFor(challenge);
    const fan = new PublicKey(fanWallet);
    const tx = await this.program.methods
      .pledge(new BN(amountMicro))
      .accountsPartial({
        payer: this.server.publicKey,
        fan,
        challenge: account,
        pledge: this.pledgeAddress(account, fan),
        fanToken: this.tokenAccount(fan),
        vault,
      })
      .transaction();
    return this.sendAs(tx, [fanWallet]);
  }

  /**
   * A pledge for a wallet Potted does not hold: the transaction a Solana
   * Action (Blink) hands to the planter's own wallet to sign. The server
   * pays the fee and rent. On devnet, a wallet short of test USDC is topped
   * up by the faucet in the same transaction, so a judge's fresh wallet works.
   */
  async pledgeTransactionFor(challenge: Challenge, fanWallet: string, amountMicro: number, maxTopUpMicro = Number.POSITIVE_INFINITY): Promise<{ transaction: string; toppedUpMicro: number }> {
    const { account, vault } = this.accountsFor(challenge);
    const fan = new PublicKey(fanWallet);
    const fanToken = this.tokenAccount(fan);
    const tx = new Transaction();
    tx.add(createAssociatedTokenAccountIdempotentInstruction(this.server.publicKey, fanToken, fan, this.mint));
    let have = 0;
    try {
      have = Number((await getAccount(this.connection, fanToken)).amount);
    } catch (error) {
      if (!(error instanceof TokenAccountNotFoundError)) throw error;
    }
    let toppedUpMicro = 0;
    if (have < amountMicro && process.env.SOLANA_CLUSTER !== "mainnet-beta") {
      if (amountMicro - have > maxTopUpMicro) throw new Error("This wallet has had all the test USDC the faucet gives. Add test USDC to it to pledge more.");
      const mint = await getMint(this.connection, this.mint);
      if (mint.mintAuthority?.equals(this.server.publicKey)) {
        toppedUpMicro = amountMicro - have;
        tx.add(createMintToInstruction(this.mint, fanToken, this.server.publicKey, toppedUpMicro));
      }
    }
    tx.add(
      await this.program.methods
        .pledge(new BN(amountMicro))
        .accountsPartial({ payer: this.server.publicKey, fan, challenge: account, pledge: this.pledgeAddress(account, fan), fanToken, vault })
        .instruction(),
    );
    const { blockhash } = await this.connection.getLatestBlockhash("confirmed");
    tx.feePayer = this.server.publicKey;
    tx.recentBlockhash = blockhash;
    tx.partialSign(this.server);
    return { transaction: tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"), toppedUpMicro };
  }

  /** Reads a confirmed transaction and returns the pledge it made to this challenge, if it made one. */
  async pledgeIn(signature: string, challenge: Challenge): Promise<{ wallet: string; amountMicro: number; confirmedAt: number } | undefined> {
    const { account } = this.accountsFor(challenge);
    const tx = await this.connection.getTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    if (!tx || tx.meta?.err) return undefined;
    const event = decodeLogs(tx.meta?.logMessages ?? [], this.program.programId.toBase58()).find((e) => e.name === "Pledged" && e.challenge === account.toBase58());
    if (!event) return undefined;
    return { wallet: String(event.fields.fan), amountMicro: Number(event.fields.amount), confirmedAt: tx.blockTime ? tx.blockTime * 1000 : Date.now() };
  }

  /**
   * The program pays the up-front share (and each guest's and cause's part
   * of it). A request the program holds for this challenge is paid to the
   * climber in the same transaction, so it pays exactly when the attempt
   * starts.
   */
  async lock(challenge: Challenge, upfront: Payout[], request?: RequestHold): Promise<string> {
    const { streamer, account, vault } = this.accountsFor(challenge);
    for (const p of upfront) new PublicKey(p.wallet);
    const streamerToken = await this.ensureTokenAccount(streamer.toBase58());
    // The program accepts the verifier as well as the streamer here.
    if (!(await this.supportsSplits())) {
      const tx = await this.sendServer(this.legacy.methods.lock().accountsPartial({ authority: this.server.publicKey, challenge: account, vault, streamerToken }));
      await this.sendShares(streamer, streamerToken, upfront);
      return tx;
    }
    const { splits, shareAccounts, onChain } = await this.shareAccounts(account);
    const tx = await this.program.methods
      .lock()
      .accountsPartial({ authority: this.server.publicKey, challenge: account, vault, streamerToken, splits })
      .remainingAccounts(shareAccounts)
      .transaction();
    const pay = request?.ledgerRef ? await this.payRequestInstruction(request, account) : undefined;
    if (pay) tx.add(pay);
    const sent = await this.sendAs(tx, []);
    if (pay && request) this.paidRequests.set(request.id, sent);
    if (!onChain) await this.sendShares(streamer, streamerToken, upfront);
    return sent;
  }

  /** Where a challenge's splits live: fixed by the challenge's address. */
  splitsAddress(account: PublicKey): PublicKey {
    return PublicKey.findProgramAddressSync([Buffer.from("splits"), account.toBuffer()], this.program.programId)[0];
  }

  /**
   * The splits account and a token account for each share, in order, for
   * the program to pay into. `onChain` is false for a challenge opened
   * before the program paid shares itself; those are still sent from the
   * host's wallet afterwards.
   */
  private async shareAccounts(account: PublicKey): Promise<{ splits: PublicKey; shareAccounts: { pubkey: PublicKey; isWritable: boolean; isSigner: boolean }[]; onChain: boolean }> {
    const splits = this.splitsAddress(account);
    const record = await this.program.account.splits.fetchNullable(splits);
    if (!record) return { splits, shareAccounts: [], onChain: false };
    const shareAccounts = [];
    for (const share of record.shares) shareAccounts.push({ pubkey: await this.ensureTokenAccount(share.wallet.toBase58()), isWritable: true, isSigner: false });
    return { splits, shareAccounts, onChain: true };
  }

  /** A gift: test USDC straight from one custodial wallet to another, signed by the giver's key. */
  async transfer(fromWallet: string, toWallet: string, amountMicro: number): Promise<string> {
    const from = new PublicKey(fromWallet);
    const fromToken = this.tokenAccount(from);
    if ((await this.balanceOf(fromWallet)) < amountMicro) throw new Error("Not enough test USDC for that");
    const to = await this.ensureTokenAccount(toWallet);
    return this.sendAs(new Transaction().add(createTransferInstruction(fromToken, to, from, amountMicro)), [fromWallet]);
  }

  /** Sends guest and cause shares out of the host's wallet after the program has paid the host. */
  private async sendShares(host: PublicKey, hostToken: PublicKey, payouts: Payout[]): Promise<void> {
    const shares = payouts.filter((p) => p.wallet !== host.toBase58() && p.amountMicro > 0);
    if (shares.length === 0) return;
    const transfer = new Transaction();
    for (const share of shares) {
      const to = await this.ensureTokenAccount(share.wallet);
      transfer.add(createTransferInstruction(hostToken, to, host, share.amountMicro));
    }
    await this.sendAs(transfer, [host.toBase58()]);
  }

  /**
   * The program pays each guest's and cause's share straight from the
   * vault, by the splits fixed when the challenge opened, and the rest to
   * the host. No one has to be trusted to pass a share on.
   */
  async settle(challenge: Challenge, success: boolean, evidence: Evidence | undefined, payouts: Payout[]): Promise<string> {
    const { streamer, account, vault } = this.accountsFor(challenge);
    // Check every share's address before anything is sent, so a bad one
    // cannot leave the pot paid to the host with the shares unpaid.
    for (const p of payouts) new PublicKey(p.wallet);
    const evidenceRef = (evidence?.ref ?? (success ? "settled" : "failed")).slice(0, 96);
    const streamerToken = await this.ensureTokenAccount(streamer.toBase58());
    const evidenceHash = sha256(JSON.stringify(evidence ?? null));
    if (!(await this.supportsSplits())) {
      const tx = await this.sendServer(
        this.legacy.methods.settle(success, evidenceRef, evidenceHash).accountsPartial({ verifier: this.server.publicKey, challenge: account, vault, streamerToken }),
      );
      if (success) await this.sendShares(streamer, streamerToken, payouts);
      return tx;
    }
    const { splits, shareAccounts, onChain } = await this.shareAccounts(account);
    const tx = await this.sendServer(
      this.program.methods
        .settle(success, evidenceRef, evidenceHash)
        .accountsPartial({ verifier: this.server.publicKey, challenge: account, vault, streamerToken, splits })
        .remainingAccounts(shareAccounts),
    );
    // The program has paid each share itself; only older challenges still need them sent on.
    if (success && !onChain) await this.sendShares(streamer, streamerToken, payouts);
    return tx;
  }

  /**
   * The program refunds a fan's whole pledge at once (less their share of
   * anything paid up front, which it works out itself). The app calls this
   * once per fan; a repeat finds it already done and returns a marker.
   */
  async refund(challenge: Challenge, fanWallet: string): Promise<string> {
    const { account, vault } = this.accountsFor(challenge);
    const fan = new PublicKey(fanWallet);
    const pledge = this.pledgeAddress(account, fan);
    const record = await this.program.account.pledge.fetchNullable(pledge);
    if (!record) throw new Error("No pledge on chain for this fan");
    if (record.refunded) return `included:${pledge.toBase58()}`;
    await this.ensureTokenAccount(fanWallet);
    return this.sendServer(this.program.methods.refund().accountsPartial({ challenge: account, pledge, fanToken: this.tokenAccount(fan), vault }));
  }

  // --- Fan requests ------------------------------------------------------
  // Request money has its own rule: it pays when the attempt starts,
  // whatever the result. The escrow program holds it in a vault per request
  // (`create_request`, `back_request`), ties it to the challenge the climber
  // opens for it (`accept_request`), pays it in the lock transaction
  // (`pay_request`), and returns each backer's money on a pass or once it
  // expires (`return_request`, `refund_backing`; after expiry anyone can).
  // A request opened while the deployed program lacked these instructions
  // has no ledgerRef, and its money stays in the server's token account,
  // sent on or back as ordinary USDC transfers, each with a receipt.

  /** Where a request's money will be held: the program's vault when the deployed program has requests. */
  async openRequest(request: RequestHold, streamerWallet: string): Promise<string | undefined> {
    if (!(await this.supportsRequests())) return undefined;
    const streamer = new PublicKey(streamerWallet);
    return `${this.requestAddress(streamer, request.id).toBase58()}:${streamer.toBase58()}`;
  }

  requestAddress(streamer: PublicKey, requestId: string): PublicKey {
    return PublicKey.findProgramAddressSync([Buffer.from("request"), streamer.toBuffer(), chainId(requestId).toArrayLike(Buffer, "le", 8)], this.program.programId)[0];
  }

  /** The request's accounts, rebuilt from its ledgerRef and checked against it. */
  private requestAccounts(request: RequestHold) {
    const [address, streamerWallet] = (request.ledgerRef ?? "").split(":");
    const streamer = new PublicKey(streamerWallet ?? "");
    const account = this.requestAddress(streamer, request.id);
    if (account.toBase58() !== address) throw new Error("This request's ledger record does not match its id");
    const [vault] = PublicKey.findProgramAddressSync([Buffer.from("request_vault"), account.toBuffer()], this.program.programId);
    return { streamer, account, vault };
  }

  private backerAddress(account: PublicKey, fan: PublicKey): PublicKey {
    return PublicKey.findProgramAddressSync([Buffer.from("backer"), account.toBuffer(), fan.toBuffer()], this.program.programId)[0];
  }

  async holdBacking(request: RequestHold, fanWallet: string, amountMicro: number): Promise<string> {
    if (!request.ledgerRef) return this.transfer(fanWallet, this.server.publicKey.toBase58(), amountMicro);
    const { streamer, account, vault } = this.requestAccounts(request);
    const fan = new PublicKey(fanWallet);
    const tx = new Transaction();
    const existing = await this.program.account.request.fetchNullable(account);
    if (!existing) {
      // The first backer opens the request in the same transaction, so a failed backing leaves nothing behind.
      tx.add(
        await this.program.methods
          .createRequest(chainId(request.id), seconds(request.expiresAt))
          .accountsPartial({ payer: this.server.publicKey, streamer, verifier: this.server.publicKey, mint: this.mint, request: account, vault })
          .instruction(),
      );
    } else if (!existing.verifier.equals(this.server.publicKey) || !existing.mint.equals(this.mint)) {
      throw new Error("This request is held by another verifier");
    }
    tx.add(
      await this.program.methods
        .backRequest(new BN(amountMicro))
        .accountsPartial({ payer: this.server.publicKey, fan, request: account, backer: this.backerAddress(account, fan), fanToken: this.tokenAccount(fan), vault })
        .instruction(),
    );
    return this.sendAs(tx, [fanWallet]);
  }

  /**
   * The program returns a backer's whole amount at once. The app calls this
   * once per backing; a repeat for the same planter finds it already done
   * and returns a marker. The request is marked returned first if the
   * climber had not answered or never started.
   */
  async returnBacking(request: RequestHold, fanWallet: string, amountMicro: number): Promise<string> {
    if (!request.ledgerRef) return this.fromServer(fanWallet, amountMicro);
    const { account, vault } = this.requestAccounts(request);
    const fan = new PublicKey(fanWallet);
    const backer = this.backerAddress(account, fan);
    const record = await this.program.account.backer.fetchNullable(backer);
    if (!record) throw new Error("No backing on chain for this planter");
    if (record.refunded) return `included:${backer.toBase58()}`;
    const state = await this.program.account.request.fetch(account);
    if ("paid" in state.status) throw new Error("This request was already paid to the climber");
    const tx = new Transaction();
    if ("open" in state.status || "accepted" in state.status) {
      tx.add(await this.program.methods.returnRequest().accountsPartial({ authority: this.server.publicKey, request: account }).instruction());
    }
    await this.ensureTokenAccount(fanWallet);
    tx.add(await this.program.methods.refundBacking().accountsPartial({ request: account, backer, fanToken: this.tokenAccount(fan), vault }).instruction());
    return this.sendAs(tx, []);
  }

  /**
   * The lock transaction pays the request; this returns that signature for
   * each backing. A request taken on but not paid there (a lock sent before
   * this server knew of it) is paid here on its own.
   */
  async payBacking(request: RequestHold, climberWallet: string, amountMicro: number): Promise<string> {
    if (!request.ledgerRef) return this.fromServer(climberWallet, amountMicro);
    const paid = this.paidRequests.get(request.id);
    if (paid) return paid;
    const { account } = this.requestAccounts(request);
    const state = await this.program.account.request.fetch(account);
    if ("paid" in state.status) return `included:${account.toBase58()}`;
    const pay = await this.payRequestInstruction(request, state.challenge);
    if (!pay) throw new Error("This request has not been taken on");
    const sent = await this.sendAs(new Transaction().add(pay), []);
    this.paidRequests.set(request.id, sent);
    return sent;
  }

  /** `pay_request` for a request taken on as `challenge`, or nothing when it is not waiting to be paid. */
  private async payRequestInstruction(request: RequestHold, challenge: PublicKey) {
    const { streamer, account, vault } = this.requestAccounts(request);
    const state = await this.program.account.request.fetchNullable(account);
    if (!state || !("accepted" in state.status) || !state.challenge.equals(challenge)) return undefined;
    const streamerToken = await this.ensureTokenAccount(streamer.toBase58());
    return this.program.methods
      .payRequest()
      .accountsPartial({ authority: this.server.publicKey, request: account, vault, challenge, streamerToken })
      .instruction();
  }

  private async fromServer(toWallet: string, amountMicro: number): Promise<string> {
    const from = this.tokenAccount(this.server.publicKey);
    const to = await this.ensureTokenAccount(toWallet);
    return this.sendAs(new Transaction().add(createTransferInstruction(from, to, this.server.publicKey, amountMicro)), []);
  }
}
