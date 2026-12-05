import { DocPage } from "@/features/shell/DocPage";

export const metadata = { title: "Community guidelines" };

export default function Page() {
  return (
    <DocPage title="Community guidelines" updated="December 2026">
      <p>Stall works because people share what they find. Keep it accurate, kind and safe for the next person.</p>
      <h2>Listings</h2>
      <ul>
        <li>Add bathrooms people can actually use, and describe the rules honestly (public, customers only, ask staff, paid).</li>
        <li>If you aren&apos;t sure about something, choose “Not sure”. Unknown is more useful than a guess.</li>
        <li>Different floors or entrances can be separate bathrooms. Give each a clear label.</li>
      </ul>
      <h2>Access codes</h2>
      <ul>
        <li>Only share codes for bathrooms people are permitted to use under the venue&apos;s conditions. A code doesn&apos;t override “customers only”.</li>
        <li>Never share residential entry codes, employee-only or staff-area codes, alarm codes, or codes to any restricted area.</li>
        <li>Report a code that shouldn&apos;t be public — it&apos;s hidden right away while a moderator checks.</li>
        <li>If a code didn&apos;t work, say so. If you know the new one, share it.</li>
      </ul>
      <h2>Reviews</h2>
      <ul>
        <li>Write about the bathroom: cleanliness, supplies, accessibility, how easy it was to find.</li>
        <li>No harassment, hate, spam or advertising.</li>
        <li>Don&apos;t include personal information about anyone — staff names, descriptions of people, phone numbers.</li>
        <li>Never photograph or describe identifiable people in a bathroom.</li>
      </ul>
      <h2>Accessibility information</h2>
      <p>Report specific things you saw — step-free entry, grab bars, an accessible stall. Community reports aren&apos;t professional accessibility certification, and Stall never claims they are.</p>
      <h2>How moderation works</h2>
      <ul>
        <li>One ordinary report doesn&apos;t remove anything; a moderator reviews it.</li>
        <li>Reports of sensitive codes or personal information hide that item immediately until reviewed.</li>
        <li>A review reported by several different people is hidden until a moderator decides.</li>
        <li>Name and address changes are checked by a moderator before they go live.</li>
        <li>Every moderator action is logged.</li>
      </ul>
    </DocPage>
  );
}
