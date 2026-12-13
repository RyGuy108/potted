/** Where the Potted server lives unless the user points the extension elsewhere. */
export const DEFAULT_BASE = "https://potted-production-25981257.up.railway.app";

/** The default before the site moved to Railway. A saved copy of it is dropped on update. */
export const OLD_DEFAULT_BASE = "http://localhost:3000";

/** The website's session cookie (see apps/web/src/lib/session.ts). */
const SESSION_COOKIE = "potted_uid";

export async function getSettings() {
  const { base, token } = await chrome.storage.local.get(["base", "token"]);
  return { base: (base || DEFAULT_BASE).replace(/\/+$/, ""), token: token || null };
}

/**
 * The connect page puts the account's token after the # in its address.
 * Returns it only when the address really is this server's connect page
 * and carries the nonce the panel stored when it opened that page, so a
 * link from anywhere else cannot sign the extension into another account.
 */
export function tokenFromConnectUrl(url, base, nonce) {
  if (!url || !nonce) return null;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (`${parsed.origin}${parsed.pathname}` !== `${base}/ext/connect`) return null;
  if (parsed.searchParams.get("nonce") !== nonce) return null;
  const match = parsed.hash.match(/^#potted-token=([A-Za-z0-9._-]+)$/);
  return match ? match[1] : null;
}

/**
 * Starts the connect flow: remembers a fresh nonce for this browser session
 * and returns the connect page address that carries it.
 */
export async function startConnect(base) {
  const nonce = crypto.randomUUID();
  await chrome.storage.session.set({ connectNonce: nonce });
  return `${base}/ext/connect?nonce=${nonce}`;
}

/**
 * Keeps the token from a connect page address when it matches the flow the
 * panel started, then forgets the nonce. Returns the token, or null.
 */
export async function takeConnectToken(url) {
  const { base } = await getSettings();
  const { connectNonce } = await chrome.storage.session.get("connectNonce");
  const token = tokenFromConnectUrl(url, base, connectNonce);
  if (!token) return null;
  await chrome.storage.session.remove("connectNonce");
  await chrome.storage.local.set({ token });
  return token;
}

/**
 * Points the extension at another server. The saved token belongs to the
 * old server, so it is dropped rather than sent to the new one. Returns
 * whether the address changed.
 */
export async function saveBase(next) {
  const { base } = await getSettings();
  if (next === base) return false;
  await chrome.storage.local.set({ base: next });
  await chrome.storage.local.remove("token");
  return true;
}

/** Works out which stream a tab is showing, from its address alone. */
export function streamFromUrl(url, base) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const parts = parsed.pathname.split("/").filter(Boolean);
  if (url.startsWith(`${base}/s/`) && parts[1]) return { handle: parts[1].toLowerCase() };
  const host = parsed.hostname.replace(/^(www|m)\./, "");
  if (host === "twitch.tv" && parts.length >= 1) {
    // twitch.tv/<channel>, not the site's own sections.
    const reserved = new Set(["directory", "videos", "settings", "subscriptions", "inventory", "wallet", "drops", "search", "downloads", "p", "jobs", "turbo", "store"]);
    if (!reserved.has(parts[0].toLowerCase())) return { platform: "twitch", channel: parts[0].toLowerCase() };
  }
  if (host === "youtube.com" && parts[0]?.startsWith("@")) return { platform: "youtube", channel: parts[0].slice(1).toLowerCase() };
  if (host === "kick.com" && parts[0]) return { platform: "kick", channel: parts[0].toLowerCase() };
  return null;
}

/**
 * If the user is signed in on the website, returns an extension token for
 * that account, otherwise null. The browser sends the site's cookie because
 * the extension has permission for the site; if it doesn't (a stricter
 * cookie setting), the extension reads the cookie itself and sends it.
 */
export async function tokenFromSiteSession(base) {
  const ask = async (headers) => {
    try {
      const response = await fetch(`${base}/api/ext-session`, { credentials: "include", cache: "no-store", headers });
      if (!response.ok) return null;
      const { token } = await response.json();
      return typeof token === "string" ? token : null;
    } catch {
      return null;
    }
  };
  const viaBrowser = await ask({});
  if (viaBrowser) return viaBrowser;
  try {
    const cookie = await chrome.cookies?.get({ url: base, name: SESSION_COOKIE });
    if (cookie?.value) return await ask({ "X-Potted-Session": cookie.value });
  } catch {
    // No permission for this server address: the user can still log in by hand.
  }
  return null;
}

/** How long the panel waits for the server before giving up on a request. */
export const REQUEST_TIMEOUT_MS = 8000;

/** What the panel says when the server is restarting or not answering. */
export const BUSY_MESSAGE = "Potted is restarting. Trying again in a few seconds.";

/**
 * Calls the server and returns its JSON. Gives up after REQUEST_TIMEOUT_MS,
 * so a button is never stuck waiting on a server that is restarting. A
 * timeout or a 502, 503 or 504 (the host's answer while a new version
 * starts) is marked `busy`, so the panel can retry quietly.
 */
export async function callServer(url, init = {}, { timeoutMs = REQUEST_TIMEOUT_MS, fetchImpl = fetch } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    response = await fetchImpl(url, { ...init, signal: controller.signal });
  } catch (cause) {
    const error = new Error(controller.signal.aborted ? BUSY_MESSAGE : `Cannot reach Potted at ${new URL(url).origin}. Is the server running?`);
    error.busy = controller.signal.aborted;
    error.cause = cause;
    throw error;
  } finally {
    clearTimeout(timer);
  }
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    const busy = [502, 503, 504].includes(response.status);
    const error = new Error(busy ? BUSY_MESSAGE : json.error || `Potted answered ${response.status}`);
    error.status = response.status;
    error.busy = busy;
    throw error;
  }
  return json;
}

/**
 * Wraps an async job so only one run happens at a time. A call made while
 * one is running does not start a second; it asks for one more run after
 * the current one, and calls made meanwhile share that run. `force` is kept
 * if any of those calls asked for it.
 */
export function oneAtATime(job) {
  let running = null;
  let again = false;
  let againForce = false;
  async function run(force) {
    if (running) {
      again = true;
      againForce ||= force;
      return;
    }
    running = (async () => {
      try {
        await job(force);
      } finally {
        running = null;
      }
    })();
    await running;
    if (again) {
      const nextForce = againForce;
      again = false;
      againForce = false;
      await run(nextForce);
    }
  }
  return (force = false) => run(force);
}
