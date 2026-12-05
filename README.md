# Stall

A mobile-first, community-maintained bathroom finder. People find a nearby
bathroom on a map or list, see whether it is open, accessible and free, and
read the door or keypad **access code** other visitors reported — with an
honest signal of how recently that code worked.

- **Find:** map + list, place search, filters (open now, public access, no purchase needed, no code, recently confirmed code, minimum rating, amenities such as accessible, gender-neutral, baby changing), freshness labels.
- **Detail pages:** linkable at `/b/<id>-<name>`, with hours in the venue's own timezone, amenities (Yes / No / Unknown), directions links, share, save, reviews.
- **Access codes:** stored as text (leading zeros, `#`, `*`, letters kept), lifecycle reported → confirmed → stale / disputed, idempotent "worked / didn't work", full version history for audit. See [docs/POLICIES.md](docs/POLICIES.md).
- **Add a bathroom:** a ~1 minute, 4-step flow; the draft survives reloads and sign-in, duplicates nearby are flagged, and submit is idempotent.
- **Reviews:** one per person per bathroom (editing replaces it), with stars plus an optional 0–10 cleanliness slider; aggregates computed from live rows.
- **Ranking:** "Closest & cleanest" (default) blends distance and cleanliness; also "Nearest" and Bayesian "Top rated". See [docs/POLICIES.md](docs/POLICIES.md).
- **Profile:** saved bathrooms, your contributions, display name, account deletion.
- **Moderation:** report queue, pending edit review, status changes, code withdrawal, duplicate merge, audit log (which never contains code values).
- **Policy pages:** `/privacy`, `/guidelines`, `/about`.

## Modes

| | `STALL_MODE=demo` (default) | `STALL_MODE=connected` |
|---|---|---|
| Data | Fictional sample venues in downtown Portland, every one badged **Sample** | Empty database; real contributions only |
| Database | `data/stall-demo.sqlite` (created and seeded automatically) | `data/stall.sqlite` |
| Sign-in | One-tap **demo member** / **demo moderator** (labelled not secure), plus normal email accounts | Email + password accounts only; demo sign-in returns 403 |
| Controls | "Demo mode" banner with **Reset demo** | None |

Sample data is invented. No codes or reviews are attributed to real businesses.

## Requirements

- **Node.js 22.13 or newer** (uses the built-in `node:sqlite`; developed on Node 24). Node prints an "experimental SQLite" warning on some versions — expected.
- npm.

## Run it

```powershell
npm install
```

```powershell
npm run dev
```

Open http://localhost:3000. Demo mode is the default; no configuration needed.

To configure, copy `.env.example` to `.env.local` and edit. All values are optional and documented in that file.

### Connected mode

```powershell
Copy-Item .env.example .env.local
```

Set `STALL_MODE=connected` in `.env.local`, then build and start:

```powershell
npm run build
```

```powershell
npm start
```

Create an account in the app, then make it a moderator (run on the machine holding the database):

```powershell
node scripts/set-role.mjs you@example.org moderator
```

Pass a database path as a third argument if you set `DATABASE_PATH`.

### Useful scripts

| Command | What it does |
|---|---|
| `npm test` | Vitest: domain rules + API route tests against a fresh in-memory database |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run check` | typecheck + lint + tests + production build |
| `npm run demo:reset-db` | Deletes the **demo** database file (refuses any file whose name lacks "demo"); it is re-seeded on next start. In the app, "Reset demo" does the same live. |

## Architecture

- **Next.js 16 App Router** (React 19, TypeScript, Tailwind v4, Manrope). Brand: evergreen + cream tokens in `src/app/globals.css`; the lowercase logotype is hand-drawn SVG in `src/ui/Logo.tsx`. Pages are client-rendered shells over a JSON API in `src/app/api`; detail pages render server-side metadata (never including codes).
- **SQLite** via `node:sqlite`: WAL mode, foreign keys, CHECK constraints, unique indexes for the invariants (one review per user per bathroom, one current code per bathroom, one verification per user per code version, one open report per reporter per target, idempotent create keyed on a client request id). Migrations in `src/server/migrations`.
- **Auth:** scrypt password hashes, random session tokens stored only as SHA-256 hashes, `HttpOnly; SameSite=Lax` cookies (`Secure` in production), same-origin check on every mutating request, per-route rate limits.
- **Permissions are enforced on the server** in route handlers and repositories (`src/server/repos`); the UI only mirrors them.
- **Domain logic** (code lifecycle, opening hours, ranking, validation) is pure TypeScript in `src/domain`, shared by client and server and unit-tested.
- **Maps:** Leaflet + OpenStreetMap tiles, clustered with supercluster. **Place search:** OpenStreetMap Nominatim, proxied by the server (throttled to 1 req/s, cached), so the browser never calls it directly.
- **Location privacy:** the user's position stays in the browser. The server receives only the visible map area; distance is computed client-side.

## Deploying

Not deployed. Before you deploy, know these constraints:

- **Single node, persistent disk.** SQLite lives on local disk: use one instance with a persistent volume (a VM, Fly.io with a volume, Railway with a volume, a VPS). Serverless platforms with ephemeral file systems (e.g. Vercel functions) will lose data. Back up the `.sqlite` file (`sqlite3 stall.sqlite ".backup backup.sqlite"` or volume snapshots).
- **Rate limits are in memory**, per process, reset on restart. The client key comes from `X-Forwarded-For`; run behind a proxy that overwrites that header, or limits can be evaded.
- **Third-party services:** the public OSM tile server and public Nominatim have strict usage policies (light use, identifying User-Agent). For real traffic set `GEOCODER_CONTACT` and switch `NEXT_PUBLIC_MAP_TILE_URL` / `NOMINATIM_URL` to a paid or self-hosted provider.
- Set `APP_URL` if the app sits behind a proxy that changes the Host header, so the same-origin check passes.
- Serve over HTTPS (session cookies are `Secure` in production builds).

## Known limitations

- **No password reset or email verification** — there is no email provider. A lost password means a lost account (a moderator cannot reset it). Add an email provider before a public launch.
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
src/server         db, auth, config, rate limits, geocoder, seed, repos/
src/features       UI by feature: discovery, bathroom, contribute, auth, profile, moderation, map, shell
src/ui             design-system primitives
tests              Vitest suites
docs/POLICIES.md   trust, permission and moderation rules
scripts            set-role.mjs, reset-demo-db.mjs
```
