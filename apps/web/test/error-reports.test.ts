import { afterEach, describe, expect, it, vi } from "vitest";
import { buildEvent, framesFrom, parseDsn, reportError } from "../src/lib/error-reports";

const DSN = "https://abc123@o42.ingest.sentry.io/4507";
afterEach(() => vi.unstubAllGlobals());

describe("error reports", () => {
  it("reads a DSN and refuses anything else", () => {
    expect(parseDsn(DSN)).toEqual({ url: "https://o42.ingest.sentry.io/api/4507/envelope/", key: "abc123", dsn: DSN });
    expect(parseDsn("https://k@sentry.example.com/sub/7")!.url).toBe("https://sentry.example.com/sub/api/7/envelope/");
    for (const bad of [undefined, "", "nope", "http://k@h/1", "https://h/1", "https://k@h/abc"]) expect(parseDsn(bad)).toBeNull();
  });

  it("keeps only the path and turns a stack into frames", () => {
    const err = new TypeError("boom");
    err.stack = "TypeError: boom\n    at load (/app/src/lib/x.ts:10:5)\n    at /app/node_modules/next/dist/y.js:1:2";
    const ev = buildEvent(err, { where: "render", method: "GET", path: "/c/abc?token=secret" }, { RAILWAY_GIT_COMMIT_SHA: "54ee258450d9b8c5" });
    expect(ev.request).toEqual({ method: "GET", url: "/c/abc" });
    expect(JSON.stringify(ev)).not.toContain("secret");
    expect(ev.release).toBe("54ee258450d9");
    expect(ev.exception.values[0]).toMatchObject({ type: "TypeError", value: "boom" });
    expect(framesFrom(err.stack)).toEqual([
      { function: "<anonymous>", filename: "/app/node_modules/next/dist/y.js", lineno: 1, colno: 2, in_app: false },
      { function: "load", filename: "/app/src/lib/x.ts", lineno: 10, colno: 5, in_app: true },
    ]);
  });

  it("sends nothing without a DSN, and repeats an error at most every 10 minutes", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await reportError(new Error("x"), { where: "t" }, {})).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();

    const env = { SENTRY_DSN: DSN };
    const t = 1_000_000_000_000;
    expect(await reportError(new Error("same"), { where: "t" }, env, t)).toBe(true);
    expect(await reportError(new Error("same"), { where: "t" }, env, t + 60_000)).toBe(false);
    expect(await reportError(new Error("same"), { where: "t" }, env, t + 11 * 60_000)).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://o42.ingest.sentry.io/api/4507/envelope/");
    expect((init.headers as Record<string, string>)["x-sentry-auth"]).toContain("sentry_key=abc123");
    expect(String(init.body).split("\n")).toHaveLength(3);
  });

  it("never throws when Sentry is down", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    await expect(reportError(new Error("down"), { where: "t" }, { SENTRY_DSN: DSN }, 2_000_000_000_000)).resolves.toBe(false);
  });
});
