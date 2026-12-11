-- Run as an operator using the Cloudflare D1 CLI or dashboard.
SELECT date(at, 'unixepoch') AS utc_day, tier, model, task,
       count(*) AS calls, count(cost_usd) AS priced_calls,
       round(sum(cost_usd), 6) AS estimated_cost_usd,
       round(100.0 * avg(escalated), 2) AS escalated_pct,
       round(100.0 * avg(fallback), 2) AS fallback_pct
FROM ai_model_attempts
WHERE at >= unixepoch() - 604800
GROUP BY utc_day, tier, model, task
ORDER BY utc_day DESC, tier, model, task;
