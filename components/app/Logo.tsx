/** The mark: a share (the square) held by a line it cannot fall through (the bar). */
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden className="shrink-0">
        <rect x="0.5" y="0.5" width="21" height="21" rx="6" className="fill-subtle stroke-border" />
        <rect x="7" y="5" width="8" height="8" rx="2" className="fill-primary" />
        <rect x="5" y="15.5" width="12" height="1.75" rx="0.875" className="fill-foreground/70" />
      </svg>
      {!compact && <span className="text-lg font-semibold tracking-tight">Kedge</span>}
      {compact && <span className="text-base font-semibold tracking-tight">Kedge</span>}
    </span>
  );
}
