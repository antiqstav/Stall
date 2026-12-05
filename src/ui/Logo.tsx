import { cx } from "./cx";

/** Stall mark: a map pin whose body is an open doorway. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cx("shrink-0", className)} aria-hidden="true">
      <path d="M16 2C9.4 2 4 7.2 4 13.7 4 22.4 16 30 16 30s12-7.6 12-16.3C28 7.2 22.6 2 16 2Z" fill="var(--accent)" />
      <path d="M11.6 20.6v-8.8a2 2 0 0 1 2-2h4.8a2 2 0 0 1 2 2v8.8" fill="none" stroke="var(--surface)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="17.7" cy="15.8" r="1.15" fill="var(--surface)" />
    </svg>
  );
}

/**
 * Lowercase "stall" logotype, drawn as a monoline with round caps and joins so
 * the letters are sturdy and soft at any size and independent of web fonts.
 */
export function Logotype({ className, title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="-2 0 74 32" className={cx("shrink-0", className)} role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <g fill="none" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round">
        {/* s */}
        <path d="M12.4 15.2C11.4 13.1 9.5 12 7 12 4 12 2.1 13.6 2.1 15.9c0 2.4 2 3.4 5.1 4.1 3.4.7 5.6 1.8 5.6 4.4 0 2.6-2.2 4.2-5.5 4.2-2.8 0-4.9-1.2-5.9-3.4" />
        {/* t */}
        <path d="M24 4.6v19.9c0 2.8 1.4 4.1 4.1 4.1" />
        <path d="M20.3 12.4h8.2" />
        {/* a */}
        <circle cx="44.3" cy="20.3" r="8.3" />
        <path d="M52.6 12.2v16.4" />
        {/* l l */}
        <path d="M60.1 3v25.6" />
        <path d="M67.6 3v25.6" />
      </g>
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 text-accent-ink", className)}>
      <LogoMark className="size-7" />
      <Logotype className="h-[24px] w-auto" title="stall" />
    </span>
  );
}
