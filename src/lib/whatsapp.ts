// WhatsApp helpers: phone normalising, wa.me deep links and friendly message templates.
// Pure (no DB / server imports) so it can be unit-tested directly.
import { rm } from "./money";
import { daysBetween, klDate, todayKL } from "./dates";
import { paymentReference } from "./duitnow";

/* ------------------------------------------------------------------ */
/* Phone numbers                                                       */
/* ------------------------------------------------------------------ */

/** Malaysian mobile numbers without the leading 0: 1x-xxx xxxx (9 digits) or 011-xxxx xxxx (10 digits). */
const MY_MOBILE = /^(?:11\d{8}|1[02-9]\d{7})$/;

function myMobile(national: string): string | null {
  const n = national.replace(/^0+/, ""); // tolerate "+60 012-345 6789"
  return MY_MOBILE.test(n) ? `60${n}` : null;
}

function normaliseOne(s: string): string | null {
  const t = s.trim();
  let d = t.replace(/\D/g, "");
  if (!d) return null;
  let intl = t.startsWith("+");
  if (d.startsWith("00")) { d = d.slice(2); intl = true; }
  if (d.startsWith("60")) return myMobile(d.slice(2)); // a Malaysian national number never starts with 60
  if (intl) return /^[1-9]\d{7,14}$/.test(d) ? d : null; // other countries (e.g. +65 Singapore): trust the owner
  if (d.startsWith("0")) return myMobile(d.slice(1));
  if (d.startsWith("1")) return myMobile(d); // "12-345 6789" typed without the 0
  return null;
}

/**
 * Normalise a Malaysian mobile number to international digits for wa.me (no "+").
 * 0123456789 / 012-345 6789 / +60 12-345 6789 / 6012... -> 60123456789; 011 numbers keep their 10 digits.
 * A field with several numbers ("012-... / 013-...") uses the first usable one. Landlines and junk return null.
 */
export function normalisePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  for (const part of raw.split(/[/,;|]|\bor\b|\bdan\b/i)) {
    const n = normaliseOne(part);
    if (n) return n;
  }
  return null;
}

/** The first Malaysian mobile written in a free-text contact ("Aisha · 012-345 6789"), as typed; null when there is none. */
export function mobileIn(contact: string | null | undefined): string | null {
  for (const m of contact?.match(/\+?\d[\d ().-]*\d/g) ?? []) if (normalisePhone(m)?.startsWith("60")) return m.trim();
  return null;
}

/** The number to reach a freelance job's client on: theirs, else a mobile in the job's contact. Theirs stays unless it cannot take WhatsApp. */
export const reachPhone = (clientPhone: string | null | undefined, contact: string | null | undefined): string =>
  (normalisePhone(clientPhone) ? clientPhone!.trim() : mobileIn(contact) ?? clientPhone?.trim() ?? "");

/** https://wa.me/<digits>[?text=...], or null when the number is unusable. */
export function waLink(phone: string | null | undefined, text?: string): string | null {
  const n = normalisePhone(phone);
  if (!n) return null;
  return `https://wa.me/${n}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

/* ------------------------------------------------------------------ */
/* Message building blocks                                             */
/* ------------------------------------------------------------------ */

export type MsgBiz = {
  name: string;
  bank_name: string;
  bank_account_name: string;
  bank_account_no: string;
  duitnow_id: string;
  payment_reference_prefix: string;
};

const TITLES = /^(mr|mrs|ms|miss|mdm|madam|dr|prof|encik|en|puan|pn|cik|datin|dato'?|datuk|tuan|sir)\.?$/i;

/** "Arun Kumar" -> "Arun"; skips titles ("Dr Lim" -> "Lim") and softens SHOUTING names. */
export function firstName(name: string | null | undefined): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  while (words.length > 1 && TITLES.test(words[0])) words.shift();
  const w = words[0] ?? "";
  if (!w) return "there";
  return w.length > 1 && w === w.toUpperCase() ? w[0] + w.slice(1).toLowerCase() : w;
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function msgDate(d: string | null | undefined): string {
  if (!d) return "";
  const [y, m, day] = d.slice(0, 10).split("-").map(Number);
  return y ? `${day} ${MON[m - 1]} ${y}` : d;
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
/** "today", "tomorrow", "in 5 days", "yesterday", "5 days ago" for days-from-now (negative = past). */
function whenText(daysFromNow: number): string {
  if (daysFromNow === 0) return "today";
  if (daysFromNow === 1) return "tomorrow";
  if (daysFromNow === -1) return "yesterday";
  return daysFromNow > 0 ? `in ${plural(daysFromNow, "day")}` : `${plural(-daysFromNow, "day")} ago`;
}

/** Bank / DuitNow lines and the reference to quote; empty string when nothing is set up. */
function payBlock(biz: MsgBiz, number: string): string {
  const lines: string[] = [];
  const bank = [biz.bank_name, biz.bank_account_name, biz.bank_account_no].map((x) => x.trim()).filter(Boolean);
  if (bank.length) lines.push(`Bank transfer: ${bank.join(" - ")}`);
  if (biz.duitnow_id.trim()) lines.push(`DuitNow ID: ${biz.duitnow_id.trim()}`);
  if (lines.length) lines.push(`Payment reference: ${paymentReference(biz.payment_reference_prefix, number)}`);
  return lines.join("\n");
}

const signOff = (biz: MsgBiz) => (biz.name.trim() ? `Thank you,\n${biz.name.trim()}` : "Thank you!");
const compose = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join("\n\n");

/* ------------------------------------------------------------------ */
/* Templates                                                           */
/* ------------------------------------------------------------------ */

type Base = { clientName: string; number: string; biz: MsgBiz };

/** Whole invoice past its due date. `dueDate` is YYYY-MM-DD; `today` defaults to now (KL). */
export function overdueMessage(a: Base & { outstanding: number; dueDate: string; today?: string }): string {
  const ago = daysBetween(a.dueDate, a.today ?? todayKL());
  return compose(
    `Hi ${firstName(a.clientName)}, hope you're doing well. A gentle reminder that invoice ${a.number} still has ${rm(a.outstanding)} outstanding. It was due on ${msgDate(a.dueDate)}${ago > 0 ? ` (${whenText(-ago)})` : ""}. If you've already paid, please ignore this message and thank you!`,
    payBlock(a.biz, a.number),
    signOff(a.biz),
  );
}

type StageLeft = { label: string; outstanding: number; dueDate: string | null };
/** The payment to lead with when more than one is still to come; null when the rest is due in one go. */
export const nextPayment = <T extends StageLeft>(stages: T[], balance: number): T | null => {
  const s = stages.find((x) => x.outstanding > 0);
  return s && s.outstanding < balance ? s : null;
};

/** First message when sending an invoice: what it is for, the amount, the due date, a link to the PDF and how to pay. */
export function sendInvoiceMessage(a: Base & { total: number; dueDate: string | null; link?: string | null; stages?: StageLeft[] }): string {
  // Several payments to come: name the next one, so nobody reads the full total as due on the deposit's date.
  const next = nextPayment(a.stages ?? [], a.total);
  return compose(
    `Hi ${firstName(a.clientName)}, here is invoice ${a.number} for ${rm(a.total)}${!next && a.dueDate ? `, due ${msgDate(a.dueDate)}` : ""}.`,
    next ? `The next payment is ${rm(next.outstanding)} (${next.label.trim().toLowerCase()})${next.dueDate ? `, due ${msgDate(next.dueDate)}` : ""}.` : "",
    a.link ? `You can view it here: ${a.link}` : "",
    payBlock(a.biz, a.number),
    signOff(a.biz),
  );
}

/** A payment stage (deposit / balance ...) that is due soon or overdue. `dueDate` may be null (stage without a date). */
export function stageMessage(a: Base & { stageLabel: string; amount: number; dueDate: string | null; today?: string }): string {
  const what = `your ${a.stageLabel.trim().toLowerCase()} of ${rm(a.amount)} for invoice ${a.number}`;
  const diff = a.dueDate ? daysBetween(a.today ?? todayKL(), a.dueDate) : null; // >0 upcoming, <0 overdue
  const timing = diff === null || !a.dueDate
    ? "is now due"
    : diff < 0
      ? `was due on ${msgDate(a.dueDate)} (${whenText(diff)})`
      : diff === 0 ? "is due today" : `is due on ${msgDate(a.dueDate)} (${whenText(diff)})`;
  const late = diff !== null && diff < 0;
  return compose(
    `Hi ${firstName(a.clientName)}, ${late ? "a gentle reminder that" : "a friendly reminder that"} ${what} ${timing}.${late ? " If you've already paid, please ignore this message and thank you!" : ""}`,
    payBlock(a.biz, a.number),
    signOff(a.biz),
  );
}

/** Invoice (no stages) coming up for payment. */
export function upcomingMessage(a: Base & { outstanding: number; dueDate: string | null; today?: string }): string {
  const diff = a.dueDate ? daysBetween(a.today ?? todayKL(), a.dueDate) : null;
  const timing = !a.dueDate || diff === null ? "" : diff === 0 ? " is due today" : ` is due on ${msgDate(a.dueDate)} (${whenText(diff)})`;
  return compose(
    `Hi ${firstName(a.clientName)}, a quick heads-up that invoice ${a.number} has ${rm(a.outstanding)} outstanding${timing ? `, and it${timing}` : ""}.`,
    payBlock(a.biz, a.number),
    signOff(a.biz),
  );
}

/** After a payment: thanks, and what (if anything) is still owing. */
export function thankYouMessage(a: Base & { amountPaid: number; balance: number }): string {
  return compose(
    `Hi ${firstName(a.clientName)}, thank you! I've received your payment of ${rm(a.amountPaid)} for invoice ${a.number}. ${a.balance > 0 ? `The remaining balance is ${rm(a.balance)}.` : "Your invoice is now fully settled."}`,
    "It's been a pleasure working with you.",
    signOff(a.biz),
  );
}

/** First message when sending a quote. */
export function sendQuoteMessage(a: Base & { total: number; validUntil: string | null; link?: string | null }): string {
  return compose(
    `Hi ${firstName(a.clientName)}, here is quotation ${a.number} for ${rm(a.total)}${a.validUntil ? `, valid until ${msgDate(a.validUntil)}` : ""}.`,
    a.link ? `You can view it here: ${a.link}` : "",
    signOff(a.biz),
  );
}

/** Nudge on a quote that has had no reply. */
export function quoteFollowUpMessage(a: Base & { total: number; sentDate: string | null; link?: string | null }): string {
  return compose(
    `Hi ${firstName(a.clientName)}, hope you're well! Just following up on quotation ${a.number} (${rm(a.total)})${a.sentDate ? ` that I sent on ${msgDate(a.sentDate)}` : ""}. Do let me know if you have any questions or would like any changes, happy to help.`,
    a.link ? `You can view and accept it here: ${a.link}` : "",
    signOff(a.biz),
  );
}

/** "Reminded today" / "Reminded 2 days ago (3 times)"; null when never reminded. */
export function remindedAgo(last: Date | string | null | undefined, count: number, today: string = todayKL()): string | null {
  if (!last) return null;
  const n = Math.max(0, daysBetween(klDate(last), today));
  const when = n === 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`;
  return `Reminded ${when}${count > 1 ? ` (${count} times)` : ""}`;
}
