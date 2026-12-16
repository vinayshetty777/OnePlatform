# AI admission and capacity checks

The local branch bounds how many pending AI calls one model runner can retain. Each Worker isolate has its own runner. Daily budgets are checked separately in the shared service_usage table before each provider dispatch.

## Reproduce locally

From the repository root, use a Node runtime with node:sqlite. These checks use synthetic data, require no credentials and make no external requests.

```sh
node --test tests/ai-capacity.test.mjs tests/ai-models.test.mjs
node scripts/ai-capacity-audit.mjs
```

The audit drives the real completeDraft path, including routing, queuing, budget reservation and response parsing. Each synthetic identity issues one request in the first three modes and nine in builds mode. The script cycles evenly through an edit review, a summary and an interview. It replaces fetch with a 2 ms simulated response, uses in-memory SQLite, verifies caller IDs, enforces peak concurrency and checks that every successful mock call has one reservation. It checks recovery after every burst. Its latency figures only describe this local simulation.

## Observed local results on 13 December 2026

| Scenario | Requests | In flight | Completed | Busy | Daily limit | Unexpected failures |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Paced, extra test budget | 5,000 | 48 | 5,000 | 0 | 0 | 0 |
| Paced, extra test budget | 10,000 | 48 | 10,000 | 0 | 0 | 0 |
| Burst into one runner, extra test budget | 5,000 | 5,000 | 120 | 4,880 | 0 | 0 |
| Burst into one runner, extra test budget | 10,000 | 10,000 | 120 | 9,880 | 0 | 0 |
| Local release caps | 5,000 | 8 | 5,000 | 0 | 0 | 0 |
| Local release caps | 10,000 | 8 | 10,000 | 0 | 0 | 0 |
| 5,000 identities, nine calls each | 45,000 | 8 | 45,000 | 0 | 0 | 0 |
| 10,000 identities, nine calls each | 90,000 | 8 | 90,000 | 0 | 0 | 0 |

The first four rows use synthetic limits set within the process. The final four read numeric limits from wrangler.production.jsonc and start with empty counters. They use a smaller window to isolate daily limits from overload. Each tier peaked at eight active calls in the paced and burst runs. The simultaneous burst accepted 24 running plus 96 queued calls across three tiers. Excess calls were declined before contacting the mock provider or consuming daily credit. The next request after each burst succeeded.

These tests do not establish a production user capacity. They exclude authentication, real model latency, provider token and request quotas, network latency, Cloudflare scaling, live D1 performance, PDF rendering, Stripe and email delivery. A full résumé build can issue many requests.

## Controls

| Variable | Default or checked-in value | Scope |
| --- | --- | --- |
| AI_CONCURRENCY_FAST, AI_CONCURRENCY_STANDARD, AI_CONCURRENCY_PREMIUM | 8 each | Active calls per tier per isolate |
| AI_QUEUE_LIMIT_FAST, AI_QUEUE_LIMIT_STANDARD, AI_QUEUE_LIMIT_PREMIUM | Four times the corresponding active limit | Optional waiting slots per tier per isolate. Set to 0 for immediate rejection when full. |
| AI_QUEUE_WAIT_MS | 5,000 | Optional maximum waiting time for one admission. An earlier task deadline takes precedence. |
| AI_DAILY_CALL_LIMIT | 120,000 | Shared daily provider reservations across tiers |
| AI_DAILY_LIMIT_FAST, AI_DAILY_LIMIT_STANDARD, AI_DAILY_LIMIT_PREMIUM | 80,000 / 80,000 / 40,000 | Shared daily provider reservations by tier |
| AI_USER_DAILY_CALL_LIMIT | 120 | Daily reservations per signed-in account |

Expired, disconnected and rejected waiters are removed before a provider request is made. Local queue pressure does not advance the model circuit breaker. A full or expired queue raises AI_QUEUE_BUSY with status 503 and a two-second retry hint for callers. Use bounded retries and keep the original CV visible when a rewrite cannot run. A quality escalation into a full tier can retain the prior reviewed result.

With OPS_MONITORING enabled, inspect queueMs in resume_edit_tokens and the ai_queue_busy warning for full or expired queues. Warnings are limited to one per tier and reason per minute in each isolate. A later warning includes suppressedSinceLastWarning. These sampled warnings are not an exact global count of rejected requests.

## Before planning a large release

1. Measure the actual task mix, builds per active account, attempts per build including retries, token distribution and peak arrivals on an authorized staging environment. Separate daily active users from simultaneous builds.
2. Nine provider calls per build gives an optimistic ceiling of 13,333 builds a day before retries and other tools. Five PREMIUM calls per build would cap that at 8,000. The simulation used three of each tier. At 10,000 such builds, 30,000 overall and 10,000 PREMIUM reservations remain. Deployment could allow 30 times the previous daily attempts. Verify spend before promotion.
3. Check per-model requests and tokens per minute, D1 write throughput and tail latency under the projected mix. Include queue delays and failed admissions. A short in-memory queue is a guard against overload and cannot persist work across restarts or coordinate provider limits across isolates.
4. For workloads exceeding interactive capacity, consider a durable asynchronous build queue with per-account limits, idempotent jobs, explicit retention and cancellation, and a progress or retry screen. Only change paid limits after approving the cost and verifying staging performance.

## Runtime and D1 verification

Run `node build.mjs` then `node scripts/scale-workerd.mjs --smoke` with Wrangler's Miniflare on NODE_PATH. Omit the smoke flag for both waves. The harness uses the built Worker with the production compatibility date and flags, the customer schema, a fresh local D1 simulator, synthetic sessions and test passes. Outbound calls are blocked. For each account it validates the identity returned by the account route and the private project body. Load measurements cover reads only.

`node scripts/scale-d1-fixture.mjs` generates SQL under ignored .wrangler/scale-fixture and makes no network requests. Use only a **new disposable database**. Execute init once, then seed, reserve, expire and check in that order for 5000 and then 10000. Finish on the same UTC day. Verify the database ID and remove it after the run. The two waves prepopulate eight historical calls per identity, sample 60 actual SQL reservations each and expire 10% of synthetic pages. The [local QA report](./LOCAL-LAUNCH-QA.md) records the results. This is a D1 consistency test separate from the local load test.
