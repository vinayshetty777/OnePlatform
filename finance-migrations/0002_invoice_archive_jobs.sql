CREATE TABLE invoice_archive_jobs (
  order_id TEXT PRIMARY KEY, invoice_id TEXT NOT NULL UNIQUE, number TEXT,
  pdf_url TEXT NOT NULL, gross INTEGER NOT NULL, currency TEXT NOT NULL,
  issued INTEGER NOT NULL, tax INTEGER, retry_after INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX invoice_jobs_due ON invoice_archive_jobs(retry_after);
