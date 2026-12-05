import { AppHeader } from "./AppHeader";

export function DocPage({ title, updated, children }: { title: string; updated?: string; children: React.ReactNode }) {
  return (
    <>
      <AppHeader />
      <main id="main" className="flex-1 w-full max-w-[680px] mx-auto px-4 py-8 pb-16">
        <h1 className="text-[30px] font-extrabold tracking-tight">{title}</h1>
        {updated && <p className="text-[13px] text-ink-3 mt-1">Last updated {updated}</p>}
        <div className="mt-6 space-y-4 text-[15.5px] leading-relaxed text-ink [&_h2]:text-[19px] [&_h2]:font-bold [&_h2]:mt-8 [&_h2]:scroll-mt-20 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1.5 [&_a]:text-accent [&_a]:underline [&_a]:underline-offset-2">
          {children}
        </div>
      </main>
    </>
  );
}
