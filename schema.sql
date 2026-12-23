CREATE TABLE IF NOT EXISTS items (
  id              TEXT PRIMARY KEY,
  slug            TEXT NOT NULL UNIQUE,
  type            TEXT NOT NULL CHECK (type IN ('note', 'demo')),
  title           TEXT NOT NULL,
  summary         TEXT NOT NULL DEFAULT '',
  content_md      TEXT NOT NULL DEFAULT '',
  tags_json       TEXT NOT NULL DEFAULT '[]',
  meta_json       TEXT NOT NULL DEFAULT '{}',
  source          TEXT NOT NULL DEFAULT 'agent',
  agent_name      TEXT,
  status          TEXT NOT NULL DEFAULT 'published',
  version         INTEGER NOT NULL DEFAULT 1,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS api_tokens (
  id              TEXT PRIMARY KEY,
  name            TEXT NOT NULL,
  token_hash      TEXT NOT NULL UNIQUE,
  scopes_json     TEXT NOT NULL DEFAULT '["items:write"]',
  expires_at      TEXT,
  revoked_at      TEXT,
  last_used_at    TEXT
);

CREATE TABLE IF NOT EXISTS ingest_logs (
  id              TEXT PRIMARY KEY,
  token_id        TEXT,
  idempotency_key TEXT UNIQUE,
  slug            TEXT,
  http_status     INTEGER NOT NULL,
  error_message   TEXT,
  created_at      TEXT NOT NULL
);
