CREATE TABLE prepaid_orders (
 id TEXT PRIMARY KEY, account_key TEXT NOT NULL, market TEXT NOT NULL, months INTEGER NOT NULL,
 amount INTEGER NOT NULL, currency TEXT NOT NULL, created INTEGER NOT NULL,
 provider_id TEXT UNIQUE, checkout_url TEXT, paid INTEGER
);
CREATE INDEX prepaid_by_account ON prepaid_orders(account_key,paid);
CREATE TABLE ats_free_checks (
 account_key TEXT NOT NULL, request_id TEXT NOT NULL, score INTEGER NOT NULL,
 PRIMARY KEY(account_key,request_id)
);
