import { Client, type ClientConfig } from "pg";
import type { Db } from "./store";
import { rowsOf, TABLES, type Table } from "./supabase";

/**
 * Off-chain data in any Postgres database, reached with a plain connection
 * string (DATABASE_URL): Railway's Postgres, Neon, or Supabase's direct
 * connection. It works like the Supabase mirror: the app keeps running from
 * memory and the local file, loads its state from Postgres when the server
 * starts, and writes back whatever changed after each save. The tables are
 * the ones in supabase/migrations, created here if they are missing.
 *
 * Each load or sync opens one connection and closes it when done, so an idle
 * app holds no connection open. That lets the database (and, on Railway's
 * Free plan, the app) sleep between visits.
 */

export interface PostgresDeps {
  env: Record<string, string | undefined>;
  /** Opens a connection. Tests pass a stand-in. */
  connect: (config: ClientConfig) => Promise<Pick<Client, "query" | "end">>;
}

const defaults = (): PostgresDeps => ({
  env: process.env,
  connect: async (config) => {
    const client = new Client(config);
    await client.connect();
    return client;
  },
});

/** Supabase's REST mirror wins when both are set, so one database gets the writes. */
export function postgresConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.DATABASE_URL) && !(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}

/** The same tables as supabase/migrations/20261118000000_potted.sql, without the parts only Supabase needs. */
export const SCHEMA = `
create table if not exists profiles (
  id text primary key,
  name text not null,
  role text not null check (role in ('fan', 'streamer', 'mod')),
  handle text unique,
  wallet text not null,
  created_at timestamptz not null,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create table if not exists challenges (
  id text primary key,
  streamer_id text not null,
  game_id text not null,
  title text not null,
  status text not null,
  total_micro bigint not null default 0,
  goal_micro bigint not null default 0,
  created_at timestamptz not null,
  settled_at timestamptz,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists challenges_streamer on challenges (streamer_id, created_at desc);
create index if not exists challenges_game on challenges (game_id, status);
create table if not exists pledges (
  id text primary key,
  challenge_id text not null,
  user_id text not null,
  amount_micro bigint not null,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists pledges_challenge on pledges (challenge_id);
create index if not exists pledges_user on pledges (user_id);
create table if not exists clips (
  id text primary key,
  challenge_id text not null,
  streamer_id text not null,
  url text not null,
  claimed_at timestamptz not null,
  disputes int not null default 0,
  ruling text check (ruling in ('upheld', 'rejected')),
  updated_at timestamptz not null default now()
);
create table if not exists app_state (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
`;

/** The columns each table is written with; updated_at is set by the database. */
const COLUMNS: Record<Table, string[]> = {
  profiles: ["id", "name", "role", "handle", "wallet", "created_at", "data"],
  challenges: ["id", "streamer_id", "game_id", "title", "status", "total_micro", "goal_micro", "created_at", "settled_at", "data"],
  pledges: ["id", "challenge_id", "user_id", "amount_micro", "data"],
  clips: ["id", "challenge_id", "streamer_id", "url", "claimed_at", "disputes", "ruling"],
  app_state: ["id", "data"],
};

function config(env: Record<string, string | undefined>): ClientConfig {
  return {
    connectionString: env.DATABASE_URL,
    connectionTimeoutMillis: 15_000,
    // A stuck query must not hold the save queue forever.
    statement_timeout: 60_000,
    application_name: "potted",
  };
}

async function withClient<T>(deps: PostgresDeps, run: (client: Pick<Client, "query">) => Promise<T>): Promise<T> {
  const client = await deps.connect(config(deps.env));
  try {
    return await run(client);
  } finally {
    await client.end().catch(() => {});
  }
}

/** What was last written, per table and row, so each sync sends only changes. */
const sent = new Map<Table, Map<string, string>>();

let schemaReady = false;

async function ensureSchema(client: Pick<Client, "query">): Promise<void> {
  if (schemaReady) return;
  await client.query(SCHEMA);
  schemaReady = true;
}

/** Loads the whole state, or null when the database has none yet (the first run). */
export async function loadFromPostgres(deps: PostgresDeps = defaults()): Promise<Db | null> {
  return withClient(deps, async (client) => {
    await ensureSchema(client);
    const state = await client.query<{ data: Omit<Db, "users" | "challenges" | "pledges"> }>("select data from app_state where id = 'state'");
    if (!state.rows[0]) return null;
    // One query at a time: a connection runs its queries in order anyway.
    const profiles = await client.query<{ data: unknown }>("select data from profiles order by id");
    const challenges = await client.query<{ data: unknown }>("select data from challenges order by id");
    const pledges = await client.query<{ data: unknown }>("select data from pledges order by id");
    const loaded = {
      ...state.rows[0].data,
      users: profiles.rows.map((r) => r.data),
      challenges: challenges.rows.map((r) => r.data),
      pledges: pledges.rows.map((r) => r.data),
    } as Db;
    // Remember what is there now, so the first save only sends changes.
    const rows = rowsOf(loaded);
    for (const t of TABLES) sent.set(t, new Map(rows[t].map((r) => [r.id, JSON.stringify(r)])));
    return loaded;
  });
}

const CHUNK = 500;

/**
 * Writes the rows that changed since the last sync and deletes the ones that
 * are gone, in one transaction, so a failed sync leaves the database as it
 * was and the next one sends the same changes again.
 */
export async function syncToPostgres(state: Db, deps: PostgresDeps = defaults()): Promise<{ upserted: number; deleted: number }> {
  const rows = rowsOf(state);
  const plan = TABLES.map((table) => {
    const before = sent.get(table) ?? new Map<string, string>();
    const now = new Map(rows[table].map((r) => [r.id, JSON.stringify(r)]));
    return {
      table,
      now,
      changed: rows[table].filter((r) => before.get(r.id) !== now.get(r.id)),
      gone: [...before.keys()].filter((id) => !now.has(id)),
    };
  });
  const upserted = plan.reduce((n, p) => n + p.changed.length, 0);
  const deleted = plan.reduce((n, p) => n + p.gone.length, 0);
  if (upserted + deleted === 0) return { upserted, deleted };

  await withClient(deps, async (client) => {
    await ensureSchema(client);
    await client.query("begin");
    try {
      for (const { table, changed, gone } of plan) {
        const cols = COLUMNS[table];
        const list = cols.join(", ");
        const updates = cols.filter((c) => c !== "id").map((c) => `${c} = excluded.${c}`).concat("updated_at = now()").join(", ");
        for (let i = 0; i < changed.length; i += CHUNK) {
          // One statement per chunk: the rows go as a JSON array and Postgres
          // turns them into records of the table's own types.
          await client.query(
            `insert into ${table} (${list}) select ${list} from jsonb_populate_recordset(null::${table}, $1::jsonb) on conflict (id) do update set ${updates}`,
            [JSON.stringify(changed.slice(i, i + CHUNK))],
          );
        }
        if (gone.length) await client.query(`delete from ${table} where id = any($1::text[])`, [gone]);
      }
      await client.query("commit");
    } catch (err) {
      await client.query("rollback").catch(() => {});
      throw err;
    }
  });
  for (const { table, now } of plan) sent.set(table, now);
  return { upserted, deleted };
}

let timer: ReturnType<typeof setTimeout> | undefined;
let running: Promise<unknown> = Promise.resolve();
const status: { lastSyncAt: number | null; lastError: string | null; lastErrorAt: number | null } = { lastSyncAt: null, lastError: null, lastErrorAt: null };

/** When the last sync finished, and the last error if the latest sync failed. Read by health.ts. */
export function postgresStatus(): Readonly<typeof status> {
  return status;
}

async function syncAndRecord(state: () => Db, deps: PostgresDeps): Promise<void> {
  try {
    await syncToPostgres(state(), deps);
    status.lastSyncAt = Date.now();
    status.lastError = null;
  } catch (err) {
    status.lastError = err instanceof Error ? err.message : String(err);
    status.lastErrorAt = Date.now();
    throw err;
  }
}

/** Called after every save: batches quick saves into one sync. */
export function schedulePostgresSync(state: () => Db, deps: PostgresDeps = defaults()): void {
  if (!postgresConfigured(deps.env)) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    timer = undefined;
    running = running.then(() => syncAndRecord(state, deps)).catch((err) => console.error("[postgres]", err instanceof Error ? err.message : err));
  }, 250);
}

/** Waits for pending writes; scripts call this before they exit. */
export async function flushPostgres(state: () => Db, deps: PostgresDeps = defaults()): Promise<void> {
  if (!postgresConfigured(deps.env)) return;
  if (!timer) return void (await running);
  clearTimeout(timer);
  timer = undefined;
  // The caller hears about a failure; the queue itself stays usable for the next save.
  const sync = running.then(() => syncAndRecord(state, deps));
  running = sync.catch(() => {});
  await sync;
}

/** Test hook. */
export function resetPostgresForTests(): void {
  sent.clear();
  schemaReady = false;
  clearTimeout(timer);
  timer = undefined;
  running = Promise.resolve();
  status.lastSyncAt = null;
  status.lastError = null;
  status.lastErrorAt = null;
}
