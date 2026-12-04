CREATE TABLE accounts (
  user_id TEXT PRIMARY KEY NOT NULL,
  display_name TEXT NOT NULL,
  country TEXT NOT NULL CHECK (country IN ('germany', 'us', 'india')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
