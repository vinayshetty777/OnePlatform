# One Platform prepaid Pro access

A signed-in Free account receives three lifetime ATS score checks. A successful score consumes one check. Invalid uploads and retries of a completed request consume no additional checks. Job search, the detailed ATS workspace, generating an ATS-friendly resume, document builders, project tools and interview preparation require active Pro access. Profile, account data export and billing remain available.

| Billing country | Term | Monthly equivalent | One payment |
| --- | ---: | ---: | ---: |
| India | 1 month | INR 399 | INR 399 |
| India | 4 months | INR 349 | INR 1,396 |
| India | 8 months | INR 319 | INR 2,552 |
| India | 12 months | INR 299 | INR 3,588 |
| Germany | 1 month | EUR 19.99 | EUR 19.99 |
| Germany | 4 months | EUR 17.99 | EUR 71.96 |
| Germany | 6 months | EUR 14.99 | EUR 89.94 |
| Germany | 12 months | EUR 12.99 | EUR 155.88 |

```mermaid
flowchart TD
    A["Choose billing country and term"] --> B{"Country"}
    B -->|India| C["Razorpay payment link in INR"]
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

Use test credentials in the ignored local environment file. Germany uses `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` with `checkout.session.completed` at `/api/webhooks/stripe`. India uses `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` with `payment_link.paid` at `/api/webhooks/razorpay`. Only test payment keys are accepted in this implementation. A signed-in return to the purchaser's order also checks provider payment status. Apply migration 0011 before any future hosted release.
