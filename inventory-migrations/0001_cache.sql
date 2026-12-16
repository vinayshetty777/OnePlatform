CREATE TABLE IF NOT EXISTS job_paid_cache (
  cache_key TEXT PRIMARY KEY, expires_at INTEGER NOT NULL, body TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS job_paid_cache_expiration ON job_paid_cache(expires_at);
