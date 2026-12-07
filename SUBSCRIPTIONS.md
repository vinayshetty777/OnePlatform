# One Platform subscriptions for India and Germany

## Proposed launch model

Give each account a Free plan and offer one monthly Pro upgrade. Both markets get the same features. Use separate INR and EUR prices so prices can be set independently. A user living in India can search German jobs while paying the Indian price. Ask for the billing country on upgrade and validate it against the checkout billing details.

```mermaid
flowchart TD
    A["Signed-in Free user chooses Pro"] --> B{"Billing country"}
    B -->|India| C["Monthly price in INR"]
    B -->|Germany| D["Monthly price in EUR"]
    C --> E["Razorpay subscription checkout"]
    D --> F["Stripe subscription checkout"]
    E --> G["Worker verifies provider payment event"]
    F --> G
    G --> H["D1 records plan, payment state and paid-through date"]
    H --> I["Paid features check account access"]
    H --> J["Profile shows plan, renewal and cancellation"]
    J --> K["Manage subscription with its original provider"]
    K --> G
```

| Plan | Proposed experience |
| --- | --- |
| Free | Search jobs, build a résumé manually, access saved work and try the ATS checker. |
| Pro monthly | Includes Free plus AI résumé tailoring, cover letters and interview guides. Set a monthly AI allowance after measuring generation costs. Show remaining usage before generation. |

## How to implement it

1. **Catalog and checkout.** Store a market offer keyed by billing country, plan, currency, interval and price version. Map each offer to its provider price or plan ID. Resolve the amount on the server. Confirm merchant eligibility, payment methods, tax treatment and invoice configuration before enabling a market. The India proposal uses Razorpay Subscriptions, which supports UPI AutoPay. [Razorpay Subscriptions](https://razorpay.com/docs/payments/subscriptions/)
2. **Payment confirmation.** Create one pending checkout per account and offer. After the customer returns, display payment status from the app. A signed provider event confirming a paid billing period opens access. Verify the event against the account, expected provider subscription, price and currency. Store provider identifiers for customer support and reconciliation. [Stripe subscription webhooks](https://docs.stripe.com/billing/subscriptions/webhooks)
3. **Access and renewals.** Store the subscription, provider account reference, paid-through date and scheduled cancellation in D1. Deduplicate events by provider and event ID in the same transaction as the update. Reconcile delayed or out-of-order events against the provider by subscription ID. A successful renewal extends access. A failed renewal prompts payment recovery. Scheduled cancellation preserves access through the paid period, then returns the account to Free with its saved work.
4. **Existing pilot.** The current Worker uses a single monthly Stripe price, searches Stripe on access checks and requires an active subscription to open its portal. Migrate existing test subscriptions by provider ID, compare access decisions, then switch checks to D1. Allow an account with a failed payment to open billing and recover. Stripe documents delayed search visibility and excludes India-based merchant accounts from its Search API. [Stripe Search limitations](https://docs.stripe.com/search)
5. **Local acceptance tests.** Simulate both currencies, repeated checkout clicks, success before webhook delivery, duplicate and reordered events, a failed renewal followed by recovery, and cancellation at period end. Check that viewing saved projects remains possible after expiry and that changing job-search country never changes billing.
6. **Expansion.** Add each new market as a catalog entry. Reuse an existing payment provider when it supports that merchant, currency and recurring payment method. Keep the same subscription states and feature checks across markets.

Actual prices, Pro usage limits and merchant onboarding are open launch decisions. This is a local design proposal.
