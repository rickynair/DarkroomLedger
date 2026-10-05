"use client";
import { useActionState } from "react";
import { saveVendorAction, type CostState } from "../costs-actions";
import type { Vendor } from "@/lib/costs";

export function VendorForm({ vendor }: { vendor?: Vendor }) {
  const [state, action, pending] = useActionState<CostState, FormData>(saveVendorAction, null);
  const v = state?.values;
  const k = vendor ? `v${vendor.id}` : "new";
  return (
    <form action={action} className="grid gap-3" key={vendor ? "edit" : `add-${state?.stamp ?? 0}`} data-testid={vendor ? `vendor-edit-form-${vendor.id}` : "vendor-add-form"}>
      {vendor && <input type="hidden" name="id" value={vendor.id} />}
      {state?.error && <p role="alert" className="text-badtext text-sm" data-testid="vendor-error">{state.error}</p>}
      {state?.ok && vendor && <p role="status" className="text-ok text-sm" data-testid="vendor-saved">Saved.</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={`${k}-name`}>Name</label>
          <input id={`${k}-name`} name="name" className="input" maxLength={200} defaultValue={v?.name ?? vendor?.name ?? ""} data-testid="vendor-name" />
        </div>
        <div>
          <label className="label" htmlFor={`${k}-role`}>Usual role</label>
          <input id={`${k}-role`} name="default_role" className="input" maxLength={200} placeholder="e.g. 2nd shooter" defaultValue={v?.default_role ?? vendor?.defaultRole ?? ""} data-testid="vendor-role" />
        </div>
        <div>
          <label className="label" htmlFor={`${k}-phone`}>Phone</label>
          <input id={`${k}-phone`} name="phone" type="tel" className="input" maxLength={60} defaultValue={v?.phone ?? vendor?.phone ?? ""} data-testid="vendor-phone" />
        </div>
        <div>
          <label className="label" htmlFor={`${k}-email`}>Email</label>
          <input id={`${k}-email`} name="email" type="email" className="input" maxLength={200} defaultValue={v?.email ?? vendor?.email ?? ""} data-testid="vendor-email" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor={`${k}-notes`}>Notes</label>
        <textarea id={`${k}-notes`} name="notes" className="input" rows={2} maxLength={1000} defaultValue={v?.notes ?? vendor?.notes ?? ""} data-testid="vendor-notes" />
      </div>
      <label className="flex items-center gap-3 min-h-11 text-sm">
        <input type="checkbox" name="active" className="size-5 accent-[var(--accent-solid)]" defaultChecked={v ? v.active === "on" : (vendor?.active ?? true)} data-testid="vendor-active" />
        Active (shows up when adding costs)
      </label>
      <div><button className="btn" disabled={pending} data-testid="vendor-save">{pending ? "Saving…" : vendor ? "Save changes" : "Add person"}</button></div>
    </form>
  );
}
