import { DocPage } from "@/features/shell/DocPage";
import { LinkButton } from "@/ui/Button";

export const metadata = { title: "About" };

export default function Page() {
  return (
    <DocPage title="A better bathroom break">
      <p className="text-[18px] text-ink-2">Find a bathroom. Leave a little knowledge.</p>
      <p>
        Stall is a community map of bathrooms. Everyone who finds one can make it easier for the next person: add the place, share the door code if there is one, and rate the visit. Others
        confirm or correct it, so the more people use Stall, the fresher it gets.
      </p>
      <h2>How to read a listing</h2>
      <ul>
        <li><strong>Distance</strong> is straight-line, from you or from the place you searched — not walking time.</li>
        <li><strong>Open now</strong> is shown only when hours are known, using the venue&apos;s local time. Holiday hours may differ.</li>
        <li><strong>Codes</strong> show when they were last confirmed. Codes nobody has confirmed in 30 days are marked “may be outdated”, and codes several people say failed are hidden.</li>
        <li><strong>Ratings</strong> are from people describing their own visit. Visits are not location-verified.</li>
        <li><strong>Unknown</strong> means nobody has reported it — not “no”.</li>
      </ul>
      <div className="flex gap-2 pt-4">
        <LinkButton href="/">Find a bathroom</LinkButton>
        <LinkButton href="/add" variant="secondary">Add a bathroom</LinkButton>
      </div>
    </DocPage>
  );
}
