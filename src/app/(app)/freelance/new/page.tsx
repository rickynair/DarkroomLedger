import { requireSession } from "@/lib/auth";
import { listGigClientOptions } from "@/lib/clients";
import { query } from "@/lib/db";
import { todayKL } from "@/lib/dates";
import { dateParam } from "@/lib/freelance";
import { gigPrefillFromEvent } from "@/lib/google/prefill";
import { readPm } from "@/lib/parsemsg";
import type { ListQuery } from "@/lib/freelance";
import { FormSheet } from "@/components/ui/FormSheet";
import { PasteBox } from "../../jobs/PasteBox";
import { FreelanceList } from "../FreelanceList";
import { QuickJobForm, type QuickValues } from "../QuickJobForm";

type SP = ListQuery & { client?: string | string[]; ev?: string; pm?: string; date?: string };

export default async function NewFreelancePage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireSession();
  const sp = await searchParams;
  const raw = Array.isArray(sp.client) ? sp.client[0] : sp.client;
  const pm = readPm(sp.pm);
  const [clients, past, fromCal] = await Promise.all([
    listGigClientOptions(),
    query<{ owner_name: string }>("select distinct btrim(owner_name) owner_name from freelance_gigs where btrim(owner_name) <> ''"),
    sp.cal && sp.ev ? gigPrefillFromEvent(sp.cal, sp.ev) : null,
  ]);
  const ok = fromCal && !("error" in fromCal) ? fromCal : null;
  const clientId = ok?.clientId ?? (raw ? Number(raw) : null);
  const client = clients.find((c) => c.id === clientId);
  const names = [...new Map([...past.map((p) => p.owner_name), ...clients.map((c) => c.owner)].map((n) => [n.toLowerCase(), n])).values()].sort((a, b) => a.localeCompare(b));
  const date = dateParam(sp.date); // "Add job on 30 Dec" from Home
  const initial: QuickValues = {
    shoot_date: date, shoot_time: "", start_time: "", end_time: "", location: "", payment_amount: "", name: "", shooter_role: "Main", notes: "",
    ...(ok ? ok.fields : pm && { name: pm.title, shoot_date: pm.date || date, start_time: pm.startTime, shoot_time: pm.startTime ? (Number(pm.startTime.slice(0, 2)) < 12 ? "AM" : "PM") : "", end_time: pm.endTime, location: pm.location, payment_amount: pm.amount, notes: pm.notes }),
    owner_name: client?.owner ?? "",
    owner_contact: client?.contact || (!ok && pm?.phone) || "",
  };
  return (
    <>
      <FreelanceList sp={{}} titleAs="p" />
      <FormSheet title="New freelance job" closeHref="/freelance">
        <div className="grid gap-4">
          <div className="[&>details]:!border-0 [&>details]:!bg-transparent [&>details]:!p-0 [&_summary]:!font-normal [&_summary]:text-sm [&_summary]:text-muted">
            <PasteBox kind="freelance" today={todayKL()} />
          </div>
          {pm && <p className="text-sm text-muted" data-testid="paste-note">Filled in from the message you pasted. Check the details, then save.</p>}
          {fromCal && "error" in fromCal && <p role="alert" className="card border-bad text-badtext text-sm" data-testid="gig-prefill-error">{fromCal.error}</p>}
          {ok && <p className="text-sm text-muted" data-testid="gig-prefill-note">Filled in from your Google Calendar entry. Check the details, then save.</p>}
          <QuickJobForm key={`${sp.pm ?? "x"}-${date}`} initial={initial} clients={names} clientId={client?.id} calLink={ok?.calLink} />
        </div>
      </FormSheet>
    </>
  );
}
