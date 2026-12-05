"use client";
import Link from "next/link";
import { Plus } from "lucide-react";
import { LinkButton } from "@/ui/Button";
import { Wordmark } from "@/ui/Logo";
import { UserMenu } from "./UserMenu";

/** Header for content pages (detail, add, profile, docs). Discovery has its own compact bar. */
export function AppHeader({ showAdd = true }: { showAdd?: boolean }) {
  return (
    <header className="sticky top-0 z-[900] bg-bg/92 backdrop-blur border-b border-line">
      <div className="max-w-[1100px] mx-auto flex items-center gap-3 px-4 h-15 min-h-[60px]">
        <Link href="/" className="rounded-md" aria-label="Stall home — find a bathroom">
          <Wordmark />
        </Link>
        <nav className="ml-auto flex items-center gap-2" aria-label="Main">
          <Link href="/" className="hidden sm:inline-flex h-10 items-center px-3 rounded-md text-[15px] font-semibold text-ink-2 hover:bg-surface-2">
            Find
          </Link>
          {showAdd && (
            <LinkButton href="/add" size="sm" icon={<Plus className="size-4" aria-hidden />}>
              <span>
                Add<span className="hidden sm:inline"> a bathroom</span>
              </span>
            </LinkButton>
          )}
          <UserMenu />
        </nav>
      </div>
    </header>
  );
}
