import { cx } from "./cx";

export function Avatar({ name, hue, size = 32, className }: { name: string; hue: number; size?: number; className?: string }) {
  const initials = name
    .split(/\s+/)
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <span
      aria-hidden
      className={cx("inline-grid place-items-center rounded-full font-bold shrink-0", className)}
      style={{ width: size, height: size, fontSize: size * 0.38, background: `hsl(${hue} 45% 88%)`, color: `hsl(${hue} 55% 24%)` }}
    >
      {initials || "?"}
    </span>
  );
}
