# One Platform prepaid Pro access

ATS score checks are unlimited before and after registration. Free accounts get one tailored résumé preview each. PDF and Word downloads require Pro. One successful AI Job Search per registered account shows up to five matching jobs. Empty searches and errors leave it available. Results can be reopened for six hours. Additional searches, more results, the detailed ATS workspace, generating an ATS-friendly resume, document builders, project tools and interview preparation require active Pro access. Profile, account data export and billing remain available.

Members can share the link or code under Profile → Refer friends. Once seven different new friends register with it and verify their email addresses, the inviter earns one calendar month of Pro. Each account can earn this once. The month extends existing Pro access or starts at the seventh verification. This reward requires no checkout, creates no payment or invoice and does not renew.

The EUR schedule applies to new checkouts and extensions when `EUR_CHRISTMAS_2026=1`. The Christmas offer runs from 16 through 26 December 2026 in Berlin. At 00:00 on 27 December the new standard prices take effect automatically. Crossed-out prices are labelled with their future start date. Keep the setting enabled after the offer until the new rates become the base catalog. With the setting disabled the previous EUR catalog applies. Already created Stripe sessions keep their original totals.

| Billing country | Term | Monthly equivalent | One payment |
| --- | ---: | ---: | ---: |
| India | 1 week | — | INR 169 |
| India | 1 month | INR 459 | INR 459 |
| India | 3 months | INR 379 | INR 1,137 |
| India | 6 months | INR 349 | INR 2,094 |
| Germany and other EUR markets | 1 week | — | EUR 3.99 |
| EUR Christmas offer | 1 month | EUR 14.99 | EUR 14.99 |
| EUR Christmas offer | 3 months | EUR 11.99 | EUR 35.97 |
| EUR Christmas offer | 6 months | EUR 9.99 | EUR 59.94 |
| EUR from 27 December | 1 month | EUR 24.99 | EUR 24.99 |
| EUR from 27 December | 3 months | EUR 21.99 | EUR 65.97 |
| EUR from 27 December | 6 months | EUR 19.00 | EUR 114.00 |

EUR passes and extensions accept [Stripe promotion codes](https://docs.stripe.com/payments/checkout/discounts?ui=full-page) in hosted Checkout. Create a coupon and a customer-facing promotion code in the appropriate Stripe account and mode. Use a percentage or an EUR fixed discount. The passes use inline product data, so avoid restrictions tied to a separate Stripe product ID. Set redemption limits and expiry in Stripe. The Christmas rate is the Stripe line item price. Existing promotion codes can still apply to that price. A fully discounted pass still requires a verified completed session. The order retains its original price and the receipt uses the final total.

Weekly passes add seven full days in UTC. Monthly passes add calendar months. An active pass extends from its existing expiry. Both the order and finance databases store the original term and amount. Apply `drizzle/0036_weekly_pass.sql` and `finance-migrations/0003_weekly_pass.sql` before releasing this catalog.

The United States has a USD 19.99 one-month pass, with applicable sales tax added at checkout. The United Kingdom and Australia have one-month passes at GBP 16.99 and AUD 29.99, including applicable tax. Other supported markets keep the German EUR terms. Non-India Checkout uses Stripe’s dynamic payment methods. Stripe displays eligible wallets, Klarna, cards and local methods according to the order, location and device. A Wise-issued debit card uses the card option. India has its own payment configuration.

```mermaid
flowchart TD
    A["Choose billing country and term"] --> B{"Country"}
    B -->|India| C["INR checkout via Stripe or approved Razorpay"]
    B -->|Germany| D["Stripe one-time Checkout in EUR"]
    C --> E["Verify payment with provider"]
    D --> E
    E --> F["Record purchase once in D1"]
    F --> G["Enable Pro through the end of the purchased term"]
    G --> H["At expiry, restore remaining Free allowance"]
```

The monthly equivalent is for comparison. Each checkout requests the full term amount. A new purchase is needed after expiration. The server selects the price from the catalog. A browser return and a signed payment webhook can each confirm the same purchase. Repeated notifications leave its start date intact. Existing recurring Stripe pilot subscribers keep their existing access and portal.

## Local development

Run `node build.mjs` and `node preview.mjs --cv --mail-sink`. Sign in and open `/plans`. The preview applies its local SQLite migration on startup. The explicit `--pro-preview` option enables the existing paid-tool development shortcut.

Use Stripe test credentials in the ignored local environment file. India and Germany share `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and the `/api/webhooks/stripe` endpoint. Select India on a free account to test the INR checkout. Local checkout uses the sandbox with the same prices as production.

Production requests tax-inclusive Stripe Checkout with a full billing address. The seller has confirmed that no VAT, GST or commercial register entries are active as of 8 December 2026. Tax registrations, live payout status and country-specific release decisions are tracked separately. See [paid launch operations](LAUNCH-OPERATIONS.md).

## Production checkout for Germany and India

The `one-platform-production` Worker serves `app.oneplatformcareers.com` and uses its own EU D1 database. Its production configuration selects live mode. While launch is closed, the public can view the launch page and the privacy notice. The signed Stripe webhook is reachable before opening registration.

1. Activate the live Stripe account and verify that card payments and payouts are enabled. Confirm the seller details, tax treatment of the listed totals and customer terms in the live account.
2. In [Stripe Workbench](https://dashboard.stripe.com/workbench/webhooks), add the live destination `https://app.oneplatformcareers.com/api/webhooks/stripe`. Select `checkout.session.completed`, `checkout.session.async_payment_succeeded` and `charge.refunded`. The app grants access after Stripe confirms a paid session with the expected order, amount and currency. A full refund removes the affected pass. A partial refund leaves its term active.
3. Use Cloudflare Worker secrets for `STRIPE_SECRET_KEY` (live server key with access to create and retrieve Checkout Sessions) and `STRIPE_WEBHOOK_SECRET` (signing secret for this exact destination). For example, run `npx wrangler secret put STRIPE_WEBHOOK_SECRET --config wrangler.production.jsonc` and enter the value at the hidden prompt. The prepaid flow creates prices inline.
4. Configure production Supabase, including its confirmation email, 30-minute verification window, app redirect and account-deletion credentials. Supply production mail, model and search credentials in the production Worker. Verify the customer journey on a test deployment.
5. Apply D1 migrations with `npx wrangler d1 migrations apply one-platform-production --remote --config wrangler.production.jsonc`. When ready to admit customers, add `"PUBLIC_LAUNCH":"open"` in the production configuration's `vars` and deploy with `npx wrangler deploy --config wrangler.production.jsonc`. Check the first genuine customer's order against its Stripe event, Pro access and receipt.

Stripe remains the default. Migration 0021 preserves each order’s processor. Production recognizes only live orders.

### Optional Razorpay checkout for India

1. Request [cross-border onboarding](https://razorpay.com/accept-international-payments-from-india/) for the German business. Get written confirmation that the legal form, career software, INR Standard Payment Links, UPI and settlement currency are supported. Confirm required buyer fields, tax collection and invoicing, refunds, fees, payment data transfers, retention and terms before activation. A domestic Indian account is a different product.
2. Use test credentials from the Razorpay dashboard in the active checkout’s ignored `.env.local`. Set `INDIA_PAYMENT_PROVIDER=razorpay`, `RAZORPAY_KEY_ID` (rzp_test_…), `RAZORPAY_KEY_SECRET`, `RAZORPAY_ACCOUNT_ID` (acc_…) and a separate random `RAZORPAY_WEBHOOK_SECRET`. Restart preview. Preview stays in test mode. Never paste secrets into a public file, browser script or support request.
3. For hosted testing, configure the [webhook](https://razorpay.com/docs/webhooks/) on the matching HTTPS test origin at `/api/webhooks/razorpay` with that secret. Subscribe to `payment_link.paid`, `refund.processed`, and `payment.dispute.created`, `.action_required`, `.under_review`, `.won`, `.lost`, `.closed` under payment.dispute. A local loopback URL is not accessible to Razorpay. Verify genuine sandbox callbacks, lost redirects, duplicate delivery, refund and dispute handling before enabling live checkout.
4. Only registered India accounts see Razorpay. They pay the existing full INR total on a [standard hosted link](https://razorpay.com/docs/api/payments/payment-links/create-standard/). Razorpay decides which methods are eligible. Stripe card checkout remains a separate choice when configured. Retry the same attempt if opening a link failed. Never start a second payment when confirmation is pending.
5. The app verifies the link, capture, amount, reference, currency and refund status on the server. It stores the payment ID in the existing unique intent field and sends its own pass confirmation. It archives gross payment and adjustment evidence. Stripe Tax and Stripe invoice PDFs only apply to Stripe orders. Arrange and verify separate India tax, invoice issuance and document archiving before live approval.
6. Only after these checks, provision distinct live secrets and account ID, the EU finance binding, the shared live mode (`STRIPE_MODE=live`), exact `STRIPE_LIVE_ORIGIN` and `RAZORPAY_LIVE_APPROVED=1` on the hosted Worker. Use the same webhook path in live mode with its own secret. New purchases default to Stripe if the configuration is incomplete. To roll back, change `INDIA_PAYMENT_PROVIDER` to `stripe`. Retain the Razorpay credentials and webhook for earlier purchases, pending links, refunds, disputes and account erasure.

### Stripe UPI for India

Create a separate payment method configuration in the matching Stripe account and mode. Enable card and UPI, verify both show as available, then set `STRIPE_INDIA_UPI_CONFIGURATION` to that configuration’s `pmc_…` ID. For local testing, put the sandbox ID in the ignored `.env.local`. For release, use the live configuration ID on the production Worker. With the setting omitted, India uses its existing card checkout.

The customer’s registered country controls eligibility. India purchases request one prepaid INR charge. Stripe presents eligible UPI apps on mobile, including PhonePe where available, and a scannable QR code on desktop. The existing Stripe payment verification, receipt, refund and access handling applies. Removing the setting returns new India sessions to the default card configuration. [Stripe UPI payments](https://docs.stripe.com/payments/upi)
