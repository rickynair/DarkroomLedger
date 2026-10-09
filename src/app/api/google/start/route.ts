import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { GOOGLE_SCOPES, GOOGLE_STATE_COOKIE, googleBase, googleConfigured, redirectUri } from "@/lib/google/config";

export const dynamic = "force-dynamic";

/** Step 1 of the Google sign-in: remember a random `state` in a short-lived cookie and send the owner to Google's consent screen. */
export async function GET(req: Request) {
  await requireSession();
  if (!googleConfigured()) return NextResponse.redirect(new URL("/settings?gcal=unconfigured", req.url));
  const state = randomBytes(24).toString("base64url");
  const url = new URL(googleBase.auth());
  url.searchParams.set("client_id", process.env.GOOGLE_CLIENT_ID!);
  url.searchParams.set("redirect_uri", await redirectUri());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GOOGLE_SCOPES.join(" "));
  url.searchParams.set("access_type", "offline"); // we need a refresh token
  url.searchParams.set("prompt", "consent");      // ...and Google only sends one when the consent screen is shown
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", state);
  const res = NextResponse.redirect(url);
  res.cookies.set(GOOGLE_STATE_COOKIE, state, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/api/google", maxAge: 600 });
  return res;
}
