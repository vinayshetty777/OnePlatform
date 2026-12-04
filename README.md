# Data Role Desk hosted pilot

The private Sites pilot runs public employer searches separately from the local Python agent and its database. Enter any job title and choose Germany, cross-border remote, or Bengaluru. Search coverage depends on the configured employer boards. The app never uses the operator's LinkedIn session or résumé. Confirmed applications are recorded in the browser on the current device.

`node build.mjs` builds the Worker entry point. The hosted gateway supplies ChatGPT identity for protected routes.

## Billing and drafting

Set `STRIPE_SECRET_KEY` to a Stripe test secret and `STRIPE_PRICE_ID` to an active monthly test price on the same Stripe account. Enable Stripe's customer portal in test mode to exercise subscription management. The pilot intentionally rejects live Stripe keys. A signed-in subscriber is matched to a server-side Stripe subscription by a hash of the Sites account ID. Stripe's search index can take time to reflect a new subscription and is unavailable for Stripe merchants in India. Checkout does not accept a price supplied by the browser.

For hosted tailoring, set `OLLAMA_BASE_URL` to an HTTPS Ollama-compatible service behind bearer authentication and configure `OLLAMA_TOKEN` and optionally `OLLAMA_MODEL`. Ollama on a laptop's localhost cannot be reached by the hosted Worker. The app passes only the résumé and job text that a subscriber submits, and does not persist them.

To sell the product, the private pilot needs a public customer access decision, live billing and entitlement lifecycle verification, rate and usage limits for hosted inference, and durable account-owned application records. Application submission remains on the employer site.
