# OBS control dock

A climber runs their pots from inside OBS with a Custom Browser Dock, so they
never leave the stream for the dashboard.

## Setting it up

1. On Potted, open **Your channel**. Copy the **Control dock** link.
2. In OBS, open **Docks > Custom Browser Docks**, give it a name (Potted) and
   paste the link.
3. Dock it beside the preview. It works from about 300px wide.

The overlay (`/overlay/<handle>`) is still the browser source viewers see. The
dock is only for the climber.

## What it does

- Shows each running pot with its amount, planters and time left.
- **Start the attempt**, **Cancel**, **Post clip**, **Check result** and **Give up**.
  Risky ones ask again inline, because OBS docks don't show browser confirm
  dialogs.
- Lists channel reward redemptions to mark **Done** or **Refund points**, and
  counts fan ideas with a link to review them on the site.
- Turns the announcer on or off, and ends the stream on Potted.

It polls every 4 seconds. Anything else (new challenges, settings, payouts)
opens the website in the browser.

## How it signs in

OBS docks keep their own cookies and can't always finish a Google or Twitch
sign-in, so the link itself carries a random secret (`/dock/<handle>?key=…`),
kept on the account as `dockKey`. The page sends it in an `x-dock-key` header to
`/api/dock/<handle>/…`, which only allows the climber endpoints of the
extension API listed in `apps/web/src/lib/dock.ts`, under the same rules as the
website.

- **Make a new dock link** on Your channel turns the old one off at once.
- Deleting the account removes the secret.
- The page is `noindex` and sends no referrer, so the secret doesn't leak
  through links.

Anyone with the link can run the climber's pots, so treat it like a password.
