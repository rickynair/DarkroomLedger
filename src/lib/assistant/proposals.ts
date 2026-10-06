import { z } from "zod";
import { query, queryOne } from "../db";
import { getTerms } from "../catalog";
import { clientDisplayName } from "../clients";
import { computeTotals, round2, stageAmount } from "../money";
import {
  DocError, addDaysStr, convertQuoteToInvoice, getDocument, parseDocumentInput, recordPayment, saveDocument,
  stageSumProblem, type DocumentInput,
} from "../documents";
import { todayKL } from "../dates";

export type Kind = "client" | "document" | "payment" | "convert";

export type ProposalSummary =
  | { kind: "client"; title: string; client: ClientFields; warnings: string[] }
  | {
      kind: "document"; title: string; docType: "invoice" | "quote";
      client: { name: string; isNew: boolean }; category: string | null; booking: string | null;
      issueDate: string; dueDate: string | null;
      events: { label: string; date: string; start: string | null; end: string | null; venue: string }[];
      items: { description: string; qty: number; rate: number; amount: number; customised: boolean; inclusions: string[] }[];
      discount: { type: "percent" | "amount"; value: number; amount: number };
      tax: { enabled: boolean; rate: number; amount: number };
      subtotal: number; total: number;
      stages: { label: string; amountType: "percent" | "amount"; amountValue: number; amount: number; dueDate: string | null }[];
      notes: string; warnings: string[];
    }
  | { kind: "payment"; title: string; number: string; client: string; amount: number; paidDate: string; method: string; note: string; stage: string | null; balanceBefore: number; balanceAfter: number; warnings: string[] }
  | { kind: "convert"; title: string; quoteNumber: string; client: string; total: number; warnings: string[] };

type ClientFields = { name: string; name2: string; company: string; email: string; phone: string; address: string };
type Result<T> = ({ ok: true; summary: ProposalSummary } & T) | { ok: false; errors: string[] };

const issues = (e: z.ZodError) => e.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`);
const dateS = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "must be YYYY-MM-DD");
const timeS = z.string().regex(/^\d{2}:\d{2}$/, "must be HH:MM");
const optStr = (max: number) => z.string().max(max).optional();

/* ------------------------------- client -------------------------------- */

const clientSchema = z.object({
  name: z.string().trim().min(1, "name is required").max(120),
  name2: optStr(120), company: optStr(160), phone: optStr(40), address: optStr(500),
  email: z.union([z.literal(""), z.string().trim().max(160).pipe(z.email("must be a valid email"))]).optional(),
});
const normClient = (c: z.infer<typeof clientSchema>): ClientFields => ({
  name: c.name.trim(), name2: c.name2?.trim() ?? "", company: c.company?.trim() ?? "",
  email: c.email?.trim() ?? "", phone: c.phone?.trim() ?? "", address: c.address?.trim() ?? "",
});

export async function validateClientProposal(input: unknown): Promise<Result<{ client: ClientFields }>> {
  const p = clientSchema.safeParse(input);
  if (!p.success) return { ok: false, errors: issues(p.error) };
  const client = normClient(p.data);
  const warnings: string[] = [];
  const dup = await query<{ id: number; name: string; name2: string | null }>(
    "select id, name, name2 from clients where lower(name) = lower($1) limit 3", [client.name]);
  if (dup.length) warnings.push(`A client called "${clientDisplayName(dup[0])}" already exists. Check you are not adding a duplicate.`);
  return { ok: true, client, summary: { kind: "client", title: `New client: ${clientDisplayName(client)}`, client, warnings } };
}

/* ------------------------------- document ------------------------------- */

const docSchema = z.object({
  doc_type: z.enum(["invoice", "quote"]),
  client_id: z.number().int().positive().optional(),
  new_client: clientSchema.optional(),
  category_id: z.number().int().positive(),
  booking_id: z.number().int().positive().optional(),
  events: z.array(z.object({ label: z.string().max(120), date: dateS, start_time: timeS.optional(), end_time: timeS.optional(), venue: optStr(300) })).max(50).optional(),
  items: z.array(z.object({
    catalog_item_id: z.number().int().positive().optional(),
    description: z.string().trim().min(1, "description is required").max(500),
    qty: z.number().positive("qty must be above 0"), rate: z.number().min(0, "rate cannot be negative"),
    customised: z.boolean().optional(),
  })).min(1, "at least one item is required").max(100),
  discount: z.object({ type: z.enum(["percent", "amount"]), value: z.number().min(0) }).optional(),
  tax: z.object({ enabled: z.boolean(), rate: z.number().min(0).max(100) }).optional(),
  stages: z.array(z.object({ label: z.string().trim().min(1).max(120), amount_type: z.enum(["percent", "amount"]), amount_value: z.number().positive(), due_date: dateS })).max(12).optional(),
  notes: optStr(4000),
});

type CatRow = { id: number; category_id: number; kind: string; name: string; price: string; inclusions: unknown };

export async function validateDocumentProposal(input: unknown, opts: { today?: string } = {}): Promise<Result<{ docInput: DocumentInput; newClient: ClientFields | null }>> {
  const p = docSchema.safeParse(input);
  if (!p.success) return { ok: false, errors: issues(p.error) };
  const d = p.data;
  const today = opts.today ?? todayKL();
  const errors: string[] = [];
  const warnings: string[] = [];

  // client
  let clientName = "";
  let newClient: ClientFields | null = null;
  if (d.client_id && d.new_client) errors.push("Give either client_id or new_client, not both.");
  else if (d.client_id) {
    const c = await queryOne<{ id: number; name: string; name2: string | null }>("select id, name, name2 from clients where id = $1 and kind = 'own'", [d.client_id]);
    if (!c) errors.push(`client_id ${d.client_id} does not exist. Use find_clients.`); else clientName = clientDisplayName(c);
  } else if (d.new_client) {
    newClient = normClient(d.new_client);
    clientName = clientDisplayName(newClient);
    const dup = await queryOne<{ id: number }>("select id from clients where lower(name) = lower($1)", [newClient.name]);
    if (dup) warnings.push(`A client named "${newClient.name}" already exists (id ${dup.id}). Using it may be better than adding a duplicate.`);
  } else errors.push("A client is required: client_id (from find_clients) or new_client.");

  // category + booking
  const cat = await queryOne<{ name: string }>("select name from categories where id = $1 and active", [d.category_id]);
  if (!cat) errors.push(`category_id ${d.category_id} does not exist. Use list_categories.`);
  let bookingTitle: string | null = null;
  if (d.booking_id) {
    const b = await queryOne<{ title: string }>("select title from bookings where id = $1", [d.booking_id]);
    if (!b) errors.push(`booking_id ${d.booking_id} does not exist.`); else bookingTitle = b.title;
  }

  // items against the catalog
  const ids = [...new Set(d.items.map((i) => i.catalog_item_id).filter((x): x is number => !!x))];
  const catRows = ids.length ? await query<CatRow>("select id, category_id, kind, name, price::text, inclusions from catalog_items where id = any($1::int[]) and active", [ids]) : [];
  const items = d.items.map((it, n) => {
    let inclusions: string[] = [];
    let customised = it.customised ?? false;
    if (it.catalog_item_id) {
      const row = catRows.find((r) => r.id === it.catalog_item_id);
      if (!row) errors.push(`items[${n}]: catalog_item_id ${it.catalog_item_id} does not exist or is inactive. Use get_catalog.`);
      else {
        if (row.kind === "package" && Array.isArray(row.inclusions)) inclusions = (row.inclusions as unknown[]).map(String);
        if (row.category_id !== d.category_id) warnings.push(`"${row.name}" belongs to a different category than the document.`);
        if (round2(it.rate) !== round2(Number(row.price))) { customised = true; warnings.push(`"${it.description}" is priced at RM ${it.rate.toFixed(2)}, catalog price is RM ${Number(row.price).toFixed(2)}.`); }
        if (it.description.trim().toLowerCase() !== row.name.trim().toLowerCase()) customised = true;
      }
    } else warnings.push(`"${it.description}" is a free-form line (not from the catalog).`);
    return { description: it.description, qty: it.qty, rate: it.rate, inclusions, catalogItemId: it.catalog_item_id ?? null, customised };
  });

  const isInvoice = d.doc_type === "invoice";
  if (!isInvoice && d.stages?.length) errors.push("Quotes do not have payment stages. Remove stages or make this an invoice.");
  const dueDate = addDaysStr(today, isInvoice ? 14 : 30);
  const events = (d.events ?? []).map((e) => ({ label: e.label, eventDate: e.date, startTime: e.start_time ?? "", endTime: e.end_time ?? "", venue: e.venue ?? "" }));
  for (const e of events) if (e.eventDate < today) warnings.push(`Event "${e.label || e.eventDate}" is on ${e.eventDate}, which is in the past.`);
  if (!events.length) warnings.push("No event date was added.");
  const stages = isInvoice ? (d.stages ?? []).map((s) => ({ id: null, label: s.label, amountType: s.amount_type, amountValue: s.amount_value, dueDate: s.due_date })) : [];
  for (const s of stages) if (s.dueDate < today) warnings.push(`Stage "${s.label}" is due ${s.dueDate}, which is in the past.`);

  const raw = {
    clientId: d.client_id ?? null, categoryId: d.category_id, bookingId: d.booking_id ?? null,
    issueDate: today, dueDate, events, items,
    discountType: d.discount?.type ?? "percent", discountValue: d.discount?.value ?? 0,
    taxEnabled: d.tax?.enabled ?? false, taxRate: d.tax?.rate ?? 0,
    notes: d.notes ?? "", termsText: cat ? await getTerms(d.category_id) : "", stages,
  };
  let docInput: DocumentInput | null = null;
  try { docInput = parseDocumentInput(raw); } catch (e) { errors.push(e instanceof DocError ? e.message : "Invalid document"); }

  if (docInput) {
    const totals = computeTotals({ items: docInput.items, discountType: docInput.discountType, discountValue: docInput.discountValue, taxEnabled: docInput.taxEnabled, taxRate: docInput.taxRate });
    if (isInvoice) {
      const prob = stageSumProblem(totals.total, docInput.stages.map((s) => ({ amount_type: s.amountType, amount_value: s.amountValue })));
      if (prob) errors.push(prob);
    }
    if (totals.total <= 0) warnings.push("The total is RM 0.00.");
    if (errors.length) return { ok: false, errors };
    const summary: ProposalSummary = {
      kind: "document", docType: d.doc_type,
      title: `${isInvoice ? "Invoice" : "Quote"} for ${clientName}`,
      client: { name: clientName, isNew: !!newClient }, category: cat?.name ?? null, booking: bookingTitle,
      issueDate: today, dueDate,
      events: docInput.events.map((e) => ({ label: e.label, date: e.eventDate, start: e.startTime, end: e.endTime, venue: e.venue })),
      items: docInput.items.map((i) => ({ description: i.description, qty: i.qty, rate: i.rate, amount: round2(i.qty * i.rate), customised: i.customised, inclusions: i.inclusions })),
      discount: { type: docInput.discountType, value: docInput.discountValue, amount: totals.discount },
      tax: { enabled: docInput.taxEnabled, rate: docInput.taxRate, amount: totals.tax },
      subtotal: totals.subtotal, total: totals.total,
      stages: docInput.stages.map((s) => ({ label: s.label, amountType: s.amountType, amountValue: s.amountValue, amount: stageAmount(totals.total, { amount_type: s.amountType, amount_value: s.amountValue }), dueDate: s.dueDate })),
      notes: docInput.notes, warnings,
    };
    return { ok: true, docInput, newClient, summary };
  }
  return { ok: false, errors };
}

/* ------------------------------- payment -------------------------------- */

const paymentSchema = z.object({
  document_id: z.number().int().positive(), amount: z.number().positive("amount must be above 0"), paid_date: dateS,
  method: optStr(60), note: optStr(500), stage_id: z.number().int().positive().optional(),
});
export type PaymentInput = z.infer<typeof paymentSchema>;

export async function validatePaymentProposal(input: unknown): Promise<Result<{ payment: PaymentInput }>> {
  const p = paymentSchema.safeParse(input);
  if (!p.success) return { ok: false, errors: issues(p.error) };
  const v = p.data;
  const doc = await getDocument(v.document_id);
  if (!doc || doc.docType !== "invoice") return { ok: false, errors: [`document_id ${v.document_id} is not an invoice. Use find_documents.`] };
  const errors: string[] = [];
  const warnings: string[] = [];
  if (doc.storedStatus === "draft") errors.push(`${doc.number} is still a draft. It must be marked as sent in the app before payments can be recorded.`);
  if (doc.storedStatus === "void") errors.push(`${doc.number} is void, so payments can't be recorded on it.`);
  if (v.amount > doc.balance + 0.005) errors.push(`Amount RM ${v.amount.toFixed(2)} is more than the outstanding balance RM ${doc.balance.toFixed(2)} on ${doc.number}.`);
  let stageLabel: string | null = null;
  if (v.stage_id) {
    const st = doc.stages.find((s) => s.id === v.stage_id);
    if (!st) errors.push(`stage_id ${v.stage_id} does not belong to ${doc.number}. Use get_document.`);
    else { stageLabel = st.label; if (v.amount > st.outstanding + 0.005) errors.push(`Amount exceeds what is still due on "${st.label}" (RM ${st.outstanding.toFixed(2)}).`); }
  }
  if (v.paid_date > todayKL()) warnings.push("The payment date is in the future.");
  if (!v.stage_id && doc.stages.length) warnings.push("No stage chosen: the payment will be applied to the earliest unpaid stage.");
  if (errors.length) return { ok: false, errors };
  return {
    ok: true, payment: v,
    summary: {
      kind: "payment", title: `Payment of RM ${v.amount.toFixed(2)} on ${doc.number}`, number: doc.number, client: doc.clientName,
      amount: v.amount, paidDate: v.paid_date, method: v.method ?? "", note: v.note ?? "", stage: stageLabel,
      balanceBefore: doc.balance, balanceAfter: round2(doc.balance - v.amount), warnings,
    },
  };
}

/* ------------------------------- convert -------------------------------- */

export async function validateConvertProposal(input: unknown): Promise<Result<{ quoteId: number }>> {
  const p = z.object({ quote_id: z.number().int().positive() }).safeParse(input);
  if (!p.success) return { ok: false, errors: issues(p.error) };
  const q = await getDocument(p.data.quote_id);
  if (!q || q.docType !== "quote") return { ok: false, errors: [`quote_id ${p.data.quote_id} is not a quote. Use find_documents.`] };
  if (q.storedStatus === "converted") return { ok: false, errors: [`${q.number} has already been converted.`] };
  if (q.storedStatus === "declined") return { ok: false, errors: [`${q.number} was declined and cannot be converted.`] };
  const warnings = q.storedStatus === "draft" ? [`${q.number} is still a draft quote.`] : [];
  return { ok: true, quoteId: q.id, summary: { kind: "convert", title: `Convert ${q.number} to an invoice`, quoteNumber: q.number, client: q.clientName, total: q.totals.total, warnings } };
}

/* ------------------------------- storage -------------------------------- */

const KIND_OF: Record<string, Kind> = { propose_client: "client", propose_document: "document", propose_payment: "payment", propose_convert_quote: "convert" };

export async function proposeFromTool(userId: number, tool: string, input: unknown): Promise<{ ok: true; proposalId: string; summary: ProposalSummary } | { ok: false; errors: string[] }> {
  const kind = KIND_OF[tool];
  const today = todayKL();
  let r: Result<object>;
  if (kind === "client") r = await validateClientProposal(input);
  else if (kind === "document") r = await validateDocumentProposal(input, { today });
  else if (kind === "payment") r = await validatePaymentProposal(input);
  else r = await validateConvertProposal(input);
  if (!r.ok) return r;
  // a new proposal replaces the user's older pending ones
  await query("update assistant_proposals set status = 'cancelled' where user_id = $1 and status = 'pending'", [userId]);
  const row = await queryOne<{ id: string }>(
    "insert into assistant_proposals (user_id, kind, payload, summary) values ($1,$2,$3::jsonb,$4::jsonb) returning id",
    [userId, kind, JSON.stringify({ input, today }), JSON.stringify(r.summary)],
  );
  return { ok: true, proposalId: row!.id, summary: r.summary };
}

type PropRow = { id: string; user_id: number; kind: Kind; payload: { input: unknown; today: string }; summary: ProposalSummary; status: string; result_ref: string | null; expires_at: Date };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ConfirmResult =
  | { ok: true; message: string; links: { label: string; href: string }[]; editHref: string | null; already?: boolean }
  | { ok: false; error: string };

function linksFor(ref: string): { links: { label: string; href: string }[]; editHref: string | null; message: string } {
  const [what, id] = ref.split(":");
  if (what === "invoice") return { links: [{ label: "Open invoice", href: `/invoices/${id}` }], editHref: `/invoices/${id}/edit`, message: "Saved as a draft invoice." };
  if (what === "quote") return { links: [{ label: "Open quote", href: `/quotes/${id}` }], editHref: `/quotes/${id}/edit`, message: "Saved as a draft quote." };
  if (what === "payment") return { links: [{ label: "Open invoice", href: `/invoices/${id}` }], editHref: null, message: "Payment recorded." };
  return { links: [{ label: "Open client", href: `/clients/${id}` }], editHref: null, message: "Client added." };
}

/** Executes a stored proposal after the owner confirms. Re-validates everything; idempotent. */
export async function confirmProposal(userId: number, proposalId: string): Promise<ConfirmResult> {
  if (!UUID.test(proposalId)) return { ok: false, error: "Proposal not found." };
  const claimed = await queryOne<PropRow>(
    `update assistant_proposals set status = 'confirmed'
     where id = $1 and user_id = $2 and status = 'pending' and expires_at > now() returning *`, [proposalId, userId]);
  if (!claimed) {
    const cur = await queryOne<PropRow>("select * from assistant_proposals where id = $1 and user_id = $2", [proposalId, userId]);
    if (!cur) return { ok: false, error: "Proposal not found." };
    if (cur.status === "confirmed") {
      if (!cur.result_ref) return { ok: false, error: "This proposal is already being confirmed." };
      return { ok: true, already: true, ...linksFor(cur.result_ref), message: "Already done. " + linksFor(cur.result_ref).message };
    }
    if (cur.status === "cancelled") return { ok: false, error: "This proposal was cancelled or replaced by a newer one." };
    await query("update assistant_proposals set status = 'expired' where id = $1 and status = 'pending'", [proposalId]);
    return { ok: false, error: "This proposal has expired. Please ask again." };
  }
  try {
    const { input, today } = claimed.payload;
    let ref: string;
    if (claimed.kind === "client") {
      const v = await validateClientProposal(input);
      if (!v.ok) throw new DocError(v.errors.join(" "));
      ref = "client:" + (await insertClient(v.client));
    } else if (claimed.kind === "document") {
      const v = await validateDocumentProposal(input, { today });
      if (!v.ok) throw new DocError(v.errors.join(" "));
      let clientId = v.docInput.clientId;
      if (v.newClient) clientId = await insertClient(v.newClient);
      const docType = claimed.summary.kind === "document" ? claimed.summary.docType : "invoice";
      const saved = await saveDocument(docType, null, { ...v.docInput, clientId });
      ref = `${docType}:${saved.id}`;
    } else if (claimed.kind === "payment") {
      const v = await validatePaymentProposal(input);
      if (!v.ok) throw new DocError(v.errors.join(" "));
      await recordPayment(v.payment.document_id, {
        paidDate: v.payment.paid_date, amount: v.payment.amount, method: v.payment.method ?? "", note: v.payment.note ?? "", stageId: v.payment.stage_id ?? null,
      });
      ref = `payment:${v.payment.document_id}`;
    } else {
      const v = await validateConvertProposal(input);
      if (!v.ok) throw new DocError(v.errors.join(" "));
      ref = `invoice:${await convertQuoteToInvoice(v.quoteId)}`;
    }
    await query("update assistant_proposals set result_ref = $2 where id = $1", [proposalId, ref]);
    return { ok: true, ...linksFor(ref) };
  } catch (e) {
    await query("update assistant_proposals set status = 'pending' where id = $1 and result_ref is null", [proposalId]);
    if (e instanceof DocError) return { ok: false, error: e.message };
    throw e;
  }
}

async function insertClient(c: ClientFields): Promise<number> {
  const n = (s: string) => (s === "" ? null : s);
  const r = await queryOne<{ id: number }>(
    "insert into clients (name, name2, company, email, phone, address) values ($1,$2,$3,$4,$5,$6) returning id",
    [c.name, n(c.name2), n(c.company), n(c.email), n(c.phone), n(c.address)]);
  return r!.id;
}

export async function cancelProposal(userId: number, proposalId: string): Promise<boolean> {
  if (!UUID.test(proposalId)) return false;
  const r = await query("update assistant_proposals set status = 'cancelled' where id = $1 and user_id = $2 and status = 'pending' returning id", [proposalId, userId]);
  return r.length > 0;
}
