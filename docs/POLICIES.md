# Stall trust, permission and moderation policies

This document describes what the code actually enforces. Numeric defaults are
configurable through environment variables (shown in brackets; see
`.env.example`). The code of record is `src/domain/codePolicy.ts`,
`src/domain/policy.ts` and `src/server/repos/*`.

## Who can do what

All checks run on the server. The UI hides controls it knows will be refused,
but hiding is never the enforcement.

| Action | Anonymous | Signed-in member | Moderator |
|---|---|---|---|
| Browse map, list, detail pages, reviews; see visible codes | ✓ | ✓ | ✓ |
| Add a bathroom | – | ✓ | ✓ |
| Edit hours, access, amenities, notes | – | ✓ applied immediately | ✓ |
| Edit name, category, address or map point | – | ✓ goes to moderator review | ✓ (via queue) |
| Submit or replace a code; say "worked / didn't work" | – | ✓ | ✓ |
| Write, edit, delete **own** review | – | ✓ | ✓ |
| Save bathrooms; see own contributions | – | ✓ (private to the user) | ✓ |
| Report a listing, code or review | – | ✓ | ✓ |
| Moderation queue, status changes, withdraw/restore codes, hide/restore reviews, apply/reject edits, merge duplicates | – | – | ✓ |

Every mutating request must be same-origin (Origin or Sec-Fetch-Site check) and is rate
limited per user or per client: sign-in/sign-up 10 per 10 min, search 60/min,
new bathrooms 20/h, edits 40/h, code submissions 30/h, verifications 60/h,
reviews 30/h, reports 30/h. Limits are in memory and reset when the server
restarts.

Moderators are created only from the command line
(`node scripts/set-role.mjs <email> moderator`). In demo mode a shared,
clearly-labelled demo moderator exists for evaluation.

## Access codes

Codes are free text up to 32 characters, stored exactly as typed (leading
zeros, `#`, `*`, letters, spaces). Control characters are stripped and
surrounding whitespace trimmed. Before submitting, the person must confirm the
code is one the venue gives to customers or posts publicly — not a staff,
private-residence or otherwise restricted code.

### Lifecycle

| Status | Shown? | Meaning |
|---|---|---|
| reported | yes | Submitted; nobody else has confirmed it yet. |
| confirmed | yes | Someone other than the submitter said it worked. |
| stale | yes, with a warning | Nobody has said it worked for **30 days** [`CODE_STALE_DAYS`]. |
| disputed | **no** | **2** different people [`CODE_DISPUTE_THRESHOLD`] said it failed since it last worked. |
| under review | **no** | Hidden immediately after a "restricted code" or "personal information" report, until a moderator acts. |
| superseded | no (kept for audit) | Replaced by a newer submission. |
| withdrawn | no (kept for audit) | Removed by a moderator. |

Rules:

- **One person, one voice per code version.** Only each person's latest verdict counts. The submitter's own "worked" is never counted as a confirmation.
- **Idempotent verification.** Repeating the same verdict within **60 minutes** [`VERIFY_COOLDOWN_MINUTES`] is recorded as "unchanged". Changing your verdict is always allowed.
- **Verifications attach to the version the person saw.** If someone replaced the code while you were looking, your verdict counts for the old code and the UI tells you the code changed.
- **Replacing a code** creates a new version and supersedes the old one. Submitting the code that is already current counts as a "worked" verification instead of creating a duplicate.
- **Recently confirmed** (the filter and badge) means someone said it worked in the last **7 days** [`CODE_RECENT_DAYS`].
- Codes **never** appear in page titles, link previews, server logs, analytics or the moderation audit log. They are fetched only by the detail API with `Cache-Control: no-store`.
- Stall does not invent codes. Sample codes exist only on fictional demo venues.

## Listings

- **Duplicate detection:** before creating, the server looks for listings within **80 m** [`DUPLICATE_RADIUS_M`] with a similar normalized name. The person sees the candidates and may still continue ("Mine is a different bathroom" — e.g. a different floor).
- **Idempotent create:** each add attempt carries a client request id; resubmitting (double tap, retry after a network error) returns the original listing.
- **Freshness:** a listing whose details nobody has updated or confirmed in **180 days** [`LISTING_STALE_DAYS`] is labelled as possibly out of date.
- **Unknown is a value.** Amenities and hours are Yes / No / Unknown; Stall never shows a guess as a fact.
- **Merge:** a moderator merges a duplicate into the surviving listing. Reviews move unless the reviewer already reviewed the target (the target's review wins); amenity observations and saves move; the old URL shows a "merged into" notice and links forward.
- **Statuses:** active, temporarily unavailable, permanently closed, removed, merged. Only a moderator changes status; members report it.

## Reviews and ratings

- One review per person per bathroom; writing again replaces it. Rating is 1–5 stars; text up to 600 characters; the visit date can't be in the future.
- Cleanliness is an optional 0–10 slider (0 = filthy, 10 = spotless). Older 1–5 values were migrated as 1→0, 2→3, 3→5, 4→8, 5→10.
- **Closest & cleanest** (the default sort) scores each place as *cleanliness estimate − distance ÷ 150 m*: one point cleaner is worth about 150 m (~2 minutes) of extra walking. The cleanliness estimate is the average pulled toward 5.5/10 with the weight of 2 reviews, so unrated places count as average and one glowing review can't jump the queue. Distance is measured from your location if you shared it, otherwise from the place you searched, otherwise from the map center.
- Averages and counts are computed from current, visible reviews only. "Best rated" sorting uses a Bayesian average (prior 3.5, weight 3), so a single 5★ doesn't outrank many 4.6★ reviews. Small samples are labelled.
- A review is hidden automatically when **3** different people report it [`REVIEW_REPORT_HIDE_THRESHOLD`], or immediately for a personal-information report. A moderator restores or removes it; editing a hidden review does not unhide it.

## Reports and moderation

- Report reasons — listing: temporarily closed, permanently closed, wrong location, duplicate, not a bathroom, other. Review: harassment, personal information, spam, off-topic, misleading, other. Code: restricted code, personal information, other.
- One open report per person per target; repeats are acknowledged without counting twice.
- Every moderator action records who, what, when and a required reason in the audit log. Audit entries never contain code values.
- Dismissing a report restores content that was hidden only because of reports, if no other open report remains.

## Accounts and privacy

- Sign-in is handled by **Supabase Auth**: Stall never sees or stores passwords. People can use Stall immediately after signing up. Opening any link we email (the verify link, a password reset, an email change) proves they own the address and earns a **verified checkmark** shown next to their name on their profile, reviews and listings. The checkmark is a trust signal only; it unlocks nothing, and a changed email loses it until the new address is verified. Accounts created while confirmation was mandatory count as verified. Password reset links are single-use and expire after an hour; the reset form gives the same answer whether or not an account exists. Set the minimum password length to 10 in the Supabase dashboard.
- Stall's own tables are not reachable with the public Supabase key (row-level security on, no grants); only the server, through its database connection, reads them.
- **Your location never leaves your browser.** The server sees only the map area you are looking at. To open the map near the visitor, the page uses the rough area (about city level, rounded to ~1 km) that the host estimates from the IP address (on Vercel, the `x-vercel-ip-latitude`/`-longitude` headers). It only sets where the map starts and is never stored or logged.
- **Account deletion** is immediate: the Supabase sign-in (email + password) is deleted first, then display name, sessions, saved bathrooms and reviews are deleted. Bathrooms, codes, edits and verifications you contributed stay (they are shared community data) and are attributed to "Former contributor". Demo accounts can't be deleted.
- Demo mode keeps one-tap shared demo accounts with server-side sessions [`SESSION_DAYS`]; these are labelled not secure.
