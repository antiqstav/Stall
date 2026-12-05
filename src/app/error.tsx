"use client";
import Link from "next/link";
import { Button } from "@/ui/Button";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main id="main" className="flex-1 grid place-items-center p-8 text-center">
      <div>
        <h1 className="text-2xl font-extrabold">Something went wrong</h1>
        <p className="mt-2 text-ink-2">This part of Stall hit an error. Any draft you were writing is saved on this device.</p>
        <div className="mt-4 flex gap-2 justify-center">
          <Button onClick={reset}>Try again</Button>
          <Link href="/" className="inline-flex items-center h-11 px-4 font-semibold text-accent">Back to the map</Link>
        </div>
      </div>
    </main>
  );
}
