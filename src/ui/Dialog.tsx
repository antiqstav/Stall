"use client";
import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { IconButton } from "./Button";
import { cx } from "./cx";

/**
 * Modal built on the native <dialog>: the browser handles focus trapping,
 * Escape and inert background. Focus returns to the opener on close.
 * Renders as a bottom sheet on small screens and centered on larger ones.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      opener.current = document.activeElement;
      d.showModal();
    } else if (!open && d.open) {
      d.close();
    }
  }, [open]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const onDialogClose = () => {
      const el = opener.current as HTMLElement | null;
      if (el && typeof el.focus === "function" && document.contains(el)) el.focus();
    };
    d.addEventListener("close", onDialogClose);
    return () => d.removeEventListener("close", onDialogClose);
  }, []);

  return (
    <dialog
      ref={ref}
      className="stall-dialog"
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {open && (
        <div
          className={cx(
            "dialog-panel bg-surface flex flex-col w-full sm:rounded-[var(--radius-xl)] rounded-t-[var(--radius-xl)] shadow-lg max-h-[92dvh]",
            size === "sm" && "sm:w-[420px]",
            size === "md" && "sm:w-[520px]",
            size === "lg" && "sm:w-[680px]",
          )}
        >
          <div className="flex items-start gap-3 px-5 pt-5 pb-3">
            <div className="flex-1 min-w-0">
              <h2 id={titleId} className="text-lg font-bold tracking-tight text-ink">
                {title}
              </h2>
              {description && (
                <div id={descId} className="mt-1 text-[14.5px] text-ink-2">
                  {description}
                </div>
              )}
            </div>
            <IconButton label="Close" size="sm" onClick={onClose} className="-mr-2 -mt-1">
              <X className="size-5" />
            </IconButton>
          </div>
          <div className="px-5 pb-5 overflow-y-auto overscroll-contain">{children}</div>
          {footer && <div className="px-5 py-4 border-t border-line flex gap-2 justify-end pb-[calc(1rem+var(--safe-bottom))] sm:pb-4">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}
