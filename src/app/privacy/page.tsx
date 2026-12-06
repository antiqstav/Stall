import { NeedCountToggle } from "@/features/map/NeedCountToggle";
import { DocPage } from "@/features/shell/DocPage";

export const metadata = { title: "Privacy" };

export default function Page() {
  return (
    <DocPage title="Privacy" updated="December 2026">
      <p>This page describes what this Stall installation actually does. It is a plain-language summary, not a certified legal compliance statement.</p>
      <h2>Browsing</h2>
      <ul>
        <li>You can search, browse and view bathroom details, including community codes, without an account.</li>
        <li>We don&apos;t use advertising trackers or third-party analytics.</li>
      </ul>
      <h2>Your location</h2>
      <ul>
        <li>Stall asks for your location only when you tap “Use my location”, and uses it once in your browser to center the map and sort by distance.</li>
        <li>Your precise location is not sent to Stall&apos;s server or stored. The server receives only the map area you are viewing to find bathrooms in it, and doesn&apos;t log it. The one exception is the anonymous count described under <a href="#need-zones">Need zones</a>.</li>
        <li>When you add a bathroom using your location, that point is saved as the bathroom&apos;s location — not as a history of where you were.</li>
        <li>To open the map near you without asking, Stall uses the rough area (about city level) that our hosting provider estimates from your IP address. It only sets where the map starts and is not stored or logged.</li>
        <li>Stall never asks for background location.</li>
      </ul>
      <h2 id="need-zones">Need zones</h2>
      <ul>
        <li>To show where people look for bathrooms and few are listed, Stall counts views of the map. When the map stays still at street level for a few seconds, your browser sends the center of the view.</li>
        <li>The server turns that point into a square a few blocks across and adds 1 to that square&apos;s count for the day and the hour. The point itself, your IP address and your account are not stored.</li>
        <li>To count each person once per square per day, the server keeps a scrambled code made from your IP address, browser name, the square and a random value that is deleted at the end of each day (UTC). After that, nobody can link the code back to you, and the codes are deleted too.</li>
        <li>Squares are shown only when at least 10 different people looked in 28 days, and only as a level (some, high, very high), never as a number. Daily counts are deleted after 29 days, hourly ones after 8 days.</li>
        <li>Your browser sends at most one count per square per day. Nothing is sent if your browser sends Global Privacy Control or Do Not Track, or if you turn it off here:</li>
      </ul>
      <NeedCountToggle />
      <h2>Map and search providers</h2>
      <ul>
        <li>Map tiles load from OpenStreetMap&apos;s tile servers (or the provider configured by the operator). Like any web map, the tile server sees which map area your browser requests.</li>
        <li>Address search is forwarded by Stall&apos;s server to OpenStreetMap Nominatim with your search text and the visible map area. Your IP address and location are not forwarded.</li>
      </ul>
      <h2>Accounts</h2>
      <ul>
        <li>An account needs an email, a password and a display name. Your email is private and never shown to other people.</li>
        <li>Sign-in is provided by Supabase Auth. Stall never sees your password; Supabase stores it as a salted hash. Sessions use secure, HTTP-only cookies.</li>
        <li>We email you only to verify your address and, if you ask, to reset your password. Verifying is optional; it adds a checkmark next to your name. Others see the checkmark, never your email.</li>
        <li>Your display name appears on reviews and listings you added. Your full contribution history is visible only to you.</li>
        <li>Live-status check-ins (“Was it usable?”) are stored with your account so each person counts once, shown to others only as a count, and deleted after 24 hours.</li>
        <li>When a check-in is deleted, only its hour of the week (in the place&apos;s local time) and its answer, such as “working, short line”, are added to that bathroom&apos;s running totals, which show the usual line at each hour. The totals have no account, name or date, and an hour shows nothing until several people have reported it.</li>
      </ul>
      <h2 id="deletion">Deleting your account</h2>
      <p>Deleting your account (from your profile) happens immediately, in one step:</p>
      <ul>
        <li>Removed: your sign-in (email and password, deleted from Supabase Auth), display name, sessions, saved bathrooms, live-status check-ins, and all of your reviews (averages update right away).</li>
        <li>Kept, attributed to “Former contributor”: bathrooms you added, codes you shared, code confirmations, feature reports and edit history — these are community facts that keep the map useful.</li>
        <li>Reports you filed stay in the moderation queue without your name.</li>
      </ul>
      <h2>Logs</h2>
      <p>Server logs record events and errors without access codes, emails, passwords, session tokens or coordinates.</p>
      <h2>Demo mode</h2>
      <p>In demo mode, all listings are sample data, demo sign-in uses shared accounts, and anyone can reset the data. Don&apos;t enter real personal information in a demo.</p>
    </DocPage>
  );
}
