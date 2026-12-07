CREATE TABLE auto_apply_settings (
  account_key TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  origin TEXT NOT NULL,
  settings TEXT NOT NULL,
  daily INTEGER NOT NULL DEFAULT 0,
  last_run INTEGER,
  last_summary TEXT,
  updated_at INTEGER NOT NULL
);
CREATE INDEX auto_apply_settings_daily ON auto_apply_settings(daily,last_run);
