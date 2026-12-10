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

The live Stripe account showed Deutsche Bank as the default EUR payout destination on an automatic weekly schedule, with no completed payouts. Its Tax dashboard showed no live transactions. The seller reported no existing registrations. The Germany one-month checkout was exercised in Stripe sandbox at EUR 22.99 with an inclusive price and automatic tax enabled. It expired without a charge. Paid registration and checkout remain closed.

The production support form sent a synthetic privacy request through the public support address. The matching reference `e754128d26d5a92f992b` arrived in the verified destination inbox. Cloudflare Email Routing has one active support rule, with catch-all disabled. The production email webhook accepted a signed test and rejected an unsigned request. The service monitoring trigger runs every 15 minutes. Track the first real provider failure or delivery delay separately.

## Service controls

Apply the global accounts migration and then `0023_service_operations.sql` before installing the matching Worker. Use the existing production launch gate during verification. Apply migration `0026_resume_previews.sql` before releasing the free résumé preview. The configured daily ceilings are 4,000 model calls across the platform, 60 model calls per account and 100 paid job-provider calls across all users, reset at midnight UTC. A request can use several calls. The ceilings count outbound attempts and are not monetary budgets. Set account-level spend alerts in vendor consoles for charges outside this Worker.

The 15-minute cron delivers pending operator alerts, retries withdrawal acknowledgements, checks unpaid Stripe sessions with a stored session ID for seven days, and retries pending receipts. Alert emails summarize a failure category and time window. Use `OPS_ALERT_EMAIL` for the monitored operator mailbox; it defaults to company support. Workers Logs provide a second place to check when email itself fails. Look up individual billing exceptions in Stripe Workbench by order reference and reconcile with D1 before making a manual decision. Do not copy résumé contents, bank details or provider keys into incident records.

Register the HTTPS endpoint `/api/webhooks/resend` on the sending domain's Resend account for `email.bounced`, `email.failed`, `email.suppressed` and `email.delivery_delayed`. Store the endpoint's signing secret as `RESEND_WEBHOOK_SECRET`. An accepted Resend API submission is separate from recipient-server delivery and from a message found in the forwarded inbox. Test support using a unique reference and check that same reference in the destination mailbox. [Resend events](https://resend.com/docs/dashboard/webhooks/event-types).

## Processor verification

| Provider | Deployment evidence to retain privately |
| --- | --- |
| Cloudflare | The production Worker declares an EU-jurisdiction D1 binding. Verify the actual database, separate edge processing, logging settings, access roles and recovery retention. [D1 location](https://developers.cloudflare.com/d1/configuration/data-location/). |
| Supabase | Hosted authentication sends registration, verification and reset data. Check the live project's region, SMTP sender, auth logs, deletion capability and signed agreement. [Supabase DPA](https://supabase.com/dpa). |
| OpenAI | Hosted drafting uses chat completions with storage disabled. Check organization-specific abuse-log retention, region and transfer terms. Document content, including user-entered personal data, may be sent for the requested feature. [OpenAI data controls](https://platform.openai.com/docs/guides/your-data). |
| Resend | Sends transactional content, including support inquiries and withdrawal declarations, and processes recipient and delivery events. Check domain verification, forwarding, delivery-event retention and contractual terms. [Resend DPA](https://resend.com/legal/dpa). |
| Google (Gmail) | The public support address forwards to a Gmail inbox. Verify who can access that inbox, the applicable agreement, transfer safeguards and a mailbox deletion schedule for completed cases before opening paid access. |
| Stripe | Handles payment details, billing address, payment events and tax calculations. Record the applicable controller and processor roles, retention, transfer terms and registrations for the actual account. [Stripe DPA](https://stripe.com/legal/dpa). |

Use a signed-out browser to check the seller notice, terms and withdrawal form. Submit a synthetic declaration in staging and verify the customer acknowledgement and support copy. Assign an operator to monitor withdrawals and complete valid refunds through the original payment method.
