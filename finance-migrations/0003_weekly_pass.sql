ALTER TABLE billing_evidence ADD COLUMN days INTEGER NOT NULL DEFAULT 0
  CHECK (days = 0 OR (days = 7 AND months = 0));
