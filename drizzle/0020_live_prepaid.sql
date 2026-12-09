-- Earlier checkouts could only use test credentials.
ALTER TABLE prepaid_orders ADD COLUMN payment_mode TEXT NOT NULL DEFAULT 'test'
  CHECK (payment_mode IN ('test','live'));
ALTER TABLE prepaid_orders ADD COLUMN stripe_intent TEXT;
ALTER TABLE prepaid_orders ADD COLUMN refunded INTEGER;
CREATE UNIQUE INDEX prepaid_stripe_intent ON prepaid_orders(stripe_intent) WHERE stripe_intent IS NOT NULL;
