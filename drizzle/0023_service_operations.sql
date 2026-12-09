CREATE TABLE service_usage (
  day TEXT NOT NULL,
  service TEXT NOT NULL,
  calls INTEGER NOT NULL,
  PRIMARY KEY (day,service)
);
CREATE TABLE service_alerts (
  hour INTEGER NOT NULL,
  event TEXT NOT NULL,
  occurrences INTEGER NOT NULL DEFAULT 1,
  sent INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (hour,event)
);
CREATE TABLE withdrawal_requests (
  id TEXT PRIMARY KEY,
  customer TEXT NOT NULL,
  email TEXT NOT NULL,
  contract TEXT NOT NULL,
  received INTEGER NOT NULL,
  lang TEXT NOT NULL,
  acknowledged INTEGER NOT NULL DEFAULT 0,
  forwarded INTEGER NOT NULL DEFAULT 0
);
ALTER TABLE prepaid_orders ADD COLUMN next_check INTEGER NOT NULL DEFAULT 0;
CREATE INDEX prepaid_reconciliation ON prepaid_orders(payment_mode,next_check,created)
  WHERE paid IS NULL AND refunded IS NULL AND provider_id IS NOT NULL;
