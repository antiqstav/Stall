import type { ReactNode } from "react";
import { cx } from "./cx";

export type Tone = "neutral" | "good" | "warning" | "danger" | "info" | "outline";
const tones: Record<Tone, string> = {
  neutral: "bg-surface-2 text-ink-2",
  good: "bg-accent-soft text-accent-ink",
  warning: "bg-warn-soft text-warn",
  danger: "bg-danger-soft text-danger",
  info: "bg-info-soft text-info",
  outline: "border border-line-strong text-ink-2",
};

export function Badge({ tone = "neutral", icon, children, className }: { tone?: Tone; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12.5px] font-semibold leading-5 whitespace-nowrap", tones[tone], className)}>
      {icon}
      {children}
    </span>
  );
}

export function SampleBadge() {
  return (
    <Badge tone="info" className="uppercase tracking-wide text-[10.5px]">
      Sample
    </Badge>
  );
}
