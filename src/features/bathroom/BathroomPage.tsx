"use client";
import { AppHeader } from "../shell/AppHeader";
import { BathroomDetailView } from "./BathroomDetailView";

export function BathroomPage({ bathroomRef }: { bathroomRef: string }) {
  return (
    <>
      <AppHeader />
      <main id="main" className="flex-1 w-full max-w-[720px] mx-auto px-4 py-5 pb-[calc(2rem+var(--safe-bottom))]">
        <BathroomDetailView bathroomRef={bathroomRef} variant="page" />
      </main>
    </>
  );
}
