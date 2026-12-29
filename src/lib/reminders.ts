import { cache } from "react";
import { queryOne } from "./db";
import { daysBetween, klDate, todayKL } from "./dates";
import type { DocumentListRow } from "./documents";
import {
  overdueMessage, quoteFollowUpMessage, remindedAgo, stageMessage, upcomingMessage, waLink, type MsgBiz,
} from "./whatsapp";

/** How far ahead a payment due date counts as "due soon", and how long a quote may sit before we suggest a follow-up. */
export const SOON_DAYS = 7;
export const QUOTE_WAIT_DAYS = 3;

export const EMPTY_BIZ: MsgBiz = {
  name: "", bank_name: "", bank_account_name: "", bank_account_no: "", duitnow_id: "", payment_reference_prefix: "",
};

/** Read once per page load, however many blocks ask. */
export const getMsgBiz = cache(async (): Promise<MsgBiz> => {
  return (
    (await queryOne<MsgBiz>(
      `select name, bank_name, bank_account_name, bank_account_no, duitnow_id, payment_reference_prefix
       from business_profile where id = 1`,
    )) ?? EMPTY_BIZ
  );
});

export type ReminderGroup = "overdue" | "soon" | "quote";
export type Reminder = {
  key: string;
  group: ReminderGroup;
  kind: "overdue" | "stage" | "upcoming" | "quote";
  documentId: number;
  stageId: number | null;
  docType: "invoice" | "quote";
  number: string;
  /** Stage name for stage rows. */
  stageLabel: string | null;
  clientId: number | null;
  clientName: string;
  amount: number;
  dueDate: string | null;
  /** Days overdue (> 0), days until due (< 0) or days since a quote was sent (> 0). Drives the sort. */
  days: number;
  /** "14 days overdue" / "Due in 3 days" / "Sent 5 days ago". */
  status: string;
  hasPhone: boolean;
  waHref: string | null;
  reminded: string | null;
};

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

function dueStatus(diff: number): string {
  // diff = days from today to due date
  if (diff < 0) return `${plural(-diff, "day")} overdue`;
  if (diff === 0) return "Due today";
  return diff === 1 ? "Due tomorrow" : `Due in ${plural(diff, "day")}`;
}

/**
 * Everything that deserves a WhatsApp nudge, most urgent first:
 * overdue invoices / stages, payments due within a week, and quotes waiting for a reply.
 * Pure: takes the rows listDocuments already returned.
 */
export function buildReminders(
  invoices: DocumentListRow[],
  quotes: DocumentListRow[],
  biz: MsgBiz = EMPTY_BIZ,
  today: string = todayKL(),
  /** The client page of a quote, so a follow-up carries the Accept link again. */
  quoteLink?: (id: number) => string,
): Reminder[] {
  const out: Reminder[] = [];
  const link = (phone: string | null, text: string) => waLink(phone, text);

  for (const r of invoices) {
    if (r.storedStatus === "draft" || r.storedStatus === "void" || r.balance <= 0) continue;
    const base = { documentId: r.id, docType: "invoice" as const, number: r.number, clientId: r.clientId, clientName: r.clientName, hasPhone: !!waLink(r.clientPhone) };
    const dated = r.stages.filter((s) => s.outstanding > 0 && s.dueDate);
    if (dated.length) {
      for (const s of dated) {
        const diff = daysBetween(today, s.dueDate!);
        if (diff > SOON_DAYS) continue;
        out.push({
          ...base, key: `stage-${s.id}`, kind: "stage", group: diff < 0 ? "overdue" : "soon", stageId: s.id, stageLabel: s.label,
          amount: s.outstanding, dueDate: s.dueDate, days: -diff, status: dueStatus(diff),
          reminded: remindedAgo(s.lastRemindedAt, s.reminderCount, today),
          waHref: link(r.clientPhone, stageMessage({ clientName: r.clientName, number: r.number, biz, stageLabel: s.label, amount: s.outstanding, dueDate: s.dueDate, today })),
        });
      }
    } else if (r.dueDate) {
      const diff = daysBetween(today, r.dueDate);
      if (diff > SOON_DAYS) continue;
      const late = diff < 0;
      out.push({
        ...base, key: `inv-${r.id}`, kind: late ? "overdue" : "upcoming", group: late ? "overdue" : "soon", stageId: null, stageLabel: null,
        amount: r.balance, dueDate: r.dueDate, days: -diff, status: dueStatus(diff),
        reminded: remindedAgo(r.lastRemindedAt, r.reminderCount, today),
        waHref: link(r.clientPhone, late
          ? overdueMessage({ clientName: r.clientName, number: r.number, biz, outstanding: r.balance, dueDate: r.dueDate, today })
          : upcomingMessage({ clientName: r.clientName, number: r.number, biz, outstanding: r.balance, dueDate: r.dueDate, today })),
      });
    }
  }

  for (const q of quotes) {
    if (q.storedStatus !== "sent") continue;
    const sentDate = klDate(q.sentAt ?? q.createdAt);
    const since = daysBetween(sentDate, today);
    if (since < QUOTE_WAIT_DAYS) continue;
    out.push({
      key: `quote-${q.id}`, group: "quote", kind: "quote", documentId: q.id, stageId: null, docType: "quote", number: q.number, stageLabel: null,
      clientId: q.clientId, clientName: q.clientName, amount: q.total, dueDate: null, days: since, status: `Sent ${plural(since, "day")} ago`,
      hasPhone: !!waLink(q.clientPhone),
      reminded: remindedAgo(q.lastRemindedAt, q.reminderCount, today),
      waHref: link(q.clientPhone, quoteFollowUpMessage({ clientName: q.clientName, number: q.number, biz, total: q.total, sentDate, link: quoteLink?.(q.id) })),
    });
  }

  const rank: Record<ReminderGroup, number> = { overdue: 0, soon: 1, quote: 2 };
  return out.sort((a, b) => rank[a.group] - rank[b.group] || b.days - a.days || a.number.localeCompare(b.number));
}

type NudgeDoc = {
  number: string; clientName: string; balance: number; dueDate: string | null;
  stages: { id: number; label: string; outstanding: number; dueDate: string | null }[];
};

/** Message for one payment stage of an invoice. */
export function stageNudgeText(doc: NudgeDoc, stageId: number, biz: MsgBiz, today: string = todayKL()): string | null {
  const s = doc.stages.find((x) => x.id === stageId);
  if (!s) return null;
  return stageMessage({ clientName: doc.clientName, number: doc.number, biz, stageLabel: s.label, amount: s.outstanding, dueDate: s.dueDate, today });
}

/** The one message the invoice-level button sends: the next unpaid stage if there is one, else the whole balance. */
export function invoiceNudge(doc: NudgeDoc, biz: MsgBiz, today: string = todayKL()): { text: string; stageId: number | null } {
  const next = doc.stages.filter((s) => s.outstanding > 0 && s.dueDate).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!))[0];
  if (next) return { text: stageNudgeText(doc, next.id, biz, today)!, stageId: next.id };
  if (doc.dueDate && doc.dueDate < today)
    return { text: overdueMessage({ clientName: doc.clientName, number: doc.number, biz, outstanding: doc.balance, dueDate: doc.dueDate, today }), stageId: null };
  return { text: upcomingMessage({ clientName: doc.clientName, number: doc.number, biz, outstanding: doc.balance, dueDate: doc.dueDate, today }), stageId: null };
}
