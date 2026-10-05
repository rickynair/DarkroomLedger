"use client";
import { markRemindedAction } from "@/app/(app)/reminders/actions";

/**
 * Opens WhatsApp with a prefilled message (wa.me deep link). On tap it also records the reminder in the background;
 * the link itself is never blocked. Pass `track={false}` for messages that are not payment reminders (thank-you, client page).
 */
export function WhatsAppButton({
  href, label, documentId, stageId = null, track = true, className = "btn btn-ghost", testid,
}: {
  href: string; label: string; documentId?: number; stageId?: number | null; track?: boolean; className?: string; testid?: string;
}) {
  return (
    <a
      href={href} target="_blank" rel="noopener" data-testid={testid} className={className}
      onClick={() => {
        if (track && documentId != null) markRemindedAction(documentId, stageId).catch(() => {});
      }}
    >
      {label}
    </a>
  );
}
