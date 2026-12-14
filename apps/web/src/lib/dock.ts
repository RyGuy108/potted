import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { isDeleted } from "./delete-account";
import { type ApiResult, handleExtAs } from "./ext-api";
import { getStreamer } from "./service";
import { type User, save } from "./store";

/**
 * The OBS control dock: a small page a climber adds to OBS as a Custom
 * Browser Dock, to run their pots without leaving the stream.
 *
 * OBS docks keep their own cookies and can't always finish a Google or
 * Twitch sign-in, so the dock signs in with its link instead. The link
 * carries a random secret kept on the climber's account; making a new link
 * on the Channel page turns the old one off at once.
 *
 * The dock can only do what a climber needs mid-stream, through the same
 * rules as the website and the extension.
 */

/** The extension API endpoints the dock may call. Everything else stays on the website. */
const DOCK_ENDPOINTS = new Set([
  "GET mine",
  "GET channel",
  "POST challenges/:id/lock",
  "POST challenges/:id/cancel",
  "POST challenges/:id/claim",
  "POST challenges/:id/check",
  "POST announcer",
  "POST endstream",
  "POST redemptions/:id",
]);

const newKey = () => randomBytes(24).toString("base64url");

/** The climber's dock secret, made the first time it is asked for. */
export function dockKeyOf(user: User): string {
  if (user.role !== "streamer") throw new Error("Only climbers have a control dock");
  if (!user.dockKey) {
    user.dockKey = newKey();
    save();
  }
  return user.dockKey;
}

/** A new dock secret; the old link stops working. */
export function resetDockKey(user: User): string {
  if (user.role !== "streamer") throw new Error("Only climbers have a control dock");
  user.dockKey = newKey();
  save();
  return user.dockKey;
}

export function dockPath(user: User): string {
  return `/dock/${user.handle}?key=${dockKeyOf(user)}`;
}

/** Compared as hashes, so the check takes the same time whatever was sent. */
function sameKey(given: string, expected: string): boolean {
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/** The climber a dock link belongs to, or undefined for a wrong, old or deleted one. */
export function dockUser(handle: string, key: string | null | undefined): User | undefined {
  if (!key) return undefined;
  const user = getStreamer(handle);
  if (!user || user.role !== "streamer" || isDeleted(user) || !user.dockKey) return undefined;
  return sameKey(key, user.dockKey) ? user : undefined;
}

export async function handleDock(method: string, handle: string, path: string[], body: Record<string, unknown>, key: string | null): Promise<ApiResult> {
  const user = dockUser(handle, key);
  if (!user) return { status: 401, json: { error: "This dock link is old or wrong. Copy a new one from Your channel on Potted." } };
  const [head, id, action, ...rest] = path;
  const endpoint = `${method} ${head}${id ? "/:id" : ""}${action ? `/${action}` : ""}`;
  if (rest.length || !DOCK_ENDPOINTS.has(endpoint)) return { status: 404, json: { error: "The dock can't do that. Use the website." } };
  return handleExtAs(method, path, new URLSearchParams(), body, user);
}
