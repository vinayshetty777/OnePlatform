-- One optional source per verified account. First signed-in completion is UTC seconds.
CREATE TABLE IF NOT EXISTS signup_channels (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES accounts(user_id) ON DELETE CASCADE,
  account_key TEXT NOT NULL UNIQUE,
  channel TEXT NOT NULL CHECK(channel IN (
    'instagram_organic','instagram_paid','instagram_unspecified','linkedin','reddit',
    'student_community','referral','search','ai_search','directory','paid','other','unknown'
  )),
  first_check INTEGER
);
