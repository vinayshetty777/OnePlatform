# One Platform website readiness review

13 December 2026 · Local branch `codex/guided-resume-builder` · No deployment

**Hold the high-volume rollout.** The higher daily limits passed a paced mock test. The next release still needs a deployed soak, provider quota and cost checks, payment and mail domain review and regional privacy sign-off. No deployment or live settings change was made.

The final build passed **399 automated Node tests**.

## Website and AI checks

The test work covered 65 browser test files on Microsoft Edge, including mobile viewport checks. This count combines distinct passing files across the initial runs and targeted reruns on the local feature branch. Live tests are listed separately. It is not a census of every button, browser or device. A parallel browser run exhausted available laptop memory, so the affected checks were repeated sequentially. The browser test runner now uses temporary accounts and a private local port and reports disabled live checks separately.

| Journey | Checked behavior |
|---|---|
| Landing and navigation | Motion and reduced motion, template selection, mobile menu, tabs, active tool, profile and public overview pages |
| Sign-up and account | Temporary local and simulated hosted accounts, confirmation, resend, recovery, login, plan gates, privacy choices, data export and erasure |
| Enhance CV | PDF/text import, mapped sections, role dates, page length and restoration, partial failures, project save and re-open |
| New résumé | Guided and full editor, sections, template and style selection, portraits, drag-and-drop, paragraphs, PDF and Word export |
| ATS | Free checks, score and target, selected keywords, automatic placements, retry, Apply and Undo. An unsaved Add numbers answer now survives an unrelated contact edit. |
| Search and applications | CV replacement, role, region and filter state, result sorting, attribution, editor handoff, saved applications, project isolation, interview status |
| Cover letter and interview | Sample, explicit generation, retry state, verified paragraphs, project handoff, cover editing, interview preparation and practice |
| Downloads | Compared actual PDFs with browser-rendered pages, text layer, links, portrait and paper size across desktop and phone layouts. Checked free preview restrictions and Word contents. |

The opt-in live OpenAI checks used synthetic data. They covered guided shortening, job matching and clarity, both résumé editors, a QA résumé through sheet, PDF and Word, cover-letter evidence, rewriting one paragraph, German translation and interview questions. The interview check returned nine questions with evidence. The automatic ATS fixture applied eight of eight selected keywords, moved the measured score from 79% to 100%, and returned it to 79% on Undo. These figures describe a single fixture. They are not a forecast of another candidate's match.

Manual letter testing uncovered short drafts, a provider failure, inconsistent punctuation when the letter reused a CV sentence, and a closing pushed onto a second page. The changes pass per-paragraph sizing guidance, allow a bounded second provider attempt for longer manual drafts, preserve the verification window, normalize reused text, and check signature placement for the selected length with the download paginator. The fit check adjusts line spacing within a small interval. The automated test checks one-page output using both browser print and Download PDF. These selected live checks do not establish an AI success rate or a live latency guarantee. On the last live rerun, both letters were validated. The signature baseline was 94.2% on the German full-page letter and 74.4% on the English three-quarter letter. Both print and direct download produced one page, and the test compared both signature positions. Earlier live attempts varied, so continue monitoring verification errors, retries and end-to-end times.

The local preview served the edited files. The initial local suite used a mail sink. The follow-up below tested the deployed staging email flow with the authorized inbox. No push, merge, live charge or production change was made.

## What the capacity test established

| Distinct temporary accounts | HTTP requests | Unexpected failures | Elapsed | Request p50 | Request p95 | Request p99 | Search p95 |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 5,000 | 12,625 | 0 | 84.18 s | 182 ms | 1,020 ms | 1,955 ms | 1,654 ms |
| 10,000 | 25,250 | 0 | 106.49 s | 119 ms | 591 ms | 969 ms | 808 ms |

The test kept **48 user journeys in flight** against a local Worker over loopback HTTP. It used temporary SQLite and simulated job feeds. These are request latencies on a shared laptop. They exclude live API latency and do not predict production throughput. The difference between the waves is not evidence that more users improve response time.

For every 1,000 sessions, 450 opened a private résumé, 450 opened the tracker and 100 searched jobs, opened a résumé and checked activity. All 1,000 read their account. Of the 100 searches, 50 created and saved an application, including 25 that got the expected AI retry state, saved a manual letter and submitted twice to check that only one submission was recorded. No applications left the test worker.

### AI under load

| Synthetic calls per wave | 5,000 | 10,000 |
|---|---:|---:|
| Completed with 48 in flight and higher test-only limits | 5,000 | 10,000 |
| Completed with local release caps and eight in flight | 5,000 | 10,000 |
| Nine simulated calls per identity, completed | 45,000 | 90,000 |
| Limited by a tier or global daily ceiling | 0 | 0 |
| Simultaneous burst accepted by a single isolated runner | 120 | 120 |
| Burst requests returned busy before charging a call | 4,880 | 9,880 |

These are separate simulations with 2 ms provider stubs and an even mix of the three tiers. The queue drained and the next request succeeded. The new defaults allow eight active calls and 32 pending per tier per isolate, with at most five seconds waiting. The service reports a busy state with a retry interval. It cannot provide instant live AI to every caller in a burst.

The two local release files allow 120,000 daily calls total, 120 per account, 80,000 FAST, 80,000 STANDARD and 40,000 PREMIUM. The live limits remain unchanged. The mock workload used three calls per tier per identity. Real model rate limits, retries, cost and task mix can reduce capacity. Paid job search settings are still unlimited in the production file.

### Additional checks on 13 December

| Local workerd accounts | Authenticated reads | In flight | Failures | Elapsed | Request p95 |
|---:|---:|---:|---:|---:|---:|
| 5,000 | 10,000 | 32 | 0 | 117 s | 673 ms |
| 10,000 | 20,000 | 32 | 0 | 172 s | 538 ms |

Each account read its identity and private résumé. The test used the built Worker and a local D1 simulation. A separate disposable Cloudflare EU D1 database held 5,000 then 10,000 synthetic accounts. The global and tier totals matched at 40,060 and 80,120 after preloading 8 calls per account and making 60 additional reservations per wave. There were no mismatched owners. Expiry left 4,500 and 9,000 pages. The temporary database was deleted and its removal verified.

Before launch, use an isolated staging copy with realistic D1 volumes, slow upstreams, quota errors, simultaneous sign-ins, webhook replays, backlogs and a long soak. Measure queue rejection, errors, duplicate writes, isolation, p95 and cost per completed user task. [Cloudflare documents how each D1 database serializes queries and queues excess work](https://developers.cloudflare.com/d1/platform/limits/). Production capacity needs a separate measurement.

## Payments and email

The connected German Stripe account reported enabled charges and payouts, active card payments, and no currently due onboarding requirements. The production webhook was enabled for checkout completion, expiration, delayed success and failure, paid invoices, refunds, and dispute creation, updates and closure. This read-only check did not prove delivery, signature configuration or settlement.

The India configuration returned card, Google Pay and Link. UPI was unavailable. Confirm [Stripe UPI availability](https://docs.stripe.com/payments/upi) and perform a supported sandbox flow before advertising it. Stripe Tax settings were active and the queried account returned no registrations. Compare the configured product tax code with the account default, confirm business status and verify actual obligations by jurisdiction with a tax professional. [Stripe registration guidance](https://docs.stripe.com/tax/registering) explains the separate registration step. This review does not determine that tax is due or that an exemption applies.

Tests covered plan selection for India, Germany, France, the UK, the US and Australia. Simulated signed events exercised invoice ordering, duplicate events, failed receipt delivery, retry, archival and refunds. The corrected US history and archive use the settled amount including tax. Verify live-mode and test-mode secrets, webhook delivery, invoice tax treatment, refunds, disputes and resulting access in staging before launch.

**Real staging Gmail delivery passed** for registration, resend and password reset. Mail arrived from One Platform <notifications@mail.oneplatformcareers.com> with passing SPF and DKIM. The two confirmation links led to staging login and the recovery link opened staging password reset. The disposable account signed in after changing its password. Two Gmail plus-address test accounts were created on staging. They were not removed. The existing staging deployment used the Supabase verification flow. Repeat against the candidate build after an authorized staging deployment because the local confirmation route differs.

Both local DNS and Google Public DNS returned NXDOMAIN for TXT at `_dmarc.mail.oneplatformcareers.com` and `_dmarc.oneplatformcareers.com`. Before bulk delivery, review [Gmail's sender guidelines](https://support.google.com/mail/answer/81126?hl=en) and publish an approved DMARC record. A starting policy for the sending subdomain is `v=DMARC1; p=none` at `_dmarc.mail` in the parent DNS zone. Review aligned authentication and reporting before enforcement. No live DNS was changed. The domain-management request returned 401, leaving forced TLS unverified.

The recovery queue still has eight attempts per 15 minutes, at most 768 retries daily with continuous backlog. This limit concerns delayed privacy mail, separate from immediate delivery. Verify receipt, withdrawal, bounce and suppression handling on staging before launch.

## Privacy and security

The local changes isolate scheduled jobs so failures in one service no longer prevent unrelated expiry and retry work. Expiration runs before privacy mail delivery, malformed rows cannot block the rest of the batch and operator alerts omit the original error payload. Site pages now disable unused camera, microphone, geolocation and embedded object access. Canonical page redirects preserve the site origin. Account responses remain uncacheable. See [OWASP HTTP headers guidance](https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Headers_Cheat_Sheet.html).

The runtime npm advisory check reported zero known findings. Browser tests include account separation, session revocation, paid access, project isolation, data export and deletion. This scope leaves infrastructure access control, secrets, dependency updates, backup restoration and incident response to be verified separately.

Updated English and German notices and the [operating checklist](./PRIVACY-OPERATIONS.md) cover search data, third parties, retention and rights handling. Confirm applicable law by establishment, targeting and processing activity. A billing-country selector alone cannot determine jurisdiction.

| Region | Operational checks before sign-off |
|---|---|
| EU and EEA | Document purposes, lawful bases, processors, cross-border safeguards, retention and exceptions. Exercise identity verification and [individual rights requests](https://commission.europa.eu/law/law-topic/data-protection/information-business-and-organisations/dealing-requests-individuals_en). |
| UK | Test separate [ICO complaint handling](https://ico.org.uk/for-organisations/how-to-deal-with-data-protection-complaints/what-do-we-do-when-we-receive-a-complaint/) and data rights deadlines. Confirm UK transfers and representation if applicable. |
| US | Check individual states, thresholds, notices, rights, opt-outs and appeals. [California guidance](https://cppa.ca.gov/faq.html) is one state example. Review each other served state separately. |
| India | Check the effective dates in the [official DPDP rules](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf) and validate the applicable notice, consent, erasure and grievance process. |
| Australia | Assess applicability of the Privacy Act, cross-border disclosures, incident notification and [complaint handling](https://www.oaic.gov.au/privacy/privacy-complaints/complain-to-an-organisation-or-agency). |

Verify processor agreements and actual settings for Cloudflare, Supabase, OpenAI and any other configured model providers, Stripe, Resend, support mail and job sources. Record retention, deletion propagation, training or sharing settings, subprocessor regions, transfer safeguards and consent where required. Complete a documented access and deletion drill that checks external providers, required financial evidence and backup handling. Legal and operational sign-off remains outstanding. The [evidence review](./PRIVACY-OPERATIONS.md) lists the checks. The local readiness command found 19 outstanding references, including sign-off against this exact build.

## Repeat the checks

Use a local feature checkout with Node, the project dependencies, Microsoft Edge and the Python browser dependencies. The PDF comparison also requires Poppler. The browser runner uses a disposable database. Run one browser suite at a time on machines with limited memory. Keep the optional live flags off for the offline run.

```powershell
node build.mjs
node --test --test-concurrency=2 tests/*.test.mjs
python tests/browser/run_all.py
node scripts/test-local-load.mjs --sessions=5000,10000 --concurrency=48 --mixed
node scripts/ai-capacity-audit.mjs
npm audit --omit=dev --ignore-scripts
```

For intentional, metered synthetic tests only, supply the existing model credentials via a secret store and set a token budget. Run `tests/browser/test_ai_output_quality.py` with `TEST_LIVE_AI_QUALITY=1`, `test_cover_language.py` with `TEST_LIVE_COVER=1`, `test_guided_wording.py` and `test_section_enhancement.py` with `CHECK_LIVE_SECTION_MODEL=1`, `test_qa_cv_review.py` with `TEST_LIVE_QA_CV=1`, and `test_ats_automatic.py --live`. The fitted letter checks used the model selection from the local production configuration. The full language and market benchmark suites were outside this run. No production traffic was generated by the load scripts.

See [AI queue controls and capacity assumptions](./AI-CAPACITY.md) for sizing and alert details.
