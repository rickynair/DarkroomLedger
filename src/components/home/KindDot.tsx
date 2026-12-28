/** Filled dot = Freelance, ring = Own. The shape carries the meaning, colour only backs it up. */
export function KindDot({ kind, className = "size-2.5" }: { kind: "own" | "freelance"; className?: string }) {
  return (
    <span aria-hidden="true" className={`inline-block shrink-0 rounded-full ${kind === "own" ? "border-2" : ""} ${className}`}
      style={kind === "own" ? { borderColor: "var(--chart-b)" } : { background: "var(--chart-a)" }} />
  );
}
