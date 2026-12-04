# Data Role Desk hosted pilot

The private Sites pilot runs public employer searches separately from the local Python agent and its database. Enter any job title, choose Germany, the United States, or India, and optionally enter a city or region. Use the 48-hour checkbox when you only want postings with a verified recent timestamp. Search coverage depends on the configured employer boards. Confirmed applications are recorded in the browser on the current device.

`node build.mjs` builds the Worker entry point. The hosted gateway supplies ChatGPT identity for protected routes.

Search returns all matches collected from the configured feeds, across title variants and employer result pages. For providers with paginated search, requests check up to eight pages per employer and identify partial results in the interface. Employer-feed failures are reported independently. Finding a city under a different supported country routes to that country's search while preserving the original title and location.

The private pilot includes Arbeitnow's public Germany feed, with every result linking back to the source. Set `ARBEITNOW_ENABLED=0` for a commercial deployment unless commercial use has been arranged with Arbeitnow. For broader coverage, set the relevant country-specific Jooble secrets `JOOBLE_DE_KEY`, `JOOBLE_US_KEY`, and `JOOBLE_IN_KEY`. Jooble sends last-updated dates rather than publication timestamps, so those results are omitted when the verified 48-hour filter is enabled. Searches cover the connected sources and the pages those providers make available.

## Billing and drafting

Set `STRIPE_SECRET_KEY` to a Stripe test secret and `STRIPE_PRICE_ID` to an active monthly test price on the same Stripe account. Enable Stripe's customer portal in test mode to exercise subscription management. The pilot intentionally rejects live Stripe keys. A signed-in subscriber is matched to a server-side Stripe subscription by a hash of the Sites account ID. Stripe's search index can take time to reflect a new subscription and is unavailable for Stripe merchants in India. Checkout does not accept a price supplied by the browser.

For local development use the Python agent and local Ollama. The hosted Worker cannot reach Ollama on a laptop's localhost. A hosted Ollama pilot can use `OLLAMA_BASE_URL`, `OLLAMA_TOKEN` and optionally `OLLAMA_MODEL`.

For commercialization, set `DRAFT_PROVIDER=api` along with `MODEL_API_BASE_URL` (including its API prefix, such as `/v1`), `MODEL_API_KEY`, and `MODEL_API_MODEL`. Select a proprietary model that supports the Chat Completions interface with strict JSON schema output. The Worker sends only the application text that a subscriber submits and does not persist it. The provider and model can be changed through server configuration without changing the app.

To sell the product, the private pilot needs a public customer access decision, live billing and entitlement lifecycle verification, rate and usage limits for hosted inference, and durable account-owned application records. Application submission remains on the employer site.
