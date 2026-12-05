import type { ReactNode } from "react";
import { AlertTriangle, Info, CheckCircle2, OctagonAlert } from "lucide-react";
import { cx } from "./cx";

const styles = {
  info: { box: "bg-info-soft text-info border-info/20", Icon: Info },
  warning: { box: "bg-warn-soft text-warn border-warn/20", Icon: AlertTriangle },
  danger: { box: "bg-danger-soft text-danger border-danger/20", Icon: OctagonAlert },
  success: { box: "bg-accent-soft text-accent-ink border-accent/20", Icon: CheckCircle2 },
} as const;

export function Notice({ tone = "info", title, children, action, className, role }: { tone?: keyof typeof styles; title?: ReactNode; children?: ReactNode; action?: ReactNode; className?: string; role?: "alert" | "status" }) {
  const { box, Icon } = styles[tone];
  return (
    <div className={cx("flex gap-3 rounded-[var(--radius-md)] border px-3.5 py-3", box, className)} role={role}>
      <Icon className="size-5 shrink-0 mt-0.5" aria-hidden />
      <div className="flex-1 min-w-0 text-[14.5px]">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={cx(title ? "mt-0.5" : null, "text-ink-2")}>{children}</div>}
        {action && <div className="mt-2">{action}</div>}
      </div>
    </div>
  );
}
