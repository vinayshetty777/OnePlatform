CREATE TABLE confirmation_resends (bucket TEXT PRIMARY KEY, sent INTEGER NOT NULL);
CREATE TABLE account_lifecycle (
  user_id TEXT PRIMARY KEY REFERENCES accounts(user_id) ON DELETE CASCADE,
  last_seen INTEGER NOT NULL DEFAULT (unixepoch()), warned INTEGER, erasing INTEGER, next_review INTEGER NOT NULL DEFAULT 0
);
-- Existing accounts get the full inactivity period from this migration.
INSERT INTO account_lifecycle(user_id) SELECT user_id FROM accounts;
CREATE TRIGGER lifecycle_new_account AFTER INSERT ON accounts BEGIN
  INSERT INTO account_lifecycle(user_id) VALUES(NEW.user_id);
END;
CREATE TRIGGER lifecycle_login AFTER INSERT ON email_sessions BEGIN
  UPDATE account_lifecycle SET last_seen=unixepoch(), warned=NULL WHERE user_id=NEW.user_id AND erasing IS NULL;
END;
CREATE INDEX lifecycle_review ON account_lifecycle(last_seen);
ALTER TABLE prepaid_orders ADD COLUMN dispute_status TEXT;
ALTER TABLE prepaid_orders ADD COLUMN settled_unpaid INTEGER DEFAULT 0 NOT NULL;
ALTER TABLE prepaid_orders ADD COLUMN invoice_expected INTEGER DEFAULT 0 NOT NULL;
CREATE INDEX prepaid_cleanup ON prepaid_orders(created) WHERE paid IS NULL;
