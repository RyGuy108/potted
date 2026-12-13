---
version: 1
slug: "src-app-site-page-tsx"
primary_target: "src/app/(site)/page.tsx"
related_targets: ["src/components/Marketing.tsx","src/app/(site)/layout.tsx"]
---

## Scope

Potted's public face (landing at `/` and `/about`, both rendered by `components/Marketing.tsx`), and the replacement visual world every other surface inherits: fan pages, pot pages, climber dashboard, keeper views, account pages, the OBS overlay and the Chrome side panel. Mode: Persuade for the landing; Operate for the app screens, overlay and panel, where the world shows as precision rather than performance.

## Audience and job

Planters arriving from a stream link, usually on a phone or a second screen at night: learn what Potted is, see a real live pot, back it or sign up. Climbers and keepers arrive signed in and go straight to their own pages.

## Constraints

Visual redesign only: no change to money, escrow, auth, verifier, ledger, API contracts or data. Copy stays plain and warm, prices in dollars, no crypto jargon in front of fans. Decided without an owner interview (worker contract); the brief and handoff stood in for the ask round.

## Direction contract

THESIS: Every pot is held against a ticket. The site is a walnut counter where tickets are issued and, once a result is in, stamped Paid or Refunded (planned with the challenge page receipts; not built yet). It refuses the category default of neon stream cards, 3D carousels, bento grids and crypto money-flow diagrams.

OWN-WORLD: Walnut-black counter ground. Stone-grey card stock printed in walnut ink, used only for pots, beans and receipts (the Ticket Rule); a perforated stub edge. Wood for printed rules and the current state; leaf green and brick for paid and refunded state, and later as stamp inks. Big Shoulders condensed for amounts and headlines, Geist for reading, Geist Mono for ledgers. Navigation is one perforated strip of plain stubs, the current stub inked.

STORY: A fan sees a live pot as a ticket, reads in its printed fields who gets paid, when, and what a miss does, then backs it or walks the rail of live tickets. Climbers run a rail of their own tickets; keepers stamp disputed ones.

FIRST VIEWPORT: Landing at 1440 wide: two columns. Left, the headline in condensed caps, a short lede and one primary action (Sign up free with a quiet browse link, or Browse live streams when signed in). Right, the live pot as a ticket: climber and planter count, the challenge, the amount against the goal on a stalk gauge, and three printed fields: Held, Paid out, If they miss. Its perforated stub runs along the bottom with the latest beans and the pot's link. On phones the action comes before the pot. Below it sit the other live pots and one section on how the money works.

FORM: Grounded candidate 5 of 7 (claim tickets: cloakroom and left-luggage stubs with rubber stamps), seed:d5b8bfe943354a0e. Raises: from the Crouwel grid specimen, ticket fields sit on a printed field grid and reflow by whole fields; from the nixie counter, every amount keeps fixed tabular positions; from the jacquard brocade, every pot total traces to the beans that make it; from the mesophotic dive, one vertical growth gauge, the stalk, that every pot is read against. Motion grammar is marks being made (a stamp pressed, planned), once per state change, resting in place under reduced motion.

FINISH: unreviewed and undocumented is unfinished. Planned as the final increment, after the remaining surfaces: the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

OWNER DIRECTION (later, supersedes the above where they conflict): fewer sections, one primary action per screen, no decorative ticket details that do not help a fan act.

## Roll record

Challengers, fused and weighed on audience identification and product clarity: menhera pastel (declined; kept: state markers drawn as clearly as the subject), Crouwel grid specimen (declined; kept: visible field grid), nixie counter (declined: near-black neon rut; kept: fixed digit positions), hand-drawn zine (competitive on clarity, declined on audience; cream-and-marker rut), jacquard brocade (declined; kept: traceability to each bean), mesophotic dive (declined; kept: one vertical axis). Impeccable's pick, not built: a door-frame growth chart, names and dates pencilled up a painted wooden ruler (familiar: the literal growth reading). Decided unattended; the owner can ask for a re-roll.

## Finish verdict

Reviewed 2026-12-13 against the thesis and the owner direction. Landing, fan pages, account pages, overlay, link previews, share cards, badge and Blink pictures and the app icons are on the counter palette, with no eyebrows, gradients, glows or count-ups left. Older surface styles in legacy.css are recoloured and squared but not rewritten. Still open: the extension side panel (its redesign is not in the repo yet) and the stamp-press motion when a pot settles. The system is written up in DESIGN.md at the repo root.

## Unresolved

Owner confirmation of PRODUCT.md facts; whether "Built on" sponsor credits should stay on the landing once the hackathon framing is gone (kept as fine print for now).
