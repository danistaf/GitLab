export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="9" fill="var(--accent)" />
      <path d="M10 8v16M10 13c0 4 12 2 12 7" stroke="var(--accent-ink)" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      <circle cx="10" cy="8" r="3" fill="var(--accent-ink)" />
      <circle cx="10" cy="24" r="3" fill="var(--accent-ink)" />
      <circle cx="22" cy="21" r="3" fill="var(--accent-ink)" />
    </svg>
  );
}
