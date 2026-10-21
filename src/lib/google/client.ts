import { query, queryOne } from "../db";
import { googleBase, googleConfigured, redirectUri } from "./config";
import { decryptToken, encryptToken } from "./crypto";
import { cleanColourMap, DEFAULT_COLOUR_MAP, type ColourMap } from "./colours";

/** Google said the owner must connect again (token revoked/expired) or has not connected at all. */
export class GoogleAuthError extends Error {}
/** Any other Google failure (network, 4xx, 5xx). The message is safe to show. */
export class GoogleApiError extends Error {
  constructor(message: string, public status = 0) { super(message); }
}

export type Connection = {
  userId: number;
  email: string;
  scopes: string;
  watched: string[];
  writeCalendarId: string;
  colourMap: ColourMap;
  pushEnabled: boolean;
  lookbackDays: number;
  needsReconnect: boolean;
  inboxCount: number | null;
  inboxCheckedAt: Date | null;
  connectedAt: Date;
  lastSyncAt: Date | null;
  lastError: string | null;
  lastErrorAt: Date | null;
};

type Row = {
  user_id: number; google_email: string; scopes: string; watched_calendars: unknown; write_calendar_id: string; colour_map: unknown;
  push_enabled: boolean; lookback_days: number; needs_reconnect: boolean; inbox_count: number | null; inbox_checked_at: Date | null;
  connected_at: Date; last_sync_at: Date | null; last_error: string | null; last_error_at: Date | null;
};
// Never select the token columns here: a Connection can safely be passed to components.
const SAFE_COLS = `user_id, google_email, scopes, watched_calendars, write_calendar_id, colour_map, push_enabled, lookback_days, needs_reconnect,
  inbox_count, inbox_checked_at, connected_at, last_sync_at, last_error, last_error_at`;

const map = (r: Row): Connection => ({
  userId: r.user_id, email: r.google_email, scopes: r.scopes,
  watched: Array.isArray(r.watched_calendars) ? r.watched_calendars.filter((x): x is string => typeof x === "string") : ["primary"],
  writeCalendarId: r.write_calendar_id || "primary",
  colourMap: cleanColourMap(r.colour_map),
  pushEnabled: r.push_enabled, lookbackDays: r.lookback_days, needsReconnect: r.needs_reconnect,
  inboxCount: r.inbox_count, inboxCheckedAt: r.inbox_checked_at, connectedAt: r.connected_at,
  lastSyncAt: r.last_sync_at, lastError: r.last_error, lastErrorAt: r.last_error_at,
});

/** The owner's connection (the app has one owner; rows are keyed by user for later). Tolerates the table not existing yet. */
export async function getConnection(userId?: number): Promise<Connection | null> {
  try {
    const r = userId
      ? await queryOne<Row>(`select ${SAFE_COLS} from google_connections where user_id = $1`, [userId])
      : await queryOne<Row>(`select ${SAFE_COLS} from google_connections order by connected_at limit 1`);
    return r ? map(r) : null;
  } catch (e) {
    if ((e as { code?: string }).code === "42P01") return null;
    throw e;
  }
}

/** The saved "entries to add" count is older than 15 minutes (or missing), so Home refreshes it in the background. */
/** Whole days since the owner last signed in to Google (the sign-in lapses after 7 days while the app is in Testing mode). */
export function connectionAgeDays(c: Connection): number {
  return Math.floor((Date.now() - c.connectedAt.getTime()) / 86_400_000);
}

export function inboxIsStale(c: Connection): boolean {
  return !c.needsReconnect && (!c.inboxCheckedAt || Date.now() - c.inboxCheckedAt.getTime() > 15 * 60_000);
}

/** A connection that can be used right now. */
export async function activeConnection(): Promise<Connection | null> {
  if (!googleConfigured()) return null;
  const c = await getConnection();
  return c && !c.needsReconnect ? c : null;
}

export async function recordGoogleError(userId: number, message: string) {
  await query("update google_connections set last_error = $2, last_error_at = now() where user_id = $1", [userId, message.slice(0, 500)]).catch(() => {});
}
export async function recordGoogleOk(userId: number) {
  await query("update google_connections set last_sync_at = now(), last_error = null, last_error_at = null where user_id = $1", [userId]).catch(() => {});
}

/* ------------------------------- OAuth ---------------------------------- */

const TIMEOUT_MS = 8000;

async function post(url: string, body: Record<string, string>) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, status: res.status, json };
}

export type TokenResponse = { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; id_token?: string };

export async function exchangeCode(code: string): Promise<TokenResponse> {
  try {
    const r = await post(`${googleBase.oauth()}/token`, {
      code, grant_type: "authorization_code", client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: await redirectUri(),
    });
    if (!r.ok) throw new GoogleApiError(`Google refused the sign-in (${String(r.json.error ?? r.status)}).`, r.status);
    return r.json as TokenResponse;
  } catch (e) {
    if (e instanceof GoogleApiError) throw e;
    throw new GoogleApiError("Could not reach Google. Please try again.");
  }
}

/** The email from the id_token (it came straight from Google's token endpoint over TLS, so it is not re-verified), else userinfo. */
export async function emailFromTokens(t: TokenResponse): Promise<string | null> {
  try {
    const p = t.id_token?.split(".")[1];
    if (p) {
      const email = (JSON.parse(Buffer.from(p, "base64url").toString("utf8")) as { email?: string }).email;
      if (email) return email;
    }
  } catch {}
  if (t.access_token) {
    try {
      const res = await fetch(`${googleBase.api()}/oauth2/v3/userinfo`, { headers: { authorization: `Bearer ${t.access_token}` }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
      if (res.ok) return ((await res.json()) as { email?: string }).email ?? null;
    } catch {}
  }
  return null;
}

export async function saveConnection(userId: number, email: string, t: TokenResponse) {
  const access = t.access_token ? encryptToken(t.access_token) : null;
  const expires = new Date(Date.now() + (t.expires_in ?? 3600) * 1000);
  const refresh = t.refresh_token ? encryptToken(t.refresh_token) : null;
  const existing = await queryOne<{ n: number }>("select 1 n from google_connections where user_id = $1", [userId]);
  if (!refresh && !existing) throw new GoogleApiError("Google did not send a long-lived sign-in. Remove the app under your Google account's third-party access and connect again.");
  await query(
    `insert into google_connections (user_id, google_email, refresh_token_enc, access_token_enc, access_expires_at, scopes, colour_map)
     values ($1,$2,$3,$4,$5,$6,$7)
     on conflict (user_id) do update set google_email = $2,
       refresh_token_enc = coalesce($3, google_connections.refresh_token_enc), access_token_enc = $4, access_expires_at = $5, scopes = $6,
       needs_reconnect = false, last_error = null, last_error_at = null, connected_at = now()`,
    [userId, email, refresh, access, expires, t.scope ?? "", JSON.stringify(DEFAULT_COLOUR_MAP)],
  );
}

/** Revokes the grant at Google (best effort) and removes the stored tokens. Imported/ignored links stay so a reconnect creates no duplicates. */
export async function disconnect(userId: number): Promise<void> {
  const r = await queryOne<{ refresh_token_enc: string | null; access_token_enc: string | null }>(
    "select refresh_token_enc, access_token_enc from google_connections where user_id = $1", [userId]);
  const token = decryptToken(r?.refresh_token_enc) ?? decryptToken(r?.access_token_enc);
  if (token) await post(`${googleBase.oauth()}/revoke`, { token }).catch(() => {});
  await query("delete from google_connections where user_id = $1", [userId]);
}

/* --------------------------- access tokens ------------------------------- */

/** A valid access token, refreshed on demand. invalid_grant marks the connection as needing a reconnect. */
export async function accessToken(userId: number): Promise<string> {
  const r = await queryOne<{ refresh_token_enc: string | null; access_token_enc: string | null; access_expires_at: Date | null; needs_reconnect: boolean }>(
    "select refresh_token_enc, access_token_enc, access_expires_at, needs_reconnect from google_connections where user_id = $1", [userId]);
  if (!r) throw new GoogleAuthError("Google Calendar is not connected.");
  if (r.needs_reconnect) throw new GoogleAuthError("Google Calendar needs to be connected again.");
  if (r.access_expires_at && r.access_expires_at.getTime() - Date.now() > 60_000) {
    const cached = decryptToken(r.access_token_enc);
    if (cached) return cached;
  }
  return refreshAccessToken(userId, decryptToken(r.refresh_token_enc));
}

async function needReconnect(userId: number, why: string): Promise<never> {
  await query(
    "update google_connections set needs_reconnect = true, access_token_enc = null, access_expires_at = null, last_error = $2, last_error_at = now() where user_id = $1",
    [userId, why]);
  throw new GoogleAuthError(why);
}

export async function refreshAccessToken(userId: number, refresh: string | null): Promise<string> {
  if (!refresh) return needReconnect(userId, "Google Calendar needs to be connected again.");
  let r;
  try {
    r = await post(`${googleBase.oauth()}/token`, {
      grant_type: "refresh_token", refresh_token: refresh, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!,
    });
  } catch {
    throw new GoogleApiError("Could not reach Google.");
  }
  if (!r.ok) {
    if (r.json.error === "invalid_grant" || r.json.error === "invalid_client" || r.json.error === "unauthorized_client")
      return needReconnect(userId, "Google no longer accepts the saved sign-in. Connect Google Calendar again.");
    throw new GoogleApiError(`Google could not refresh the sign-in (${String(r.json.error ?? r.status)}).`, r.status);
  }
  const t = r.json as TokenResponse;
  if (!t.access_token) throw new GoogleApiError("Google sent no access token.");
  await query("update google_connections set access_token_enc = $2, access_expires_at = $3 where user_id = $1",
    [userId, encryptToken(t.access_token), new Date(Date.now() + (t.expires_in ?? 3600) * 1000)]);
  return t.access_token;
}

/** Authorised call to the Google API. One retry on 401 (stale cached token). Returns parsed JSON (null for 204). */
export async function gapi<T = unknown>(userId: number, path: string, init: { method?: string; body?: unknown; search?: Record<string, string | undefined> } = {}): Promise<T | null> {
  const url = new URL(`${googleBase.api()}${path}`);
  for (const [k, v] of Object.entries(init.search ?? {})) if (v !== undefined) url.searchParams.set(k, v);
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await accessToken(userId);
    let res: Response;
    try {
      res = await fetch(url, {
        method: init.method ?? "GET",
        headers: { authorization: `Bearer ${token}`, ...(init.body !== undefined ? { "content-type": "application/json" } : {}) },
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
    } catch {
      throw new GoogleApiError("Could not reach Google Calendar.");
    }
    if (res.status === 401 && attempt === 0) {
      await query("update google_connections set access_expires_at = null where user_id = $1", [userId]);
      continue;
    }
    if (res.status === 401) return needReconnect(userId, "Google rejected the saved sign-in. Connect Google Calendar again.");
    if (res.status === 204) return null;
    const json = (await res.json().catch(() => null)) as (T & { error?: { message?: string } }) | null;
    if (!res.ok) {
      const msg = res.status === 403 ? "Google says this account may not do that (403). Check the calendar's sharing, or connect again."
        : res.status === 404 || res.status === 410 ? "That calendar entry no longer exists in Google Calendar."
        : res.status === 429 ? "Google asked us to slow down. Try again in a minute."
        : `Google Calendar error (${res.status}).`;
      throw new GoogleApiError(msg, res.status);
    }
    return json as T;
  }
  throw new GoogleApiError("Google Calendar error.");
}
