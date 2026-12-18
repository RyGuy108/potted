# Keys and accounts

Everything runs with no keys at all: the simulated ledger, the demo
accounts, rule-based drafting and the browser's own voice. Each key below
switches one real integration on. Keys go in `apps/web/.env.local`, one
per line as `NAME=value` with no quotes, and the server is restarted
after a change. That file is ignored by git; never paste keys into chat,
a commit or a pull request.

    cd apps/web
    cp ../../.env.example .env.local   # first time only
    open -e .env.local                 # edit, save, restart the server

## For the demo video

| What it turns on | Variable | Where to get it |
| --- | --- | --- |
| Google Search Console ownership (for Google sign-in branding) | `GOOGLE_SITE_VERIFICATION` | search.google.com/search-console → Add property → URL prefix → your site → HTML tag. Copy only the `content` value. The site then serves `<meta name="google-site-verification">` on every page. |
| Google sign-in | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | console.cloud.google.com → APIs & Services → Credentials → Create credentials → OAuth client ID → Web application. Authorized redirect URI: `http://localhost:3000/api/auth/google/callback`. You are asked to set up the consent screen first; choose External and add your own address as a test user. |
| Twitch sign-in | `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET` | dev.twitch.tv/console → Register Your Application. OAuth redirect URL: `http://localhost:3000/api/auth/twitch/callback`. Category: Website Integration. Then Manage → New Secret. |
| Announcer voices, milestone sound effects, streamers' own cloned voices | `ELEVENLABS_API_KEY` | elevenlabs.io → your profile → API Keys → Create. Give the key Text to Speech, Sound Effects and Voices (write) access. Voice cloning needs a plan that includes Instant Voice Cloning. |
| Grok drafting and moderator checklist | `XAI_API_KEY` | console.x.ai → API Keys → Create. Set `XAI_MODEL` if your account lists a different model name than `grok-4.7`. |
| Rehearsal buttons (simulate a win or a miss) | `POTTED_ALLOW_SIMULATED_RESULTS=true` | No account. Leave it `false` for anything public. |

## For real results from games

| What it turns on | Variable | Where to get it |
| --- | --- | --- |
| Chess | none | Lichess's public API needs no key. `LICHESS_TOKEN` is optional and only raises rate limits (lichess.org → Preferences → API access tokens). |
| Brawl Stars | `BRAWLSTARS_API_KEY` | developer.brawlstars.com → My Account → Create New Key. The key only works from the IP addresses you list, so add your current public IP, and the host's when deployed. |
| Fortnite | `FORTNITE_API_KEY` | dash.fortnite-api.com → sign in → API key. The player's stats must be public in Fortnite's settings. |
| Any Steam game | `STEAM_API_KEY` | steamcommunity.com/dev/apikey. The streamer's profile and game details must be public. |
| Twitch stream goals (stay live N minutes, reach N viewers) | `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET` | The same Twitch app as sign-in. The checker uses an app token, so no extra scope. |

## For Solana and QuickNode

The app runs on the simulated ledger until these are set. Do them in
this order (commands from the repo root unless noted):

1. **Deploy the program.** Follow `programs/escrow/README.md` on the
   `feat/escrow-program` branch. `anchor deploy` prints the program id.
2. **Make the server key**, which pays fees, reports results and runs the
   test USDC faucet:
   `solana-keygen new -o ~/potted-verifier.json`, then
   `solana airdrop 2 $(solana-keygen pubkey ~/potted-verifier.json) --url devnet`
   (or use faucet.solana.com).
3. **Fill in `.env.local`:**

   | Variable | Value |
   | --- | --- |
   | `POTTED_PROGRAM_ID` | The id from step 1 |
   | `VERIFIER_SECRET_KEY` | The whole contents of `~/potted-verifier.json`, the `[12,34,…]` list |
   | `SOLANA_RPC_URL` | `https://api.devnet.solana.com`, or a QuickNode devnet endpoint for fewer rate limits |

4. **Create the test USDC mint:** from `apps/web`, run
   `pnpm solana:setup`. It prints a `USDC_MINT=` line; put it in
   `.env.local`.
5. **Switch the app over:** set `POTTED_LEDGER=solana` and restart. Every
   account, including the demo ones, gets a devnet wallet, and receipts
   link to Solana Explorer.

By default, wallets in this mode are custodial: the server holds each
account's key in `.data/wallets.json` and signs for it. With Privy set up
(below), accounts that sign in for real (email, Google, Twitch, Discord)
get a wallet made by Privy instead, and the server asks Privy to sign
their transactions. The demo and test accounts stay custodial.

| Turns on | Variable | Where to get it |
| --- | --- | --- |
| Privy wallets | `PRIVY_APP_ID`, `PRIVY_APP_SECRET` | dashboard.privy.io → create an app → Settings → Basics shows the App ID and App secret. Under Wallets, make sure server-side wallet creation is allowed. Only used with `POTTED_LEDGER=solana`. |

| Turns on | Variable | Where to get it |
| --- | --- | --- |
| On-chain activity page, and pledge alerts carried by the Stream (with their speed on the overlay) | `QUICKNODE_WEBHOOK_SECRET` | quicknode.com → Streams → create a Stream (steps in `docs/quicknode.md`) → Settings → Security token. Needs `POTTED_PROGRAM_ID` too. |
| Charity Stream (USDC arriving at causes' wallets) | `QUICKNODE_CAUSES_SECRET` | A second Stream; see `docs/quicknode.md`. |
| Grok posts on X from on-chain moments | `X_API_KEY`, `X_API_SECRET`, `X_ACCESS_TOKEN`, `X_ACCESS_SECRET`, `POTTED_X_POSTS=auto` | console.x.com → your app → Keys and tokens: the API key and secret, then generate an Access Token and Secret for Potted's own account with Read and Write permission. Pay-per-use: about $0.20 per post with a link. Without `POTTED_X_POSTS=auto`, posts stay as drafts on /activity. |
| `!potted` bot on Twitch | `TWITCH_BOT_USERNAME` (plus the Twitch sign-in keys above) | Make a Twitch account for the bot and set its name here. In the Twitch developer console, add `<POTTED_PUBLIC_URL>/api/twitch-bot/callback` to your app's OAuth Redirect URLs. Then open `/twitch-bot` on the site, press Connect, and sign in to Twitch as the bot. The server keeps the bot's tokens sealed and renews them itself. `TWITCH_BOT_TOKEN` and `TWITCH_BOT_REFRESH_TOKEN` still work as a starting point. The bot joins every streamer's linked Twitch channel. |
| `!potted` bot on Kick | `KICK_CLIENT_ID`, `KICK_CLIENT_SECRET` (and `POTTED_PUBLIC_URL`) | Turn on two-factor sign-in on your Kick account, then kick.com/settings/developer → create an app. Redirect URL `<POTTED_PUBLIC_URL>/api/connect/kick/callback`, scopes `user:read channel:read chat:write events:subscribe`, webhooks on with URL `<POTTED_PUBLIC_URL>/api/webhooks/kick`. Streamers press "Connect Kick" on their Channel page. Full steps and the live test script: `docs/kick.md`. There is no Kick webhook secret: Kick signs with its public key. |
| Sealing stored tokens with a dedicated key (optional) | `POTTED_TOKEN_KEY` | `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. Without it, the key is derived from `SESSION_SECRET`. Changing either later means streamers reconnect Kick. |
| `!potted` bot on YouTube | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (the sign-in ones) | In Google Cloud, enable the YouTube Data API v3 and add `https://<domain>/api/connect/youtube/callback` as a redirect URI. Streamers press "Connect YouTube"; the bot reads their live chat while they are live on YouTube. Each read costs YouTube API quota, so it reads every 8 seconds at most. |
| Garden badges as compressed NFTs (instead of Token-2022 mints) | `POTTED_BADGES=compressed`, `BADGE_TREE`, `BADGE_COLLECTION` | Nothing to sign up for. With Solana set up and `POTTED_PUBLIC_URL` set, run `pnpm badges:setup` from `apps/web` once (the server key needs about 0.5 SOL); it prints the three lines. Wallets and explorers show compressed NFTs through an RPC with the DAS API (QuickNode's DAS add-on, Helius). |
| Pledge from X (Solana Actions / Blinks) | `POTTED_PUBLIC_URL` | Nothing to sign up for. Wallets and X need a public https address, so run the app behind a tunnel (e.g. `cloudflared tunnel --url http://localhost:3000`) and set this to it. To unfurl on X itself, register the domain at dial.to/register; "Open the Blink" on a challenge page (`/c/<id>/blink`) works without that: it shows the card and a Solana Pay QR code per amount that Phantom or Solflare can scan. |

## Email sign-in

Email sign-in works with no key on a development server: with no mail
service connected, the code is shown on screen. To mail it:

| Turns on | Variable | Where to get it |
| --- | --- | --- |
| Sign-in codes to anyone, no domain needed | `BREVO_API_KEY`, `EMAIL_FROM` | brevo.com (free, 300 emails a day) → Senders, Domains & Dedicated IPs → Senders → add and verify the address you send from (a Gmail address works). Then SMTP & API → API Keys → Generate. Set `EMAIL_FROM` to that address, e.g. `Potted <you@gmail.com>`. Used first when set. |
| Sign-in codes by email (Resend) | `RESEND_API_KEY`, optionally `EMAIL_FROM` | resend.com → API Keys → Create. Without a verified domain Resend only delivers to your own address; `EMAIL_FROM` defaults to `Potted <onboarding@resend.dev>`. |

Production always requires a configured mail service and delivers codes to the mailbox.

`POTTED_SUPPORT_EMAIL` is the address people write to for help. When set, it shows as Contact in the footer and on the privacy and terms pages; unset, those pages point to GitHub issues. Set it only once mail to it reaches someone. A free way on a domain whose DNS is on Cloudflare: the domain's dashboard → Email → Email Routing → turn it on (it adds the MX and SPF records), add a custom address that forwards to your own inbox, and confirm the mail Cloudflare sends there.

`SENTRY_DSN` turns on error reports. Make a free account at sentry.io, create a Node.js project, and copy its DSN (Settings → Projects → your project → Client Keys). With it set, crashes while rendering a page or running a route, unhandled promise errors and failed backups are sent to Sentry, at most 30 an hour and the same error once every 10 minutes. Each report holds the error, its stack, the request's method and path and the deploy's commit; never query strings, cookies, headers or who was signed in. Sentry emails you new issues by default.

## Supabase (off-chain data)

Without these, everything is kept in `apps/web/.data/potted.json`. With
them, the app loads its state from Supabase when it starts and writes
every change back, so it survives redeploys and serverless hosts.

1. supabase.com → New project.
2. SQL Editor → paste `supabase/migrations/20261118000000_potted.sql` →
   Run. It creates `profiles`, `challenges`, `pledges`, `clips` and
   `app_state`, with row level security on.
3. Project Settings → API: copy the Project URL and the `service_role`
   key into `.env.local`:

   | Variable | Value |
   | --- | --- |
   | `SUPABASE_URL` | `https://<project>.supabase.co` |
   | `SUPABASE_SERVICE_ROLE_KEY` | The `service_role` key (secret: server only, never in the browser) |

4. Restart. On the first start Supabase is empty, so the app pushes what
   the local file holds; after that Supabase is the source. The sample
   script reads and writes Supabase too.

## Postgres (off-chain data, any host)

`DATABASE_URL` does the same job as the Supabase keys with any Postgres:
Railway's Postgres, Neon, or Supabase's direct connection string. The app
creates the tables it needs (the same ones as the Supabase migration) on
the first start, pushes what the local file holds, and from then on loads
its state from Postgres when it starts and writes each change back in one
transaction. If both are set, the Supabase keys win and `DATABASE_URL` is
ignored, so only one database ever gets the writes.

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | `postgresql://user:password@host:5432/db`. Add `?sslmode=require` for hosts that need TLS (Neon, Supabase). Secret. |

The file on the volume stays the working copy, and backups still come from
it. Each load or write opens one connection and closes it, so an idle app
holds no connection open and a database that sleeps when idle can sleep.
When a write fails, `/api/health` lists "Saving to the database failed"
(the reason is only in the server log) until the next write works; the
changes are sent again with the next save.

**On Railway's Free plan:** a project gets one volume (0.5 GB), and Potted's
data folder already uses it. A Railway Postgres service needs a volume of
its own, so it only fits on Hobby or above. On Free, use a Postgres from
outside Railway that has a free tier and sleeps when idle, such as Neon.

## For hosting

| Variable | Value |
| --- | --- |
| `POTTED_PUBLIC_URL` | The site's address, e.g. `https://potted.example.com`. Also add this address's callback URLs to each sign-in provider. |
| `SESSION_SECRET` | A long random string: `openssl rand -hex 32`. |

## Optional

Some services are parked for the launch and stay off even with their keys set: X posts, Brawl Stars, Fortnite, the YouTube and Kick bots, Privy, Resend, Blinks, compressed badges, the charity Stream and the demo seed. [parked.md](parked.md) lists them and how `POTTED_UNPARK` brings each back.

| Variable | What it does |
| --- | --- |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | Discord sign-in. discord.com/developers → New Application → OAuth2. Redirect: `http://localhost:3000/api/auth/discord/callback`. |
| `ELEVENLABS_VOICE_ID` | Use one custom voice for every stream, overriding the streamer's choice. |
| `XAI_COMMENTARY_MODEL` | A faster Grok model for the overlay's one-line reaction to each pledge (default: `XAI_MODEL`). The reaction is shown, never read aloud; streamers can turn it off in settings. |

## Running it for real: one server, the background job, Blink limits

**Exactly one server.** All data lives in `POTTED_DATA_DIR` (`potted.json` and the custodial wallet keys `wallets.json`). On Railway: one service, a volume at `/data`, `POTTED_DATA_DIR=/data`, replicas = 1. On start the server claims the folder (`server.lock`, refreshed every 15s). A redeploy overlaps the old and new server for a few seconds, which is logged as a note; if two servers keep using the folder for 30 seconds, the older one logs an error and `/api/health` shows a warning until the other stops. Supabase or `DATABASE_URL`, if set, is a mirror that the server loads back on start, not a second writer.

**Backups.** Every hour, `potted.json` and `wallets.json` are copied to `/data/backups/` (the newest 48 of each are kept; wallet copies are owner-only). To restore: stop the service, copy a backup over `potted.json`, start it. These copies share the volume, so also turn on the encrypted off-site copies in a bucket: [backups.md](backups.md).

**Background job.** Every 20s the server expires old requests, refunds challenges past their deadline, checks results, and releases held overlay lines, with no page load needed. `POTTED_TICK_MS` changes the interval; `POTTED_SCHEDULER=off` turns it off.

**Health.** `GET /api/health` shows the background job, last save, the hourly and off-site backups, and anything wrong in `issues`. Point Railway's health check at it (always 200), and an uptime checker at `/api/health?strict=1` (503 when `issues` is not empty): [backups.md](backups.md).

**Blink limits** (each Blink pledge costs the server a fee and may top the wallet up with test USDC):

| Variable | Default | Meaning |
|---|---|---|
| `POTTED_BLINK_PER_WALLET` | 10 | pledges per wallet per hour |
| `POTTED_BLINK_PER_IP` | 30 | pledges per network address per hour |
| `POTTED_BLINK_PER_HOUR` | 300 | pledges from everyone per hour |
| `POTTED_BLINK_TOPUP_USD` | 500 | test USDC the faucet gives a wallet, ever |

## Demo accounts and clean slates

**Demo accounts.** `POTTED_DEMO_ACCOUNTS=on|off` controls the six test accounts (Tester One/Two, Test Climber/Two, Keeper Test/Two), the demo climbers Ryan and Kai, the one-click demo logins (website and extension) and the name-only "try the demo" sign-ups for planters and climbers. Unset, they are **off on Railway production** (`RAILWAY_ENVIRONMENT_NAME=production`) and on everywhere else. Keepers sign up with email or a provider like everyone else, then enter the invite code in `POTTED_KEEPER_CODE` (without it, the Keeper option is hidden and keeper sign-up is closed). `POTTED_TEST_ACCOUNTS=off` still turns off just the six test accounts.

**Clean slates.** `apps/web/src/lib/purge.ts` lists one-time purges. On Railway production each runs once at start: it writes the whole state to `/data/backups/pre-purge-<id>.json` (and the wallet keys to `pre-purge-<id>-wallets.json`), then removes every account and everything tied to accounts. It keeps the cookie secret, cause wallets and the wallet key file. The server log lists every account removed. `POTTED_PURGE=off` skips it; `POTTED_PURGE=force` runs it off Railway. To undo one: stop the service, copy the pre-purge backup over `/data/potted.json`, set `POTTED_PURGE=off`, start it (with Supabase or `DATABASE_URL` on, the restored file is not pushed back automatically, so restore the database too or unset its keys first).
