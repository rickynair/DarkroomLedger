export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="14" fill="none" stroke="#e0452f" strokeWidth="2.5" />
      <circle cx="16" cy="16" r="6" fill="#f0a03c" />
      <path d="M16 2v6M16 24v6M2 16h6M24 16h6" stroke="#e0452f" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
