import { query, queryOne } from "./db";
import { DocError, addDaysStr, createAddOnItems, getDocument, saveDocument, todayStr, type DocumentFull } from "./documents";

const when = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

type ExRow = { id: number; spent_date: string; amount: string; vendor: string; category: string };
const unbilledReimbursable = (gigId: number) => query<ExRow>(
  "select id, spent_date, amount, vendor, category from expenses where gig_id = $1 and reimbursable and billed_document_id is null order by spent_date, id", [gigId]);
const expenseLine = (e: ExRow) => ({ description: `${e.vendor || e.category} - ${when(e.spent_date).replace(/ \d{4}$/, "")}`, qty: 1, rate: Number(e.amount) });

/** The lines a job's invoice starts with: the shoot, then its unbilled reimbursable expenses. */
function invoiceLines(g: { name: string; shoot_date: string | null; shooter_role: string; payment_amount: number }, ex: ExRow[]) {
  const role = g.shooter_role === "Main" ? "Main shooter" : "2nd shooter";
  const bits = [g.shoot_date ? when(g.shoot_date) : null, role].filter(Boolean).join(", ");
  return [{ description: `Photography services — ${g.name} (${bits})`, qty: 1, rate: Number(g.payment_amount) }, ...ex.map(expenseLine)];
}

/** What Create invoice would put on each job's invoice (for the preview), without writing anything. */
export async function previewGigInvoiceLines(gigs: { id: number; name: string; shoot_date: string | null; shooter_role: string; payment_amount: number }[]) {
  const ex = await query<ExRow & { gig_id: number }>(
    "select id, gig_id, spent_date, amount, vendor, category from expenses where gig_id is not null and reimbursable and billed_document_id is null order by spent_date, id");
  return new Map(gigs.map((g) => [g.id, invoiceLines(g, ex.filter((e) => e.gig_id === g.id)).map((l) => ({ description: l.description, amount: l.rate }))]));
}

/** The freelance client with this name (any capitals), or a new one. */
export async function ensureFreelanceClient(rawName: string): Promise<number> {
  const name = rawName.trim().slice(0, 200);
  const hit = await queryOne<{ id: number }>(
    `select id from clients where kind = 'freelance' and (lower(btrim(name)) = lower($1) or lower(btrim(coalesce(company, ''))) = lower($1))
     order by (lower(btrim(name)) = lower($1)) desc, id limit 1`, [name]);
  if (hit) return hit.id;
  return (await queryOne<{ id: number }>("insert into clients (name, kind) values ($1, 'freelance') returning id", [name]))!.id;
}

/** Create a DRAFT invoice (normal INV number, no deposit stages) for a freelance job and link it. */
export async function createInvoiceForGig(gigId: number): Promise<number> {
  const g = await queryOne<{
    id: number; name: string; client_id: number | null; shoot_date: string | null; location: string;
    shooter_role: string; payment_amount: string; client_kind: string | null;
  }>(
    `select g.id, g.name, g.client_id, g.shoot_date, g.location, g.shooter_role, g.payment_amount, c.kind client_kind
     from freelance_gigs g left join clients c on c.id = g.client_id where g.id = $1`, [gigId]);
  if (!g) throw new DocError("This job no longer exists.");
  if (!g.client_id || g.client_kind !== "freelance") throw new DocError("Choose a freelance client for this job first, then create the invoice.");
  const existing = await queryOne<{ number: string }>(
    "select number from documents where gig_id = $1 and doc_type = 'invoice' and status <> 'void' and parent_id is null order by id desc limit 1", [gigId]);
  if (existing) throw new DocError(`This job already has invoice ${existing.number}. Void it first to create another.`);
  const terms = (await queryOne<{ t: number | null }>("select default_payment_terms_days t from business_profile where id = 1"))?.t ?? 7;
  const today = todayStr();
  const ex = await unbilledReimbursable(gigId);
  const saved = await saveDocument("invoice", null, {
    clientId: g.client_id, categoryId: null, bookingId: null, issueDate: today, dueDate: addDaysStr(today, terms),
    events: [],
    items: invoiceLines({ ...g, payment_amount: Number(g.payment_amount) }, ex),
    discountType: "percent", discountValue: 0, taxEnabled: false, taxRate: 0,
    notes: g.location ? `Location: ${g.location}` : "", termsText: "", stages: [],
  }, { gigId, billExpenseIds: ex.map((e) => e.id) });
  return saved.id;
}

/** Block marking a job paid by hand while it has an invoice: the invoice's payments are the income. */
export async function liveInvoiceNumberForGig(gigId: number): Promise<string | null> {
  const r = await query<{ number: string }>(
    "select number from documents where gig_id = $1 and doc_type = 'invoice' and status <> 'void' and parent_id is null order by id desc limit 1", [gigId]);
  return r[0]?.number ?? null;
}

/** Append the job's not-yet-billed reimbursable expenses to its invoice: straight onto a draft, or as an add-on invoice when the main one has been sent. */
export async function addExpensesToGigInvoice(gigId: number): Promise<{ id: number; addOn: boolean }> {
  const inv = await queryOne<{ id: number }>(
    "select id from documents where gig_id = $1 and doc_type = 'invoice' and status <> 'void' order by (parent_id is not null), id desc limit 1", [gigId]);
  if (!inv) throw new DocError("Create the invoice for this job first.");
  const ex = await unbilledReimbursable(gigId);
  if (!ex.length) throw new DocError("There are no unbilled reimbursable expenses on this job.");
  const doc = await getDocument(inv.id);
  if (!doc) throw new DocError("Invoice not found.");
  const lines = ex.map(expenseLine);
  const ids = ex.map((e) => e.id);
  if (doc.storedStatus === "draft") {
    await saveDocument("invoice", doc.id, { ...docToInput(doc), items: [...docToInput(doc).items, ...lines] }, { billExpenseIds: ids });
    return { id: doc.id, addOn: false };
  }
  const sent = await queryOne<{ id: number }>("select id from documents where gig_id = $1 and doc_type = 'invoice' and parent_id is null and status not in ('void','draft') order by id desc limit 1", [gigId]);
  const newId = await createAddOnItems(sent?.id ?? doc.id, lines, { billExpenseIds: ids });
  return { id: newId, addOn: true };
}

function docToInput(d: DocumentFull) {
  return {
    clientId: d.clientId, categoryId: d.categoryId, bookingId: d.bookingId, issueDate: d.issueDate, dueDate: d.dueDate,
    events: d.events.map((e) => ({ label: e.label, eventDate: e.eventDate, startTime: e.startTime, endTime: e.endTime, venue: e.venue })),
    items: d.items.map((i) => ({ description: i.description, qty: i.qty, rate: i.rate, inclusions: i.inclusions, catalogItemId: i.catalogItemId, customised: i.customised })),
    discountType: d.discountType, discountValue: d.discountValue, taxEnabled: d.taxEnabled, taxRate: d.taxRate,
    notes: d.notes, termsText: d.termsText,
    stages: d.stages.map((s) => ({ id: s.id, label: s.label, amountType: s.amountType, amountValue: s.amountValue, dueDate: s.dueDate })),
  };
}
