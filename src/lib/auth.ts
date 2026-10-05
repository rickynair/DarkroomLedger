import { SignJWT, jwtVerify } from "jose";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { query, queryOne } from "./db";

export const SESSION_COOKIE = "dl_session";
const MAX_AGE = 60 * 60 * 24 * 14;

function key() {
  const s = process.env.AUTH_SECRET;
  if (!s) throw new Error("AUTH_SECRET is not set");
  return new TextEncoder().encode(s);
}

/** Current token version of a user (0 if the column is not migrated yet; undefined if the user is gone). */
async function tokenVersion(userId: number): Promise<number | undefined> {
  try {
    const r = await queryOne<{ token_version: number }>("select token_version from users where id = $1", [userId]);
    return r ? r.token_version : undefined;
  } catch (e) {
    if ((e as { code?: string }).code === "42703") return 0; // undefined_column
    throw e;
  }
}

/** Issues the session cookie for the user's current token version (also used to keep the current device signed in after a revoke). */
export async function createSession(userId: number, email: string) {
  const tv = (await tokenVersion(userId)) ?? 0;
  const token = await new SignJWT({ email, tv })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(userId))
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(key());
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function destroySession() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** Invalidates every session of the user (all devices) by bumping their token version. */
export async function revokeAllSessions(userId: number) {
  await query("update users set token_version = token_version + 1 where id = $1", [userId]);
}

/** Verifies the cookie AND that its token version still matches the DB (so revoked sessions stop working).
 *  Cached per request so layouts, pages and actions share one lookup. */
export const getSession = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  let payload;
  try {
    payload = (await jwtVerify(token, key())).payload;
  } catch {
    return null;
  }
  const userId = Number(payload.sub);
  const current = await tokenVersion(userId);
  if (current === undefined || current !== Number(payload.tv ?? 0)) return null;
  return { userId, email: String(payload.email) };
});

/** Call at the top of every protected server component / action / route. */
export async function requireSession() {
  const s = await getSession();
  if (!s) redirect("/login");
  return s;
}
