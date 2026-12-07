# Product

<!-- impeccable:product-schema 1 -->

_Recorded 2026-12-06 for the visual redesign. Every fact below comes from the owner's handoff, `docs/`, and the code; none came from a live interview, so treat each as inferred until the owner confirms it._

## Platform

web

## Users

- **Planters** (fans). Watching a stream, usually on a second screen or a phone beside it, sometimes from the Chrome side panel next to the stream. They want to see a specific moment happen and put a few dollars behind it. Visits are short and happen mid-stream.
- **Climbers** (streamers). Run challenges from a dashboard while they are live or preparing to go live: open a challenge, review fan ideas, start an attempt, post a clip. Their stream shows the Potted overlay as an OBS browser source.
- **Keepers** (moderators). Join with an invite code and rule on disputed clips, with Grok's brief beside the evidence.

## Product Purpose

Fan-funded stream challenges that settle on evidence. Fans fund a challenge a streamer agrees to attempt; the pot sits in escrow; a verified result pays the streamer and a miss or a passed deadline refunds every fan. Each settlement keeps a receipt pointing at the evidence (for example a Lichess game). Success: a fan understands in seconds what they are backing and when their money moves, and a streamer can run challenges live without leaving their flow.

## Positioning

Not betting and not a donation. Fans fund an outcome they want; nobody wins money from other fans, and the streamer has nothing to rig. Settlement comes from the game's own data or a clip fans can dispute, every settlement keeps a public receipt, and refunds happen automatically after the deadline even if Potted is down.

## Operating Context

- Twitch and OBS today; the overlay is a plain web page added to OBS as a browser source, read by viewers over live gameplay.
- A Chrome side panel extension (`apps/extension`) lets planters back challenges beside the stream they are watching.
- Current direction is a free Twitch/OBS chess pilot: test money on a simulated ledger, Solana optional. The live site runs a clearly labelled demo seed.
- Three ways to pay, each saying when it pays: fund a request (pays when the streamer starts), back a challenge (pays only on completion, refunded on a miss), tip (pays immediately, not refundable).

## Capabilities and Constraints

- Next.js 16 / React 19 web app with plain global CSS; vanilla JS extension with its own CSS; no build step for the extension.
- Vocabulary used everywhere: planter (fan), climber (streamer), keeper (moderator), pot, bean (a pledge), beanstalk (the stalk grows as the pot fills).
- Money, escrow, auth, verifier, ledger, API contracts and data handling are out of bounds for design work.
- Prices are shown in dollars. Fans never see crypto jargon; chain detail stays on the activity record and receipts.
- The legal pages describe a pilot with test money; wording changes there must not change legal meaning.

## Brand Commitments

- Name: Potted. The beanstalk/garden vocabulary is the product's own language.
- Voice: plain and warm, short sentences, no hype, no crypto jargon in front of fans.
- Palette commitment from the owner's conventions: restrained, walnut black, stone greys, a wood accent.

## Evidence on Hand

- Seeded demo data (`apps/web/src/lib/sample-data.ts`, `sample-live.ts`): about thirty clearly labelled sample accounts, six weeks of history, live sample pots. Sample ids contain `_s_`; receipts carry a "sample history" tag.
- Category photographs in `apps/web/public/categories/`, provider logos in `apps/web/public/logos/`.
- No testimonials, customer logos, press, user counts or revenue figures exist; none may be invented.

## Product Principles

1. Say when money moves. Every pledge surface states who gets paid, when, and what happens on a miss.
2. Evidence over assertion. Results point at the game record or clip that decided them.
3. Stay out of the stream's way. Overlay and side panel are glanceable and never compete with the gameplay.
4. The garden is the language, not decoration. Growth stands for real progress of a pot or a planter, never ornament.

## Accessibility & Inclusion

WCAG 2.2 AA as the working bar: contrast, visible focus, full keyboard use, reduced motion respected. The overlay must stay legible over arbitrary game footage.
