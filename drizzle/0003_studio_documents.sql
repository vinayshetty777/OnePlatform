CREATE TABLE studio_documents (
  account_key TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('resume', 'cover')),
  body TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (account_key, kind)
);
