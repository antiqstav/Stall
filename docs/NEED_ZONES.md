# Need zones: design

Where do people look for a bathroom, and how many are listed there? Need zones
shade the map where many people look and few bathrooms are listed, and flag
areas that are suddenly busier than usual. They tell contributors where to add
bathrooms first, and later can feed wait estimates and promotions.

This is the second part of "foot traffic", after [usual lines](POLICIES.md#usual-lines).

## The signal: a "looked here" ping

Search requests are a poor signal: panning across a city fires dozens of them,
and a wide view says little about where someone is. So demand is a separate,
deliberate ping from the browser:

- Sent when the map **stays still for 4 seconds** at **street level** (zoom 15 or
  closer, a view a few km across at most) while the tab is visible.
- Carries only the **center of the view**. The server snaps it to a grid square
  and throws the coordinates away.
- At most **once per square per day** per browser (remembered in localStorage),
  so most map use sends nothing.
- Not sent, and ignored by the server, when the browser sends **Global Privacy
  Control** (`Sec-GPC: 1`) or **Do Not Track**, or when the person turns it off on
  the privacy page. Known bots are ignored.

## Grid

Web Mercator map tiles, the same squares map tiles use:

- **Stored at zoom 16** (about 600 m across at the equator, 430 m in Portland,
  roughly a few blocks). Rows hold integer tile `x`, `y`.
- **Shown at zoom 14–16**, depending on how far the map is zoomed in, by
  summing child squares (`x >> k`, `y >> k`). Below map zoom 12 the layer is hidden.

Integers make every read a range scan on the primary key and every
coarser level a `GROUP BY` on integer division.

## Counting distinct people without identifiers

The server needs "one person counts once per square per day", without storing
who anyone is:

1. Each UTC day gets a **random salt**, stored in `need_salts` and **deleted the
   next day**.
2. A ping's key is `sha256(salt ‖ IP ‖ user agent ‖ x ‖ y)`, truncated. It goes into
   `need_seen` (`ON CONFLICT DO NOTHING`); `need_seen` is emptied daily.
3. Only if the key is new does the square's counter go up.

Once the day's salt is gone, nobody, including the operator, can link a key back
to an IP. IPs are never written anywhere.

One SQL statement does all three writes, using data-modifying CTEs, so a
ping is one round trip:

```sql
WITH s AS (INSERT INTO need_seen … ON CONFLICT DO NOTHING RETURNING 1),
     d AS (INSERT INTO need_daily  … SELECT … FROM s ON CONFLICT … DO UPDATE SET visitors = visitors + 1)
INSERT INTO need_hourly … SELECT … FROM s ON CONFLICT … DO UPDATE SET visitors = visitors + 1
```

## Tables

| Table | Key | Kept | What it holds |
|---|---|---|---|
| `need_salts` | day | 1 day | random salt for that day's keys |
| `need_seen` | key | 1 day | which person-square pairs were already counted today |
| `need_daily` | x, y, day | 29 days | distinct people per square per day |
| `need_hourly` | x, y, hour | 8 days | first sightings per square per hour, for surges |

`day` is days since 1970 and `hour` is hours since 1970, both integers.

Old rows are swept at most every 10 minutes per server instance, after a ping.

## Need level

For a shown square:

- **Demand**: distinct people over the last 28 days, summed over its child squares.
- **Supply**: active listings in the square, plus half of those in the 8 squares
  around it, so a square next to a busy station isn't "needed".
  Public bathrooms count 1; customers-only or ask-staff count 0.5, since not
  everyone can use them.
- **Need** = demand ÷ (1 + supply). Levels: **some** ≥ 10, **high** ≥ 30, **very high** ≥ 100.
- **Privacy floor**: a square with fewer than **10** people in 28 days isn't
  returned at all, at any level. Exact counts are never returned, only the level.

These thresholds are constants in `src/domain/needZones.ts`, to tune once there is real traffic.

## Surges

"Busier than usual right now", per shown square:

- **Now**: first sightings in the last 2 hours.
- **Usual**: the same 2 hours of the day on each of the previous 7 days, averaged.
- Surge when now ≥ **8** and now ≥ 3 × usual + 3. The 8-person floor is also the
  privacy floor for this short window.

## Reading: cacheable tiles

`GET /api/needs/{z}/{x}/{y}` returns the shown squares inside one fetch tile, at
zoom `z + 4` (so at most 16 × 16 = 256 squares). The map asks for the 1–4 fetch tiles
that cover the view, like map tiles.

The answer is the same for everyone and carries no personal data, so it is
cached on Vercel's CDN (`s-maxage=600`, `stale-while-revalidate=3600`). Most views are
served from the cache; the database sees at most one read per tile per 10 minutes,
whatever the traffic. Each read is three indexed, aggregated queries: daily
demand, hourly surge, and supply from `bathrooms(lat, lng)`.

## Scaling

- **Writes are bounded by people, not page views**: the browser skips repeats
  and the server dedupes the rest, so a busy visitor costs one write per
  square per day. The ping is rate-limited (60 per hour per IP).
- **Reads are bounded by tiles, not people**: the CDN absorbs repeat views.
- **Storage is bounded by time**: 29 days of daily rows and 8 days of hourly rows,
  only for squares someone looked at.
- If one square ever gets hundreds of pings a second, the counter row becomes a
  hot spot; the fix then is to shard the counter (`shard` column, summed on read).
  It's not needed at Stall's size.

## Showing it

- A **Need zones** toggle on the map. Squares are shaded in one hue, stronger for
  higher need; surging squares get a dashed outline.
- Tapping a square explains it and offers **Add a bathroom here**, which opens
  the add flow centered on that square.
- A small legend explains the levels and says when to zoom in.

## Not in this part

- Promotions for nearby businesses (needs business accounts and makes Stall commercial).
- Push alerts for surges.
- Using need zones in ranking.
