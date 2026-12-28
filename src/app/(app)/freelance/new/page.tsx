import { requireSession } from "@/lib/auth";
import { listGigClientOptions } from "@/lib/clients";
import { todayKL } from "@/lib/dates";
import { gigPrefillFromEvent } from "@/lib/google/prefill";
import { readPm } from "@/lib/parsemsg";
import { FormSheet } from "@/components/ui/FormSheet";
import { GigForm } from "../../gigs/GigForm";
import { JobList, type ListParams } from "../../jobs/JobList";
import { PasteBox } from "../../jobs/PasteBox";

type SP = ListParams & { client?: string | string[]; ev?: string; pm?: string };

export default async function NewFreelancePage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireSession();
  const sp = await searchParams;
  const raw = Array.isArray(sp.client) ? sp.client[0] : sp.client;
  const pm = readPm(sp.pm);
  const clients = await listGigClientOptions();
  const fromCal = sp.cal && sp.ev ? await gigPrefillFromEvent(sp.cal, sp.ev) : null;
  const ok = fromCal && !("error" in fromCal) ? fromCal : null;
  return (
    <>
      <JobList kind="freelance" searchParams={Promise.resolve({})} />
      <FormSheet title="New freelance job" closeHref="/freelance">
        <div className="grid gap-4">
          <PasteBox kind="freelance" today={todayKL()} />
          {pm && <p className="text-sm text-muted" data-testid="paste-note">Filled in from the message you pasted. Check the details, then save.</p>}
          {fromCal && "error" in fromCal && <p role="alert" className="card border-bad text-bad text-sm" data-testid="gig-prefill-error">{fromCal.error}</p>}
          {ok && <p className="text-sm text-muted" data-testid="gig-prefill-note">Filled in from your Google Calendar entry. Check the details, then save.</p>}
          <GigForm key={sp.pm ?? "x"} simple clients={clients} initialClientId={ok?.clientId ?? (raw ? Number(raw) : null)} calLink={ok?.calLink}
            prefill={ok?.fields ?? (pm ? { name: pm.title, shoot_date: pm.date, start_time: pm.startTime, end_time: pm.endTime, location: pm.location, payment_amount: pm.amount, owner_contact: pm.phone, notes: pm.notes } : undefined)} />
        </div>
      </FormSheet>
    </>
  );
}
