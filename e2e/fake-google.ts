/**
 * A tiny fake of the Google endpoints Darkroom Ledger talks to (OAuth consent/token/revoke, userinfo, Calendar API),
 * so the Google Calendar e2e specs run without the real Google. Start: `npx tsx e2e/fake-google.ts` (Playwright's webServer does this).
 * The app is pointed here with GOOGLE_OAUTH_BASE / GOOGLE_API_BASE. Tests steer it through /__admin/* (see e2e/google-util.ts).
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

type Ev = Record<string, unknown> & { id: string; start?: { date?: string; dateTime?: string }; status?: string };
type Cfg = {
  email: string; consent: "allow" | "deny"; invalidGrant: boolean; failWrites: boolean; expiresIn: number;
  calendars: { id: string; summary: string; primary?: boolean; accessRole: string }[];
};

const PORT = Number(process.env.FAKE_GOOGLE_PORT ?? Number(process.env.E2E_PORT ?? 3100) + 1);
const REFRESH = "fake-refresh-token-SECRET-1234";
const defaults = (): Cfg => ({
  email: "photographer@example.com", consent: "allow", invalidGrant: false, failWrites: false, expiresIn: 3600,
  calendars: [
    { id: "photographer@example.com", summary: "photographer@example.com", primary: true, accessRole: "owner" },
    { id: "studio@group.calendar.google.com", summary: "Studio", accessRole: "owner" },
    { id: "holidays@group.calendar.google.com", summary: "Holidays", accessRole: "reader" },
  ],
});

let cfg = defaults();
let events: Record<string, Ev[]> = {};
let valid = new Set<string>();
let log: { method: string; path: string; body?: unknown }[] = [];
let revoked: string[] = [];
let seq = 0;

const calKey = (id: string) => (id === "primary" ? cfg.calendars.find((c) => c.primary)!.id : id);
const stamp = (e: Ev) => { seq++; e.etag = `"etag-${seq}"`; e.updated = new Date(Date.now() + seq).toISOString(); };

function send(res: ServerResponse, status: number, body?: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, { "content-type": "application/json", ...headers });
  res.end(body === undefined ? undefined : JSON.stringify(body));
}
async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}
const startOf = (e: Ev) => e.start?.dateTime ?? (e.start?.date ? `${e.start.date}T00:00:00+08:00` : "");

/** JSON-merge-patch like Google: objects merge, null removes. */
function merge(target: Record<string, unknown>, patch: Record<string, unknown>) {
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) delete target[k];
    else if (typeof v === "object" && !Array.isArray(v) && typeof target[k] === "object" && target[k] && k !== "start" && k !== "end") merge(target[k] as Record<string, unknown>, v as Record<string, unknown>);
    else if (typeof v === "object" && !Array.isArray(v)) { const o: Record<string, unknown> = {}; merge(o, v as Record<string, unknown>); target[k] = o; }
    else target[k] = v;
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);
  const path = url.pathname;
  const raw = req.method === "GET" || req.method === "HEAD" ? "" : await readBody(req);
  const isForm = (req.headers["content-type"] ?? "").includes("x-www-form-urlencoded");
  const body: Record<string, unknown> = raw ? (isForm ? Object.fromEntries(new URLSearchParams(raw)) : JSON.parse(raw)) : {};
  const admin = path.startsWith("/__admin");
  if (!admin) log.push({ method: req.method ?? "", path: path + url.search, body: path === "/token" ? { grant_type: body.grant_type } : body });

  /* ---------------------------- admin ---------------------------------- */
  if (admin) {
    if (path === "/__admin/reset") { cfg = defaults(); events = {}; valid = new Set(); log = []; revoked = []; return send(res, 200, { ok: true }); }
    if (path === "/__admin/config") { cfg = { ...cfg, ...body } as Cfg; return send(res, 200, { ok: true }); }
    if (path === "/__admin/events") { // replace the events of one calendar
      const cal = calKey(String(body.calendarId ?? "primary"));
      events[cal] = (body.events as Ev[]).map((e) => { const x = { ...e }; stamp(x); return x; });
      return send(res, 200, { ok: true });
    }
    if (path === "/__admin/edit") { // simulate the owner editing an event in Google
      const cal = calKey(String(body.calendarId ?? "primary"));
      const e = (events[cal] ?? []).find((x) => x.id === body.id);
      if (!e) return send(res, 404, { error: "no such event" });
      merge(e, body.patch as Record<string, unknown>); stamp(e);
      return send(res, 200, e);
    }
    if (path === "/__admin/expire") { valid = new Set(); return send(res, 200, { ok: true }); }
    if (path === "/__admin/clear-log") { log = []; return send(res, 200, { ok: true }); }
    if (path === "/__admin/state") return send(res, 200, { log, events, revoked, cfg });
    return send(res, 404, { error: "unknown admin call" });
  }

  /* ---------------------------- OAuth ---------------------------------- */
  if (path === "/auth") {
    const back = new URL(String(url.searchParams.get("redirect_uri")));
    if (cfg.consent === "deny") back.searchParams.set("error", "access_denied");
    else back.searchParams.set("code", "fake-auth-code");
    back.searchParams.set("state", url.searchParams.get("state") ?? "");
    res.writeHead(302, { location: back.toString() });
    return res.end();
  }
  if (path === "/token" && req.method === "POST") {
    if (body.grant_type === "refresh_token") {
      if (cfg.invalidGrant || body.refresh_token !== REFRESH) return send(res, 400, { error: "invalid_grant", error_description: "Token has been expired or revoked." });
    } else if (body.code !== "fake-auth-code") return send(res, 400, { error: "invalid_grant" });
    const access = `fake-access-token-${++seq}`;
    valid.add(access);
    const idToken = ["{}", JSON.stringify({ email: cfg.email, sub: "1234567890" }), "sig"].map((p, i) => (i === 2 ? p : Buffer.from(p).toString("base64url"))).join(".");
    return send(res, 200, {
      access_token: access, expires_in: cfg.expiresIn, token_type: "Bearer", id_token: idToken,
      scope: "openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist.readonly",
      ...(body.grant_type === "authorization_code" ? { refresh_token: REFRESH } : {}),
    });
  }
  if (path === "/revoke" && req.method === "POST") { revoked.push(String(body.token)); return send(res, 200, {}); }

  /* ---------------------------- APIs ----------------------------------- */
  const token = String(req.headers.authorization ?? "").replace(/^Bearer /, "");
  if (!valid.has(token)) return send(res, 401, { error: { code: 401, message: "Invalid Credentials" } });
  if (path === "/oauth2/v3/userinfo") return send(res, 200, { email: cfg.email });
  if (path === "/calendar/v3/users/me/calendarList") return send(res, 200, { items: cfg.calendars });

  const m = path.match(/^\/calendar\/v3\/calendars\/([^/]+)\/events(?:\/([^/]+))?$/);
  if (!m) return send(res, 404, { error: { code: 404, message: "Not found" } });
  const cal = calKey(decodeURIComponent(m[1]));
  const list = (events[cal] ??= []);
  const id = m[2] && decodeURIComponent(m[2]);

  if (req.method === "GET" && !id) {
    const min = url.searchParams.get("timeMin"), max = url.searchParams.get("timeMax");
    const size = Number(url.searchParams.get("maxResults") ?? 250), offset = Number(url.searchParams.get("pageToken") ?? 0);
    const all = list
      .filter((e) => e.status !== "cancelled" || url.searchParams.get("showDeleted") === "true")
      .filter((e) => (!min || Date.parse(startOf(e)) >= Date.parse(min) - 86_400_000) && (!max || Date.parse(startOf(e)) <= Date.parse(max)))
      .sort((a, b) => Date.parse(startOf(a)) - Date.parse(startOf(b)));
    const page = all.slice(offset, offset + size);
    return send(res, 200, { items: page, ...(offset + size < all.length ? { nextPageToken: String(offset + size) } : {}) });
  }
  if (req.method === "GET" && id) {
    const e = list.find((x) => x.id === id);
    return e ? send(res, 200, e) : send(res, 404, { error: { code: 404, message: "Not Found" } });
  }
  if (cfg.failWrites) return send(res, 500, { error: { code: 500, message: "Backend Error" } });
  if (req.method === "POST") {
    const e: Ev = { ...(body as Ev), id: `fake${++seq}`, status: "confirmed", htmlLink: "https://calendar.google.com/fake" };
    stamp(e); list.push(e);
    return send(res, 200, e);
  }
  const e = list.find((x) => x.id === id);
  if (!e) return send(res, 404, { error: { code: 404, message: "Not Found" } });
  if (req.method === "PATCH") { merge(e, body); stamp(e); return send(res, 200, e); }
  if (req.method === "DELETE") { events[cal] = list.filter((x) => x !== e); return send(res, 204); }
  return send(res, 405, {});
});

server.listen(PORT, () => console.log(`fake google on :${PORT}`));
