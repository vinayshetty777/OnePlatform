-- This separate EU database has no customer-facing read or export route.
CREATE TABLE billing_evidence (
  order_id TEXT PRIMARY KEY, session_id TEXT, intent TEXT UNIQUE, market TEXT NOT NULL,
  months INTEGER NOT NULL, currency TEXT NOT NULL, gross INTEGER NOT NULL,
  paid_at INTEGER NOT NULL, invoice_expected INTEGER NOT NULL,
  invoice_id TEXT, invoice_number TEXT, invoice_pdf BLOB, invoice_sha256 TEXT, tax INTEGER,
  retry_after INTEGER NOT NULL DEFAULT 0, retain_until INTEGER NOT NULL, hold INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE billing_adjustments (
  event_id TEXT PRIMARY KEY, intent TEXT NOT NULL, kind TEXT NOT NULL, amount INTEGER,
  currency TEXT, occurred INTEGER NOT NULL, status TEXT, retain_until INTEGER NOT NULL
);
CREATE INDEX adjustments_by_intent ON billing_adjustments(intent,occurred);
CREATE INDEX missing_originals ON billing_evidence(retry_after) WHERE invoice_expected=1 AND invoice_pdf IS NULL;
-- Kept beyond the standard D1 restore window, in a different restore domain.
CREATE TABLE erased_identities (account_key TEXT PRIMARY KEY, erased INTEGER NOT NULL);
CREATE TABLE withdrawal_evidence (
  id TEXT PRIMARY KEY, customer TEXT NOT NULL, email TEXT NOT NULL, contract TEXT NOT NULL,
  received INTEGER NOT NULL, lang TEXT NOT NULL, retain_until INTEGER NOT NULL, hold INTEGER NOT NULL DEFAULT 0,
  needs_review INTEGER NOT NULL DEFAULT 0
);
