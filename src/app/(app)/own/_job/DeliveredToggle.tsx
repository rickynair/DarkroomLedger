"use client";
import { useTransition } from "react";
import { Icon } from "@/components/icons";
import { useToast } from "@/components/ui/Toast";
import { restoreStageAction, setDeliveredAction } from "../../bookings/actions";

/** One tap marks photos delivered (or not), with Undo putting the previous status and date back. */
function useDelivered(id: number) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const set = (on: boolean) => start(async () => {
    try {
      const r = await setDeliveredAction(id, on);
      if (!r.prev) return toast({ message: r.error ?? "Couldn't save that.", tone: "bad" });
      const prev = r.prev;
      toast({ message: on ? "Marked as delivered" : "Marked as not delivered", undo: () => restoreStageAction(id, prev) });
    } catch {
      toast({ message: "Couldn't save that. Check your connection and try again.", tone: "bad" });
    }
  });
  return { pending, set };
}

export function DeliveredButton({ id, className, testid }: { id: number; className: string; testid: string }) {
  const { pending, set } = useDelivered(id);
  return <button type="button" className={className} disabled={pending} data-testid={testid} onClick={() => set(true)}>{pending ? "Saving…" : "Mark delivered"}</button>;
}

export function DeliveredToggle({ id, delivered }: { id: number; delivered: boolean }) {
  const { pending, set } = useDelivered(id);
  return (
    <button type="button" aria-pressed={delivered} disabled={pending} data-testid={delivered ? "unmark-delivered" : "mark-delivered"} onClick={() => set(!delivered)}
      className={`btn btn-ghost w-full !justify-start ${delivered ? "!border-ok text-ok" : ""}`}>
      <span className="size-5 rounded border border-current grid place-items-center shrink-0">{delivered && <Icon d="M4 12l5 5L20 6" size={16} />}</span>
      {pending ? "Saving…" : "Photos delivered"}
    </button>
  );
}
