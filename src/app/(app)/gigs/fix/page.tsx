import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { listGigs } from "@/lib/gigs";
import { rm } from "@/lib/money";
import { fmtDate } from "../../invoices/ui";
import { quickFixGigAction } from "../actions";

/** One screen to tidy the small details of many freelance jobs: your role and whether the photos are handed over. */
export default async function FixGigsPage() {
  await requireSession();
  const gigs = await listGigs({ sort: "desc" });
  return (
    <div className="grid gap-4 max-w-2xl">
      <div className="flex items-center justify-between gap-3">
        <h1 className="page-title">Tidy up jobs</h1>
        <Link href="/bookings?tab=freelance" className="btn btn-ghost">Done</Link>
      </div>
      <p className="text-sm text-muted">Change the role or photo status on any job and tap Save on that row.</p>
      <ul className="grid gap-2 list-none p-0 m-0" data-testid="fix-list">
        {gigs.map((g) => (
          <li key={g.id} className="card !p-3">
            <form action={quickFixGigAction} className="grid gap-2" data-testid={`fix-row-${g.id}`}>
              <input type="hidden" name="id" value={g.id} />
              <div className="flex justify-between gap-3">
                <span className="font-semibold break-words min-w-0">{g.name}</span>
                <span className="shrink-0 text-sm">{rm(g.payment_amount)}</span>
              </div>
              <span className="text-xs text-muted">{g.shoot_date ? fmtDate(g.shoot_date) : "No date"}{g.owner_name ? ` · ${g.owner_name}` : ""}</span>
              <div className="grid grid-cols-[1fr_1fr_auto] gap-2 items-end">
                <div><label className="label" htmlFor={`fr-${g.id}`}>Role</label>
                  <select id={`fr-${g.id}`} name="shooter_role" defaultValue={g.shooter_role} className="select" data-testid={`fix-role-${g.id}`}><option>Main</option><option>2nd Shooter</option></select></div>
                <div><label className="label" htmlFor={`fh-${g.id}`}>Photos</label>
                  <select id={`fh-${g.id}`} name="photos_handover" defaultValue={g.photos_handover} className="select" data-testid={`fix-handover-${g.id}`}><option value="Incomplete">To hand over</option><option value="Complete">Handed over</option></select></div>
                <button className="btn btn-ghost" data-testid={`fix-save-${g.id}`}>Save</button>
              </div>
            </form>
          </li>
        ))}
      </ul>
    </div>
  );
}
