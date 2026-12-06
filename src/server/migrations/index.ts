/**
 * Ordered Postgres schema migrations (Supabase in connected mode, PGlite in
 * demo mode and tests). Each runs once, in a transaction, and is recorded in
 * `schema_migrations`. Never edit a migration that has shipped; add a new one.
 *
 * Timestamps are ISO-8601 TEXT (UTC) so ordering and comparison stay simple
 * and identical across both engines.
 */
export type Migration = { id: string; sql: string };

const CATEGORIES = "'cafe','restaurant','bar','library','park','shopping_center','store','transit','museum','hotel','community_center','office','standalone','other'";
const AMENITIES = "'step_free_entry','accessible_stall','grab_bars','elevator_access','gender_neutral','single_user','changing_table','menstrual_products'";

const TABLES = [
  "users", "sessions", "venues", "bathrooms", "access_code_versions", "code_verifications",
  "amenity_observations", "reviews", "saved_bathrooms", "edit_suggestions", "reports",
  "moderation_actions", "rate_limits", "schema_migrations",
];

export const MIGRATIONS: Migration[] = [
  {
    id: "0001_init",
    sql: `
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT,
  display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 40),
  avatar_hue INTEGER NOT NULL DEFAULT 150 CHECK (avatar_hue BETWEEN 0 AND 359),
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member','moderator')),
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0,1)),
  is_sample INTEGER NOT NULL DEFAULT 0 CHECK (is_sample IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

CREATE TABLE venues (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  name_norm TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN (${CATEGORIES})),
  address_line TEXT,
  locality TEXT,
  region TEXT,
  postal_code TEXT,
  country_code TEXT,
  lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180),
  timezone TEXT NOT NULL,
  hours_json TEXT,
  hours_updated_at TEXT,
  external_provider TEXT,
  external_id TEXT,
  is_sample INTEGER NOT NULL DEFAULT 0 CHECK (is_sample IN (0,1)),
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (external_provider, external_id)
);
CREATE INDEX venues_lat_lng ON venues(lat, lng);
CREATE INDEX venues_name_norm ON venues(name_norm);

CREATE TABLE bathrooms (
  id TEXT PRIMARY KEY,
  venue_id TEXT NOT NULL REFERENCES venues(id),
  label TEXT CHECK (label IS NULL OR length(label) <= 80),
  label_norm TEXT NOT NULL DEFAULT '',
  lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180),
  finding_instructions TEXT CHECK (finding_instructions IS NULL OR length(finding_instructions) <= 500),
  access_type TEXT NOT NULL DEFAULT 'unknown' CHECK (access_type IN ('public','customers_only','permission_required','unknown')),
  purchase_required TEXT NOT NULL DEFAULT 'unknown' CHECK (purchase_required IN ('yes','no','unknown')),
  fee_status TEXT NOT NULL DEFAULT 'unknown' CHECK (fee_status IN ('free','paid','unknown')),
  fee_amount_minor INTEGER CHECK (fee_amount_minor IS NULL OR fee_amount_minor BETWEEN 0 AND 100000),
  fee_currency TEXT CHECK (fee_currency IS NULL OR length(fee_currency) = 3),
  fee_note TEXT,
  access_method TEXT NOT NULL CHECK (access_method IN ('no_code','code','ask_staff','unknown')),
  hours_json TEXT,
  hours_updated_at TEXT,
  listing_status TEXT NOT NULL DEFAULT 'active' CHECK (listing_status IN ('active','temporarily_unavailable','permanently_closed','removed','merged')),
  status_note TEXT,
  merged_into_id TEXT REFERENCES bathrooms(id),
  locked_fields TEXT NOT NULL DEFAULT '[]',
  details_confirmed_at TEXT NOT NULL,
  is_sample INTEGER NOT NULL DEFAULT 0 CHECK (is_sample IN (0,1)),
  created_by TEXT REFERENCES users(id),
  client_request_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (created_by, client_request_id)
);
CREATE INDEX bathrooms_lat_lng ON bathrooms(lat, lng);
CREATE INDEX bathrooms_venue ON bathrooms(venue_id);
CREATE INDEX bathrooms_created_by ON bathrooms(created_by);

CREATE TABLE access_code_versions (
  id TEXT PRIMARY KEY,
  bathroom_id TEXT NOT NULL REFERENCES bathrooms(id),
  code TEXT NOT NULL CHECK (length(code) BETWEEN 1 AND 32),
  state TEXT NOT NULL DEFAULT 'current' CHECK (state IN ('current','superseded','withdrawn')),
  hidden_pending_review INTEGER NOT NULL DEFAULT 0 CHECK (hidden_pending_review IN (0,1)),
  submitted_by TEXT REFERENCES users(id),
  submitted_at TEXT NOT NULL,
  superseded_at TEXT,
  superseded_by_id TEXT REFERENCES access_code_versions(id),
  withdrawn_at TEXT,
  withdrawn_by TEXT REFERENCES users(id),
  withdrawn_reason TEXT,
  client_request_id TEXT,
  UNIQUE (submitted_by, client_request_id)
);
CREATE UNIQUE INDEX access_codes_one_current ON access_code_versions(bathroom_id) WHERE state = 'current';
CREATE INDEX access_codes_bathroom ON access_code_versions(bathroom_id, submitted_at);

CREATE TABLE code_verifications (
  id TEXT PRIMARY KEY,
  code_version_id TEXT NOT NULL REFERENCES access_code_versions(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  outcome TEXT NOT NULL CHECK (outcome IN ('worked','failed')),
  reason TEXT CHECK (reason IS NULL OR reason IN ('code_rejected','venue_closed','door_unclear','other')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (code_version_id, user_id)
);

CREATE TABLE amenity_observations (
  id TEXT PRIMARY KEY,
  bathroom_id TEXT NOT NULL REFERENCES bathrooms(id),
  amenity TEXT NOT NULL CHECK (amenity IN (${AMENITIES})),
  value TEXT NOT NULL CHECK (value IN ('yes','no')),
  user_id TEXT NOT NULL REFERENCES users(id),
  observed_at TEXT NOT NULL,
  UNIQUE (bathroom_id, amenity, user_id)
);
CREATE INDEX amenity_obs_bathroom ON amenity_observations(bathroom_id);

CREATE TABLE reviews (
  id TEXT PRIMARY KEY,
  bathroom_id TEXT NOT NULL REFERENCES bathrooms(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  overall INTEGER NOT NULL CHECK (overall BETWEEN 1 AND 5),
  cleanliness INTEGER CHECK (cleanliness IS NULL OR cleanliness BETWEEN 0 AND 10),
  body TEXT CHECK (body IS NULL OR length(body) <= 600),
  visit_date TEXT NOT NULL CHECK (visit_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  obs_soap TEXT CHECK (obs_soap IS NULL OR obs_soap IN ('yes','no')),
  obs_paper TEXT CHECK (obs_paper IS NULL OR obs_paper IN ('yes','no')),
  obs_closed INTEGER NOT NULL DEFAULT 0 CHECK (obs_closed IN (0,1)),
  moderation_state TEXT NOT NULL DEFAULT 'visible' CHECK (moderation_state IN ('visible','hidden_pending_review','removed')),
  is_sample INTEGER NOT NULL DEFAULT 0 CHECK (is_sample IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (bathroom_id, user_id)
);
CREATE INDEX reviews_bathroom ON reviews(bathroom_id, moderation_state, updated_at);
CREATE INDEX reviews_user ON reviews(user_id);

CREATE TABLE saved_bathrooms (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bathroom_id TEXT NOT NULL REFERENCES bathrooms(id),
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, bathroom_id)
);

CREATE TABLE edit_suggestions (
  id TEXT PRIMARY KEY,
  bathroom_id TEXT NOT NULL REFERENCES bathrooms(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  changes_json TEXT NOT NULL,
  applied_fields_json TEXT NOT NULL DEFAULT '[]',
  pending_fields_json TEXT NOT NULL DEFAULT '[]',
  note TEXT,
  state TEXT NOT NULL CHECK (state IN ('applied','pending','partially_applied','rejected','accepted')),
  client_request_id TEXT,
  resolved_by TEXT REFERENCES users(id),
  resolved_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, client_request_id)
);
CREATE INDEX edit_suggestions_state ON edit_suggestions(state, created_at);
CREATE INDEX edit_suggestions_bathroom ON edit_suggestions(bathroom_id);

CREATE TABLE reports (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL CHECK (target_type IN ('bathroom','review','code')),
  target_id TEXT NOT NULL,
  bathroom_id TEXT REFERENCES bathrooms(id),
  reason TEXT NOT NULL,
  details TEXT,
  reporter_id TEXT NOT NULL REFERENCES users(id),
  state TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open','resolved','dismissed')),
  resolved_by TEXT REFERENCES users(id),
  resolved_at TEXT,
  resolution_note TEXT,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX reports_one_open_per_reporter ON reports(target_type, target_id, reporter_id) WHERE state = 'open';
CREATE INDEX reports_state ON reports(state, created_at);
CREATE INDEX reports_target ON reports(target_type, target_id);

CREATE TABLE moderation_actions (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL REFERENCES users(id),
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  action TEXT NOT NULL,
  reason TEXT NOT NULL,
  details_json TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX moderation_actions_target ON moderation_actions(target_type, target_id);

CREATE UNIQUE INDEX users_email_lower ON users (lower(email)) WHERE email IS NOT NULL;

-- Fixed-window rate limits, shared by every server instance.
CREATE TABLE rate_limits (
  bucket TEXT NOT NULL,
  key TEXT NOT NULL,
  window_start BIGINT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (bucket, key, window_start)
);
`,
  },
  {
    // Supabase exposes the public schema through its REST API using the
    // publishable key that every browser has. Stall only reaches these tables
    // from its own server, so lock the API out completely: RLS on with no
    // policies, and no grants for the API roles. (Harmless on PGlite, where
    // those roles don't exist.)
    id: "0002_lock_down_api_access",
    sql: `
${TABLES.map((t) => `ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY;`).join("\n")}
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated';
  END IF;
END
$$;
`,
  },
  {
    // People can use Stall before confirming their email; a confirmed email
    // earns a public "verified" checkmark. Accounts that already exist were
    // created while confirmation was required to sign in, so they count as
    // verified. Demo and sample accounts never do.
    id: "0003_email_verified",
    sql: `
ALTER TABLE users ADD COLUMN email_verified_at TEXT;
UPDATE users SET email_verified_at = created_at WHERE email IS NOT NULL AND is_demo = 0 AND is_sample = 0 AND deleted_at IS NULL;
`,
  },
  {
    // Live status: "Was it usable?" check-ins. They reveal where someone was
    // and when, so the app deletes them after a day and only ever shows counts.
    // Locked out of the public API like every other table.
    id: "0004_status_checkins",
    sql: `
CREATE TABLE status_checkins (
  id TEXT PRIMARY KEY,
  bathroom_id TEXT NOT NULL REFERENCES bathrooms(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  state TEXT NOT NULL CHECK (state IN ('working','out_of_order','cleaning','closed','no_access')),
  wait TEXT CHECK (wait IS NULL OR wait IN ('none','short','long')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX status_checkins_bathroom_time ON status_checkins(bathroom_id, updated_at);
CREATE INDEX status_checkins_user_bathroom ON status_checkins(user_id, bathroom_id, updated_at);
CREATE INDEX status_checkins_time ON status_checkins(updated_at);
ALTER TABLE status_checkins ENABLE ROW LEVEL SECURITY;
`,
  },
  {
    // Indoor directions: floor, wing or zone, which entrance, and ordered
    // steps (a JSON array of short strings). "How to find it" stays as notes.
    id: "0005_indoor_directions",
    sql: `
ALTER TABLE bathrooms ADD COLUMN floor TEXT CHECK (floor IS NULL OR length(floor) <= 40);
ALTER TABLE bathrooms ADD COLUMN zone TEXT CHECK (zone IS NULL OR length(zone) <= 60);
ALTER TABLE bathrooms ADD COLUMN entrance TEXT CHECK (entrance IS NULL OR length(entrance) <= 120);
ALTER TABLE bathrooms ADD COLUMN steps_json TEXT CHECK (steps_json IS NULL OR length(steps_json) <= 2000);
`,
  },
  {
    // Usual times: anonymous totals per bathroom and hour of the week (in the
    // venue's time), added to when a check-in is deleted. No user, no date.
    id: "0006_checkin_patterns",
    sql: `
CREATE TABLE checkin_patterns (
  bathroom_id TEXT NOT NULL REFERENCES bathrooms(id),
  dow INTEGER NOT NULL CHECK (dow BETWEEN 1 AND 7),
  hour INTEGER NOT NULL CHECK (hour BETWEEN 0 AND 23),
  reports INTEGER NOT NULL DEFAULT 0,
  problems INTEGER NOT NULL DEFAULT 0,
  wait_none INTEGER NOT NULL DEFAULT 0,
  wait_short INTEGER NOT NULL DEFAULT 0,
  wait_long INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (bathroom_id, dow, hour)
);
ALTER TABLE checkin_patterns ENABLE ROW LEVEL SECURITY;
`,
  },
  {
    // Need zones: anonymous "looked here" counts per map square (tile x, y at
    // zoom 16). Days and hours are integers since 1970. See docs/NEED_ZONES.md.
    id: "0007_need_zones",
    sql: `
CREATE TABLE need_salts (
  day INTEGER PRIMARY KEY,
  salt TEXT NOT NULL
);
CREATE TABLE need_seen (
  k TEXT PRIMARY KEY,
  day INTEGER NOT NULL
);
CREATE INDEX need_seen_day ON need_seen(day);
CREATE TABLE need_daily (
  x INTEGER NOT NULL,
  y INTEGER NOT NULL,
  day INTEGER NOT NULL,
  visitors INTEGER NOT NULL,
  PRIMARY KEY (x, y, day)
);
CREATE INDEX need_daily_day ON need_daily(day);
CREATE TABLE need_hourly (
  x INTEGER NOT NULL,
  y INTEGER NOT NULL,
  hour INTEGER NOT NULL,
  visitors INTEGER NOT NULL,
  PRIMARY KEY (x, y, hour)
);
CREATE INDEX need_hourly_hour ON need_hourly(hour);
ALTER TABLE need_salts ENABLE ROW LEVEL SECURITY;
ALTER TABLE need_seen ENABLE ROW LEVEL SECURITY;
ALTER TABLE need_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE need_hourly ENABLE ROW LEVEL SECURITY;
`,
  },
];
