-- The job seeker profile: links, preferences, work authorisation, reusable answers and voluntary disclosures.
-- One JSON document per account; auto-apply and Copilot read it.
CREATE TABLE job_profiles (
  account_key TEXT PRIMARY KEY NOT NULL,
  body TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
