CREATE TABLE IF NOT EXISTS job_ats_boards (
  ats TEXT NOT NULL, tenant TEXT NOT NULL, market TEXT NOT NULL, label TEXT,
  status TEXT NOT NULL DEFAULT 'candidate', observed_at INTEGER NOT NULL,
  refreshed_at INTEGER NOT NULL DEFAULT 0, jobs_json TEXT,
  PRIMARY KEY (ats,tenant,market)
);
CREATE INDEX IF NOT EXISTS job_ats_boards_market ON job_ats_boards(market,status,observed_at DESC);
CREATE TABLE IF NOT EXISTS job_feed_state (
  provider TEXT PRIMARY KEY, cursor TEXT, event_offset INTEGER NOT NULL DEFAULT 0, refresh_after INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS job_feed_listings (
  provider TEXT NOT NULL, id TEXT NOT NULL, expires_at INTEGER NOT NULL, body TEXT NOT NULL,
  PRIMARY KEY (provider,id)
);
CREATE INDEX IF NOT EXISTS job_feed_listings_expiry ON job_feed_listings(provider,expires_at);
