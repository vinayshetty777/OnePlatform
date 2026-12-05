# Data Role Desk hosted pilot

The private Sites pilot runs public employer searches separately from the local Python agent and its database. Enter any job title, choose Germany, the United States, or India, and optionally enter a city or region. Use the 48-hour checkbox when you only want postings with a verified recent timestamp. Search coverage depends on the configured employer boards. Confirmed applications are recorded in the browser used with the signed-in account.

The email login and registration flow uses Supabase Auth. The Worker sends credentials to that provider and does not store passwords. Verified provider accounts get a D1 profile and an eight-hour browser session. Existing ChatGPT-based accounts are separate and are not linked by email.

To enable email authentication, configure a Supabase project with email signups and email confirmation enabled. Set the project Site URL to the hosted app, allow the app's `/login` redirect, and configure email delivery for the intended audience. Add the project URL as `SUPABASE_URL` and its publishable key as `SUPABASE_PUBLISHABLE_KEY` in Sites runtime settings. The normal login page requires a public Site entry point while job search, billing, and account data stay protected by the app session. Test signup, confirmation, login, and logout before switching the Site audience.

`node build.mjs` builds the Worker entry point.

Run `node build.mjs` and then `node preview.mjs` from this folder to preview the welcome, login, and registration pages on `http://127.0.0.1:8766/`. This preview disables submissions and needs no credentials.

Search returns all matches collected from the configured feeds, across title variants and employer result pages. Filters for work mode, employment type, seniority, company and source operate on the fetched results, along with relevance and newest-first sorting. Missing posting attributes are available under Unspecified. For providers with paginated search, requests check up to eight pages per employer and identify partial results in the interface. Employer-feed failures are reported independently. Finding a city under a different supported country routes to that country's search while preserving the original title and location.

The private pilot includes Arbeitnow's public Germany feed, with every result linking back to the source. Set `ARBEITNOW_ENABLED=0` for a commercial deployment unless commercial use has been arranged with Arbeitnow. For broader coverage, set the relevant country-specific Jooble secrets `JOOBLE_DE_KEY`, `JOOBLE_US_KEY`, and `JOOBLE_IN_KEY`. Jooble sends last-updated dates rather than publication timestamps, so those results are omitted when the verified 48-hour filter is enabled. Searches cover the connected sources and the pages those providers make available.

## India sources

The India search includes the public Greenhouse, Lever, Ashby, SmartRecruiters and Workday career feeds. Razorpay, CRED, Groww, Paytm Payments Services, Acceldata, Gushwork and Sprinto are among the configured employers.

The following integrations use official provider APIs. Set the required values as hosted runtime secrets to enable each one independently.

| Provider | Required settings |
| --- | --- |
| Adzuna India | `ADZUNA_APP_ID`, `ADZUNA_APP_KEY` |
| JSearch via RapidAPI | `JSEARCH_API_KEY` |
| Naukri via SearchApi | `SEARCHAPI_API_KEY` |
| TheirStack | `THEIRSTACK_API_KEY` |

India aggregators use up to three pages per search, except JSearch, which defaults to five. Set `JSEARCH_MAX_PAGES` to an integer from 1 to 8. JSearch counts each fetched page against the provider account. Identical recent queries can reuse the edge cache for up to five minutes where supported. The interface reports partial results when more pages are available. Employer postings are preferred when a company, title and city match across feeds. Alternate source links are kept, along with available salary, experience and skills. NCS and direct site scrapers are outside the feed set.

## Billing and drafting

Set `STRIPE_SECRET_KEY` to a Stripe test secret and `STRIPE_PRICE_ID` to an active monthly test price on the same Stripe account. Enable Stripe's customer portal in test mode to exercise subscription management. The pilot intentionally rejects live Stripe keys. A signed-in subscriber is matched to a server-side Stripe subscription by a hash of the Sites account ID. Stripe's search index can take time to reflect a new subscription and is unavailable for Stripe merchants in India. Checkout does not accept a price supplied by the browser.

For local development use the Python agent and local Ollama. The hosted Worker cannot reach Ollama on a laptop's localhost. A hosted Ollama pilot can use `OLLAMA_BASE_URL`, `OLLAMA_TOKEN` and optionally `OLLAMA_MODEL`.

For commercialization, set `DRAFT_PROVIDER=api` along with `MODEL_API_BASE_URL` (including its API prefix, such as `/v1`), `MODEL_API_KEY`, and `MODEL_API_MODEL`. Select a proprietary model that supports the Chat Completions interface with strict JSON schema output. The Worker sends only the application text that a subscriber submits and does not persist it. The provider and model can be changed through server configuration without changing the app.

To sell the product, the private pilot needs a public customer access decision, live billing and entitlement lifecycle verification, rate and usage limits for hosted inference, and durable account-owned application records. Application submission remains on the employer site.
# Enhance CV

The hosted job-search header links to **Enhance CV**. The browser extracts text from PDF, DOCX, and TXT uploads. Users can paste or edit the extracted text, prioritize matching bullets locally, or use the configured drafting provider with an active subscription. The preview supports ten templates and browser printing to PDF.

For local development, install the locked dependencies with `npm ci`, run `node build.mjs`, then run `node preview.mjs --cv`. Open the URL printed by the server. AI rewriting connects to Ollama at `127.0.0.1:11434` and uses `qwen3:1.7b` unless `OLLAMA_MODEL` is set.
