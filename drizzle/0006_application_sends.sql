CREATE TABLE application_sends (
  send_key TEXT PRIMARY KEY NOT NULL,
  account_key TEXT NOT NULL,
  day TEXT NOT NULL,
  first_attempt INTEGER NOT NULL,
  last_attempt INTEGER NOT NULL,
  delivered INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX application_sends_day ON application_sends(account_key,day);
