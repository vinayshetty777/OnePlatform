CREATE TABLE account_contacts (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES accounts(user_id),
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT ''
);
