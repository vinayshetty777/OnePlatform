-- Keep the accounts table and its primary key in place, including referencing sessions and contacts.
ALTER TABLE accounts RENAME COLUMN country TO previous_country;
ALTER TABLE accounts ADD COLUMN country TEXT NOT NULL DEFAULT 'germany'
  CHECK (country IN ('germany','india') OR (country GLOB '[a-z][a-z]' AND country NOT IN ('de','in')));
UPDATE accounts SET country = previous_country;
ALTER TABLE accounts DROP COLUMN previous_country;
