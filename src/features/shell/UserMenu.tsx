"use client";
import Link from "next/link";
import { EMAIL_VERIFICATION } from "@/lib/supabaseBrowser";
import { VerifiedMark } from "@/ui/VerifiedMark";
import { useEffect, useRef, useState } from "react";
import { Bookmark, LogOut, Shield, User } from "lucide-react";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { useAuth } from "../auth/AuthProvider";

export function UserMenu() {
  const { user, loading, requireUser, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        (ref.current?.querySelector("button") as HTMLButtonElement | null)?.focus();
      }
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (loading) return <span className="size-10 rounded-full skeleton" aria-hidden />;
  if (!user)
    return (
      <Button variant="secondary" size="sm" onClick={() => requireUser()}>
        Sign in
      </Button>
    );

  const item = "flex items-center gap-2.5 w-full px-3 py-2.5 rounded-md text-[15px] text-ink hover:bg-surface-2 text-left";
  return (
    <div className="relative" ref={ref}>
      <button
        className="rounded-full p-0.5 hover:ring-2 hover:ring-line-strong"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${user.displayName}`}
        onClick={() => setOpen((o) => !o)}
      >
        <Avatar name={user.displayName} hue={user.avatarHue} size={38} />
      </button>
      {open && (
        <div role="menu" className="fade-in absolute right-0 mt-2 w-60 rounded-[var(--radius-lg)] bg-surface shadow-lg border border-line p-1.5 z-[1000]">
          <div className="px-3 py-2 border-b border-line mb-1">
            <p className="font-semibold text-ink flex items-center gap-1 min-w-0">
              <span className="truncate">{user.displayName}</span>
              {user.emailVerified && <VerifiedMark />}
            </p>
            {EMAIL_VERIFICATION && !user.isDemo && !user.emailVerified && (
              <Link href="/profile#verify" className="text-xs text-ink-3 underline underline-offset-2" onClick={() => setOpen(false)}>
                Verify your email
              </Link>
            )}
            {user.isDemo && <p className="text-xs text-info font-semibold">Demo account</p>}
          </div>
          <Link role="menuitem" href="/profile" className={item} onClick={() => setOpen(false)}>
            <User className="size-4 text-ink-3" aria-hidden /> Profile & contributions
          </Link>
          <Link role="menuitem" href="/profile#saved" className={item} onClick={() => setOpen(false)}>
            <Bookmark className="size-4 text-ink-3" aria-hidden /> Saved bathrooms
          </Link>
          {user.role === "moderator" && (
            <Link role="menuitem" href="/moderation" className={item} onClick={() => setOpen(false)}>
              <Shield className="size-4 text-ink-3" aria-hidden /> Moderation
            </Link>
          )}
          <button
            role="menuitem"
            className={item}
            onClick={async () => {
              setOpen(false);
              await signOut();
            }}
          >
            <LogOut className="size-4 text-ink-3" aria-hidden /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}
