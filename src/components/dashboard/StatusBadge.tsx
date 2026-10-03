const CLS: Record<string, string> = {
  Paid: "badge-paid",
  Sent: "badge-sent",
  "Partially Paid": "badge-partial",
  Overdue: "badge-overdue",
  Draft: "badge-draft",
  Void: "badge-draft",
};
export function StatusBadge({ status }: { status: string }) {
  return <span className={`badge ${CLS[status] ?? "badge-draft"}`}>{status}</span>;
}
