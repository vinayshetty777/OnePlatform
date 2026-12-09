CREATE TABLE application_documents (
  account_key TEXT NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL,
  body TEXT NOT NULL, updated_at INTEGER NOT NULL,
  PRIMARY KEY(account_key,name,kind),
  FOREIGN KEY(account_key,name) REFERENCES resume_projects(account_key,name) ON UPDATE CASCADE ON DELETE CASCADE
);
