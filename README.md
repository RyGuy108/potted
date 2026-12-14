# Potted

Potted lets viewers fund challenges for a livestream. A streamer accepts a challenge and sets a deadline. If the result is verified, the pot pays the streamer. Otherwise, backers can recover their pledges. Settlement receipts point to the result used to make that decision.

## Screenshots

Captured from `pnpm dev` with the simulated ledger and the demo seed from `pnpm --filter @potted/web sample`. The names, pots and past results are seeded sample data, and balances are test money.

![Home page with a live pot and other live challenges](docs/images/home-live-pot.png)

1. **Test money banner:** shown on every page while the app runs on the simulated ledger.
2. **Live pot:** the amount pledged toward the challenge goal.
3. **Settlement rules:** pledges are held until the result is in, paid out on a verified result, and refunded on a miss.
4. **Pledges:** the latest planters and amounts on this pot.
5. **Other live pots:** open challenges from other streamers, with goal and planter count.

![Climber dashboard signed in as the demo streamer](docs/images/climber-dashboard.png)

1. **Going live:** paste a Twitch, YouTube or Kick link to link the channel.
2. **Waiting on you:** fan ideas, collab invites and reward redemptions that need an answer.
3. **Open challenge:** the live pot and the time left before pledges close.
4. **Run it:** start the attempt, which closes pledging, or cancel and refund every planter.
5. **Ideas from fans:** challenge requests that can be turned into a new pot.

![Settlement receipt for a paid-out chess challenge](docs/images/settlement-receipt.png)

1. **How the result is decided:** the verifier rules for this challenge type, here a Lichess rated game.
2. **Outcome:** paid out, with the deciding result; seeded records say they are sample history and that no game data was checked.
3. **Receipt:** the evidence used, the verifier reference, when it settled and the ledger record.
4. **Planters:** everyone who backed the pot and how much.

To reproduce, run `pnpm install`, `pnpm --filter @potted/web sample` and `pnpm dev`, then sign in as Ryan from the demo accounts on `/login`.

## How it works

The [Next.js app](apps/web) serves the viewer pages, streamer dashboard, OBS overlay, and OBS control dock ([docs/obs-dock.md](docs/obs-dock.md)). It uses a local JSON store by default. [Supabase migrations](supabase/migrations) define the hosted store for profiles, challenges, and off-chain records.

The [Anchor program](programs/escrow) holds USDC on Solana devnet and enforces payout and refund rules. A verifier key signs the outcome. [Verifier adapters](packages/verifier) check game or stream data where available. For clip-based claims, backers can dispute the result during a review window. [The chain package](packages/chain) decodes escrow events delivered by QuickNode so the app can update the overlay. [The coordinator](packages/coordinator) uses Grok to draft challenge terms and recaps. Settlement authority stays with the verifier and escrow program.

## Run locally

Use Node.js 20+ and pnpm 10 from the repository root.

```bash
pnpm install
pnpm dev
```

Open <http://localhost:3000>. The default simulated ledger runs without API keys or a wallet. To seed demo history, run `pnpm --filter @potted/web sample` before starting the dev server.

For external integrations, copy [`.env.example`](.env.example) to `apps/web/.env.local`. Some services are parked for the launch; [docs/parked.md](docs/parked.md) says how to turn each back on. Backups and uptime alerts are in [docs/backups.md](docs/backups.md). See the [Solana setup](docs/solana.md) for devnet configuration and the [architecture notes](docs/architecture.md) for settlement and dispute rules. Run `pnpm test` for the TypeScript suite. Program tests use `pnpm test:program` and require Rust, the Solana CLI, and Anchor 0.32.
