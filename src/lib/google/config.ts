import { headers } from "next/headers";

/**
 * Google endpoints live behind this config so tests can point the whole integration at a local fake server
 * (e2e/fake-google.ts). Defaults are the real Google URLs.
 *  GOOGLE_OAUTH_BASE  token + revoke endpoints   (default https://oauth2.googleapis.com)
 *  GOOGLE_AUTH_URL    consent screen             (default https://accounts.google.com/o/oauth2/v2/auth, or ${GOOGLE_OAUTH_BASE}/auth when only the base is set)
 *  GOOGLE_API_BASE    Calendar + userinfo APIs   (default https://www.googleapis.com)
 */
export const googleBase = {
  oauth: () => (process.env.GOOGLE_OAUTH_BASE || "https://oauth2.googleapis.com").replace(/\/+$/, ""),
  auth: () =>
    process.env.GOOGLE_AUTH_URL ||
    (process.env.GOOGLE_OAUTH_BASE ? `${process.env.GOOGLE_OAUTH_BASE.replace(/\/+$/, "")}/auth` : "https://accounts.google.com/o/oauth2/v2/auth"),
  api: () => (process.env.GOOGLE_API_BASE || "https://www.googleapis.com").replace(/\/+$/, ""),
};

/** The card, the inbox and the sync only exist when the owner has created a Google OAuth client. */
export function googleConfigured(): boolean {
  return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

/**
 * Scopes, the minimum that does the job:
 *  - calendar.events                 read + write events (list, insert, patch, delete) on the calendars the owner can edit
 *  - calendar.calendarlist.readonly  only the list of calendars for the picker (narrower than calendar.readonly,
 *                                    which would also expose calendar settings and sharing details)
 *  - openid email                    to show which Google account is connected
 */
export const GOOGLE_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
];

export const KL_TZ = "Asia/Kuala_Lumpur";

/** The public origin of this app, e.g. https://darkroom-ledger.vercel.app (APP_URL wins, then the proxy headers, then Host). */
export async function appOrigin(): Promise<string> {
  const env = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL;
  if (env) return env.replace(/\/+$/, "");
  try {
    const h = await headers();
    const host = h.get("x-forwarded-host")?.split(",")[0].trim() || h.get("host");
    if (host) {
      const proto = h.get("x-forwarded-proto")?.split(",")[0].trim() || (/^(localhost|127\.)/.test(host) ? "http" : "https");
      return `${proto}://${host}`;
    }
  } catch {}
  return "http://localhost:3000";
}

export const redirectUri = async () => `${await appOrigin()}/api/google/callback`;

export const GOOGLE_STATE_COOKIE = "dl_gstate";
