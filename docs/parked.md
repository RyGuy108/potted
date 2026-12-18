# Parked services

For the launch, these are switched off. The code stays, and each one comes
back by naming it in `POTTED_UNPARK` (a comma list, or `all`), on top of the
keys or switches it already needed.

| Name | What stays off while parked |
| --- | --- |
| `x-posts` | Grok's posts about on-chain moments: no drafts, no Grok calls, nothing on X. `POTTED_X_POSTS=auto` still needed to post. |
| `brawlstars` | New Brawl Stars challenges, ideas and bounties. It leaves the game pickers, Browse, search and the extension. Running ones still settle. |
| `fortnite` | The same for Fortnite. |
| `youtube-bot` | Linking a YouTube channel for the chat bot. |
| `kick` | Linking a Kick channel and the Kick chat bot. |
| `privy` | Privy-made wallets for new accounts. New accounts get the ledger's own wallet. |
| `resend` | Resend for sign-in codes. Brevo still sends them. |
| `blinks` | Solana Actions: `/actions.json`, the pledge card API and `/c/<id>/blink`, and the "Post this on X" box on a challenge. Pledges a wallet already signed are still booked. |
| `badges` | Compressed-NFT badges and beans. Badges mint the plain way; beans stay off chain (they still show in the garden and on challenge pages). `POTTED_BADGES=compressed` and the tree are still needed, and beans also need `POTTED_PUBLIC_URL`. |
| `charity-stream` | The QuickNode Stream webhook for causes' wallets (404). Charity streams themselves still work. |
| `demo-seed` | The sample accounts. `POTTED_DEMO_SEED=on` (or the old Railway default) loads nothing; `remove` still clears it. |

Example: `POTTED_UNPARK=kick,fortnite`.
