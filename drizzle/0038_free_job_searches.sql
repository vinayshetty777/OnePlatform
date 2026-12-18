-- One independent search entitlement per registered account.
-- The result snapshot expires after six hours. The used marker lasts until deletion.
CREATE TABLE IF NOT EXISTS free_job_searches (
  account_key TEXT PRIMARY KEY NOT NULL,
  claim TEXT,
  lease_until INTEGER NOT NULL,
  used_at INTEGER,
  body TEXT
);
CREATE INDEX IF NOT EXISTS free_job_search_cleanup ON free_job_searches(used_at) WHERE body IS NOT NULL;
