import { createHash, createHmac } from "node:crypto";

/**
 * Just enough of the S3 API for off-site backups (put, get, list, delete),
 * signed with AWS Signature Version 4. Works with Railway buckets,
 * Cloudflare R2 and AWS S3. No SDK, so no new dependency.
 */

export interface S3Target {
  endpoint: string; // e.g. https://t3.storageapi.dev
  bucket: string;
  region: string; // "auto" for Railway and R2
  accessKeyId: string;
  secretAccessKey: string;
  pathStyle?: boolean; // default: virtual-hosted (bucket.endpoint-host)
}

type Fetch = typeof fetch;

const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");
const hmac = (key: Buffer | string, data: string) => createHmac("sha256", key).update(data).digest();

/** RFC 3986 encoding, as SigV4 wants it. */
function encode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

function amzDate(now: Date): string {
  return now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

export interface SignInput {
  method: string;
  url: URL;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Extra headers to send and sign (names any case). */
  headers?: Record<string, string>;
  body?: Buffer | string;
  now?: Date;
}

/** Returns every header to send, Authorization included. */
export function signV4(input: SignInput): Record<string, string> {
  const now = input.now ?? new Date();
  const stamp = amzDate(now);
  const day = stamp.slice(0, 8);
  const payloadHash = sha256(input.body ?? "");
  const headers: Record<string, string> = { host: input.url.host, "x-amz-content-sha256": payloadHash, "x-amz-date": stamp };
  for (const [k, v] of Object.entries(input.headers ?? {})) headers[k.toLowerCase()] = v;
  const names = Object.keys(headers).sort();
  const canonicalHeaders = names.map((n) => `${n}:${(headers[n] ?? "").trim().replace(/\s+/g, " ")}\n`).join("");
  const signedHeaders = names.join(";");
  const query = [...input.url.searchParams.entries()]
    .map(([k, v]) => [encode(k), encode(v)] as const)
    .sort(([a, x], [b, y]) => (a < b ? -1 : a > b ? 1 : x < y ? -1 : x > y ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
  const path = input.url.pathname
    .split("/")
    .map((seg) => encode(decodeURIComponent(seg)))
    .join("/");
  const canonical = [input.method, path || "/", query, canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${day}/${input.region}/s3/aws4_request`;
  const toSign = ["AWS4-HMAC-SHA256", stamp, scope, sha256(canonical)].join("\n");
  const kDate = hmac(`AWS4${input.secretAccessKey}`, day);
  const kSigning = hmac(hmac(hmac(kDate, input.region), "s3"), "aws4_request");
  const signature = createHmac("sha256", kSigning).update(toSign).digest("hex");
  const out: Record<string, string> = { ...headers };
  delete out.host; // fetch sets it
  out.authorization = `AWS4-HMAC-SHA256 Credential=${input.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  return out;
}

export function objectUrl(t: S3Target, key = ""): URL {
  const base = new URL(t.endpoint);
  const path = key ? `/${key.split("/").map(encode).join("/")}` : "/";
  return t.pathStyle ? new URL(`${base.protocol}//${base.host}/${encode(t.bucket)}${path === "/" ? "" : path}`) : new URL(`${base.protocol}//${t.bucket}.${base.host}${path}`);
}

async function call(t: S3Target, method: string, url: URL, body: Buffer | undefined, fetchFn: Fetch): Promise<Response> {
  const headers = signV4({ method, url, region: t.region, accessKeyId: t.accessKeyId, secretAccessKey: t.secretAccessKey, body });
  const res = await fetchFn(url, { method, headers, body: body ? new Uint8Array(body) : undefined });
  if (!res.ok) throw new Error(`storage ${method} failed: HTTP ${res.status}`);
  return res;
}

export async function putObject(t: S3Target, key: string, body: Buffer, fetchFn: Fetch = fetch): Promise<void> {
  await call(t, "PUT", objectUrl(t, key), body, fetchFn);
}

export async function getObject(t: S3Target, key: string, fetchFn: Fetch = fetch): Promise<Buffer> {
  const res = await call(t, "GET", objectUrl(t, key), undefined, fetchFn);
  return Buffer.from(await res.arrayBuffer());
}

export async function deleteObject(t: S3Target, key: string, fetchFn: Fetch = fetch): Promise<void> {
  await call(t, "DELETE", objectUrl(t, key), undefined, fetchFn);
}

/** Keys under a prefix (first 1000, plenty for daily backups). */
export async function listKeys(t: S3Target, prefix: string, fetchFn: Fetch = fetch): Promise<string[]> {
  const url = objectUrl(t);
  url.searchParams.set("list-type", "2");
  url.searchParams.set("prefix", prefix);
  const res = await call(t, "GET", url, undefined, fetchFn);
  const xml = await res.text();
  return [...xml.matchAll(/<Key>([^<]*)<\/Key>/g)].map((m) => (m[1] ?? "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">"));
}
