# Redesign v2 polish round

Asked for by the owner on 29 Dec 2026: 16 product-review fixes, a modern PDF, more motion, and a speed pass.
Branch `claude/redesign-v2`. No deploy, no Neon and no push to `main` until the owner says so.
Still off limits: a combined multi-job invoice, a package column, any schema change, new dependencies.

## Slice A: quotes and invoices
1. **Accepting a quote confirms its job.** When a quote becomes accepted (one shared function used by "Mark accepted" and by the client page) and its linked booking is still `enquiry`, set that booking to `confirmed` in the same transaction. Never move a job backwards or touch any other status. Run the same Google Calendar sync a normal status change runs (a sync failure must not undo the acceptance). The quote page then shows "Create deposit invoice" as its main button when the quote has a deposit plan (job's plan, else the default deposit), using the existing convert-to-invoice flow with a deposit stage and a balance stage. Otherwise "Create invoice". Converting twice must stay impossible.
2. **Package on the invoice and quote.** The chosen package is the first line of the job's notes ("Package: NAME"). When a new invoice or quote starts from that job, find the active catalogue package by exact name inside the job's category. Found: line = package name plus its inclusions; the rate stays the job's agreed amount. Not found or edited away: as today.
3. **No contradictions.** The document-level due date shown on an invoice with a payment schedule is the next unpaid stage's date (last stage when all are paid), on screen and in the form default. If the terms text states a deposit percentage different from the schedule's deposit, show a plain warning by the terms field with one button "Change terms to 30%" that edits only that number in this document. Never rewrite saved terms or existing documents by yourself.
10. **Shorter new-invoice/quote form.** Up front: client, line items, total, save. Folded, with a one-line summary of what is inside: "Dates and links" (category, job, issue and due dates, event dates), "Discount and tax", "Payment schedule", "Notes and terms". A section with an error, or with content the user must see (terms warning), opens itself. Folded fields must still be submitted. The edit form uses the same layout.
11. **Send from the draft.** A draft invoice's or quote's own page has "Send on WhatsApp" as the main button (same behaviour as the list's send step: opens WhatsApp and marks it sent). No phone: ask for it inline, save it to the client, then send. "Mark as sent" stays as a secondary button.

## Slice B: Home and Freelance
4. **"To collect" is only finished shoots.** Freelance header: "To collect RM x" = unpaid jobs whose shoot date has passed or that are marked done, or that have a sent unpaid invoice; "Upcoming RM y" = the other unpaid ones. x + y equals the old total. Money's "Still to collect" uses the same rule (`lib/earnings.ts`).
5. **Never ask for a known phone number.** When a job's contact holds a valid Malaysian mobile and the client has no phone, use it for WhatsApp, and save it to the client when a freelance job is saved or a message is sent. Never overwrite a phone the client already has.
6. **Phone Home order.** "Needs you" comes before the calendar on narrow, showing the top two items, with "Show all (n)". Wide layout unchanged.
7. **Chase from Home.** Overdue invoice rows get a "Chase on WhatsApp" button (reuse the existing chase step and tracking); no phone: link to add one. Add a row "QUO-xxxx accepted: send the deposit invoice" for accepted quotes that are not converted.
8. **Add a job on a day.** Tapping a day shows "Add job on 30 Dec"; the Freelance/Own chooser opens the form with that date filled in. Also when the day already has shoots.
9. **Upcoming freelance card.** Before the shoot day the card shows "Directions" (Google Maps search link, only with a location) and "Message" (WhatsApp or call, only with a number) as its two buttons, with Done / Photos given / Paid / Invoice under a "Update job" fold. From the shoot day on, the card is as today. The job's own page always shows all four.

## Slice C: Money, More, Own list, search
12. **More has about 8 links.** Keep: Clients, Services, Settings, To-do list, Expenses, People I pay, Board view, Terms & conditions. Activity log and "Tidy up freelance roles" move into Settings > Advanced. "WhatsApp reminders" moves to the top of Money > Invoices. "Calendar inbox" is reached from Home (existing inbox link) and Settings > Google Calendar. "Photos to hand over" is Freelance > Waiting; "New quote" is Money > Quotes. Every old URL still works and every tool stays reachable.
13. **Money leads with numbers.** First: Received this month, Still to collect, Overdue as three figures that link to their lists. Then the chart, with Month/Year and Received/Profit in one compact row. "Yearly goal" and "Unpaid by age" go below, folded.
14. **Label the delivery date.** Own job cards say "Photos due 5 Jan 2027".
15. **One search.** A search button in the header (and `/` on desktop) opens a sheet that finds clients, freelance jobs, own jobs, invoices and quotes by name, title, place or number; grouped, 5 per group, keyboard usable, debounced server action behind `requireSession`. Loaded only when opened.

## Slice E: PDFs and the client page
- **PDF redesign** (`src/pdf/DocumentPdf.tsx`, `ReceiptPdf.tsx`): modern, calm, printable A4; see brief given to the agent. Fix every spacing fault.
16. **Client page** `/view/<id>/<token>` (same HMAC token as `/share`, which keeps serving the PDF). Shows business name and logo, document summary, items, total, schedule and "Download PDF". Quote with status sent and not past its valid-until date: "Accept quote" with a confirm step, through slice A's shared accept function. Invoice with a balance: amount due, bank details, DuitNow QR and reference with copy buttons. Gallery link once the linked job is delivered. Draft, void or bad token: 404. No login data, internal notes or other clients' data may leak; noindex; throttled like the enquiry form. `sharePath` points here so WhatsApp messages use it.

## Slice D: motion and speed (owner overrides MASTER.md section 8)
- **Page transitions**: React View Transitions, content area only, 180–220ms; the bars stay still.
- **Section transitions**: tabs, folds and sheets ease in; the active tab pill slides.
- **Scroll animations**: cards rise and fade in with CSS `animation-timeline: view()` inside `@supports`; content already on screen at load must be visible at once.
- **Parallax**: small and only on Home's header area, the enquiry page and the client page, CSS `scroll()` timeline.
- **Micro interactions**: button press, tick drawing, ring drawing, count badge, toast, saved state.
- Only `opacity` and `transform` (plus stroke-dashoffset for ring and ticks). No library, no scroll listeners. All off under `prefers-reduced-motion`.
- **Speed**: less JavaScript than before the round on Home, Freelance, Own and Money; heavy parts (assistant, PDF viewer, search) load on demand; no layout shift from motion.

## Progress

- All 16 fixes, the PDFs, the motion and the speed pass were built on 29 Dec 2026. Nothing is deployed.
- No schema change in this round: prod still needs only `db/migrations/2026-12-v2.2-freelance-done.sql` before the merge.
- Release review: 7 findings, all fixed (send message named the full total on the deposit's date; a client could accept a quote edited after they opened it; a prefilled contact could follow a job to another client; and four smaller ones).
- Page transitions: the `::view-transition` box is 0x0 here because the root isn't captured, so clip it in viewport units, never with `inset()`. A pixel test in `polish-motion.spec.ts` guards this.
- Speed: a page shares repeated reads through React `cache()` and runs independent reads side by side. With a 20 ms database delay: Money 281 to 107 ms, Own jobs 274 to 170, invoice 233 to 166, Home 128 to 109, Freelance 187 to 169. JavaScript per page is unchanged at about 150 KB compressed; most of it is the framework.
- Not tested: real WhatsApp, real Google Calendar, a physical phone.
