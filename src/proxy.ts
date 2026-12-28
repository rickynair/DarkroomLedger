import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";

// Reachable without a session: login, PWA plumbing (manifest, service worker, icons, offline page).
const PUBLIC = ["/login", "/enquiry", "/offline", "/manifest.webmanifest", "/sw.js"];
// /share/<id>/<token> is the signed PDF link sent to clients; the route checks the token itself.
// /view/<id>/<token> is the client's page for the same document; the page and its accept action both check the token.
// /api/cron/ calls come from Vercel Cron with no session; the route checks CRON_SECRET itself.
const PUBLIC_PREFIX = ["/icons/", "/api/cron/", "/share/", "/view/"];

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.includes(pathname) || PUBLIC_PREFIX.some((p) => pathname.startsWith(p))) return NextResponse.next();
  const token = req.cookies.get("dl_session")?.value;
  if (token && process.env.AUTH_SECRET) {
    try {
      await jwtVerify(token, new TextEncoder().encode(process.env.AUTH_SECRET));
      return NextResponse.next();
    } catch {}
  }
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.redirect(new URL("/login", req.url));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|ico)$).*)"],
};
