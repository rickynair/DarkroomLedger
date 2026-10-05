"use client";
import { useTransition } from "react";
import { deleteCostAction, setCostPaidAction } from "../costs-actions";

/** Mark paid / unpaid and delete for one cost row. Edit is a <details> sibling in CostsSection. */
export function CostActions({ id, paid }: { id: number; paid: boolean }) {
  const [pending, start] = useTransition();
  return (
    <>
      <button type="button" className="btn btn-ghost" disabled={pending} data-testid="cost-toggle-paid"
        onClick={() => start(() => setCostPaidAction(id, !paid))}>
        {paid ? "Mark unpaid" : "Mark paid"}
      </button>
      <button type="button" className="btn btn-danger" disabled={pending} data-testid="cost-delete"
        onClick={() => { if (confirm("Delete this cost?")) start(() => deleteCostAction(id)); }}>
        Delete
      </button>
    </>
  );
}
