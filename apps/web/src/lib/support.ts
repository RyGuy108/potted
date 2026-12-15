/**
 * The address people write to for help. Set POTTED_SUPPORT_EMAIL once mail
 * to it reaches someone (for example a forwarding rule to your inbox).
 * Unset or malformed, the site points to GitHub issues instead.
 */
const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i;

export function supportEmail(env: Record<string, string | undefined> = process.env): string | null {
  const value = env.POTTED_SUPPORT_EMAIL?.trim();
  return value && EMAIL.test(value) ? value : null;
}

export const ISSUES_URL = "https://github.com/RyGuy108/potted/issues";
