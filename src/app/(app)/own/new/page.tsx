import { FormSheet } from "@/components/ui/FormSheet";
import { requireSession } from "@/lib/auth";
import { clientDisplayName, clientLabel, listClients } from "@/lib/clients";
import { todayKL } from "@/lib/dates";
import { dateParam } from "@/lib/freelance";
import { query } from "@/lib/db";
import { getDepositDefaults } from "@/lib/deposit";
import { bookingPrefillFromEvent } from "@/lib/google/prefill";
import { readPm } from "@/lib/parsemsg";
import { PasteBox } from "../../jobs/PasteBox";
import { loadOwnList } from "../list-data";
import { OwnList } from "../OwnList";
import { QuickOwnForm, type PackageOption } from "./QuickOwnForm";

type SP = { client?: string | string[]; cal?: string; ev?: string; pm?: string; date?: string };

export default async function NewOwnPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireSession();
  const sp = await searchParams;
  const pm = readPm(sp.pm);
  const [clients, packages, deposit, model] = await Promise.all([
    listClients(),
    query<PackageOption>(
      `select i.id, i.name, i.price::float price, c.id "categoryId", c.name category from catalog_items i join categories c on c.id = i.category_id
       where i.kind = 'package' and i.active and c.active order by c.sort, c.id, i.sort, i.id`),
    getDepositDefaults(),
    loadOwnList({}),
  ]);
  const fromCal = sp.cal && sp.ev ? await bookingPrefillFromEvent(sp.cal, sp.ev) : null;
  const ok = fromCal && !("error" in fromCal) ? fromCal : null;
  const cid = Number(Array.isArray(sp.client) ? sp.client[0] : sp.client) || ok?.clientId || 0;
  const date = dateParam(sp.date); // "Add job on 30 Dec" from Home
  const event = ok ? ok.event : pm ? { label: "", eventDate: pm.date || date, startTime: pm.startTime, endTime: pm.endTime, venue: pm.location }
    : date ? { label: "", eventDate: date, startTime: "", endTime: "", venue: "" } : null;
  return (
    <>
      <OwnList model={model} />
      <FormSheet title="New own job" closeHref="/own">
        <div className="grid gap-4">
          {/* One quiet line until it is wanted. */}
          <div className="[&>details]:!border-0 [&>details]:!bg-transparent [&>details]:!p-0 [&_summary]:!font-normal [&_summary]:text-sm [&_summary]:text-muted">
            <PasteBox kind="own" today={todayKL()} />
          </div>
          {pm && <p className="text-sm text-muted" data-testid="paste-note">Filled in from the message you pasted. Check the details, then save.</p>}
          {fromCal && "error" in fromCal && <p role="alert" className="card border-bad text-badtext text-sm" data-testid="booking-prefill-error">{fromCal.error}</p>}
          {ok && <p className="text-sm text-muted" data-testid="booking-prefill-note">Filled in from your Google Calendar entry. Check the details, then save.</p>}
          <QuickOwnForm key={`${sp.pm ?? "x"}-${date}`} today={todayKL()} deposit={deposit} packages={packages} calLink={ok?.calLink}
            clients={clients.map((c) => ({ id: c.id, label: clientLabel(c), name: clientDisplayName(c) }))}
            initial={{ clientId: clients.some((c) => c.id === cid) ? cid : null, title: ok?.title ?? pm?.title ?? "", notes: ok?.notes ?? pm?.notes ?? "",
              amount: pm?.amount ?? "", phone: pm?.phone ?? "", event }} />
        </div>
      </FormSheet>
    </>
  );
}
