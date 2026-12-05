/**
 * Ordered schema migrations. Each runs once, inside a transaction, and is
 * recorded in `schema_migrations`. Never edit a migration that has shipped;
 * add a new one.
 */
export type Migration = { id: string; sql: string };

const CATEGORIES = "'cafe','restaurant','bar','library','park','shopping_center','store','transit','museum','hotel','community_center','office','standalone','other'";
const AMENITIES = "'step_free_entry','accessible_stall','grab_bars','elevator_access','gender_neutral','single_user','changing_table','menstrual_products'";

export const MIGRATIONS: Migration[] = [
  {
    id: "0001_init",
    sql: `
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE COLLATE NOCASE,
  password_hash TEXT,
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
  lat REAL NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng REAL NOT NULL CHECK (lng BETWEEN -180 AND 180),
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
  lat REAL NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng REAL NOT NULL CHECK (lng BETWEEN -180 AND 180),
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
  cleanliness INTEGER CHECK (cleanliness IS NULL OR cleanliness BETWEEN 1 AND 5),
  body TEXT CHECK (body IS NULL OR length(body) <= 600),
  visit_date TEXT NOT NULL CHECK (visit_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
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
`,
  },
  {
    // Cleanliness moves from 1–5 stars to a 0–10 scale (0 = filthy, 10 = spotless).
    // SQLite can't alter a CHECK constraint, so the table is rebuilt. Existing
    // values map 1→0, 2→3, 3→5, 4→8, 5→10.
    id: "0002_cleanliness_0_to_10",
    sql: `
CREATE TABLE reviews_v2 (
  id TEXT PRIMARY KEY,
  bathroom_id TEXT NOT NULL REFERENCES bathrooms(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  overall INTEGER NOT NULL CHECK (overall BETWEEN 1 AND 5),
  cleanliness INTEGER CHECK (cleanliness IS NULL OR cleanliness BETWEEN 0 AND 10),
  body TEXT CHECK (body IS NULL OR length(body) <= 600),
  visit_date TEXT NOT NULL CHECK (visit_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  obs_soap TEXT CHECK (obs_soap IS NULL OR obs_soap IN ('yes','no')),
  obs_paper TEXT CHECK (obs_paper IS NULL OR obs_paper IN ('yes','no')),
  obs_closed INTEGER NOT NULL DEFAULT 0 CHECK (obs_closed IN (0,1)),
  moderation_state TEXT NOT NULL DEFAULT 'visible' CHECK (moderation_state IN ('visible','hidden_pending_review','removed')),
  is_sample INTEGER NOT NULL DEFAULT 0 CHECK (is_sample IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (bathroom_id, user_id)
);
INSERT INTO reviews_v2
  SELECT id, bathroom_id, user_id, overall,
         CASE cleanliness WHEN 1 THEN 0 WHEN 2 THEN 3 WHEN 3 THEN 5 WHEN 4 THEN 8 WHEN 5 THEN 10 ELSE NULL END,
         body, visit_date, obs_soap, obs_paper, obs_closed, moderation_state, is_sample, created_at, updated_at
    FROM reviews;
DROP TABLE reviews;
ALTER TABLE reviews_v2 RENAME TO reviews;
CREATE INDEX reviews_bathroom ON reviews(bathroom_id, moderation_state, updated_at);
CREATE INDEX reviews_user ON reviews(user_id);
`,
  },
];
