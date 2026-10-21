import { headers } from "next/headers";
import { CopyField } from "./CopyField";

/** The public enquiry form link, ready to paste into Instagram, WhatsApp or a website. */
export async function EnquiryLinkCard() {
  const h = await headers();
  const host = h.get("x-forwarded-host")?.split(",")[0].trim() || h.get("host") || "";
  const proto = h.get("x-forwarded-proto")?.split(",")[0].trim() || (/^(localhost|127\.)/.test(host) ? "http" : "https");
  const url = `${proto}://${host}/enquiry`;
  return (
    <section className="card grid gap-3" aria-labelledby="set-enquiry" data-testid="enquiry-card">
      <h2 id="set-enquiry" className="font-semibold">Enquiry form</h2>
      <p className="text-sm text-muted">Share this link so new clients can send an enquiry. It lands in Bookings as an enquiry, with a to-do to reply.</p>
      <CopyField value={url} />
    </section>
  );
}
