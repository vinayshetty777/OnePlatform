CREATE TABLE copilot_tokens (
  token_hash TEXT PRIMARY KEY NOT NULL,
  account_key TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_used INTEGER NOT NULL
);
CREATE INDEX copilot_tokens_account ON copilot_tokens(account_key);
