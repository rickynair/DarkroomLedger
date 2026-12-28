import { test, expect, type Page } from "@playwright/test";
import { createClient, quickInvoice, recordPay } from "./docs";
import { createBooking } from "./bk";
import { sql } from "./dbx";

// Round trip: seed -> download backup -> restore an almost-empty backup -> restore the full one -> everything is identical.
// This replaces the data in the test database (and puts it back), so it is serial and runs against the local test DB only.
test.describe.configure({ mode: "serial" });

type Backup = {
  app: string; format_version: number; exported_at: string; table_order: string[]; counts: Record<string, number>;
  tables: Record<string, Record<string, unknown>[]>;
};
const TAG = "RTT";
let full: Backup;
let fullText = "";
let snap: Snapshot;

type Snapshot = { counts: Record<string, number>; sums: Record<string, string>; counters: Record<string, number>; users: number };

/** Row counts, a checksum of every row, the counters and the number of logins, for every data table. */
async function snapshot(): Promise<Snapshot> {
  const tabs = (await sql<{ t: string }>(
    `select table_name t from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'
       and table_name !~ '^(users|app_meta|assistant_.*)$' order by 1`,
  )).map((r) => r.t);
  const counts: Snapshot["counts"] = {}, sums: Snapshot["sums"] = {};
  for (const t of tabs) {
    const r = await sql<{ n: number; h: string }>(`select count(*)::int n, md5(coalesce(string_agg(x::text, '|' order by x::text), '')) h from "${t}" x`);
    counts[t] = r[0].n; sums[t] = r[0].h;
  }
  const counters = Object.fromEntries((await sql<{ key: string; value: number }>("select key, value from counters")).map((r) => [r.key, r.value]));
  return { counts, sums, counters, users: (await sql<{ n: number }>("select count(*)::int n from users"))[0].n };
}

const file = (name: string, body: string | Buffer) => ({ name, mimeType: "application/json", buffer: Buffer.from(body) });
const withCounts = (b: Backup): Backup => ({ ...b, counts: Object.fromEntries(Object.entries(b.tables).map(([t, r]) => [t, r.length])) });

async function openRestore(page: Page) {
  await page.goto("/settings?advanced=1");
  if (!(await page.getByTestId("restore-file").isVisible())) await page.getByTestId("restore-toggle").click();
}
async function pick(page: Page, name: string, body: string | Buffer) {
  await openRestore(page);
  await page.getByTestId("restore-file").setInputFiles(file(name, body));
  await page.getByTestId("restore-check").click();
}

test.afterAll(async () => {
  await sql("delete from expenses where vendor like $1", [`${TAG}%`]);
  await sql("delete from documents where client_id in (select id from clients where name like $1)", [`${TAG}%`]);
  await sql("delete from bookings where title like $1", [`${TAG}%`]);
  await sql("delete from clients where name like $1", [`${TAG}%`]);
  await sql("delete from freelance_gigs where name like $1", [`${TAG}%`]);
});

test("setup + download: the backup has every table in FK order, counts, version, and no credentials", async ({ page }) => {
  const client = await createClient(page, { name: `${TAG} 陈大文`, name2: "செல்வி" });
  const bk = await createBooking(page, { title: `${TAG} wedding` });
  const inv = await quickInvoice(page, { client: client.label, rate: 1234.5, category: "Wedding Photography", send: true });
  await recordPay(page, 500, { date: "2013-03-03", method: "Cash" });
  await expect(page.getByTestId("payment-ok")).toBeVisible();
  await sql("update documents set booking_id = $1 where id = $2", [bk, inv.id]);
  const q = await quickInvoice(page, { client: client.label, rate: 10 }); // a draft, so numbering moves too
  expect(q.number).toMatch(/^INV-/);
  const v = (await sql<{ id: number }>("insert into vendors (name) values ($1) returning id", [`${TAG} vendor`]))[0].id;
  await sql("insert into booking_costs (booking_id, vendor_id, kind, amount, paid, paid_date) values ($1,$2,'vendor',70,true,'2013-03-04')", [bk, v]);
  await sql("insert into expenses (spent_date, amount, category, vendor, booking_id) values ('2013-03-05', 12.34, 'Gear', $1, $2)", [`${TAG} shop`, bk]);
  await sql("insert into freelance_gigs (name, payment_amount, paid, paid_date) values ($1, 99, true, '2013-03-06')", [`${TAG} gig`]);
  await sql("delete from documents where number = 'QUO-0009'"); // may exist from earlier specs
  // a converted quote exercises the documents -> documents (self) foreign keys
  await sql(
    `insert into documents (doc_type, number, status, client_id, converted_to_id) values ('quote', 'QUO-0009', 'converted', (select id from clients where name like $1 limit 1), $2)`,
    [`${TAG}%`, inv.id],
  );
  await sql("insert into counters (key, value) values ('quote', 9) on conflict (key) do update set value = 9");
  await sql("update documents set converted_from_id = (select id from documents where number = 'QUO-0009') where id = $1", [inv.id]);

  await sql("delete from app_meta where key = 'last_backup'");
  snap = await snapshot();
  const res = await page.request.get("/settings/backup");
  expect(res.status()).toBe(200);
  fullText = await res.text();
  full = JSON.parse(fullText);

  expect(full.app).toBe("Darkroom Ledger");
  expect(full.format_version).toBe(1);
  expect(new Date(full.exported_at).getTime()).toBeGreaterThan(Date.now() - 60_000);
  const tables = Object.keys(full.tables);
  expect(full.table_order).toEqual(tables);
  for (const t of ["business_profile", "categories", "catalog_items", "terms", "clients", "documents", "document_events", "document_items", "payment_stages",
    "payments", "bookings", "booking_events", "booking_costs", "vendors", "freelance_gigs", "counters", "expenses"])
    expect(tables, t).toContain(t);
  for (const t of tables) expect(full.counts[t], t).toBe(full.tables[t].length);
  const idx = (t: string) => tables.indexOf(t);
  for (const [parent, child] of [["clients", "documents"], ["categories", "catalog_items"], ["documents", "document_items"], ["documents", "payments"],
    ["payment_stages", "payments"], ["bookings", "booking_costs"], ["vendors", "booking_costs"], ["bookings", "documents"], ["bookings", "expenses"]])
    expect(idx(parent), `${parent} before ${child}`).toBeLessThan(idx(child));
  // never any logins, hashes or assistant history
  expect(tables).not.toContain("users");
  expect(tables).not.toContain("app_meta");
  expect(tables.some((t) => t.startsWith("assistant_"))).toBe(false);
  expect(fullText).not.toContain("password_hash");
  expect(fullText).not.toMatch(/\$2[aby]\$\d\d\$/);
  expect(full.tables.counters.length).toBeGreaterThan(0);
  expect(full.tables.expenses.some((e) => e.vendor === `${TAG} shop`)).toBe(true);
});

test("Last backup in Settings: never = amber nudge, fresh = calm, 40 days old = amber again", async ({ page }) => {
  await page.goto("/settings?advanced=1");
  const line = page.getByTestId("backup-last");
  await expect(line).toHaveAttribute("data-stale", "0"); // the download above just stamped it
  await expect(line).toContainText("Last backup:");
  await sql("delete from app_meta where key = 'last_backup'");
  await page.reload();
  await expect(line).toHaveAttribute("data-stale", "1");
  await expect(line).toContainText("not downloaded a backup yet");
  await expect(line).toHaveClass(/text-amber/);
  await sql("insert into app_meta (key, value) values ('last_backup', $1)", [new Date(Date.now() - 40 * 86_400_000).toISOString()]);
  await page.reload();
  await expect(line).toHaveAttribute("data-stale", "1");
  await expect(line).toContainText("40 days ago");
  await sql("update app_meta set value = $1 where key = 'last_backup'", [new Date(Date.now() - 5 * 86_400_000).toISOString()]);
  await page.reload();
  await expect(line).toHaveAttribute("data-stale", "0");
  await expect(line).toContainText("5 days ago");
  // downloading from the Settings button stamps it again
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("settings-backup").click()]);
  await dl.path();
  await page.reload();
  await expect(line).not.toContainText("days ago");
});

test("bad files are refused before anything changes", async ({ page }) => {
  const bad: [string, string | Buffer, RegExp][] = [
    ["notes.json", "this is not json", /not valid JSON/],
    ["other.json", JSON.stringify({ app: "Something Else", tables: {} }), /not a Darkroom Ledger backup/],
    ["array.json", "[1,2,3]", /not a Darkroom Ledger backup/],
    ["shape.json", JSON.stringify({ app: "Darkroom Ledger", tables: { clients: "nope", documents: [] } }), /damaged or incomplete/],
    ["nodocs.json", JSON.stringify({ app: "Darkroom Ledger", format_version: 1, tables: { clients: [] } }), /missing its "documents"/],
    ["newer.json", JSON.stringify({ ...full, format_version: 99 }), /newer version/],
    ["cut.json", JSON.stringify({ ...full, tables: { ...full.tables, clients: full.tables.clients.slice(1) } }), /looks cut off: "clients"/],
  ];
  for (const [name, body, msg] of bad) {
    await pick(page, name, body);
    await expect(page.getByTestId("restore-error"), name).toContainText(msg);
    await expect(page.getByTestId("restore-summary")).toHaveCount(0);
  }
  await openRestore(page);
  await expect(page.getByTestId("restore-check")).toBeDisabled(); // no file chosen
  expect(await snapshot()).toEqual(snap);
});

test("a file that passes the checks but fails inside the database changes nothing (atomic)", async ({ page }) => {
  const broken = withCounts({ ...full, tables: { ...full.tables, payments: [...full.tables.payments, { ...full.tables.payments[0], id: 987654, document_id: 99999999 }] } });
  await pick(page, "broken.json", JSON.stringify(broken));
  await expect(page.getByTestId("restore-summary")).toBeVisible();
  await page.getByTestId("restore-confirm").fill("RESTORE");
  await page.getByTestId("restore-run").click();
  await expect(page.getByTestId("restore-error")).toContainText("nothing was changed");
  expect(await snapshot()).toEqual(snap); // the truncate was rolled back too
});

test("restore an almost-empty backup: dry run first, must type RESTORE, logins untouched", async ({ page }) => {
  const t = { ...full.tables };
  for (const k of ["documents", "document_events", "document_items", "payment_stages", "payments", "bookings", "booking_events", "booking_costs", "vendors", "freelance_gigs", "expenses", "client_notes", "tasks", "special_dates"])
    t[k] = [];
  t.clients = [{ ...full.tables.clients[0], id: 1, name: `${TAG} only client`, name2: null, company: null }];
  t.business_profile = [{ ...full.tables.business_profile[0], name: `${TAG} Empty Studio` }];
  t.counters = [{ key: "invoice", value: 5 }, { key: "quote", value: 2 }];
  const empty = withCounts({ ...full, tables: t });
  const users = snap.users;

  await pick(page, "empty.json", JSON.stringify(empty));
  const sum = page.getByTestId("restore-summary-text");
  await expect(sum).toContainText("has 1 clients");
  await expect(sum).toContainText("replace all current data");
  await expect(sum).toContainText("which is"); // what is there now is listed too
  await expect(page.getByTestId("restore-download-first")).toHaveAttribute("href", "/settings/backup");
  // nothing has changed yet
  expect(await snapshot()).toEqual(snap);
  // the button stays off until RESTORE is typed exactly
  await expect(page.getByTestId("restore-run")).toBeDisabled();
  await page.getByTestId("restore-confirm").fill("restore");
  await expect(page.getByTestId("restore-run")).toBeDisabled();
  await page.getByTestId("restore-confirm").fill("RESTORE");
  await page.getByTestId("restore-run").click();
  await expect(page.getByTestId("restore-done")).toBeVisible();

  const s = await snapshot();
  expect(s.counts.documents).toBe(0);
  expect(s.counts.clients).toBe(1);
  expect(s.counts.expenses).toBe(0);
  expect(s.counts.categories).toBe(snap.counts.categories);
  expect(s.counters).toEqual({ invoice: 5, quote: 2 });
  expect(s.users).toBe(users);
  expect((await sql<{ name: string }>("select name from business_profile where id = 1"))[0].name).toBe(`${TAG} Empty Studio`);
  // still signed in, and the owner can still log in (their row was never touched)
  await page.goto("/settings?advanced=1");
  await expect(page.getByTestId("settings-account-email")).toBeVisible();
});

test("restore the full backup: every row, the counters and the numbering come back exactly", async ({ page }) => {
  await pick(page, "full.json", fullText);
  await expect(page.getByTestId("restore-summary-text")).toContainText("replace all current data");
  await page.getByTestId("restore-confirm").fill("RESTORE");
  await page.getByTestId("restore-run").click();
  await expect(page.getByTestId("restore-done")).toBeVisible();

  const s = await snapshot();
  expect(s.counts).toEqual(snap.counts);
  // restore never lowers a counter below a number already in use (other specs share this database)
  for (const [k, v] of Object.entries(snap.counters)) expect(s.counters[k]).toBeGreaterThanOrEqual(v as number);
  expect({ ...s.sums, counters: "" }).toEqual({ ...snap.sums, counters: "" }); // (counters are checked above)
  // identical row by row, including timestamps and the quote/invoice links
  expect(s.users).toBe(snap.users);
  const link = await sql<{ f: number | null; t: number | null }>("select converted_from_id f, converted_to_id t from documents where number = 'QUO-0009' or converted_from_id is not null");
  expect(link.length).toBeGreaterThan(0);

  // ids keep counting after the highest restored id (no duplicate-key surprises), and the next invoice number continues
  const maxId = (await sql<{ m: number }>("select max(id) m from expenses"))[0].m;
  const next = (await sql<{ id: number }>("insert into expenses (amount, vendor) values (1, $1) returning id", [`${TAG} after`]))[0].id;
  expect(next).toBeGreaterThan(maxId);
  const c = await createClient(page, { name: `${TAG} after restore`, name2: "" });
  const n = await quickInvoice(page, { client: c.label, rate: 5 });
  const used = (snap.counters.invoice ?? 0) + 1;
  expect(n.number).toBe(`INV-${String(used).padStart(4, "0")}`);
  // the restored invoice is fully usable
  const restored = (await sql<{ id: number }>("select d.id from documents d join payments p on p.document_id = d.id where d.booking_id is not null and d.number like 'INV-%' and p.paid_date = '2013-03-03' and p.amount = 500 order by d.id limit 1"))[0];
  await page.goto(`/invoices/${restored.id}`);
  await expect(page.getByTestId("doc-paid")).toContainText("500.00");
});
