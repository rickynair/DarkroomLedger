import { query } from "../db";
import { getCatalogForCategory } from "../catalog";
import { clientDisplayName, listClients } from "../clients";
import { listBookings, BOOKING_STATUSES } from "../bookings";
import { getDocument, listDocuments } from "../documents";
import { todayKL } from "../dates";
import { round2 } from "../money";

export type ToolDef = { name: string; description: string; input_schema: Record<string, unknown> };

const str = (description: string) => ({ type: "string", description });
const int = (description: string) => ({ type: "integer", description });
const num = (description: string) => ({ type: "number", description });
const obj = (properties: Record<string, unknown>, required: string[]) => ({
  type: "object", properties, required, additionalProperties: false,
});

const clientFields = {
  name: str("Client name (first person)"),
  name2: str("Second name for couples"),
  company: str("Company"),
  email: str("Email"),
  phone: str("Phone"),
  address: str("Address"),
};

export const READ_TOOLS: ToolDef[] = [
  { name: "find_clients", description: "Search clients by name, company or email. Returns up to 10 matches with ids and kind (\"own\" = my clients; \"freelance\" = a company that hires me to shoot, invoice-only: never for bookings).", input_schema: obj({ query: str("Search text") }, ["query"]) },
  { name: "list_categories", description: "List the active service categories with ids.", input_schema: obj({}, []) },
  { name: "get_catalog", description: "Get the active packages, units (per-unit services) and add-ons of a category, with ids, prices and inclusions.", input_schema: obj({ category_id: int("Category id") }, ["category_id"]) },
  { name: "find_bookings", description: "Search bookings by title or client, optionally by status.", input_schema: obj({ query: str("Search text"), status: { type: "string", enum: [...BOOKING_STATUSES] } }, []) },
  { name: "find_documents", description: "Search invoices and quotes by number or client. Returns totals, paid and balance.", input_schema: obj({
    query: str("Document number or client text"), type: { type: "string", enum: ["invoice", "quote"] },
    status: str("Status label, e.g. Draft, Sent, Partially Paid, Paid, Overdue, Accepted"), limit: int("Max rows, default 10, max 25"),
  }, []) },
  { name: "get_document", description: "Get one invoice or quote with its items, payment stages (ids, amounts, outstanding) and balance.", input_schema: obj({ document_id: int("Document id") }, ["document_id"]) },
  { name: "summary", description: "Business totals for a month: invoiced, collected, and outstanding. Defaults to the current month.", input_schema: obj({ month: int("1-12"), year: int("Four-digit year") }, []) },
];

export const PROPOSE_TOOLS: ToolDef[] = [
  { name: "propose_client", description: "Propose creating a new client. Writes nothing until the owner confirms.", input_schema: obj(clientFields, ["name"]) },
  { name: "propose_document", description: "Propose a new DRAFT quote or invoice. Writes nothing until the owner confirms. Use client_id for an existing client or new_client for a brand-new one.", input_schema: obj({
    doc_type: { type: "string", enum: ["invoice", "quote"] },
    client_id: int("Existing client id"),
    new_client: obj(clientFields, ["name"]),
    category_id: int("Category id"),
    booking_id: int("Optional booking id"),
    events: { type: "array", items: obj({ label: str("e.g. Wedding day"), date: str("YYYY-MM-DD"), start_time: str("HH:MM 24h"), end_time: str("HH:MM 24h"), venue: str("Venue") }, ["label", "date"]) },
    items: { type: "array", items: obj({
      catalog_item_id: int("Catalog item id when the line comes from the catalog"),
      description: str("Line description"), qty: num("Quantity"), rate: num("Unit price in RM"),
      customised: { type: "boolean", description: "True when a catalog package was changed for this client" },
    }, ["description", "qty", "rate"]) },
    discount: obj({ type: { type: "string", enum: ["percent", "amount"] }, value: num("Percent or RM amount") }, ["type", "value"]),
    tax: obj({ enabled: { type: "boolean" }, rate: num("Tax percent") }, ["enabled", "rate"]),
    stages: { type: "array", items: obj({ label: str("e.g. Booking deposit"), amount_type: { type: "string", enum: ["percent", "amount"] }, amount_value: num("Percent or RM"), due_date: str("YYYY-MM-DD") }, ["label", "amount_type", "amount_value", "due_date"]) },
    notes: str("Optional notes"),
  }, ["doc_type", "category_id", "items"]) },
  { name: "propose_payment", description: "Propose recording a payment against a sent invoice. Writes nothing until the owner confirms.", input_schema: obj({
    document_id: int("Invoice id"), amount: num("Amount in RM"), paid_date: str("YYYY-MM-DD"), method: str("e.g. Bank transfer"), note: str("Optional note"), stage_id: int("Optional payment stage id"),
  }, ["document_id", "amount", "paid_date"]) },
  { name: "propose_convert_quote", description: "Propose converting a quote into a draft invoice. Writes nothing until the owner confirms.", input_schema: obj({ quote_id: int("Quote id") }, ["quote_id"]) },
];

export const ALL_TOOLS: ToolDef[] = [...READ_TOOLS, ...PROPOSE_TOOLS];
export const PROPOSE_NAMES = new Set(PROPOSE_TOOLS.map((t) => t.name));

/* ----------------------------- read tool impls ---------------------------- */

const asObj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const s = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 200) : "");
const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number.isFinite(Number(v)) && v !== "" && v != null ? Number(v) : NaN);

export async function runReadTool(name: string, raw: unknown): Promise<unknown> {
  const a = asObj(raw);
  switch (name) {
    case "find_clients": {
      const rows = (await listClients(s(a.query), "all")).slice(0, 10);
      return { count: rows.length, clients: rows.map((c) => ({ id: c.id, display_name: clientDisplayName(c), kind: c.kind ?? "own", company: c.company, email: c.email, phone: c.phone })) };
    }
    case "list_categories": {
      const rows = await query<{ id: number; name: string }>("select id, name from categories where active order by sort, id");
      return { categories: rows };
    }
    case "get_catalog": {
      const id = n(a.category_id);
      if (!Number.isInteger(id)) return { ok: false, error: "category_id must be an integer" };
      const c = await getCatalogForCategory(id);
      const m = (i: { id: number; name: string; price: number; unit_label: string | null; inclusions: string[] }) => ({ id: i.id, name: i.name, price: i.price, unit_label: i.unit_label, inclusions: i.inclusions });
      return { category_id: id, packages: c.packages.map(m), units: c.units.map(m), addons: c.addons.map(m) };
    }
    case "find_bookings": {
      const rows = (await listBookings({ search: s(a.query), status: s(a.status) || null })).slice(0, 10);
      return { bookings: rows.map((b) => ({ id: b.id, title: b.title, status: b.status, client: b.clientName, category: b.categoryName, next_event: b.nextEventDate, delivery_due: b.dueDate, checklist: b.progress.label, balance: b.balance })) };
    }
    case "find_documents": {
      const type = s(a.type);
      const limit = Math.min(25, Math.max(1, Number.isInteger(n(a.limit)) ? n(a.limit) : 10));
      const rows = (await listDocuments({
        type: type === "invoice" || type === "quote" ? type : undefined, search: s(a.query), status: s(a.status) || null,
      })).slice(0, limit);
      return { documents: rows.map((d) => ({ id: d.id, type: d.docType, number: d.number, status: d.status, client: d.clientName, category: d.categoryName, total: d.total, paid: d.paid, balance: d.balance, next_due: d.nextDue })) };
    }
    case "get_document": {
      const d = await getDocument(n(a.document_id));
      if (!d) return { ok: false, error: "Document not found" };
      return {
        id: d.id, type: d.docType, number: d.number, status: d.status, client: d.clientName, total: d.totals.total, paid: d.paid, balance: d.balance,
        items: d.items.map((i) => ({ description: i.description, qty: i.qty, rate: i.rate })),
        stages: d.stages.map((st) => ({ id: st.id, label: st.label, amount: st.amount, outstanding: st.outstanding, due_date: st.dueDate })),
      };
    }
    case "summary": {
      const today = todayKL();
      const month = Number.isInteger(n(a.month)) && n(a.month) >= 1 && n(a.month) <= 12 ? n(a.month) : Number(today.slice(5, 7));
      const year = Number.isInteger(n(a.year)) && n(a.year) > 2000 ? n(a.year) : Number(today.slice(0, 4));
      const start = `${year}-${String(month).padStart(2, "0")}-01`;
      const end = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
      const inv = (await listDocuments({ type: "invoice" })).filter((r) => r.storedStatus !== "draft" && r.storedStatus !== "void");
      const invoiced = round2(inv.filter((r) => r.issueDate >= start && r.issueDate < end).reduce((t, r) => t + r.total, 0));
      const col = await query<{ s: string }>(
        `select coalesce(sum(p.amount),0)::text s from payments p join documents d on d.id = p.document_id
         where d.status <> 'void' and p.deleted_at is null and p.paid_date >= $1 and p.paid_date < $2`, [start, end]);
      const open = inv.filter((r) => r.balance > 0);
      const dueInMonth = open.filter((r) => r.nextDue && r.nextDue >= start && r.nextDue < end);
      return {
        month, year, invoiced_in_month: invoiced, collected_in_month: round2(Number(col[0]?.s ?? 0)),
        outstanding_total_all_time: round2(open.reduce((t, r) => t + r.balance, 0)),
        outstanding_due_in_month: round2(dueInMonth.reduce((t, r) => t + r.balance, 0)),
        overdue_count: open.filter((r) => r.status === "Overdue").length,
      };
    }
    default:
      return { ok: false, error: `Unknown tool ${name}` };
  }
}
