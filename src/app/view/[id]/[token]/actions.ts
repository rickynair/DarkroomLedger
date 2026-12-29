"use server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { queryOne } from "@/lib/db";
import { lockedMinutes, recordFailure } from "@/lib/throttle";
import { acceptQuote, QuoteChangedError } from "@/lib/quoteAccept";
import { getDocument } from "@/lib/documents";
import { appOrigin } from "@/lib/google/config";
import { rm } from "@/lib/money";
import { sendAcceptedAlert } from "@/lib/notify";
import { linkDocId, quoteExpired } from "./data";

export type AcceptState = { ok?: true; error?: string } | null;

const UNAVAILABLE = "This quotation can no longer be accepted online. Please message us.";

/** Public write: anyone can POST here, so the link, the rate limit and the quote's state are all checked again. */
export async function acceptQuoteAction(id: string, token: string, version: string): Promise<AcceptState> {
  const docId = linkDocId(id, token);
  if (docId == null) return { error: UNAVAILABLE };
  const h = await headers();
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "unknown").trim().slice(0, 64);
  const keys = [`accept:${docId}:${ip}`]; // per quote, so people sharing a connection never lock each other out
  const locked = await lockedMinutes(keys);
  if (locked) return { error: `Too many tries from this connection. Please try again in ${locked} minute${locked === 1 ? "" : "s"}.` };
  await recordFailure(keys); // every attempt counts towards the limit (5 per 15 minutes)

  const read = () => queryOne<{ status: string; due_date: string | null }>(
    "select status, due_date::text as due_date from documents where id = $1 and doc_type = 'quote'", [docId]);
  const done = (s?: string) => s === "accepted" || s === "converted";
  const q = await read();
  const refresh = () => { for (const p of [`/view/${docId}/${token}`, `/quotes/${docId}`, "/money", "/own", "/"]) revalidatePath(p); };
  if (done(q?.status)) { refresh(); return { ok: true }; } // a second tap or another tab: just show it as accepted
  if (q?.status !== "sent" || quoteExpired(q.due_date)) return { error: UNAVAILABLE };
  try {
    await acceptQuote(docId, "client", String(version));
  } catch (e) {
    if (e instanceof QuoteChangedError) { refresh(); return { error: "This quotation was updated since you opened it. Please check the new details, then accept again." }; }
    // Someone else accepted it in between: that is still a success for the client.
    if (!done((await read())?.status)) {
      console.error("client accept failed", e);
      return { error: "We couldn't record that just now. Please try again, or message us." };
    }
  }
  refresh();
  if (process.env.RESEND_API_KEY) {
    // Best effort, after the acceptance is saved: a failed email never shows the client an error.
    try {
      const [doc, origin, biz] = await Promise.all([getDocument(docId), appOrigin(), queryOne<{ email: string }>("select email from business_profile where id = 1")]);
      if (doc) await sendAcceptedAlert({ quoteId: docId, number: doc.number, clientName: doc.clientName, total: rm(doc.totals.total) }, origin, biz?.email ?? null);
    } catch (e) { console.error("accepted-quote email failed", e); }
  }
  return { ok: true };
}
