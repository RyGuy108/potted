# Backups and uptime alerts

Potted keeps everything in one data folder (`POTTED_DATA_DIR`, `/data` on Railway): `potted.json` and the custodial wallet keys `wallets.json`. Two kinds of backup protect it.

| | Where | How often | Kept |
|---|---|---|---|
| Hourly copies | `/data/backups/` on the same volume | every hour | newest 48 |
| Off-site copies | an S3-compatible bucket (a Railway bucket, Cloudflare R2, S3) | every 6 hours, one file per UTC day | 30 days (`POTTED_BACKUP_KEEP_DAYS`) |

The hourly copies are quick to restore but go with the volume. The off-site copies survive a lost volume or a deleted service.

## Turning on off-site copies

1. Create a bucket. On Railway: in the project, **Create → Bucket**. Put it in a different region from the service if you like.
2. On the Potted service, add these variables. With a Railway bucket named `potted-backups`, reference its credentials so they stay current:

   | Variable | Railway value |
   |---|---|
   | `POTTED_BACKUP_BUCKET` | `${{potted-backups.BUCKET}}` |
   | `POTTED_BACKUP_ENDPOINT` | `${{potted-backups.ENDPOINT}}` |
   | `POTTED_BACKUP_REGION` | `${{potted-backups.REGION}}` |
   | `POTTED_BACKUP_ACCESS_KEY_ID` | `${{potted-backups.ACCESS_KEY_ID}}` |
   | `POTTED_BACKUP_SECRET_ACCESS_KEY` | `${{potted-backups.SECRET_ACCESS_KEY}}` |
   | `POTTED_BACKUP_KEY` | 32 random bytes: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |

   For a bucket that wants path-style URLs (some older buckets), also set `POTTED_BACKUP_PATH_STYLE=1`.
3. **Save `POTTED_BACKUP_KEY` somewhere outside Railway**, such as a password manager. Every off-site file is encrypted with it (AES-256-GCM); without the key the files cannot be opened.
4. Redeploy. The first upload runs 2 minutes after start. `/api/health` shows `offsite.lastUploadAt` and `offsite.lastFile`.

The bucket holds wallet keys (encrypted), so keep its credentials as private as the service's.

## Restore check

After every upload the server downloads the file it just sent and checks that a restore would work: it opens with `POTTED_BACKUP_KEY`, holds exactly the files that were sent, parses as Potted data, and every wallet key in it matches its wallet's address (so funds held there could still be moved). The log says `off-site backup restore check passed` with the counts. A failure shows on `/api/health` (and makes `?strict=1` answer 503) and goes to error reports.

To check a backup yourself without writing anything: `pnpm --filter @potted/web backup check 2026-12-14` (or a `.pbak` file you downloaded).

## Restoring

Restoring never happens automatically. With the bucket variables and `POTTED_BACKUP_KEY` in `apps/web/.env.local`:

```bash
pnpm --filter @potted/web backup list                       # the days on hand
pnpm --filter @potted/web backup get 2026-12-14 ./restore   # decrypts that day into an empty folder
pnpm --filter @potted/web backup open ./2026-12-14.pbak ./restore   # a file downloaded from the bucket's Files tab
```

Then, to put it back on Railway: stop the service (or scale it to 0), copy `potted.json` and `wallets.json` from `./restore` over the ones in `/data`, and start it. Sealed tokens in the data (Kick, the Twitch bot) open only with the same `SESSION_SECRET` (or `POTTED_TOKEN_KEY`), so restore onto a service with the same value.

`pnpm --filter @potted/web backup now` uploads the local `POTTED_DATA_DIR` straight away.

## Uptime alerts

`/api/health` lists anything wrong in `issues`: the background job stopped or stuck, a failed or late hourly backup, a failed or late off-site backup, a half-set-up bucket, or a second server on the same data. Plain `/api/health` always answers 200, so Railway's deploy health check never fails a redeploy. `/api/health?strict=1` answers **503** whenever `issues` is not empty.

Point an uptime checker at the strict address so it alerts both when the site is down and when it is up but unhealthy. With [UptimeRobot](https://uptimerobot.com) (free):

1. **Add New Monitor**, type **HTTP(s)**.
2. URL: `https://<your Potted address>/api/health?strict=1`, interval 5 minutes.
3. Alert contact: your email (or the app). Save.

To see what tripped an alert, open `/api/health` in a browser: `issues` says it in plain words.
