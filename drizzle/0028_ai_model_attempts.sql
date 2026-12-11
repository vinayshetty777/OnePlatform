CREATE TABLE ai_model_attempts (
  at INTEGER NOT NULL,
  build_id TEXT,
  tier TEXT NOT NULL,
  model TEXT NOT NULL,
  escalated INTEGER NOT NULL,
  fallback INTEGER NOT NULL,
  elapsed_ms INTEGER NOT NULL,
  failed INTEGER NOT NULL,
  input_tokens INTEGER,
  output_tokens INTEGER,
  cached_tokens INTEGER,
  cost_usd REAL
);
CREATE INDEX ai_model_attempts_time ON ai_model_attempts(at);
CREATE INDEX ai_model_attempts_build ON ai_model_attempts(build_id) WHERE build_id IS NOT NULL;
