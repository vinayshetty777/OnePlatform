CREATE TABLE IF NOT EXISTS job_provider_budget (
  provider TEXT NOT NULL, period TEXT NOT NULL, calls INTEGER NOT NULL,
  PRIMARY KEY (provider,period)
);
CREATE TABLE IF NOT EXISTS job_paid_cache (
  cache_key TEXT PRIMARY KEY, expires_at INTEGER NOT NULL, body TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS job_paid_cache_expiration ON job_paid_cache(expires_at);
CREATE TABLE IF NOT EXISTS job_provider_pause (
  provider TEXT PRIMARY KEY, expires_at INTEGER NOT NULL, reason TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS job_source_daily (
  day TEXT NOT NULL, provider TEXT NOT NULL, calls INTEGER NOT NULL, cost_micros INTEGER NOT NULL,
  reported INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day,provider)
);
CREATE TABLE IF NOT EXISTS job_source_daily_jobs (
  day TEXT NOT NULL, provider TEXT NOT NULL, listing_key TEXT NOT NULL,
  PRIMARY KEY (day,provider,listing_key)
);
