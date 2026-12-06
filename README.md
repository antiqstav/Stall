# Stall

A mobile-first, community-maintained bathroom finder. People find a nearby
bathroom on a map or list, see whether it is open, accessible and free, and
read the door or keypad **access code** other visitors reported — with an
honest signal of how recently that code worked.

- **Find:** map + list, place search, filters (open now, public access, no purchase needed, no code, recently confirmed code, minimum rating, amenities such as accessible, gender-neutral, baby changing), freshness labels.
- **Detail pages:** linkable at `/b/<id>-<name>`, with hours in the venue's own timezone, amenities (Yes / No / Unknown), directions links, share, save, reviews.
- **Access codes:** stored as text (leading zeros, `#`, `*`, letters kept), lifecycle reported → confirmed → stale / disputed, idempotent "worked / didn't work", full version history for audit. See [docs/POLICIES.md](docs/POLICIES.md).
- **Add a bathroom:** a ~1 minute, 4-step flow; the draft survives reloads and sign-in, duplicates nearby are flagged, and submit is idempotent.
- **Live status:** "Was it usable?" check-ins (working, out of order, cleaning, closed early, couldn't get in, plus line length) give a minute-by-minute status that expires on its own; out-of-service places get a warning, a red pin and a lower rank. Asked again when you return from Directions. See [docs/POLICIES.md](docs/POLICIES.md#live-status).
- **Indoor directions:** floor, wing or area, best entrance and up to 8 ordered steps for each bathroom; cards show "Level 2 · East wing", and each venue has a page (`/v/<id>`) listing its bathrooms by floor. Anyone can fix directions; edits apply right away and are logged like other edits.
- **Usual lines:** once a bathroom has enough line reports, its page shows the usual line by hour for weekdays and weekends ("Usually a long line around 12–2 pm on weekdays"), and Live status says what to expect at this hour when nobody has checked in. Built from day-old check-ins kept only as anonymous hour-of-the-week totals. See [docs/POLICIES.md](docs/POLICIES.md#usual-lines).
- **Need zones:** a map layer shading the squares where many people look for a bathroom and few are listed, with a dashed outline where it's busier than usual right now; tap one to add a bathroom there. Built from anonymous, once-a-day "looked here" counts per square, with no coordinates, IPs or accounts stored; served as CDN-cached tiles. See [docs/NEED_ZONES.md](docs/NEED_ZONES.md).
- **Reviews:** one per person per bathroom (editing replaces it), with stars plus an optional 0–10 cleanliness slider; aggregates computed from live rows.
- **Ranking:** "Closest & cleanest" (default) blends distance and cleanliness; also "Nearest" and Bayesian "Top rated". See [docs/POLICIES.md](docs/POLICIES.md).
- **Accounts:** Supabase Auth. People can use Stall right after signing up; confirming their email adds a public **verified checkmark** on their name. Password reset and change password included.
- **Profile:** saved bathrooms, your contributions, display name, account deletion.
- **Moderation:** report queue, pending edit review, status changes, code withdrawal, duplicate merge, audit log (which never contains code values).
- **Policy pages:** `/privacy`, `/guidelines`, `/about`.

## Modes

| | `STALL_MODE=demo` (default) | `STALL_MODE=connected` |
|---|---|---|
| Data | Fictional sample venues in downtown Portland, every one badged **Sample** | Empty database; real contributions only |
| Database | Embedded Postgres (PGlite) in `data/pglite-demo`, created and seeded automatically | Supabase Postgres (`DATABASE_URL`) |
| Sign-in | One-tap **demo member** / **demo moderator** (labelled not secure) | Supabase Auth: email + password, optional email verification (checkmark), password reset; demo sign-in returns 403 |
| Controls | "Demo mode" banner with **Reset demo** | None |

Sample data is invented. No codes or reviews are attributed to real businesses.

## Requirements

- **Node.js 22 or newer** (developed on Node 24) and npm.
- For connected mode: a [Supabase](https://supabase.com) project (the free tier is fine).

## Run it

```powershell
npm install
```

```powershell
npm run dev
```

Open http://localhost:3000. Demo mode is the default; no configuration needed.

To configure, copy `.env.example` to `.env.local` and edit. All values are optional and documented in that file.

### Connected mode (Supabase)

1. Create a Supabase project. In `.env.local` fill in `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` and `DATABASE_URL` (the **Transaction pooler** string from the dashboard's **Connect** button, port 6543, with your database password). `.env.example` says where each one lives. Never commit `.env.local`.
2. Set `STALL_MODE=connected`.
3. In the Supabase dashboard, **Authentication → URL Configuration**: set **Site URL** to `http://localhost:3000` (your real domain later) and add `http://localhost:3000/auth/callback` to **Redirect URLs**.
4. **Authentication → Sign In / Providers → Email**: turn **Confirm email** **off** (Stall lets people in right away and sends its own verify link; opening it adds the checkmark) and set the minimum password length to 10. People sign up and start right away; no email is needed.
   Verification emails (which earn the checkmark) are off until you set `NEXT_PUBLIC_EMAIL_VERIFICATION=on`. Turn that on only after setting up custom SMTP under **Authentication → Emails → SMTP Settings**: Supabase's built-in sender only emails your own team. Password-reset emails have the same limit.
5. **Authentication → Emails → Templates**: for **Confirm signup**, **Magic Link**, **Reset Password** and **Change Email Address**, paste the matching file from [`supabase/templates`](supabase/templates) into the body and use the subject written at the top of that file. These links carry a one-time token hash, so they work on any device (open the email on your phone, finish on your laptop). Supabase's default links only work in the browser that asked for them. The links point at your **Site URL**, so while that is `http://localhost:3000` a phone can't open them; test with a second browser on this computer until the app is deployed.
6. Start the app. Stall creates its tables on first start (migrations in `src/server/migrations`) and locks them so the public key can't read them.

```powershell
npm run dev
```

7. Create an account in the app (optionally verify it from the email), then make yourself a moderator:

```powershell
node --env-file=.env.local scripts/set-role.mjs you@example.org moderator
```

Supabase's built-in email sender is rate-limited to a handful of messages per hour and is meant for testing. Add custom SMTP (**Authentication → Emails → SMTP**) before real users sign up.

### Useful scripts

| Command | What it does |
|---|---|
| `npm run dev:demo` | Runs the app in demo mode (sample data, demo sign-in, local database) even when `.env.local` points at Supabase. Use it to try changes without touching real data. |
| `npm test` | Vitest: domain rules + API route tests against a fresh in-memory Postgres (PGlite). Supabase Auth itself is not exercised; tests use local sessions. |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run check` | typecheck + lint + tests + production build |
| `npm run demo:reset-db` | Deletes the **demo** PGlite folder (refuses any folder whose name lacks "demo"); it is re-seeded on next start. Never touches Supabase. In the app, "Reset demo" does the same live. |

## Architecture

- **Next.js 16 App Router** (React 19, TypeScript, Tailwind v4, Manrope). Brand: evergreen + cream tokens in `src/app/globals.css`; the lowercase logotype is hand-drawn SVG in `src/ui/Logo.tsx`. Pages are client-rendered shells over a JSON API in `src/app/api`; detail pages render server-side metadata (never including codes).
- **Postgres** through one small async layer (`src/server/db.ts`): Supabase via `postgres` (transaction pooler) in connected mode, embedded PGlite for demo and tests. CHECK constraints and unique indexes hold the invariants (one review per user per bathroom, one current code per bathroom, one verification per user per code version, one open report per reporter per target, idempotent create keyed on a client request id). Writes are serialized with a transaction-scoped advisory lock. Row-level security is on for every table with no policies, so the public Supabase key cannot reach Stall's data.
- **Auth:** Supabase Auth (`@supabase/ssr`) with cookie sessions verified on the server (`getClaims`), an email-link callback at `/auth/callback` (only same-site redirects), and a `users` profile row keyed by the Supabase user id. Same-origin check on every mutating request; per-route rate limits stored in Postgres.
- **Permissions are enforced on the server** in route handlers and repositories (`src/server/repos`); the UI only mirrors them.
- **Domain logic** (code lifecycle, opening hours, ranking, validation) is pure TypeScript in `src/domain`, shared by client and server and unit-tested.
- **Maps:** Leaflet + OpenStreetMap tiles, clustered with supercluster. **Place search:** OpenStreetMap Nominatim, proxied by the server (throttled to 1 req/s, cached), so the browser never calls it directly.
- **Location privacy:** the user's position stays in the browser. The server receives only the visible map area; distance is computed client-side. The map opens at the host's IP-based rough area (Vercel headers) when available, otherwise at `NEXT_PUBLIC_DEFAULT_CENTER`.

## Deploying

### Firebase App Hosting

Configured in [`apphosting.yaml`](apphosting.yaml). It scales to zero, so an idle site costs nothing, and it caps at 2 instances.

1. In the [Firebase console](https://console.firebase.google.com), create a project and upgrade it to the **Blaze** (pay-as-you-go) plan. In Google Cloud Billing, set a budget alert (for example $5).
2. Go to **Build → App Hosting → Get started** and fill in the wizard:
   - **Region:** `us-east4`, the region nearest a `ca-central-1` Supabase project.
   - **Repository:** connect GitHub and pick this repo.
   - **Root directory:** `/`.
   - **Live branch:** `main`, with automatic rollouts on.
   - **Runtime:** Node.js 22 or later.

   The first rollout fails until step 3 is done, which is expected.
3. Create the four secrets from a terminal in this folder. Each command prompts for its value, and the value goes straight to Google Secret Manager. Grant the backend access when asked.
   ```
   npx firebase-tools login
   npx firebase-tools apphosting:secrets:set stall-database-url
   npx firebase-tools apphosting:secrets:set stall-supabase-secret-key
   npx firebase-tools apphosting:secrets:set stall-supabase-url
   npx firebase-tools apphosting:secrets:set stall-supabase-publishable-key
   ```
   The values are the same as `DATABASE_URL`, `SUPABASE_SECRET_KEY`, `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in `.env.local`.
4. In App Hosting, start a new rollout. Copy the site address it shows (`https://<backend>--<project>.us-east4.hosted.app`).
5. In App Hosting **Settings → Environment**, add `APP_URL` set to that address, then roll out again.
6. In Supabase **Authentication → URL Configuration**:
   - Set **Site URL** to the site address.
   - Add `<site address>/auth/callback` to **Redirect URLs**.
   - Keep the `localhost` entry for local development.

### Before real traffic

- **Hosting:** data lives in Supabase, so the app is stateless and runs on Firebase, Vercel or any Node host. Set the same env values there, and add the production `/auth/callback` URL to Supabase's Redirect URLs.
- **Rate limits** are stored in Postgres and shared across instances. The client key comes from `X-Forwarded-For`; run behind a proxy that overwrites that header, or limits can be evaded.
- **Email:** configure custom SMTP in Supabase before launch (see above).
- **Third-party services:** the public OSM tile server and public Nominatim have strict usage policies (light use, identifying User-Agent). For real traffic set `GEOCODER_CONTACT` and switch `NEXT_PUBLIC_MAP_TILE_URL` / `NOMINATIM_URL` to a paid or self-hosted provider.
- Set `APP_URL` if the app sits behind a proxy that changes the Host header, so the same-origin check passes.
- Serve over HTTPS (session cookies are `Secure` in production builds).

## Known limitations

- The Supabase sign-up, verify-email and reset flows are not covered by automated tests (they need a live project); test them by hand after connecting.
- No OAuth / social sign-in.
- No photo uploads.
- Moderation is a single queue; there is no appeals flow, notifications or moderator-to-user messaging.
- Listing search is a simple substring match on name, label and address (top 6), not ranked full-text search; it does not scale past a modest database.
- Offline: the app reports network failures honestly but does not cache listings for offline use.
- Browser QA was done in a Chromium-based pane at desktop and 375 px mobile widths; Safari and Firefox were not tested, nor were real screen readers.

## Project layout

```
src/app            routes (pages + /api handlers)
src/domain         pure rules: codes, hours, ranking, validation, types
src/server         db (Postgres/PGlite), auth (Supabase), config, rate limits, geocoder, seed, repos/
src/features       UI by feature: discovery, bathroom, contribute, auth, profile, moderation, map, shell
src/ui             design-system primitives
tests              Vitest suites
docs/POLICIES.md   trust, permission and moderation rules
scripts            set-role.mjs, reset-demo-db.mjs
```
