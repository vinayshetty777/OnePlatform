CREATE TABLE resume_versions (
  id INTEGER PRIMARY KEY,
  account_key TEXT NOT NULL,
  name TEXT NOT NULL,
  saved_at INTEGER NOT NULL,
  document TEXT NOT NULL
);
CREATE INDEX resume_versions_project ON resume_versions(account_key,name,id DESC);
CREATE TRIGGER resume_project_revision BEFORE UPDATE OF body ON resume_projects
WHEN json_extract(OLD.body,'$.document') <> json_extract(NEW.body,'$.document')
BEGIN
  INSERT INTO resume_versions(account_key,name,saved_at,document)
    VALUES(OLD.account_key,OLD.name,OLD.updated_at,json_extract(OLD.body,'$.document'));
  DELETE FROM resume_versions WHERE account_key=OLD.account_key AND name=OLD.name
    AND id NOT IN (SELECT id FROM resume_versions WHERE account_key=OLD.account_key AND name=OLD.name ORDER BY id DESC LIMIT 30);
END;
CREATE TRIGGER resume_project_revision_delete AFTER DELETE ON resume_projects BEGIN
  DELETE FROM resume_versions WHERE account_key=OLD.account_key AND name=OLD.name;
END;
CREATE TRIGGER resume_project_revision_rename AFTER UPDATE OF name ON resume_projects BEGIN
  UPDATE resume_versions SET name=NEW.name WHERE account_key=OLD.account_key AND name=OLD.name;
END;
