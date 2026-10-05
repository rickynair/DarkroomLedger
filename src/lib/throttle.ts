import { headers } from "next/headers";
import { query } from "./db";

// Login throttling. State lives in the DB (table login_attempts) so it holds across serverless instances.
export const MAX_ATTEMPTS = 5;
export const WINDOW_MIN = 15;
export const LOCK_MIN = 15;

/** Keys to throttle on: the email, plus the client IP when we can tell it (Vercel sets x-forwarded-for). */
export async function attemptKeys(email: string): Promise<string[]> {
  const h = await headers();
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim().slice(0, 64);
  const keys = [`email:${email.slice(0, 200)}`];
  if (ip) keys.push(`ip:${ip}`);
  return keys;
}

/** Whole minutes (>=1) until the longest active lock on these keys ends, or 0 if not locked. */
export async function lockedMinutes(keys: string[]): Promise<number> {
  const rows = await query<{ secs: number | null }>(
    "select max(extract(epoch from (locked_until - now())))::float as secs from login_attempts where key = any($1) and locked_until > now()",
    [keys],
  );
  const secs = rows[0]?.secs;
  return secs && secs > 0 ? Math.ceil(secs / 60) : 0;
}

/** Counts one failed attempt per key; the 5th failure inside the window locks the key. */
export async function recordFailure(keys: string[]) {
  for (const k of keys) {
    await query(
      `insert into login_attempts (key, count, window_start) values ($1, 1, now())
       on conflict (key) do update set
         count = case when login_attempts.window_start < now() - make_interval(mins => $2) then 1 else login_attempts.count + 1 end,
         window_start = case when login_attempts.window_start < now() - make_interval(mins => $2) then now() else login_attempts.window_start end,
         locked_until = case
           when (case when login_attempts.window_start < now() - make_interval(mins => $2) then 1 else login_attempts.count + 1 end) >= $3
             then now() + make_interval(mins => $4)
           else login_attempts.locked_until end`,
      [k, WINDOW_MIN, MAX_ATTEMPTS, LOCK_MIN],
    );
  }
}

export async function clearFailures(keys: string[]) {
  await query("delete from login_attempts where key = any($1)", [keys]);
}
