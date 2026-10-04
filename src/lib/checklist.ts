/** Workflow checklist for a booking (the 17 ShotLedger steps, in order). */
export type ChecklistStep = { key: string; label: string; albumOnly?: boolean };

export const CHECKLIST_STEPS: ChecklistStep[] = [
  { key: "invoice_sent", label: "Invoice sent" },
  { key: "payment_receipt", label: "Payment / receipt" },
  { key: "prep_shoot", label: "Prep for shoot" },
  { key: "shoot_event", label: "Shoot event" },
  { key: "backup_card", label: "Backup card" },
  { key: "convert_jpeg", label: "Convert to JPEG" },
  { key: "upload_link", label: "Upload / link" },
  { key: "client_selects", label: "Client selects" },
  { key: "edit_photos", label: "Edit photos" },
  { key: "album_layouts", label: "Album layouts", albumOnly: true },
  { key: "album_approval", label: "Album approval", albumOnly: true },
  { key: "album_amend_loop", label: "Amendment round(s)", albumOnly: true },
  { key: "album_send_to_print", label: "Send to print", albumOnly: true },
  { key: "album_wait_for_print", label: "Wait for print", albumOnly: true },
  { key: "final_payment", label: "Final payment" },
  { key: "album_collect_shop", label: "Collect from shop", albumOnly: true },
  { key: "deliver_final", label: "Deliver final" },
];

export type Checklist = Record<string, boolean>;

export const isStepKey = (k: string) => CHECKLIST_STEPS.some((s) => s.key === k);

/** Steps that apply to a booking (album steps only when it has an album). */
export function applicableSteps(hasAlbum: boolean): ChecklistStep[] {
  return CHECKLIST_STEPS.filter((s) => hasAlbum || !s.albumOnly);
}

export function progress(checklist: Checklist | null | undefined, hasAlbum: boolean) {
  const steps = applicableSteps(hasAlbum);
  const done = steps.filter((s) => checklist?.[s.key] === true).length;
  const total = steps.length;
  const complete = total > 0 && done === total;
  return { done, total, complete, label: complete ? "Complete" : `${done}/${total}` };
}
