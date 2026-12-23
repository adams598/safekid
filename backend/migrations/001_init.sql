CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  phone text NOT NULL UNIQUE,
  email text UNIQUE CHECK (email = lower(email)),
  country char(2) NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  label text NOT NULL,
  created_at timestamptz NOT NULL,
  last_used_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX ON sessions (user_id);

CREATE TABLE password_resets (
  code_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE TABLE children (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  birth_year int,
  color text NOT NULL,
  timezone text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE memberships (
  child_id uuid NOT NULL REFERENCES children ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('primary', 'secondary')),
  receives_alerts bool NOT NULL DEFAULT true,
  PRIMARY KEY (child_id, user_id)
);
CREATE UNIQUE INDEX one_primary_per_child ON memberships (child_id) WHERE role = 'primary';
CREATE INDEX ON memberships (user_id);

CREATE TABLE consents (
  child_id uuid NOT NULL REFERENCES children ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  policy_version text NOT NULL,
  accepted_at timestamptz NOT NULL,
  PRIMARY KEY (child_id, user_id, policy_version)
);

CREATE TABLE invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id uuid NOT NULL REFERENCES children ON DELETE CASCADE,
  invited_by uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  label text NOT NULL,
  code_hash text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX ON invitations (child_id);

CREATE TABLE devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  serial text NOT NULL UNIQUE,
  secret_hash text NOT NULL,
  claim_code_hash text NOT NULL UNIQUE,
  child_id uuid UNIQUE REFERENCES children ON DELETE SET NULL,
  claimed_at timestamptz,
  report_interval_s int NOT NULL DEFAULT 60 CHECK (report_interval_s BETWEEN 5 AND 3600),
  last_seen_at timestamptz,
  offline_since timestamptz,
  battery smallint,
  battery_alert_level smallint,
  last_fix_at timestamptz,
  last_lat float8,
  last_lng float8,
  last_accuracy_m float8
);

CREATE TABLE zones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id uuid NOT NULL REFERENCES children ON DELETE CASCADE,
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('home', 'school', 'family', 'other')),
  lat float8 NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng float8 NOT NULL CHECK (lng BETWEEN -180 AND 180),
  radius_m int NOT NULL CHECK (radius_m BETWEEN 100 AND 10000),
  notify_exit bool NOT NULL DEFAULT true,
  notify_entry bool NOT NULL DEFAULT false,
  active bool NOT NULL DEFAULT true,
  state text NOT NULL DEFAULT 'unknown' CHECK (state IN ('unknown', 'inside', 'outside')),
  state_since timestamptz,
  candidate text,
  candidate_count int NOT NULL DEFAULT 0,
  last_fix_at timestamptz
);
CREATE INDEX ON zones (child_id);

CREATE TABLE zone_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  child_id uuid NOT NULL REFERENCES children ON DELETE CASCADE,
  zone_name text NOT NULL,
  type text NOT NULL CHECK (type IN ('zone_exit', 'zone_entry')),
  occurred_at timestamptz NOT NULL
);
CREATE INDEX ON zone_events (child_id, occurred_at);

CREATE TABLE positions (
  device_id uuid NOT NULL REFERENCES devices ON DELETE CASCADE,
  recorded_at timestamptz NOT NULL,
  child_id uuid NOT NULL REFERENCES children ON DELETE CASCADE,
  received_at timestamptz NOT NULL,
  lat float8 NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng float8 NOT NULL CHECK (lng BETWEEN -180 AND 180),
  accuracy_m float8,
  speed_mps float8,
  battery smallint,
  PRIMARY KEY (device_id, recorded_at)
);
CREATE INDEX ON positions (child_id, recorded_at DESC);
CREATE INDEX ON positions (recorded_at);

CREATE TABLE alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id uuid NOT NULL REFERENCES children ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('zone_exit', 'zone_entry', 'sos', 'device_offline', 'battery_low')),
  zone_id uuid REFERENCES zones ON DELETE SET NULL,
  zone_name text,
  battery smallint,
  lat float8,
  lng float8,
  occurred_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL,
  dedupe_key text NOT NULL UNIQUE,
  resolved_at timestamptz,
  resolved_by uuid REFERENCES users ON DELETE SET NULL
);
CREATE INDEX ON alerts (child_id, occurred_at DESC);

CREATE TABLE alert_acks (
  alert_id uuid NOT NULL REFERENCES alerts ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  acked_at timestamptz NOT NULL,
  PRIMARY KEY (alert_id, user_id)
);

CREATE TABLE push_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL UNIQUE REFERENCES sessions ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  token text NOT NULL UNIQUE
);

CREATE TABLE push_jobs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  alert_id uuid NOT NULL REFERENCES alerts ON DELETE CASCADE,
  push_token_id uuid NOT NULL REFERENCES push_tokens ON DELETE CASCADE,
  round int NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'delivered', 'failed')),
  attempts int NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  ticket_id text,
  last_error text,
  UNIQUE (alert_id, push_token_id, round)
);
CREATE INDEX ON push_jobs (next_attempt_at) WHERE status IN ('pending', 'sent');
