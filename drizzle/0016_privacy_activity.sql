CREATE TABLE privacy_activity (
  id INTEGER PRIMARY KEY,
  account_key TEXT NOT NULL,
  event TEXT NOT NULL,
  occurred INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX privacy_activity_owner ON privacy_activity(account_key, occurred);
CREATE INDEX privacy_activity_age ON privacy_activity(occurred);
CREATE TABLE privacy_mail (
  id TEXT PRIMARY KEY, account_key TEXT, event TEXT NOT NULL, recipient TEXT,
  language TEXT NOT NULL, details TEXT NOT NULL DEFAULT '',
  created INTEGER NOT NULL DEFAULT (unixepoch()), next_attempt INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'queued'
);
CREATE INDEX privacy_mail_due ON privacy_mail(state,next_attempt,created);
CREATE TRIGGER audit_studio_documents_insert AFTER INSERT ON studio_documents BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES (NEW.account_key,'document created');
END;
CREATE TRIGGER audit_studio_documents_update AFTER UPDATE ON studio_documents BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES (NEW.account_key,'document updated');
END;
CREATE TRIGGER audit_studio_documents_delete AFTER DELETE ON studio_documents BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES (OLD.account_key,'document deleted');
END;
CREATE TRIGGER audit_resume_projects_insert AFTER INSERT ON resume_projects BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES (NEW.account_key,'project created');
END;
CREATE TRIGGER audit_resume_projects_update AFTER UPDATE ON resume_projects BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES (NEW.account_key,'project updated');
END;
CREATE TRIGGER audit_resume_projects_delete AFTER DELETE ON resume_projects BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES (OLD.account_key,'project deleted');
END;
CREATE TRIGGER audit_application_documents_insert AFTER INSERT ON application_documents BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES (NEW.account_key,'application document created');
END;
CREATE TRIGGER audit_application_documents_update AFTER UPDATE ON application_documents BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES (NEW.account_key,'application document updated');
END;
CREATE TRIGGER audit_application_documents_delete AFTER DELETE ON application_documents BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES (OLD.account_key,'application document deleted');
END;
CREATE TRIGGER audit_job_profiles_insert AFTER INSERT ON job_profiles BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES (NEW.account_key,'job profile created');
END;
CREATE TRIGGER audit_job_profiles_update AFTER UPDATE ON job_profiles BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES (NEW.account_key,'job profile updated');
END;
CREATE TRIGGER audit_job_profiles_delete AFTER DELETE ON job_profiles BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES (OLD.account_key,'job profile deleted');
END;
CREATE TRIGGER audit_ats_free_checks_insert AFTER INSERT ON ats_free_checks BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES (NEW.account_key,'ATS check created');
END;
CREATE TRIGGER audit_ats_free_checks_update AFTER UPDATE ON ats_free_checks BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES (NEW.account_key,'ATS check updated');
END;
CREATE TRIGGER audit_ats_free_checks_delete AFTER DELETE ON ats_free_checks BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES (OLD.account_key,'ATS check deleted');
END;
CREATE TRIGGER audit_copilot_tokens_insert AFTER INSERT ON copilot_tokens BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES (NEW.account_key,'extension connection created');
END;
CREATE TRIGGER audit_copilot_tokens_update AFTER UPDATE ON copilot_tokens BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES (NEW.account_key,'extension connection updated');
END;
CREATE TRIGGER audit_copilot_tokens_delete AFTER DELETE ON copilot_tokens BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES (OLD.account_key,'extension connection deleted');
END;
CREATE TRIGGER audit_application_sends_insert AFTER INSERT ON application_sends BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES (NEW.account_key,'application email created');
END;
CREATE TRIGGER audit_application_sends_update AFTER UPDATE ON application_sends BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES (NEW.account_key,'application email updated');
END;
CREATE TRIGGER audit_application_sends_delete AFTER DELETE ON application_sends BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES (OLD.account_key,'application email deleted');
END;
CREATE TRIGGER audit_auto_apply_settings_insert AFTER INSERT ON auto_apply_settings BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES (NEW.account_key,'application settings created');
END;
CREATE TRIGGER audit_auto_apply_settings_update AFTER UPDATE ON auto_apply_settings BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES (NEW.account_key,'application settings updated');
END;
CREATE TRIGGER audit_auto_apply_settings_delete AFTER DELETE ON auto_apply_settings BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES (OLD.account_key,'application settings deleted');
END;
CREATE TRIGGER audit_resume_versions_insert AFTER INSERT ON resume_versions BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES (NEW.account_key,'resume revision created');
END;
CREATE TRIGGER audit_resume_versions_update AFTER UPDATE ON resume_versions BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES (NEW.account_key,'resume revision updated');
END;
CREATE TRIGGER audit_resume_versions_delete AFTER DELETE ON resume_versions BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES (OLD.account_key,'resume revision deleted');
END;

CREATE TRIGGER audit_payment AFTER UPDATE OF paid ON prepaid_orders WHEN OLD.paid IS NULL AND NEW.paid IS NOT NULL BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES(NEW.account_key,'payment confirmed');
END;
CREATE TRIGGER audit_consent AFTER INSERT ON privacy_consents BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES(NEW.account_key,'consent granted');
END;
CREATE TRIGGER audit_consent_change AFTER UPDATE ON privacy_consents BEGIN
  INSERT INTO privacy_activity(account_key,event) VALUES(NEW.account_key,CASE WHEN NEW.withdrawn_at IS NULL THEN 'consent granted' ELSE 'consent withdrawn' END);
END;
