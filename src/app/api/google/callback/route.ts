import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { timingSafeEqual } from "node:crypto";
import { requireSession } from "@/lib/auth";
import { GoogleApiError, emailFromTokens, exchangeCode, saveConnection } from "@/lib/google/client";
import { GOOGLE_STATE_COOKIE, googleConfigured } from "@/lib/google/config";

export const dynamic = "force-dynamic";

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Step 2: Google sends the owner back with ?code and ?state. The state must match the cookie from step 1 (CSRF protection). */
export async function GET(req: NextRequest) {
  const session = await requireSession();
  const back = (flag: string) => {
    const res = NextResponse.redirect(new URL(`/settings?gcal=${flag}`, req.url));
    res.cookies.set(GOOGLE_STATE_COOKIE, "", { path: "/api/google", maxAge: 0 });
    return res;
  };
  if (!googleConfigured()) return back("unconfigured");
  const p = req.nextUrl.searchParams;
  const expected = req.cookies.get(GOOGLE_STATE_COOKIE)?.value;
  const state = p.get("state");
  if (!expected || !state || !same(expected, state)) return back("state");
  if (p.get("error")) return back(p.get("error") === "access_denied" ? "denied" : "error");
  const code = p.get("code");
  if (!code) return back("error");
  try {
    const tokens = await exchangeCode(code);
    const email = await emailFromTokens(tokens);
    if (!email) return back("error");
    await saveConnection(session.userId, email, tokens);
  } catch (e) {
    return back(e instanceof GoogleApiError && /long-lived/.test(e.message) ? "norefresh" : "error");
  }
  revalidatePath("/settings");
  return back("connected");
}
