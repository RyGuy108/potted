# What runs on Solana

| Piece | How |
| --- | --- |
| Escrow | The escrow program (branch `feat/program-splits` holds the program source). Pledges sit in a vault per challenge; only the verifier key can settle; refunds are a public crank. |
| Fan requests | A vault per request, opened with the first backing. Taking the request on ties it to the new challenge in the same transaction that opens the challenge; starting the attempt pays it to the streamer in the lock transaction. A pass, a cancel before the start, or no answer by the expiry returns each backer's money (`refund_backing` is a public crank after the expiry). A request opened while the deployed program had no request instructions stays in the server's token account for its whole life, as before. |
| Collab and charity shares | `set_splits` fixes up to 4 shares before the first pledge. `lock` and `settle` pay each share straight from the vault (one `SharePaid` event each) and the rest to the streamer. A cause can have its own wallet (Channel settings → Cause's Solana wallet); otherwise the server holds one for it, which is fine on devnet only. |
| Pledges from X | Solana Actions (Blinks): see `docs/blinks.md`. |
| Beans | One per planter per completed challenge. Always kept off chain; with compressed badges on, the background job also mints each one into the planter's wallet as a compressed NFT (below). |
| Garden badges | Soulbound Token-2022 tokens, one per badge: name, picture link and badge id stored on the mint itself (metadata extension), the non-transferable extension so a badge cannot be sold or moved, and a supply of exactly one (the mint authority is dropped in the same transaction). Planters press "Put my badges on Solana" in their garden; the server pays. |

## Updating the program on devnet

The splits change adds an instruction and an account, and keeps every
existing instruction the same, so challenges opened before it keep working
(their shares are sent from the host's wallet after payout, as before).

The requests change (`feat/program-requests`) does the same: six new
instructions and two new accounts, nothing existing changed. The app reads
the deployed binary for `create_request` every few minutes. Until the new
program is deployed, new requests are held in the server's token account;
after it, new requests go to the program, and requests opened before stay
where their money is.

From the branch with the newest program:

```bash
(cd programs/escrow && cargo-build-sbf --tools-version v1.52 --sbf-out-dir ../../target/deploy)
solana program deploy target/deploy/escrow.so --program-id target/deploy/escrow-keypair.json --url devnet
```

The app's copy of the program's interface (`apps/web/src/lib/escrow-idl.json`
and `escrow-types.ts`) is already updated.

## Garden badges as compressed NFTs

By default each earned badge is its own Token-2022 mint (soulbound, supply
one). With `POTTED_BADGES=compressed`, badges are minted as compressed NFTs
with Metaplex Bubblegum v2 instead (`apps/web/src/lib/badge-cnft.ts`):

- **One tree for every badge.** `pnpm badges:setup` creates a Merkle tree
  (depth 14: 16,384 badges) and pays its rent once. Each badge after that is
  a leaf in the tree: a transaction fee and no new accounts, so badges cost
  almost nothing per planter.
- **Soulbound.** The badges belong to an MPL-Core collection with the
  `BubblegumV2` plugin and a `PermanentFreezeDelegate` set to frozen, so no
  badge in it can be transferred or sold.
- **Same metadata.** Each leaf points at `/api/badges/<id>`, the same JSON
  and picture the Token-2022 badges use; the collection points at
  `/api/badges/collection`.
- **Finding them.** A compressed NFT has no token account; wallets and
  explorers read it through the DAS API. Use an RPC that offers it
  (QuickNode with the DAS add-on, Helius) to see badges in Phantom and on
  explorers. The garden links each badge to its asset id.

Badges already minted as Token-2022 stay as they are; new badges follow
the setting.

## Beans

A bean is the keepsake every planter of a completed challenge gets: the
challenge, the climber, the day it was completed and what the planter put
in, all their pledges on it added up (`apps/web/src/lib/beans.ts`). One per
planter per challenge. They are awarded when a challenge settles as
completed, never for a miss, a cancel or a time-out, and the background job
backfills any completed challenge that has none (`backfillBeans` in
`lib/backfill.ts`, also run once when the server starts), so earlier
completions get theirs.

Beans always live in the store and show in the garden, on a published
planter profile (without the amounts) and on the challenge's page ("3
planters got a bean"). With compressed badges on (`POTTED_BADGES=compressed`,
`BADGE_TREE`, `BADGE_COLLECTION`, `badges` in `POTTED_UNPARK`, the Solana
ledger, and `POTTED_PUBLIC_URL` for the metadata links), each scheduler pass
also mints up to ten waiting beans with the same Bubblegum v2 tree and
soulbound collection as the badges (`mintBeansOnChain` in `service.ts`). A
failed mint is tried again after ten minutes. Each leaf points at
`/api/beans/<id>`, with its picture at `/api/beans/<id>/image`; the metadata
names the challenge, climber, day and amount, never the planter. Wallets
with simulated addresses are skipped.
