/**
 * Email alert for a new website enquiry, through Resend (https://resend.com). Does nothing until RESEND_API_KEY is set,
 * so the app works the same without it. Never throws: a failed email must not lose the enquiry.
 * Env: RESEND_API_KEY, ENQUIRY_NOTIFY_TO (where to send; falls back to the business email), RESEND_FROM (default onboarding@resend.dev).
 */
export type EnquiryAlert = { name: string; phone: string; email: string; type: string; date: string; message: string; bookingId: number };

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function enquiryEmail(e: EnquiryAlert, origin: string): { subject: string; html: string; text: string } {
  const lines = [
    `Name: ${e.name}`, e.phone && `Phone: ${e.phone}`, e.email && `Email: ${e.email}`, e.type && `Type: ${e.type}`, e.date && `Date: ${e.date}`, e.message && `Message: ${e.message}`,
  ].filter(Boolean) as string[];
  const link = `${origin}/bookings/${e.bookingId}`;
  return {
    subject: `New enquiry from ${e.name.slice(0, 80)}`,
    text: `${lines.join("\n")}\n\nOpen it: ${link}`,
    html: `<p>${lines.map(esc).join("<br>")}</p><p><a href="${esc(link)}">Open the enquiry</a></p>`,
  };
}

export const sendEnquiryAlert = (e: EnquiryAlert, origin: string, to: string | null) =>
  send({ ...enquiryEmail(e, origin), replyTo: e.email }, to);

export type AcceptedAlert = { quoteId: number; number: string; clientName: string; total: string };
export function acceptedEmail(a: AcceptedAlert, origin: string): { subject: string; html: string; text: string } {
  const line = `${a.clientName || "Your client"} accepted quotation ${a.number} for ${a.total}. Next: send the deposit invoice.`;
  const link = `${origin}/quotes/${a.quoteId}`;
  return { subject: `${a.number} accepted by ${(a.clientName || "client").slice(0, 80)}`, text: `${line}\n\nOpen it: ${link}`, html: `<p>${esc(line)}</p><p><a href="${esc(link)}">Open the quotation</a></p>` };
}
export const sendAcceptedAlert = (a: AcceptedAlert, origin: string, to: string | null) => send(acceptedEmail(a, origin), to);

async function send(m: { subject: string; html: string; text: string; replyTo?: string }, to: string | null): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  const dest = process.env.ENQUIRY_NOTIFY_TO || to;
  if (!key || !dest) return false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.RESEND_FROM || "Darkroom Ledger <onboarding@resend.dev>", to: [dest], reply_to: m.replyTo || undefined, subject: m.subject, html: m.html, text: m.text }),
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch { return false; }
}
