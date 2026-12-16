-- Provider usage only. No account IDs, search terms or CV data.
CREATE TABLE IF NOT EXISTS job_inventory_daily (
  day TEXT NOT NULL, provider TEXT NOT NULL,
  calls INTEGER NOT NULL, credits INTEGER NOT NULL, cache_hits INTEGER NOT NULL,
  window_hits INTEGER NOT NULL, incremental INTEGER NOT NULL, estimated_usd_micros INTEGER NOT NULL,
  reported INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(day,provider)
);
