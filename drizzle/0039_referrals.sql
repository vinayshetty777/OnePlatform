-- One code and at most one complimentary pass per member. The original
-- grant is replayed with prepaid passes, never invoiced as a payment.
CREATE TABLE IF NOT EXISTS referral_codes (
  account_key TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL UNIQUE REFERENCES accounts(user_id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE CHECK(length(code)=10),
  earned_at INTEGER
);

-- A pending signup is tied to the auth identity before verification.
-- Only verified mailboxes are unique, so an unverified claim cannot
-- reserve another person's address. Times are UTC milliseconds.
CREATE TABLE IF NOT EXISTS referral_signups (
  account_key TEXT PRIMARY KEY NOT NULL,
  referrer_key TEXT NOT NULL REFERENCES referral_codes(account_key) ON DELETE CASCADE,
  mailbox_key TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  verified_at INTEGER,
  CHECK(account_key<>referrer_key)
);
CREATE UNIQUE INDEX IF NOT EXISTS referral_verified_mailbox ON referral_signups(mailbox_key)
  WHERE verified_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS referral_progress ON referral_signups(referrer_key,verified_at);
CREATE INDEX IF NOT EXISTS referral_expiry ON referral_signups(created_at)
  WHERE verified_at IS NULL;
