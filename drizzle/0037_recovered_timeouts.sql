-- Keep raw failures for diagnostics, even if a later attempt succeeded.
ALTER TABLE ai_model_attempts ADD COLUMN recovered_timeout INTEGER NOT NULL DEFAULT 0;
