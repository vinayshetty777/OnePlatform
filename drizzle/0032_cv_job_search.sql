CREATE TABLE IF NOT EXISTS cv_job_search_pages (
  token TEXT PRIMARY KEY,
  account_key TEXT NOT NULL,
  expires INTEGER NOT NULL,
  body TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS cv_job_search_pages_account ON cv_job_search_pages(account_key);
CREATE INDEX IF NOT EXISTS cv_job_search_pages_expiry ON cv_job_search_pages(expires);
