# Potted design: the pot-ticket counter

Every pot is held against a ticket. The site is a walnut counter where tickets are issued and, once a result is in, stamped Paid or Refunded. This file is the reference for anyone changing a screen. The direction and its history live in `apps/web/.impeccable/surfaces/src-app-site-page-tsx.md`.

## Rules

1. **The Ticket Rule.** Stone card stock (`.ticket`) is only for pots, beans and receipts. Everything else is set straight on the counter and separated by rules, not boxes.
2. **One primary action per screen.** Fewer sections. No decoration that does not help a fan act.
3. **Never:** eyebrow labels above titles, bento grids, gradients, glows, glass or `backdrop-filter`, count-up or scramble numbers, ring or progress-circle animations, neon stream cards, 3D carousels, crypto money-flow diagrams.
4. **Colour means state.** Leaf is paid, brick is refunded or failed, amber is locked or waiting, wood is the current thing. `--live` is only the LIVE marker.
5. **Motion is a mark being made,** once per state change, and rests in place under `prefers-reduced-motion`.
6. Copy is plain and warm, prices in dollars, no crypto jargon in front of fans.

## Tokens

All tokens are in `apps/web/src/app/globals.css`. Use the variable, never the hex.

| Role | Tokens |
| --- | --- |
| Counter (ground, four steps) | `--counter-sunk` #110d0a, `--counter` #17120e, `--counter-raise` #1f1914, `--counter-hi` #2a221b |
| Rules on the counter | `--rule`, `--rule-strong` |
| Stone ink on the counter | `--stone` #ece5da, `--stone-muted`, `--stone-faint` |
| Card stock and its ink | `--card` #d8d1c5, `--card-raise`, `--card-ink` #1d1712, `--card-muted`, `--card-rule` |
| Wood: labels, printed rules, current state, focus | `--wood` #c39466, `--wood-light`, `--wood-ink`, `--wood-soft`, `--wood-line` |
| Stamp inks (counter, then on card stock) | `--leaf` / `--leaf-ink`, `--brick` / `--brick-ink`, `--amber` / `--amber-ink`, each with a `-soft` fill |
| Live marker | `--live` #e5484d |
| Corners | `--r-xs` 2px, `--r-sm` 4px, `--r-md` 6px. Nothing rounder except avatars, dots and thin progress bars. |
| Motion | `--ease-out`, `--fast` 160ms |

On card stock, use the `-ink` version of a stamp colour; on the counter, the plain one.

Older names (`--blue`, `--green`, `--gold`, `--glass` and the rest) are aliases kept for `legacy.css`. They point at the palette above. Do not use them in new code.

## Type

- `--print`, Big Shoulders: amounts (`.amt`), figures and page titles. Amounts keep tabular positions.
- `--sans`, Geist: reading text.
- `--mono`, Geist Mono: ledgers, codes and small printed labels.

## Building blocks

| Need | Use |
| --- | --- |
| Page title, lede and one side item | `PageHead` (`components/DashHead.tsx`). `DashHead` adds the wallet for climbers. |
| Two to four headline numbers | `Figures` |
| A live pot | `PotTicket` with its `StalkGauge`. Climber's own running pots: `RunTicket`. |
| A settled pot | `.ledger-row` (`PastRow` on the dashboard) with a `.stamp-paid` or `.stamp-refunded` |
| Things waiting on someone | `.queue` / `.queue-row` |
| Tabular data | `.desk-table`, with `.pill-*` for state |
| Rankings | `RankList` |
| Picking one of a few | `.choice-list` / `.choice`, `.choice-on` for the selected one |
| Navigation | `.stubs`, one perforated strip; the current stub is inked |
| Buttons | `.btn`, `.btn-primary` (one per screen), `.btn-ghost`, `.btn-danger` |
| Stream overlay | `components/Overlay.tsx`: pots, cause and QR are card-stock slips, toasts carry a stamp-ink edge for their event |

Styles live next to their components: `Pot.css` (tickets, ledger, stamps), `Desk.css` (account and dashboard pages), `Marketing.css` (landing), `Overlay.css`. `legacy.css` loads before `globals.css` and holds older surface styles, recoloured to the palette; prune a rule there when its class goes.

## Pictures

Generated pictures use the same palette and no gradients, except the dark scrim that keeps text readable over stream art.

| Picture | Where it comes from |
| --- | --- |
| `apps/web/src/app/icon.svg` | Drawn for Potted: a sprout in a wooden pot on the counter. |
| `apps/extension/icons/{16,48,128}.png` | Rendered from `icon.svg` with sharp at 600 dpi. Re-render if the icon changes. |
| `apps/web/public/logos/{google,discord,twitch}.png` | The sign-in providers' own marks, used only on their sign-in buttons. Their source is not recorded in the repo. |
| Pot link preview (`app/(site)/c/[id]/opengraph-image.tsx`), share cards (`lib/share-cards.tsx`), stream cards (`app/api/stream-card`), badge medals (`app/api/badges/[id]/image`), Blink icons (`lib/blinks.ts`) | Made on request from the records. |
| Game illustrations (`components/GameArt.tsx`) | Drawn for Potted. They suggest an activity without any game's own art. A climber's own clip or image in `public/games` replaces them. |

## Before calling a screen done

- No eyebrows, gradients, glows or count-ups (`grep -rn eyebrow apps/web/src` stays empty).
- One primary button.
- Only pots, beans and receipts on card stock.
- State colours match rule 4, and work with reduced motion.
- `pnpm typecheck` and `pnpm test` pass.
