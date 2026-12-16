# Paid launch operations

## Billing countries and tax

The seller is based in Berlin. The checkout requests a billing address, uses inclusive prices and Stripe Tax when `STRIPE_AUTOMATIC_TAX=1`. Its consumer SaaS product code is `txcd_10103000`. The chosen profile country selects the offer. Actual customer location, seller status, registrations and sales determine tax treatment. A zero tax result can also mean a missing registration. Review Stripe Tax locations and run a test using a billing address in each approved market before taking orders.

| Market | Decision to record with the seller or tax adviser |
| --- | --- |
| Germany | Confirm seller identity, business registration where applicable, VAT status (including any small-business exemption), invoicing and applicable identifiers before publishing the seller details. |
| Other EU consumers | Check the place-of-supply rules for electronic services, eligibility for the cross-border threshold or SME scheme, and whether to use the Union One Stop Shop to report destination VAT. [European Commission on OSS](https://vat-one-stop-shop.ec.europa.eu/one-stop-shop_en) and [the SME scheme](https://sme-vat-rules.ec.europa.eu/index_en). |
| India | Determine whether the consumer service qualifies as OIDAR supplied by a non-resident to a non-taxable online recipient. Check registration, collection, invoicing and filing before the first taxable sale. [CBIC registration rules](https://cbic-gst.gov.in/gst-registration-rules.html). |
| United States | Review the taxability of personal-use SaaS and physical or economic nexus state by state against actual sales. [State-specific Stripe Tax guidance](https://docs.stripe.com/tax/supported-countries/united-states). |
| UK and additional countries | Review non-resident digital-service rules before marketing in each country. For example, the UK has specific rules for digital services supplied to private consumers. Record effective dates, registrations, exemptions and a review owner. [HMRC guidance](https://www.gov.uk/guidance/the-vat-rules-if-you-supply-digital-services-to-private-consumers) and [Stripe supported locations](https://docs.stripe.com/tax/supported-countries). |

Use the live account to check enabled payouts, the German payout destination and a successful payout if one has occurred. Verify tax registrations with the seller's records. Maintain a separate financial archive for statutory records and refund decisions. Checkout flags do not register a business or file a return.

## Verification on 8 December 2026

The live Stripe account showed Deutsche Bank as the default EUR payout destination on an automatic weekly schedule, with no completed payouts. Its Tax dashboard showed no live transactions. The seller reported no existing registrations. The proposed German catalog includes a seven-day pass at EUR 6.99 and a one-month pass at EUR 19.99. The earlier sandbox run used the previous catalog. Recheck the current amount and automatic tax before launch. It expired without a charge. Paid registration and checkout remain closed.

The production support form sent a synthetic privacy request through the public support address. The matching reference `e754128d26d5a92f992b` arrived in the verified destination inbox. Cloudflare Email Routing has one active support rule, with catch-all disabled. The production email webhook accepted a signed test and rejected an unsigned request. The service monitoring trigger runs every 15 minutes. Track the first real provider failure or delivery delay separately.

## Service controls

Apply the global accounts migration and then `0023_service_operations.sql` before installing the matching Worker. Use the existing production launch gate during verification. Apply migration `0026_resume_previews.sql` before releasing the free résumé preview. Local release files allow 120,000 daily model calls across the platform and 120 per account, reset at midnight UTC. Verify effective provider limits separately. Run `node scripts/release-readiness.mjs` and review [evidence requirements](./PRIVACY-OPERATIONS.md) before rollout.

### Spending controls for the first 100 users

Before routing traffic, apply migrations through `0037_recovered_timeouts.sql` on the application database and `0003_weekly_pass.sql` on the finance database. Confirm the working queue binding for queued drafts. Verify the candidate version contains the new code, [provider limits](./JOB-SOURCES.md#first-100-users) and all three encrypted bindings `THEIRSTACK_API_KEY`, `JSEARCH_API_KEY` and `FANTASTIC_JOBS_API_KEY`. A version created solely to stage secrets retains the earlier code and settings.

The tier error rate excludes only timeouts recovered by a verified retry or fallback within the same request. The operator snapshot reports recovered attempts separately. All attempts still count for latency, usage and spend.

The Worker caps estimated AI usage at US$5 per UTC day and US$100 per UTC calendar month. Job providers use call and job-credit limits. Check provider invoices and configure vendor alerts separately for other applications, subscription fees and differences in billing periods. With `OPS_MONITORING=1`, the 15-minute maintenance task delivers queued threshold alerts to `OPS_ALERT_EMAIL` or the support mailbox. Check for the highest crossed threshold at 70%, 85%, 95% or 100% in each window and verify delivery in staging before launch.

The 15-minute cron delivers pending operator alerts, retries withdrawal acknowledgements, checks unpaid Stripe sessions with a stored session ID for seven days, and retries pending receipts. Alert emails summarize a failure category and time window. Use `OPS_ALERT_EMAIL` for the monitored operator mailbox; it defaults to company support. Workers Logs provide a second place to check when email itself fails. Look up individual billing exceptions in Stripe Workbench by order reference and reconcile with D1 before making a manual decision. Do not copy résumé contents, bank details or provider keys into incident records.

Register the HTTPS endpoint `/api/webhooks/resend` on the sending domain's Resend account for `email.bounced`, `email.failed`, `email.suppressed` and `email.delivery_delayed`. Store the endpoint's signing secret as `RESEND_WEBHOOK_SECRET`. An accepted Resend API submission is separate from recipient-server delivery and from a message found in the forwarded inbox. Test support using a unique reference and check that same reference in the destination mailbox. [Resend events](https://resend.com/docs/dashboard/webhooks/event-types).

## Processor verification

| Provider | Deployment evidence to retain privately |
| --- | --- |
| Cloudflare | The production Worker declares an EU-jurisdiction D1 binding. Verify the actual database, separate edge processing, logging settings, access roles and recovery retention. [D1 location](https://developers.cloudflare.com/d1/configuration/data-location/). |
| Supabase | Hosted authentication sends registration, verification and reset data. Check the live project's region, SMTP sender, auth logs, deletion capability and signed agreement. [Supabase DPA](https://supabase.com/dpa). |
| OpenAI | Hosted drafting uses chat completions with storage disabled. Check organization-specific abuse-log retention, region and transfer terms. Document content, including user-entered personal data, may be sent for the requested feature. [OpenAI data controls](https://platform.openai.com/docs/guides/your-data). |
| Resend | Sends transactional content, including support inquiries and withdrawal declarations, and processes recipient and delivery events. Check domain verification, forwarding, delivery-event retention and contractual terms. [Resend DPA](https://resend.com/legal/dpa). |
| Google (Gmail) | Google Workspace receives support mail directly. Include historical messages in the former Gmail inbox in rights and retention reviews. Verify who can access that inbox, the applicable agreement, transfer safeguards and a mailbox deletion schedule for completed cases before opening paid access. |
| Stripe | Handles payment details, billing address, payment events and tax calculations. Record the applicable controller and processor roles, retention, transfer terms and registrations for the actual account. [Stripe DPA](https://stripe.com/legal/dpa). |

Use a signed-out browser to check the seller notice, terms and withdrawal form. Submit a synthetic declaration in staging and verify the customer acknowledgement and support copy. Assign an operator to monitor withdrawals and complete valid refunds through the original payment method.


## Résumé edit verification metrics

The Worker logs elapsed review time and edit count under `resume_edit_review`, and the model plus provider-reported token counts under `resume_edit_tokens`. These events contain no résumé text, job text or account identifiers. The optional Worker settings `AI_INPUT_USD_PER_MILLION` and `AI_OUTPUT_USD_PER_MILLION` add an estimated dollar cost using the configured model rates. Compare aggregate elapsed time and token spend by model before and after deployment.

## Market-specific checkout verification

Run the main D1 migrations before deploying a Worker that records `charged_amount`. The catalog uses the example one-month rates of USD 19.99, GBP 16.99 and AUD 29.99. Existing India and euro-market terms retain their prices. U.S. Checkout sends an exclusive price when Stripe Tax is enabled and verifies the pre-tax subtotal, calculated tax and actual charge separately. UK and AU Checkout use inclusive tax behavior. Existing invoice and payment archives keep their original currency and amount.

- **United States.** Confirm taxability for this product and track sales against the applicable nexus and registration rules in each state before collecting tax. There is no single nationwide threshold. [Remote Seller State Guidance](https://www.streamlinedsalestax.org/for-businesses/remote-seller-faqs/remote-seller-state-guidance)
- **Australia.** Confirm whether Australian consumer sales count toward the A$75,000 registration threshold and what records substantiate B2B treatment. [ATO guidance for overseas suppliers](https://www.ato.gov.au/businesses-and-organisations/international-tax-for-business/gst-for-non-resident-businesses/how-to-charge-gst)
- **United Kingdom.** Check the digital services classification and non-established seller registration rules before marketing or charging UK VAT. [HMRC digital services guidance](https://www.gov.uk/guidance/the-vat-rules-if-you-supply-digital-services-to-private-consumers) · [VAT registration](https://www.gov.uk/register-for-vat)
- **Payment methods.** Use Stripe dynamic Checkout and verify eligible Apple Pay, Google Pay, Klarna, SEPA, iDEAL and Bancontact in test sessions by country and currency. Optional `STRIPE_PAYMENT_CONFIGURATION_US`, `_GB`, `_AU`, `_DE` and `_INTL` values point to configurations verified in that Stripe account. Afterpay/Clearpay is unavailable on the German account under Stripe's published business-location requirements. [Stripe dynamic methods](https://docs.stripe.com/payments/payment-methods/dynamic-payment-methods) · [iDEAL to Wero migration](https://support.stripe.com/questions/ideal-to-wero-migration?locale=en-GB) · [Afterpay and Clearpay eligibility](https://docs.stripe.com/payments/afterpay-clearpay)
- **Job providers.** Check the provider agreement and actual country-level returns before launching campaigns. Existing city data covers GB, AU, FR, NL, ES, IT, IE, AT and CH. Google Jobs supplies broader results, including possible SEEK listings when returned. Jooble integration uses `JOOBLE_DE_KEY`, `JOOBLE_US_KEY`, `JOOBLE_IN_KEY`, `JOOBLE_GB_KEY`, `JOOBLE_AU_KEY`, `JOOBLE_FR_KEY`, `JOOBLE_NL_KEY`, `JOOBLE_ES_KEY`, `JOOBLE_IT_KEY`, `JOOBLE_IE_KEY`, `JOOBLE_AT_KEY`, and `JOOBLE_CH_KEY`. [Adzuna API and terms](https://developer.adzuna.com/docs/terms_of_service)

Apply D1 migration `0031_ai_model_attempt_tasks.sql` before releasing task-level telemetry. FAST serves evidence and classification, STANDARD serves structured transformations and section drafts, and PREMIUM serves explicit letter drafts, interviews and upgrades. Review-only changes remain separately controllable via `AI_EDIT_EVIDENCE=0`. Use the routing table and environment names in the [README](README.md#drafting-model-router).

Confirm model access and token/request limits on the production key for every configured model, including fallbacks and any separate Anthropic credential. Preview and production set `AI_MODEL_STANDARD=gpt-6-luna`. Each `AI_PRICE_<MODEL>_IN`, `_OUT` and `_CACHED` value cites the public Standard API rate verified on 2026-12-10. Account rates remain unverified. Compare equally priced builds and recheck rates separately from model availability.

`resume_edit_tokens` records each upstream attempt. `ai_model_escalation` records escalation reasons. The editor emits `first_cv`, `tailoring`, `cover_letter`, and `build` events. Use `stageMs` on `tailoring` for tailoring p95 and `elapsedMs` on `build` for CV build p95. Use the latest of `build` and `cover_letter` for end-to-end spend because the letter can finish later. Import work triggered before clicking Build is recorded separately. Correlate by the random build ID, which carries no account or document identity. Attempt metrics expire after seven days.

The 15-minute maintenance job checks tier error rates above 2% and attempt p95 above 15 seconds for FAST/STANDARD or 25 seconds for PREMIUM. Alerts are rate-limited per tier and event. The existing 60-second slow-build alert retains its ten-minute per-account window. Before launch, run `tests/browser/test_live_build_timing.py` with `TEST_LIVE_BUILD_TIMING=1`, `TEST_LIVE_ROUTER_ACCEPTANCE=1`, `AI_TEST_MODEL_METRICS=1` and `AI_TEST_MATCH_PRODUCTION=1`. Check the import status for each cold build. Re-run with `AI_TEST_ALL_PREMIUM=1` for the cost baseline and with `TEST_LIVE_PREMIUM_429=1` to exercise the configured fallback with synthetic inputs.

Run the [daily model cost query](scripts/ai-model-cost.sql) in the Cloudflare dashboard or with an operator CLI session. The seven-day report groups attempts by UTC day, tier, model and task. It includes priced calls and the shares of escalated and fallback attempts. Earlier attempts appear under the unknown task.
