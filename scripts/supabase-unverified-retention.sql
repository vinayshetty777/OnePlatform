-- Install in the production Supabase project's SQL Editor. Idempotent named job.
CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.schedule('oneplatform-unconfirmed-registration-retention','17 3 * * *',
  $job$
    DELETE FROM auth.users
      WHERE id IN (SELECT id FROM auth.users
        WHERE email_confirmed_at IS NULL AND phone_confirmed_at IS NULL AND is_anonymous IS FALSE
          AND email IS NOT NULL AND COALESCE(confirmation_sent_at, created_at) < now()-interval '7 days'
          AND created_at < now()-interval '7 days' AND last_sign_in_at IS NULL
        ORDER BY created_at LIMIT 500 FOR UPDATE SKIP LOCKED)
      AND email_confirmed_at IS NULL AND phone_confirmed_at IS NULL AND last_sign_in_at IS NULL;
  $job$);
