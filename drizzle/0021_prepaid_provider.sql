ALTER TABLE prepaid_orders ADD COLUMN payment_provider TEXT NOT NULL DEFAULT 'stripe'
  CHECK (payment_provider IN ('stripe','razorpay'));
-- Before INR Stripe checkout, all Indian orders used Razorpay, including unfinished attempts.
UPDATE prepaid_orders SET payment_provider='razorpay' WHERE market='IN';
