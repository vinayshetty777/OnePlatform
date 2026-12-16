CREATE TABLE IF NOT EXISTS draft_jobs (
  id TEXT PRIMARY KEY, owner TEXT NOT NULL, payload TEXT, result TEXT, status INTEGER,
  created INTEGER NOT NULL DEFAULT (unixepoch()), expires INTEGER NOT NULL,
  lease INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS draft_owner ON draft_jobs(owner,expires);
CREATE INDEX IF NOT EXISTS draft_expiry ON draft_jobs(expires);
CREATE INDEX IF NOT EXISTS draft_pending ON draft_jobs(lease,created) WHERE status IS NULL;
CREATE INDEX IF NOT EXISTS payment_due ON prepaid_orders(payment_mode,payment_provider,next_check,created)
  WHERE paid IS NULL AND refunded IS NULL AND provider_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS receipt_due ON payment_confirmations(state,order_id);
CREATE TABLE IF NOT EXISTS spend_windows (
  period TEXT PRIMARY KEY, micros INTEGER NOT NULL, warned INTEGER NOT NULL DEFAULT 0
);
