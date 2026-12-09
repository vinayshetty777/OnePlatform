CREATE TABLE privacy_consents (
  account_key TEXT PRIMARY KEY NOT NULL,
  notice TEXT NOT NULL,
  granted_at INTEGER NOT NULL,
  withdrawn_at INTEGER
);
