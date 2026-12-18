# Architecture

## Components

```
Fan web app ─────────┐
                     ├──▶ Escrow program (Solana, USDC vault) ──▶ events ──▶ Stream overlay
Streamer dashboard ──┘              ▲
                                    │ signed result + evidence reference
                             Verifier service ◀── Game APIs (Lichess, Brawl Stars, Fortnite)
                                                  or an optimistic claim with a clip
```

- **Escrow program** (`programs/escrow`): one account per challenge with a
  USDC vault. States: `Open → Locked → Paid`, or `→ Failed` and refunds.
- **Verifier** (`packages/verifier`): an adapter per game turns a condition
  and the game's data into a verdict with an evidence reference.
- **Web app** (`apps/web`): fan pages, the streamer dashboard and the
  overlay, which is a plain web page added to OBS as a browser source.
- **Core** (`packages/core`): shared types and rules used by all of the above.

The web routes call `apps/web/src/lib/service.ts` for use cases. It checks the
actor before mutations and coordinates the store, ledger, and verifier. Planter
levels and badges are read-only calculations in `planter-stats.ts`: they are
derived from pledges, challenges, and suggestions, then exposed through the
existing service interface. A badge's on-chain mint is a separate operation.
Beans (`beans.ts`) are stored: one per planter when a challenge is completed,
with a backfill for older completions; their on-chain mint is also separate.

## Trust boundary

The program cannot see a chess game. It enforces rules about money; the
verifier reports what happened.

| Trusted | Not trusted |
| --- | --- |
| The verifier key reads the evidence and signs the result. | The streamer cannot withdraw early. |
| | Nobody can settle a challenge twice. |
| | After `settle_by`, anyone can trigger refunds, even if our servers are down. |

Every settlement stores an evidence reference (for example a Lichess game
id), so funders can recheck the result themselves.

Planned: several independent verifiers that must agree, or cryptographic
proofs of the API response, in place of the single key.

## Anti-collusion rules

A streamer could ask a friend to lose on purpose. The adapters ignore games
that are easy to arrange:

- **Lichess**: only rated games paired by matchmaking (`source: pool`) count.
  Direct challenges are ignored. Aborted games and games shorter than a
  minimum number of moves are ignored. An opponent rating floor is optional.
- **Brawl Stars**: friendly battles are ignored.
- **Fortnite**: the public API exposes totals, not single matches, so the
  check is a change in totals between lock and deadline. This is the weakest
  data adapter and is documented as such in the UI.
- **Optimistic**: any funder can dispute within the window; disputes go to a
  moderator.

## Stretch goals

A challenge can carry up to three stretch goals, fixed when it opens: a
bigger pot and what it adds, such as $50 for one win and $100 for two. They
live in the app; the escrow program does not know about them, and settlement
is the same `settle` as any other pot.

- **Money follows the base challenge only.** A verified base result pays the
  whole pot, as today. A miss refunds every pledge (less any up-front share),
  as today. A stretch goal never holds money back, never pays more and never
  refunds anything.
- **The start fixes what is attempted.** At Start attempt the app records how
  many stretch goals the pot has reached (`tiersAtStart`). Money that arrives
  later cannot change it.
- **A stretch goal is verified by a clip.** After a completed result the
  climber can post one clip of a reached stretch goal, within a day. Funders
  have ten minutes to flag it; a flagged clip does not count. The level the
  challenge was done at is the highest stretch goal that was both reached by
  the pot at the start and verified, or the base challenge.
- Open pots have no goal, so they take no stretch goals.

## What is simulated today

- USDC is devnet USDC. There is no card on-ramp.
- The default ledger (`POTTED_LEDGER=sim`) keeps balances in the local store
  so the UI can be developed without a chain. Receipts from it are labelled
  as simulated.
