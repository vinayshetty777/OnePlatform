CREATE TABLE posting_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_key TEXT NOT NULL,
  description TEXT NOT NULL,
  UNIQUE(account_key, description)
);
CREATE INDEX posting_history_recent ON posting_history(account_key, id DESC);
