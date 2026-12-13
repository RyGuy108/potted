# Potted browser extension

A side panel for planters that sits beside a stream, the way the Claude
extension sits beside a page. It follows the tab you are watching:

- **Stream:** back the live challenges of the climber you're watching
  (quick amounts or your own), watch a posted clip and dispute it, and
  suggest a challenge. On a channel that hasn't linked Potted, pick any
  live stream from the list and back it from the panel.
- **My garden:** your balance, level, streak, badges and recent pledges,
  completions and refunds.

Climbers and keepers do their work on the website; if one connects, the
panel points them there. It is a thin client: every action is a call to
the Potted server's `/api/ext` endpoints, which enforce all the rules.

## Load it in Chrome

1. Nothing to start: it uses the hosted site. (For a local server, run
   `pnpm --filter @potted/web dev` and set Server, below.)
2. Open `chrome://extensions`, turn on **Developer mode**, click
   **Load unpacked** and choose this folder (`apps/extension`).
3. Pin Potted from the puzzle-piece menu and click its icon. The panel
   opens on the right.

There is no build step. After changing a file, click the reload arrow on
the extension's card in `chrome://extensions`.

## Connecting an account

- **Automatic:** if you are signed in on the Potted website in the same
  Chrome profile, the panel signs itself in as that account. It asks the
  site's `/api/ext-session` endpoint, which swaps the site's session for an
  extension token. Signing in on the site later connects the panel within
  a few seconds. **Disconnect** turns this off until you click Log in again.
- **Log in / Sign up** checks the website first, and only opens the site's
  connect page if you are not signed in there. Once you sign in on that
  page, the extension picks up a token from the tab and closes it. The
  panel opens that page with a one-time nonce and accepts a token only from
  the page it opened, so a link elsewhere cannot sign it into another account.
- **Paste a connection code** does the same by hand, with the code the
  connect page shows.
- **Demo** planters work with no sign-in: a new one with $25 of test
  money, or the ready-made ones (Maya, Tester One, Tester Two) when the
  demo sample is loaded.

The token lasts 30 days and is kept in the extension's own storage.
**Disconnect** deletes it.

## Which stream is "this tab"

| Tab address | Matched to |
| --- | --- |
| `twitch.tv/<channel>` | The climber who entered that Twitch channel in their stream settings |
| `youtube.com/@<handle>` | The climber who entered that YouTube handle |
| `<server>/s/<handle>` | That Potted stream |

A YouTube watch page (`youtube.com/watch?v=…`) does not name the channel
in its address, so it is not matched; the panel lists live streams there.

## Pointing it at a hosted server

The default is the hosted site,
`https://potted-production-25981257.up.railway.app`. To use another server
(for example `http://localhost:3000` while developing), open the panel while
disconnected, expand **Server**, and enter its address. Chrome asks for
permission to reach any server other than the hosted site; if you decline,
the address is not saved. Changing the address signs the extension out, so
its token is never sent to a different server.

Updating from 0.1 (which defaulted to `http://localhost:3000`) drops that
saved address, so the panel moves to the hosted site on its own.

## Permissions

| Permission | Why |
| --- | --- |
| `sidePanel` | To show the panel |
| `storage` | To keep the server address and the account token |
| `cookies` | To notice when you sign in on the Potted website, and to read its session if Chrome does not send it, so the panel can sign in automatically |
| Host access to the Potted site | To call the site's API and follow its sign-in. Other servers are asked for only when you enter one under Server |
| `tabs` | To read the current tab's address, for matching the stream and picking up the token from the connect page |

## Files

| File | What it is |
| --- | --- |
| `manifest.json` | Extension manifest (Manifest V3) |
| `background.js` | Opens the panel from the toolbar icon; stores the token from the connect page |
| `shared.js` | Settings, the connect flow's nonce check, and reading a stream or token out of a tab address |
| `test/` | Tests for `shared.js` (`pnpm --filter @potted/extension test`) |
| `panel.html`, `panel.css`, `panel.js` | The panel |
| `fonts/` | Geist and Big Shoulders, shipped so the panel matches the website (OFL licences beside them) |
