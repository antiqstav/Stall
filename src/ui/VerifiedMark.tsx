import { BadgeCheck } from "lucide-react";
import { cx } from "./cx";

/** Checkmark for people who confirmed their email. Purely a trust signal; it doesn't unlock anything. */
export function VerifiedMark({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <span className={cx("inline-flex shrink-0 text-accent", className)} title="Verified email">
      <BadgeCheck style={{ width: size, height: size }} aria-hidden />
      <span className="sr-only">Verified</span>
    </span>
  );
}
