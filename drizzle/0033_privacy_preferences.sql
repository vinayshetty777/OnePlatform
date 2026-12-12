CREATE TABLE IF NOT EXISTS privacy_preferences (
  account_key TEXT PRIMARY KEY,
  remember_postings INTEGER NOT NULL CHECK(remember_postings IN (0,1)),
  automatic_search INTEGER NOT NULL CHECK(automatic_search IN (0,1)),
  updated_at INTEGER NOT NULL
);
