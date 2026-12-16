# One Platform staging capacity · 13 December 2026

## What the test measures

This test ran the feature branch on a disposable Cloudflare Worker with an isolated EU D1 database and a dedicated Cloudflare Queue. It used the real session, account, prepaid access, project, draft, queue consumer and usage accounting paths. The endpoint accepted authenticated synthetic requests only. No production deployment, real CVs, real model traffic, payment charges, or mail delivery were involved.

Each virtual user read their account and saved project. One in ten also requested a summary, polled every 1.1 seconds and checked their own result against a unique identity marker. The caller stopped waiting after 30 seconds. The provider stub took 750 ms and returned 160 input tokens and 20 output tokens. Cloudflare scheduling, queuing, database operations and client network time are included. A browser separately tested deletion after collection. The load driver retained synthetic receipts for reconciliation.

15,000 separate accounts were seeded in advance. This workload excludes signup, login and third-party authentication, the production finance database, realistic large project files, AI model quotas, full multi-section builds, external job search, payments, PDF rendering and email. Simultaneous sign-ins or an arrival spike could produce very different results.

## What changed after the first attempts

The initial unpaced mixed wave with a concurrency ceiling of 48 stopped after 1,214 sessions with 42 failures. A read-only diagnostic reproduced the issue. D1 reported exceeding its resource allowance in a ten-second window. Upgrading the plan restored database writes but did not eliminate that bottleneck.

- The session lookup now also reads the account profile. The two privacy preference lookups share a single query. The draft handler checks Pro once per request.
- Selected reads retry explicit D1 overload errors up to three times with jitter. Writes, provider calls, quota errors and payment operations are excluded from this retry path.
- The two main waves below use controlled arrivals. Both code and traffic shape changed. The results cannot establish how much improvement came from either change alone.

## Cloudflare measurements

All times below are client-observed in milliseconds. Each p95 is calculated from that operation's own samples. A session includes waiting for the result when drafting is requested.

| Accounts | Starts/s | Concurrent session ceiling | Requests | Failed sessions | Correct drafts | Runtime | Account p95 | Project p95 | Session p95 | Draft p95 |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 5,000 | 24 | 48 | 12,109 | 0 | 500/500 | 211.6 s | 174 | 170 | 4,201 | 9,060 |
| 10,000 before client retry | 30 | 96 | 23,624 | 2 | 1,000/1,000 | 337.4 s | 721 | 387 | 4,207 | 4,974 |
| 10,000 with client retry | 30 | 96 | 24,278 | 0 | 1,000/1,000 | 338.4 s | 1,275 | 831 | 5,367 | 9,192 |

The initial 5,000 and 10,000 paced waves completed 1,500 drafts for 1,500 distinct owners with 1,500 provider attempts and no pending work. Both the model telemetry and the usage ledger reported USD 0.30 at the artificial fixture prices. This figure is a reconciliation check only. It does not estimate real OpenAI costs or Cloudflare fees.

The first 10,000-session run had two client fetch failures before receiving account or project data. The load client received no HTTP status or evidence of the cause. The client now retries a disconnected account or project GET once after 300–700 ms of jitter. It also retries HTTP 502, 503 or 504 once if there is no Retry-After header. This path excludes payment actions, job search, draft submissions, writes, access denials and cancellations.

One account read and two project reads retried successfully in the repeated 10,000-account run. The same 10,000 synthetic accounts were reused. The ledger increased by precisely USD 0.20 for 1,000 simulated calls, with 1,000 distinct owners, zero repeated attempts and zero pending receipts. Latency varied across waves, so the repeat establishes successful completion under this traffic pattern, without demonstrating faster service. The 5,000-account row predates the client retry. The client in the repeat ran the same read helper as the browser over the protected staging test transport.

## Unpaced read-only stress test

Before the client retry, 5,000 project reads with 48 concurrent requests completed in 42.3 s with zero failures and a 1,015 ms p95. At 96 concurrent requests the driver stopped after 5,031 starts with 31 network failures. These are separate trials and are excluded from the mixed session table.

The repeated 96-concurrent trial completed 10,000 project reads in 74.3 seconds (about 135 reads/s), p50 620 ms, p95 1,088 ms and p99 3,734 ms. There were zero failures and no client retries. Since that repeat did not encounter a client disconnect, it cannot establish that the retry alone fixed the previous burst. Server-side read retry counts were not collected. The browser test separately forced a disconnect to exercise the recovery path.

## Interpreting capacity

Use the successful 30 starts/s mixed run as a measured test point only. It included roughly three single-summary requests/s. At the same rate, real AI requests averaging ten seconds would require roughly 30 simultaneous drafts, above the 20 active consumer slots tested here. A full résumé can also generate several model calls. Monitor real queue age, user wait times, spend and model rate limits before increasing traffic. The results do not establish support for 10,000 simultaneous sessions.

## Controls and operations

- A draft receipt is bound to the signed-in account. The broker carries a random identifier. Payloads expire in five minutes and completed results in two minutes. Successful clients request deletion immediately after collecting a result. The maintenance job physically sweeps expired rows every minute when enabled. Account erasure also removes drafts.
- The queue admits at most 12 outstanding requests per account and 500 in total. The staging consumer allows four batches of up to five. A lease prevents concurrent duplicate processing. A crash after provider dispatch and before result persistence can still cause a second billable call during recovery.
- Local pilot AI spending limits are USD 5 per UTC day and USD 100 per UTC month. The app reserves estimated spend before each paid dispatch and reconciles usage afterward. Unknown prices block dispatch under the cap. Ambiguous failures retain their reservation. Confirm the configured prices before launch. The provider invoice is authoritative.
- The testing configuration also has limits of 120,000 calls per day overall and 120 per user, with tier limits. Spending limits can bind much earlier. Job search uses independent credit and call budgets. TheirStack is capped at 10,000 jobs per month, JSearch at 5,000 requests per month and paid job searches at 40 provider calls per user per day.
- Use [capacity-status.sql](scripts/capacity-status.sql) against the application D1 database after migration 0035. It is read-only and reports queue age, estimated and reserved USD, 15-minute model error rates and latency, job provider counters and alert delivery status. It excludes prompts, job descriptions and account identifiers. The model timing does not include queue wait.
- Watch the structured events `d1_read_backoff`, `draft_queue_finished`, `draft_backlog` and `draft_worker_failure`. Budget warnings use 70%, 85%, 95% and 100% high-water marks. Model alerts flag error rates above 2% or p95 above 15 seconds for FAST/STANDARD and 25 seconds for PREMIUM. Alerts are grouped for delivery by the scheduled mail process. Live alert delivery was outside this test.

## Verification and release

- The local SQLite restore passed integrity and foreign-key checks and verified all 15,000 account/project pairs. A local duplicate-delivery simulation produced 1,500 model attempts for 1,500 drafts. These figures are separate from Cloudflare results.
- 431 Node tests and two targeted Edge browser files passed. The browser cases covered recovery from a forced account-read disconnection, the AI review interface and the asynchronous draft receipt, cost settlement and erasure path using synthetic responses.
- To reproduce, create a new isolated Worker, EU database and queue with matching disposable names. Verify shared account usage allowance before seeding. The seed alone previously wrote over 270,000 rows including indexes. Build with `node build.mjs`, then use [prepare-scale-stage.mjs](scripts/prepare-scale-stage.mjs) with the disposable name, database UUID and `--confirmed-isolated-quota`. Import the generated seed only into the new database and deploy only the generated private test configuration. Run [load-scale-stage.mjs](scripts/load-scale-stage.mjs) with the disposable workers.dev URL, `--confirmed-isolated-quota --ramp`. Remove synthetic resources after testing.
- To roll out the feature separately, apply the database migrations first, create the environment-specific queue, bind the producer and consumer, enable the cleanup schedule, verify provider prices and limits, and check alert delivery. Keep test and live bindings separate. The optional job inventory database requires its own migration. Test representative full builds with actual provider limits under a separate approved spending budget before increasing admission rates.
