import type { ClientKind } from "@/lib/clients";

export function KindChip({ kind }: { kind: ClientKind }) {
  return (
    <span className={`badge ${kind === "freelance" ? "badge-partial" : "badge-draft"}`} data-testid="client-kind-chip">
      {kind === "freelance" ? "Freelance" : "Own project"}
    </span>
  );
}
