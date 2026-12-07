# Potted

Potted lets viewers fund challenges for a livestream. A streamer accepts a challenge and sets a deadline. If the result is verified, the pot pays the streamer. Otherwise, backers can recover their pledges. Settlement receipts point to the result used to make that decision.

## How it works

The [Next.js app](apps/web) serves the viewer pages, streamer dashboard, and OBS overlay. It uses a local JSON store by default. [Supabase migrations](supabase/migrations) define the hosted store for profiles, challenges, and off-chain records.

The [Anchor program](programs/escrow) holds USDC on Solana devnet and enforces payout and refund rules. A verifier key signs the outcome. [Verifier adapters](packages/verifier) check game or stream data where available. For clip-based claims, backers can dispute the result during a review window. [The chain package](packages/chain) decodes escrow events delivered by QuickNode so the app can update the overlay. [The coordinator](packages/coordinator) uses Grok to draft challenge terms and recaps. Settlement authority stays with the verifier and escrow program.

## Run locally

Use Node.js 20+ and pnpm 10 from the repository root.

```bash
pnpm install
pnpm dev
```

Open <http://localhost:3000>. The default simulated ledger runs without API keys or a wallet. To seed demo history, run `pnpm --filter @potted/web sample` before starting the dev server.

For external integrations, copy [`.env.example`](.env.example) to `apps/web/.env.local`. See the [Solana setup](docs/solana.md) for devnet configuration and the [architecture notes](docs/architecture.md) for settlement and dispute rules. Run `pnpm test` for the TypeScript suite. Program tests use `pnpm test:program` and require Rust, the Solana CLI, and Anchor 0.32.

Built for the University Blockchain Conference 2026 hackathon.
