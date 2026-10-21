"use client";
import { useActionState } from "react";
import { submitEnquiry } from "./actions";

export function EnquiryForm({ types }: { types: string[] }) {
  const [state, action, pending] = useActionState(submitEnquiry, null);
  const fe = state?.fieldErrors ?? {};
  if (state?.ok)
    return (
      <div className="card text-center grid gap-2 py-8" role="status" data-testid="enquiry-thanks">
        <h2 className="text-lg font-bold">Thank you!</h2>
        <p className="text-muted">Your enquiry is in. You&apos;ll hear back soon.</p>
      </div>
    );
  const err = (k: string) => fe[k] && <p role="alert" className="text-bad text-sm mt-1">{fe[k]}</p>;
  return (
    <form action={action} className="card grid gap-3" data-testid="enquiry-form">
      <div>
        <label className="label" htmlFor="enq-name">Your name</label>
        <input id="enq-name" name="name" required maxLength={120} autoComplete="name" className="input" data-testid="enq-name" />
        {err("name")}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="enq-phone">Phone / WhatsApp</label>
          <input id="enq-phone" name="phone" type="tel" maxLength={40} autoComplete="tel" className="input" data-testid="enq-phone" />
          {err("phone")}
        </div>
        <div>
          <label className="label" htmlFor="enq-email">Email</label>
          <input id="enq-email" name="email" type="email" maxLength={160} autoComplete="email" className="input" data-testid="enq-email" />
          {err("email")}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="enq-type">What do you need?</label>
          <select id="enq-type" name="type" className="select" data-testid="enq-type">
            <option value="">Choose…</option>
            {types.map((t) => <option key={t}>{t}</option>)}
            <option>Other</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="enq-date">Event date (if known)</label>
          <input id="enq-date" name="date" type="date" className="input" data-testid="enq-date" />
          {err("date")}
        </div>
      </div>
      <div>
        <label className="label" htmlFor="enq-msg">Tell us more</label>
        <textarea id="enq-msg" name="message" rows={4} maxLength={2000} className="textarea" data-testid="enq-message" />
      </div>
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>Leave this empty<input name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      {state?.error && <p role="alert" className="text-bad text-sm" data-testid="enq-error">{state.error}</p>}
      <button className="btn w-full" disabled={pending} data-testid="enq-submit">{pending ? "Sending..." : "Send enquiry"}</button>
    </form>
  );
}
