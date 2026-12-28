"use client";
import Link from "next/link";
import { saveGigPhoneAction } from "@/app/(app)/freelance/actions";
import type { Chase } from "@/lib/home";
import { WhatsAppButton } from "../WhatsAppButton";

/** Chase an overdue invoice without opening it. Records the reminder like every other chase button. */
export function HomeChase({ chase: c }: { chase: Chase }) {
  const cls = "btn btn-ghost w-full min-h-11";
  if (!c.waHref) return <Link href={c.addPhoneHref} className={cls} data-testid={`need-addphone-${c.documentId}`}>Add a phone number to chase</Link>;
  return (
    <div className="grid" onClick={() => { if (c.gigId) saveGigPhoneAction(c.gigId).catch(() => {}); }}>
      <WhatsAppButton href={c.waHref} label="Chase on WhatsApp" documentId={c.documentId} stageId={c.stageId} className={cls} testid={`need-chase-${c.documentId}`} />
    </div>
  );
}
