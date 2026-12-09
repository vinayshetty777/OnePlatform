CREATE TABLE payment_confirmations (
  order_id TEXT PRIMARY KEY REFERENCES prepaid_orders(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','sent','preview'))
);
