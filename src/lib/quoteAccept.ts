import { pool, query } from "./db";
import { logAudit } from "./audit";
import { todayKL } from "./dates";
import { DocError } from "./documents";
import { syncBooking } from "./google/sync";

/** Everything a client agrees to (items, prices, terms, dates), as one hash. */
const VERSION_SQL = `select md5(concat_ws('|', d.discount_type, d.discount_value, d.tax_enabled, d.tax_rate, d.terms_text, d.notes, d.due_date,
    (select string_agg(concat_ws('~', i.description, i.qty, i.rate, i.inclusions::text), '^' order by i.position, i.id) from document_items i where i.document_id = d.id),
    (select string_agg(concat_ws('~', e.label, e.event_date, e.start_time, e.end_time, e.venue), '^' order by e.id) from document_events e where e.document_id = d.id))) v
  from documents d where d.id = $1`;
export const quoteVersion = async (docId: number): Promise<string> => (await query<{ v: string }>(VERSION_SQL, [docId]))[0]?.v ?? "";
export class QuoteChangedError extends DocError {}

/**
 * A quote is accepted, by the owner ("Mark accepted") or by the client (their page).
 * The quote row is locked, so two requests can't both act. A linked job still at "enquiry" becomes "confirmed"
 * in the same transaction; no other job status is ever touched. Google Calendar is updated afterwards, best effort.
 * Callers check who is asking (session or link token); this only checks the state.
 */
export async function acceptQuote(docId: number, by: "owner" | "client", seen?: string): Promise<void> {
  if (!Number.isInteger(docId)) throw new DocError("Quote not found.");
  const c = await pool().connect();
  let confirmed: number | null = null;
  try {
    await c.query("begin");
    const q = (await c.query<{ doc_type: string; status: string; number: string; client_id: number | null; booking_id: number | null; due_date: string | null }>(
      "select doc_type, status, number, client_id, booking_id, due_date from documents where id = $1 for update", [docId])).rows[0];
    if (!q || q.doc_type !== "quote") throw new DocError("Quote not found.");
    if (by === "client") {
      if (q.status !== "sent") throw new DocError("This quote can no longer be accepted.");
      if (q.due_date && q.due_date < todayKL()) throw new DocError("This quote has expired.");
      // Edited since the client opened it: they must see the new version before agreeing to it.
      if ((await c.query<{ v: string }>(VERSION_SQL, [docId])).rows[0].v !== seen) throw new QuoteChangedError("This quote has changed.");
    }
    if (q.status === "converted") throw new DocError("This quote has already been converted.");
    if (q.status === "void") throw new DocError("This quote has been voided.");
    if (q.status !== "accepted") {
      if (!q.client_id) throw new DocError("Choose a client first.");
      const items = await c.query("select 1 from document_items where document_id = $1 limit 1", [docId]);
      if (!items.rowCount) throw new DocError("Add at least one line item first.");
      await c.query("update documents set status = 'accepted', sent_at = coalesce(sent_at, now()) where id = $1", [docId]);
      if (q.booking_id != null) {
        const b = await c.query("update bookings set status = 'confirmed', updated_at = now() where id = $1 and status = 'enquiry' returning id", [q.booking_id]);
        if (b.rowCount) confirmed = q.booking_id;
      }
      await logAudit(c, {
        action: "quote.accepted", entityType: "document", entityId: docId, docNumber: q.number,
        summary: `${by === "client" ? `Client accepted quote ${q.number}` : `Marked quote ${q.number} as accepted`}${confirmed ? " and confirmed its job" : ""}`,
        before: { status: q.status }, after: { status: "accepted" },
      });
    }
    await c.query("commit");
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
  // Same calendar update a status change runs. The acceptance stands whatever Google says.
  if (confirmed != null) await syncBooking(confirmed).catch((e) => console.error("calendar sync after quote acceptance failed", e));
}
