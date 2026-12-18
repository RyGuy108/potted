import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { healthIssues, type HealthInput } from "@/lib/health";
import { flushPostgres, loadFromPostgres, postgresConfigured, postgresStatus, resetPostgresForTests, schedulePostgresSync, syncToPostgres, type PostgresDeps } from "@/lib/postgres";
import { type Db, db, resetForTests } from "@/lib/store";

describe("postgres store: when it is on", () => {
  it("needs DATABASE_URL, and steps aside for the Supabase mirror", () => {
    expect(postgresConfigured({})).toBe(false);
    expect(postgresConfigured({ DATABASE_URL: "postgres://x" })).toBe(true);
    expect(postgresConfigured({ DATABASE_URL: "postgres://x", SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k" })).toBe(false);
  });

  it("records a failed sync for the health check, and the next sync that works clears it", async () => {
    resetForTests();
    resetPostgresForTests();
    let fail = true;
    const deps: PostgresDeps = {
      env: { DATABASE_URL: "postgres://stand-in" },
      connect: async () => {
        if (fail) throw new Error("connect ECONNREFUSED");
        return { query: (async () => ({ rows: [] })) as never, end: async () => {} };
      },
    };
    db().users.push({ id: "u_a", name: "A", role: "fan", wallet: "w", createdAt: 1 });
    schedulePostgresSync(db, deps);
    await expect(flushPostgres(db, deps)).rejects.toThrow("ECONNREFUSED");
    expect(postgresStatus().lastError).toContain("ECONNREFUSED");

    fail = false;
    schedulePostgresSync(db, deps);
    await flushPostgres(db, deps);
    expect(postgresStatus().lastError).toBeNull();
    expect(postgresStatus().lastSyncAt).not.toBeNull();
  });

  it("puts a plain line on health without the error's text", () => {
    const now = Date.now();
    const h: HealthInput = {
      now,
      upMs: 60 * 60_000,
      schedulerWanted: false,
      scheduler: { on: false, running: false, last: null, lastError: null } as never,
      ops: { store: "file, mirrored to Postgres", lastSavedAt: now, lastBackup: null, lastBackupAt: null, lastBackupError: null, otherServer: null, databaseFailedAt: now },
      offsite: { on: false, problem: null, lastUploadAt: null, lastFile: null, lastBytes: null, lastError: null, lastErrorAt: null, lastCheckedAt: null, lastCheckError: null } as never,
    };
    expect(healthIssues(h)).toEqual(["Saving to the database failed; the server log has the reason."]);
  });
});

/**
 * Against a real database when POTTED_TEST_DATABASE_URL is set (CI leaves it
 * unset, so these skip there). Each run uses its own schema.
 */
const url = process.env.POTTED_TEST_DATABASE_URL;
describe.skipIf(!url)("postgres store: against a real database", () => {
  const schema = `potted_test_${process.pid}_${Date.now()}`;
  const deps: PostgresDeps = {
    env: { DATABASE_URL: url },
    connect: async (config) => {
      const client = new Client({ ...config, options: `-c search_path=${schema}` });
      await client.connect();
      return client;
    },
  };
  const admin = async (sql: string) => {
    const client = new Client({ connectionString: url });
    await client.connect();
    try {
      return await client.query(sql);
    } finally {
      await client.end();
    }
  };

  beforeEach(async () => {
    resetForTests();
    resetPostgresForTests();
    await admin(`drop schema if exists ${schema} cascade; create schema ${schema}`);
  });
  afterAll(async () => {
    await admin(`drop schema if exists ${schema} cascade`);
  });

  it("is empty on the first run, makes its tables, then round-trips the whole state", async () => {
    expect(await loadFromPostgres(deps)).toBeNull();
    const state: Db = db();
    state.users.push({ id: "u_fan", name: "Maya", role: "fan", wallet: "sim:u_fan", createdAt: 1 });
    state.users.push({ id: "u_cl", name: "Rook", role: "streamer", handle: "rook", wallet: "sim:u_cl", createdAt: 2 });
    state.events.push({ seq: 1, at: 2, type: "recap", handle: "rook", challengeId: "", message: "it's \"quoted\" and $1" });
    expect(await syncToPostgres(state, deps)).toEqual({ upserted: state.users.length + 1, deleted: 0 });

    const rows = await admin(`select id, handle, role from ${schema}.profiles order by id`);
    expect(rows.rows.find((r) => r.id === "u_cl")).toMatchObject({ handle: "rook", role: "streamer" });

    resetPostgresForTests();
    const loaded = await loadFromPostgres(deps);
    expect(loaded!.users.map((u) => u.id).sort()).toEqual(state.users.map((u) => u.id).sort());
    expect(loaded!.events[0]!.message).toBe("it's \"quoted\" and $1");
  });

  it("sends only changed rows, deletes removed ones, and sends nothing when nothing changed", async () => {
    const state = db();
    state.users.push({ id: "u_a", name: "A", role: "fan", wallet: "w", createdAt: 1 }, { id: "u_b", name: "B", role: "fan", wallet: "w", createdAt: 1 });
    await syncToPostgres(state, deps);
    expect(await syncToPostgres(state, deps)).toEqual({ upserted: 0, deleted: 0 });
    state.users = state.users.filter((u) => u.id !== "u_b");
    state.users.find((u) => u.id === "u_a")!.name = "Ana";
    expect(await syncToPostgres(state, deps)).toEqual({ upserted: 1, deleted: 1 });
    const rows = await admin(`select id, name from ${schema}.profiles where id in ('u_a', 'u_b')`);
    expect(rows.rows).toEqual([{ id: "u_a", name: "Ana" }]);
  });

  it("leaves the database as it was when a write fails part way, and sends the same changes next time", async () => {
    const state = db();
    state.users.push({ id: "u_a", name: "A", role: "fan", wallet: "w", createdAt: 1 });
    await syncToPostgres(state, deps);
    // A second account with the same handle breaks the unique index, after the first row in the batch was written.
    state.users.push({ id: "u_x", name: "X", role: "streamer", handle: "dup", wallet: "w", createdAt: 1 }, { id: "u_y", name: "Y", role: "streamer", handle: "dup", wallet: "w", createdAt: 1 });
    await expect(syncToPostgres(state, deps)).rejects.toThrow();
    const after = await admin(`select id from ${schema}.profiles order by id`);
    expect(after.rows.map((r) => r.id)).not.toContain("u_x");
    state.users = state.users.filter((u) => u.id !== "u_y");
    expect((await syncToPostgres(state, deps)).upserted).toBeGreaterThanOrEqual(1);
    const fixed = await admin(`select id from ${schema}.profiles where id = 'u_x'`);
    expect(fixed.rowCount).toBe(1);
  });

  it("keeps challenges, pledges and clips in their own tables", async () => {
    const state = db();
    state.challenges.push({
      id: "c_1",
      streamerId: "u_cl",
      gameId: "lichess",
      title: "Win 3 in a row",
      status: "claimed",
      totalMicro: 5_000_000,
      goalMicro: 10_000_000,
      createdAt: Date.parse("2026-12-18T00:00:00Z"),
      claim: { clipUrl: "https://clips.twitch.tv/x", claimedAt: Date.parse("2026-12-18T01:00:00Z"), disputedBy: ["u_fan"] },
    } as never);
    state.pledges.push({ id: "p_1", challengeId: "c_1", userId: "u_fan", amountMicro: 5_000_000 } as never);
    await syncToPostgres(state, deps);
    const c = await admin(`select status, total_micro::int as total, goal_micro::int as goal from ${schema}.challenges`);
    expect(c.rows[0]).toEqual({ status: "claimed", total: 5_000_000, goal: 10_000_000 });
    const clip = await admin(`select url, disputes from ${schema}.clips`);
    expect(clip.rows[0]).toEqual({ url: "https://clips.twitch.tv/x", disputes: 1 });
    const p = await admin(`select challenge_id, amount_micro::int as amount from ${schema}.pledges`);
    expect(p.rows[0]).toEqual({ challenge_id: "c_1", amount: 5_000_000 });
  });
});
