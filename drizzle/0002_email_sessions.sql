CREATE TABLE email_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES accounts(user_id),
  expires_at INTEGER NOT NULL
);
