-- Operator-only snapshot. Run against the application D1 after migration 0037.
-- Aggregates only. Queue receipts expire quickly, so use the draft_queue_finished
-- events for historical latency and failure rates.
SELECT count(*) AS waiting_or_running,
       coalesce(sum(lease>unixepoch()),0) AS leased,
       coalesce(sum(created<unixepoch()-60),0) AS over_one_minute,
       coalesce(max(unixepoch()-created),0) AS oldest_seconds
FROM draft_jobs WHERE status IS NULL AND expires>unixepoch();

SELECT period,round(micros/1000000.0,6) AS estimated_and_reserved_usd
FROM spend_windows WHERE period IN (date('now'),strftime('%Y-%m','now'));

WITH recent AS (
  SELECT tier,elapsed_ms,
         row_number() OVER (PARTITION BY tier ORDER BY elapsed_ms) AS seq,
         count(*) OVER (PARTITION BY tier) AS total,
         sum(failed-recovered_timeout) OVER (PARTITION BY tier) AS errors,
         sum(recovered_timeout) OVER (PARTITION BY tier) AS recovered,
         sum(fallback) OVER (PARTITION BY tier) AS fallbacks,
         sum(cost_usd) OVER (PARTITION BY tier) AS cost,
         count(cost_usd) OVER (PARTITION BY tier) AS priced
  FROM ai_model_attempts WHERE at>=unixepoch()-900
)
SELECT tier,total,errors,recovered,round(100.0*errors/nullif(total-recovered,0),2) AS error_percent,
       fallbacks,elapsed_ms AS p95_ms,round(cost,6) AS estimated_usd,total-priced AS unpriced
FROM recent WHERE seq=(95*total+99)/100 ORDER BY tier;

SELECT provider,period,calls AS units FROM job_provider_budget
WHERE provider IN ('jsearch','theirStack','theirStack:jobs','fantastic','fantastic:jobs')
AND period IN (date('now'),strftime('%Y-%m','now')) ORDER BY provider,period;

SELECT event,sum(occurrences) AS occurrences,sum(sent=0) AS unsent_hourly_groups
FROM service_alerts WHERE hour>=unixepoch()/3600-23 GROUP BY event ORDER BY occurrences DESC;
