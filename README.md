# One Platform hosted pilot

The private Sites pilot runs public employer searches separately from the local Python agent and its database. Enter any job title, choose Germany, the United States, or India, and optionally enter a city or region. Use the 48-hour checkbox when you only want postings with a verified recent timestamp. Search coverage depends on the configured employer boards. Confirmed applications are recorded in the browser used with the signed-in account.

The email login and registration flow uses Supabase Auth. The Worker sends credentials to that provider and does not store passwords. Verified provider accounts get a D1 profile and an eight-hour browser session. Existing ChatGPT-based accounts are separate and are not linked by email.

On localhost, new registrations receive an eight-digit code through Resend. Enter it in the same browser within 30 minutes. Registering again for the same address replaces the pending code. Expired registrations can start again, and existing accounts sign in as usual. Local signup needs a configured Resend sender; the browser verification test captures its own simulated mail. The hosted Supabase configuration uses a confirmation link and sets the provider’s shared email-token lifetime to 1,800 seconds.

To enable email authentication, configure a Supabase project with email signups and email confirmation enabled. Set the project Site URL to the hosted app, allow the app's `/login` redirect, and configure email delivery for the intended audience. Add the project URL as `SUPABASE_URL` and its publishable key as `SUPABASE_PUBLISHABLE_KEY` in Sites runtime settings. The normal login page requires a public Site entry point while job search, billing, and account data stay protected by the app session. Test signup, confirmation, login, and logout before switching the Site audience.

### One Platform service email

Allow the hosted app's `/reset-password` URL in Supabase Auth redirect settings alongside `/login`. A repeat registration offers login and email recovery. The recovery link opens in the browser that requested it. After choosing a new password the user signs in again.

The Worker sends account, payment, privacy and support messages as **One Platform <notifications@mail.oneplatformcareers.com>**. Customer replies go to **support@oneplatformcareers.com**. `SUPPORT_INBOX` selects the private destination for incoming support requests. Configure the support team's mailbox to send human replies as the public support address.

Set `RESEND_API_KEY` as a Worker secret for the verified sending domain. Use `node preview.mjs --cv --mail-sink` for local tests. The first confirmed session receives a welcome email and later successful logins receive a sign-in notice. Support emails a reference to the signed-in customer when the form email matches their confirmed account address. Guests see their reference on screen.

Supabase sends the verification email before the Worker opens a session. Run `node scripts/configure-auth-mail.mjs` to check the template setup locally. To activate it for a specific Supabase project, set `SUPABASE_PROJECT_REF`, `SUPABASE_ACCESS_TOKEN` and `RESEND_API_KEY` in the operator environment or the ignored `.env.local`, then run `node scripts/configure-auth-mail.mjs --apply`. The command sets Resend SMTP and the English and German account-action templates, then reads them back. Keep the management token out of the Worker. Set up forwarding for the SMTP sender if customers should also be able to reply directly to provider-issued verification emails. [Supabase SMTP settings](https://supabase.com/docs/guides/auth/auth-smtp) · [Resend SMTP setup](https://resend.com/docs/send-with-supabase-smtp)

`node build.mjs` builds the Worker entry point.

Run `node build.mjs` and then `node preview.mjs` from this folder to preview the welcome, login, and registration pages on `http://127.0.0.1:8766/`. This preview disables submissions and needs no credentials.

For live drafting in a linked Git worktree, use `node preview.mjs --cv --mail-sink --shared-openai`. This opts into using the primary checkout's OpenAI key from its local `.env.local` for billable requests. Local keys take precedence. The shared setting imports no other services and only works with the official OpenAI endpoint.

Search returns all matches collected from the configured feeds, across title variants and employer result pages. Filters for work mode, employment type, seniority, company and source operate on the fetched results, along with relevance and newest-first sorting. Missing posting attributes are available under Unspecified. For providers with paginated search, requests check up to eight pages per employer and identify partial results in the interface. Employer-feed failures are reported independently. Finding a city under a different supported country routes to that country's search while preserving the original title and location.

The private pilot includes Arbeitnow's public Germany feed, with every result linking back to the source. Set `ARBEITNOW_ENABLED=0` for a commercial deployment unless commercial use has been arranged with Arbeitnow. For broader coverage, set the relevant country-specific Jooble secrets `JOOBLE_DE_KEY`, `JOOBLE_US_KEY`, and `JOOBLE_IN_KEY`. Jooble sends last-updated dates rather than publication timestamps, so those results are omitted when the verified 48-hour filter is enabled. Searches cover the connected sources and the pages those providers make available.

## India sources

The India search includes the public Greenhouse, Lever, Ashby, SmartRecruiters and Workday career feeds. Razorpay, CRED, Groww, Paytm Payments Services, Acceldata, Gushwork and Sprinto are among the configured employers.

The following integrations use official provider APIs. Set the required values as hosted runtime secrets to enable each one independently.

| Provider | Required settings |
| --- | --- |
| Adzuna India | `ADZUNA_APP_ID`, `ADZUNA_APP_KEY` |
| JSearch via RapidAPI | `JSEARCH_API_KEY` |
| USAJOBS (US federal roles) | `USAJOBS_EMAIL` and `USAJOBS_API_KEY` |
| Naukri via SearchApi | `SEARCHAPI_API_KEY` |
| TheirStack | `THEIRSTACK_API_KEY` |

On the India and Germany search pages, enter a role or keyword, select a city, metro area or state, then choose a posting window and experience scope. The strict entry-level option includes ordinary titles with evidence of a zero-to-two-year minimum. The wider option also includes listings with unspecified experience.

Google Jobs, Naukri (India), JSearch and the Federal Employment Agency (Germany) return a provider page at a time. When the first page has no visible matches, the interface checks one additional round if a provider has more results. **Load more matching jobs** continues the same search. Source coverage shows matches, duplicates, exclusions and failures. Repeating a query can reuse a successful page for five minutes. Continuations are tied to the query and expire after 30 minutes. Provider credentials and quotas determine which sources respond.

Run `node build.mjs` and `node --test tests/regional-search.test.mjs` to test with fixtures. The optional `node scripts/benchmark-regional-jobs.mjs --live` samples Mumbai, Bengaluru, Berlin and Munich against a subset of configured sources with a hard limit of 20 external requests per run.

## Billing and drafting

India and Germany use Stripe Checkout for one upfront card payment covering the chosen Pro term, in INR or EUR respectively. The server selects the total and verifies payment. See [prepaid terms and production setup](SUBSCRIPTIONS.md) for pricing, webhook events, secrets and deployment commands. Existing test subscriptions can use the legacy portal when a test price is configured.

For local development use the Python agent and local Ollama. The hosted Worker cannot reach Ollama on a laptop's localhost. A hosted Ollama pilot can use `OLLAMA_BASE_URL`, `OLLAMA_TOKEN` and optionally `OLLAMA_MODEL`.

For commercialization, set `DRAFT_PROVIDER=api` along with `MODEL_API_BASE_URL` (including its API prefix, such as `/v1`), `MODEL_API_KEY`, and `MODEL_API_MODEL`. Select a proprietary model that supports the Chat Completions interface with strict JSON schema output. The Worker sends only the application text that a subscriber submits and does not persist it. The provider and model can be changed through server configuration without changing the app.

To sell the product, the private pilot needs a public customer access decision, live billing and entitlement lifecycle verification, rate and usage limits for hosted inference, and durable account-owned application records. Application submission remains on the employer site.
# Enhance CV

The hosted job-search header links to **Enhance CV**. The browser extracts text from PDF, DOCX, and TXT uploads. Users can paste or edit the extracted text, prioritize matching bullets locally, or use the configured drafting provider with an active subscription. The preview supports ten templates and browser printing to PDF.

For local development, install the locked dependencies with `npm ci`, run `node build.mjs`, then run `node preview.mjs --cv`. Open the URL printed by the server. AI rewriting connects to Ollama at `127.0.0.1:11434` and uses `qwen3:1.7b` unless `OLLAMA_MODEL` is set.

Interview Prep reads uploaded PDF text in the browser. With a résumé and a job description, **Build practice guide** requests tailored questions and follow-ups. The local preview uses Ollama even when hosted credentials are configured. Run `ollama pull qwen3:1.7b` once and start Ollama before building a guide. Reopening a saved guide reuses the questions on that device.

For hosted Interview Prep with OpenAI, set `DRAFT_PROVIDER=openai`, `MODEL_API_MODEL` and the `MODEL_API_KEY` secret. To use Claude specifically for interviews, set `INTERVIEW_PROVIDER=anthropic`, `ANTHROPIC_MODEL` and the `ANTHROPIC_API_KEY` secret. Hosted generation uses the existing drafting subscription check.

### Drafting model router

| Tier | Tasks | Attempt timeout | Output token cap |
| --- | --- | ---: | ---: |
| FAST | Edit evidence and cover-letter verification. Classification, language detection, posting extraction, language matching, and metadata cleanup also have routes for AI fallback. The existing deterministic checks still run first. | 8 s | 300 by default |
| STANDARD | Import mapping, translation, ATS Optimize drafts of up to eight units, automatic project cover letters, cover-letter paragraphs, summary changes, suggested rewrites, and section drafts, including Experience and Projects. | 15 s | 1,200 by default |
| PREMIUM | ATS Optimize drafts of more than eight units, escalated drafts, cover letters started in the letter editor, and Interview Prep. | 25 s, with a 15 s drafting window for cover letters | 2,200 by default |

An unset tier inherits the default drafting model from `MODEL_API_MODEL` for API providers or the configured local Ollama model. Only evidence review inherits `AI_REVIEW_MODEL`. Posting extraction retains the default drafting model until `AI_MODEL_FAST` or a task override is set. Task overrides use upper-case task IDs, such as `AI_MODEL_ATS_REVIEW`, `AI_MODEL_SECTION_EDITS`, `AI_MODEL_TRANSLATE`, `AI_MODEL_RESUME_IMPORT`, `AI_MODEL_COVER_LETTER` and `AI_MODEL_INTERVIEW`. The specific `AI_MODEL_RESUME_EDIT_EVIDENCE` wins over `AI_REVIEW_MODEL`. An escalation after a response switches to the higher tier’s configured model. ATS Optimize reserves time for FAST evidence review within each draft batch’s shared deadline.

Luna caps prose output at the tier limit. Structured tasks retain their own budgets to avoid truncating maps, translations, or evidence verdicts. Import mapping allows up to 14,000 output tokens, translation and Interview Prep up to 5,000, and evidence review 350 plus 170 per edit up to 3,200. The browser allows at least 27 seconds for a drafting request that can reach PREMIUM.

`AI_FALLBACK_FAST`, `AI_FALLBACK_STANDARD` and `AI_FALLBACK_PREMIUM` list alternate models in order, separated by commas. Bare IDs use the drafting provider. Use `anthropic` for the configured Claude model, or `anthropic:<model-id>` to choose another with the same secret. `AI_CONCURRENCY_<TIER>` defaults to 8 per Worker isolate and queues excess requests. Set `AI_DAILY_LIMIT_<TIER>` to enforce a shared UTC ceiling in addition to the global and per-account ceilings. `AI_TIER_<TIER>_ENABLED=0` skips the tier. If no eligible higher tier remains, sections keep their original wording and other tools use their existing fallback when available.

Use `AI_PRICE_<MODEL>_IN` and `AI_PRICE_<MODEL>_OUT` for USD per million tokens, with optional `_CACHED`. Model IDs are uppercased, with punctuation converted to underscores. Each model has its own provider limits. Verify access, quotas and regional terms for every enabled model and fallback before enabling traffic. Keep credentials in Worker secrets or the ignored preview environment file.

OpenAI models that support the requested reasoning settings use `none` for FAST, STANDARD, and cover-letter drafting. Other PREMIUM tasks use `low`. Cover letters reserve 8.5 seconds for independent verification after a drafting window of up to 15 seconds, with at most one retry per request. Automatic builds leave five seconds of the drafting window available for a fallback. The output cap adds 20% to the estimated tokens for the selected word target and structured response. The production and testing configs route FAST and STANDARD to Luna and PREMIUM to Terra. FAST falls back to Nano, STANDARD and PREMIUM to Mini. Evidence review keeps the Nano override. Premium limits apply at 600 attempts per UTC day.

The production and testing configs set `AI_TIER_SECTION_EDITS=STANDARD`. `AI_ESCALATE_UNITS` (default 10) and `AI_ESCALATE_UNIT_CHARS` (default 900) set the size thresholds. An evidence review that rejects every proposed section edit can trigger one higher-tier draft within the section deadline. A skipped Premium upgrade preserves the earlier verified result. Run `node build.mjs` and then `node scripts/eval-models.mjs --live` for the synthetic Luna and Terra benchmark.

## Resume builder and cover letter editor

The hosted header now links to **Resume builder** (`/resume-builder`) and **Cover letter** (`/cover-letter`). The original text-based **Enhance CV** tailor remains at `/enhance-cv`.

- **Resume builder:** structured sections (experience, education, projects, certifications, languages, skills, achievements, custom), show or hide and reorder sections, six templates including a two-column sidebar layout, accent colour, paper size, font size and line height, a live A4 or US Letter preview, and print or save as PDF.
- **Writing help:** a local bullet rewriter and summary draft work without AI. "Improve with AI" and "Write with AI" call `/api/draft` and require the same subscription as the existing drafting feature.
- **Checks:** contact details, section completeness, quantified results, weak openers, first-person bullets, placeholder text, keyword coverage against a pasted job description, and estimated length.
- **Cover letter editor:** three templates, sender and recipient details, a subject line, editable paragraphs, and drafts from the resume saved in the Resume builder. AI drafts use the first person and about 250 words.
- **Grounding warnings:** AI output is checked against the source text. Numbers that do not appear in your resume or the posting are flagged, and summaries that use personal pronouns are flagged. Review every flag before you send a document.

Documents are saved in the browser's local storage under your account key. Use **Export JSON** to back up a document or move it to another device. Server-side storage is not implemented yet.

The `/api/draft` endpoint accepts `kind` values `resume`, `cover_letter`, `bullets` and `summary`. Requests with no `kind` keep the original combined behaviour.

Local preview: `node build.mjs`, then `node preview.mjs --cv`, then open `http://127.0.0.1:8766/resume-builder`. AI drafts need Ollama at `127.0.0.1:11434`, as before.

### Account sync, drag to reorder and more templates

- **Account sync:** signed-in users keep one resume and one cover letter on the server, in the `studio_documents` table (migration `drizzle/0003_studio_documents.sql`). Apply it with `wrangler d1 migrations apply <database>` before deploying. Each save writes the browser cache at once and pushes to the server about a second later. On load, the newer of the cache and the server copy wins. Requests are scoped to the signed-in account and documents are limited to 150 KB. `GET` and `PUT` on `/api/studio/resume` and `/api/studio/cover` return 401 or 403 when the user is not signed in.
- **Drag to reorder:** grab the `⋮⋮` handle on a section, entry, or cover letter paragraph. Sections and entries can only be reordered within their own group. The Up and Down buttons still work.
- **Templates:** resume templates now include Bold, Elegant, Timeline and Creative, in addition to Classic, Modern, Sidebar, Minimal and Executive. Cover letters add an Elegant template. These are original designs.

The local preview (`preview.mjs --cv`) has no database, so it keeps saving to the browser only.

### Enhance CV: build a tailored resume from a CV and a job

`/enhance-cv` now opens the Resume builder; the earlier text-only tailor is no longer served. The "Build from my CV and a job" panel:

- **CV input:** upload a PDF (up to 4 pages), DOCX or TXT up to 5 MB, read in the browser, or paste the text. The parser handles text copied from PDFs: letter-spaced headings, missing bullet markers, lines wrapped mid-sentence, and titles with right-aligned dates or tech stacks.
- **Job input:** paste the description, or enter a public `https` job link and choose "Get description". `POST /api/job-text` fetches the page server-side, prefers schema.org `JobPosting` data, and returns plain text. It accepts only public `https` hosts on port 443, rejects IP addresses and local names, checks every redirect, times out after 10 seconds and caps the page size. Sites that block automated reading return a message asking the user to paste the description.
- **Tailoring:** detects the job's field, reorders bullets and skill lines by keyword match, picks a 1- or 2-page target and a matching template, then measures the real layout.
- **Optional AI shortening:** rewrites each bullet on its own, sending only that bullet and up to 15 job keywords to the model. A rewrite is used only if it adds no new numbers, reuses most of the original's words and is not longer; otherwise the original is kept and the response reports how many were kept. Quality depends on the configured model, and the small local model sometimes changes tense or wording, so review every line.

Cover letter templates now match the resume templates (Classic, Modern, Minimal, Executive) and share their header. Page links tolerate a trailing slash or capital letters, for example `/enhance-cv/`.

**Tabs and summaries.** `/enhance-cv` and `/resume-builder` serve the same page in two modes. Enhance CV highlights its own tab and shows the tailoring flow first, with the editing panels collapsed until a resume is built. Resume builder is the manual editor, with the tailoring panel collapsed. Generated summaries are in the first person and open with the candidate's name, for example "I am Jane Doe, a data analyst with experience in SQL and Python." The rule-based writers use only terms from the CV. The AI summary is checked for invented numbers and third-person pronouns but can still overstate, so review it.

### Sample layouts A, B and C

The default templates **Centred** (A), **Left-aligned** (B) and **Split header** (C) reproduce the user's own sample resumes, which are ReportLab PDFs authored by the user. Values were measured from those PDFs:

- **Page and text:** A4, 48.5 pt side margins. Body 9.6 pt on 12.4 pt lines in #1a1a1a.
- **Header:** name 22 pt uppercase, headline 12.5 pt in #1f5c3a, contacts 9.8 pt with links in underlined #1f4e79.
- **Sections:** headings 12.5 pt bold uppercase over a 0.7 pt #999 rule. Bullets hang at 4 pt and 13 pt; project highlights at 10 pt and 19 pt.
- **Projects:** a blue "type, role, stack" line, then a blue underlined title, a description, "Key Highlights:" and highlight bullets.
- **Bold terms:** CV skills, job-matched skills and acronyms, and metrics such as 99.9% or 50,000+ are bolded inside the text.

The type is Caladea, falling back to Cambria, which has the same character widths, then Georgia.

Printing uses zero page margins with repeating table header and footer rows as the top and bottom margins. The browser therefore has no margin to print its date, title, URL and page number in, and the suggested PDF name is "Name - Resume". The samples' page numbers are not reproduced, because browsers only print them as part of that header and footer.

The CV parser keeps the CV's own section order. It reads "type  role  stack" project lines, descriptions and "Key Highlights:", and rejoins lines that a PDF wrapped. PDF text is reassembled from item positions, so bold and regular runs join without stray spaces.

### Page length and input formats

- **Target length** in the Build panel can be Automatic (1 page for CVs up to about 420 words, otherwise 2), 1 page, or 2 pages.
- **Never over the target.** The build starts with the fullest content level in `CAP_LEVELS`. If the measured layout runs over, it drops the least job-relevant bullets and projects one level at a time, so a build never reaches a third page. The status says when content was left out.
- **At least 1.5 pages for a 2-page target.** If the resume fits but fills less than 1.5 pages (0.8 for one page), type and spacing grow slightly, by up to 0.9 pt and 0.14 line height, and the fullest version that still fits is used. If the CV is genuinely too short, the page note says so; no content is invented.
- **Hand-typed resumes are never trimmed.** Printing is paused while the editor content is over the target.
- **Any input format gives a sample layout.** Every build outputs layout A, B or C.
- **Tested inputs.** The three sample PDFs, Classic, Modern, Minimal, a two-column sidebar layout, an Executive band layout, and pasted plain text, each at 1 and 2 pages. Education and project counts survive in all of them.
- **PDF parsing.** It handles letter-spaced headings (including kerned pairs such as "AT"), a side column listed first, wrapped titles, stacks on their own line, and paragraph gaps between entries.

**Sidebar template and page breaks.**
- The side column holds only skills, shown as compact tags, and languages; certifications go in the main column.
- The side column floats, so main content uses the full width once it ends, and there's no empty strip on page 2.
- Project tech stacks sit on their own line under the title in all non-sample templates.
- Long entries may split between bullets, while titles and meta lines stay with the next line. A tall entry no longer jumps to the next page and leaves a gap.
- A test renders full and shorter content in all nine templates and checks that the printed PDF never exceeds the page count the screen reports, with no overflowing boxes.

### ATS check (Enhance CV and Resume builder)

**Score.** The ATS panel scores the resume against the job description out of 100:

| Category | Points |
| --- | --- |
| Job keywords | 40 |
| Job title | 10 |
| Standard sections | 15 |
| Contact and layout | 15 |
| Achievement bullets | 12 |
| Length | 8 |

Keywords come from `jobKeywords`. Multi-word skills such as "Delta Lake" count as one term, terms the posting repeats weigh more, and verbs, gender tags and filler words are ignored. All coverage figures in the app use the same keywords, through `keywordCoverage`.

**Target and optimizer.** Users can select any whole percentage from 50 to 100. The editor compares combinations of source-backed edits, measures their page fit and prefers the exact target. If an exact fit is unavailable, it prefers the smallest excess it found, followed by the highest improvement below target. With AI enhancement enabled, it can also request one section review and score verified replacements individually. The result shows the calculated score, changes applied and any remaining gap. Undo restores the previous draft.
- add job keywords that the original CV supports to Skills
- restore missing contact details and relevant or quantified achievements from the same role or project
- use the job title as the headline (optional)
- rename non-standard headings
- switch the two-column layout to layout A
- add a summary written from the resume
- strengthen weak openers

**What needs the user.** Keywords that are not in the CV are never added automatically. They appear under "Needs your input", with missing contact details and unquantified bullets, each with its possible points.

**Saved data and headlines.** The job description and original CV are saved with the resume (`atsJob`, `sourceCv`). Headlines taken from a posting drop gender tags such as "(m/f/d)", and drop seniority words the CV does not support (`headlineFromPosting`).

**Tests.** `node --test tests/` runs the ATS rules.

### Exact job titles and reusing a résumé for a new job

**Exact job titles.** The headline is the posting's exact title, with nothing cut: seniority, specialisation and tags such as "(m/f/d)" stay. `postingTitle` reads labelled fields ("Job title: …"), the page title and the first lines of the posting. It skips a company name on the first line, recognises English and German role words, and rejoins a title that wrapped onto a second line. A title wraps when it ends on a connector such as "–", "&", "and" or "of", or when the next line is, or ends in, a tag such as "(m/f/d)". Detail lines such as "remote" or "full-time, hybrid" are not joined. A title typed by the user is used as written.

**Start from.** In the Build panel, Start from offers three sources: the user's CV (build a new résumé), the current résumé, or any saved résumé project.

Tailoring an existing résumé (`retargetResume`) keeps the user's edits:
- reorders bullets and skill lines by relevance to the new job
- sets the headline to the new posting's exact title
- rewrites a generated "I am …" summary opening
- updates the bolded job terms
- shows the ATS score before and after

Undo is available. A new project name is suggested, so saving does not overwrite the source project, and saved projects are only changed when the user saves.

### AI rewrites, results, cover letters, tracker, plans and Word export

- **AI rewrites with review (ATS check):** **Suggest rewrites** sends each experience or project entry's bullets (up to 15 per entry, 300 characters each) to `/api/draft` with the job description and its key terms.
  - Each suggestion is shown as a before/after card, and the résumé changes only when you accept it.
  - **Undo** reverses an accepted rewrite, and **Use the rewrite** restores one you rejected.
  - A rewrite that would break the page target is not applied.
  - The server keeps the original wording when a rewrite adds numbers or content that is not in the bullet (`bulletIsGrounded`).
- **Add numbers:** bullets without a number are listed under the ATS check, each with a question that fits it (pipelines, dashboards, migrations, leadership and so on).
  - The answer is joined to the bullet by `addResult`: answers starting with a preposition follow directly, others follow a comma.
  - Answers that would break the page target are refused.
- **Cover letter from a project:** **Write a cover letter for this job** saves the project and opens `/cover-letter?project=<name>&generate=1`, which loads the résumé and job description and writes the letter.
  - The role comes from the headline.
  - The company comes from `postingCompany`, which reads "Company:", "About Acme", "At Acme, we", "Acme is hiring" and "Join Acme as".
- **Job links:** schema.org JobPosting data provides the title, company, location and remote flag. A page title like "Acme hiring Data Analyst in Berlin | LinkedIn" is the fallback. They are placed at the top of the imported text, and the status shows "Found: <title> at <company> (<location>)".
- **Application tracker:** each project has a status (Applied, Interview, Offer, Rejected) and an applied-on date. They are saved in the project body and shown in the project list via `json_extract`. A new project for a new job starts untracked.
- **Plans:**
  - The free plan keeps up to `FREE_PROJECT_LIMIT` résumé projects (default 3). Updating an existing project is always allowed. The limit returns 402 with `upgrade: true`.
  - An active prepaid Pro pass unlocks projects and AI drafting.
  - `GET /api/plan` returns the plan and the projects used.
  - The local preview is unlimited; `node preview.mjs --cv --free-plan` turns on the free-plan limits for testing.
- **Word (.docx):** `resumeDocx` writes a single-column document with Heading 1 sections and real Word bullets, without tables, text boxes or images. It is built in the browser as a stored ZIP, with no library.
- **Speed:** typing in a text field redraws the preview at most every 400 ms and once after a pause. Clicks and structural changes redraw immediately.
- **Phones:** the A4/Letter sheet is scaled down to the screen width with a CSS transform. `fitToPages` divides by the applied scale, so page fitting is unchanged. A floating button jumps between editor and preview. Phone styles are `screen`-only, because a printed A4 page is also under 900 px wide.

### Tests

- `npm test`: Node tests in `tests/*.test.mjs`.
- `npm run test:browser`: browser tests in `tests/browser/test_*.py`. They need Playwright for Python with Microsoft Edge, from `PLAYWRIGHT_PACKAGES` or `../.venv/job-agent-packages`.
  - `run_all.py` starts the preview if it is not running.
  - The free-plan test runs against a preview started with `--free-plan`.
  - Screenshots and downloads go to `tests/browser/output/`.
- `npm run test:all`: both.

### Deploying (checklist)

1. Apply the D1 migrations that production does not have yet: `drizzle/0003_studio_documents.sql`, `0004_account_contacts.sql` and `0005_resume_projects.sql`, using `wrangler d1 migrations apply <database>`.
2. Run `node build.mjs` and deploy `dist/server/index.js` as the Worker.
3. Set the configuration:
   - Settings: `FREE_PROJECT_LIMIT` (optional, default 3), and `DRAFT_PROVIDER` (`api` or `ollama`) with its model variables (`MODEL_API_BASE_URL`, `MODEL_API_MODEL`, or `OLLAMA_BASE_URL`, `OLLAMA_MODEL`).
   - Secrets: `MODEL_API_KEY` or `OLLAMA_TOKEN`, `STRIPE_SECRET_KEY` and `STRIPE_PRICE_ID`. Billing accepts only `sk_test_` keys until it is switched to live.
4. After deploying, check: sign in, build a résumé, save a project, and confirm that `/api/plan` answers.

### Job search filters and sources

- **Sources:** licensed APIs only.
  - Company job feeds: Greenhouse, Lever, Ashby, SmartRecruiters, Personio and Workday.
  - Aggregators: Jooble, Adzuna, JSearch, TheirStack and USAJOBS, plus Arbeitnow for Germany.
  - Google Jobs through SearchApi, for listings on LinkedIn, Indeed, Glassdoor, StepStone, XING, Monster, Naukri, Foundit, Shine, Internshala, ZipRecruiter, Dice, Built In and SimplyHired, by country.
  - Nothing scrapes those boards directly or uses their private APIs.
- **Extracted from each posting** by `postingDetails`:
  - the posting language (English or German)
  - visa or relocation support (offered or not)
  - the lowest yearly salary, with its currency, via `parseSalary` (handles k, lakh/LPA, monthly and hourly figures)
  - an apply-by-email address
  The search cache key is `job-results-v3`.
- **Filters:** work mode, employment type, seniority, company, source, language, visa or relocation, date posted (24 hours, 3, 7 or 30 days), minimum salary (steps in the results' currency), must mention, leave out, hide companies, related roles and only jobs with a salary.
  - Each choice shows how many results it would leave.
  - Filters are kept in the address (`f_` parameters) across searches and reloads.
- **Sorting:** relevance, newest, highest salary, or best fit to my résumé. Fit is the share of the posting's 30 most frequent meaningful words that the signed-in user's résumé uses.

### Auto-apply (`/auto-apply`)

- **What it does:** searches with the user's criteria (title, country, city, work mode, how recent, minimum fit, words to leave out, companies to skip, applications per run). It scores each job against the chosen résumé with `keywordCoverage` and prepares the best new matches.
  - **Each application is a résumé project.** It contains the résumé tailored by `retargetResume` with the posting's exact title, a cover letter written by `localCoverLetter`, and an `autoApply` record (url, title, company, channel, apply email, fit, cover letter, status).
  - **It appears in the résumé builder's projects and tracker.** Jobs already in the queue are not prepared again.
- **Review each application:** nothing is sent until the user approves it.
  - **Approve and send by email** is offered for postings that ask for email.
  - **Open employer page** opens the posting and copies the cover letter to the clipboard.
  - **Mark as applied** and **Skip** update the record.
  - **Edit résumé** opens the project in Enhance CV (`/enhance-cv?project=<name>`).
- **Automatic:** after a one-time consent, email applications are sent at once. Postings without an email address are prepared and marked Ready to submit, because employer-site forms are not submitted by a bot.
- **Sending:** `POST /api/auto-apply/send` sends the cover letter as the message, with the résumé as a .docx attachment, to the posting's address.
  - It sends through Resend (`RESEND_API_KEY`, `APPLY_FROM_EMAIL`) as "Name via One Platform", with replies going to the account email.
  - At most `APPLY_DAILY_LIMIT` applications are sent per day (default 20).
  - Without a mail key, the user's mail app opens with the letter filled in.
  - `node preview.mjs --cv --mail-sink` logs messages instead of sending them.
- **Broader search:** auto-apply takes several job titles (comma separated, up to 5) and several countries.
  - It runs one search per title and country (up to 9), three at a time, and merges the results.
  - A job counts as a duplicate when its link matches, or when its title (without gender tags) and company (without legal suffixes such as GmbH or Inc) match a job already in the queue or the same run. This catches the same job listed on several boards.
- **Batch apply:** each application in the queue has a checkbox, with **Select all** and sorting by best fit, newest or company.
  - **Send selected by email** sends only the selected applications that have an email address, one by one with progress, and stops at the daily limit.
  - **Mark selected as applied**, **Skip selected** and **Move selected back to review** update the rest.
- **More sources:** the Workable public job feed (`workable` fetcher). Companies were added to each country's list only after their public feeds were checked:
  - Germany: Celonis, SumUp, Raisin, Delivery Hero
  - US: OpenAI, Notion, Perplexity, Databricks, Airbnb, Coinbase, Robinhood, Figma, Reddit, MongoDB
  - India: Databricks, MongoDB, Rubrik
  - every country: Hugging Face (Workable)
  The search cache key is `job-results-v4`.
- **Fit score for auto-apply (`jobFit`):** half title, half skills.
  - Title: the share of the best-matching target title's words (or the headline's) that appear in the job title.
  - Skills: how many of the résumé's skills the posting mentions; six or more counts as full.
  - The ATS keyword coverage score scored long real postings far too low (best 18% on live jobs), so it is no longer used for ranking jobs.
  - Matched skills are shown on each application. When nothing qualifies, the message gives the best fit found.
- **Dates:** Greenhouse jobs now carry their publish date. In auto-apply, jobs without a date are no longer dropped by "Posted within".
- **More free sources:**
  - Germany's Federal Employment Agency (`bundesagentur`): the public jobsuche API, v6 search plus v4 details for the 12 most recent German postings. Turn it off with `BUNDESAGENTUR_ENABLED=0`.
  - Remotive remote jobs (`remotive`), matched to a country by the locations allowed. Turn it off with `REMOTIVE_ENABLED=0`.
  The search cache key is `job-results-v5`.
- **Not connected:**
  - LinkedIn's guest job pages reject automated requests (HTTP 429 on the first call), and Indeed, Glassdoor and Naukri sit behind bot checks. Getting past them would need browser disguise and IP rotation, which is not built.
  - Their listings come in through SearchApi's Google Jobs (`SEARCHAPI_API_KEY`) and JSearch (`JSEARCH_API_KEY`).
- **Worker request budget:** a German search now makes about 50 outgoing requests, which is the free Workers plan's limit per request. Use the paid plan in production, or turn off some sources.
- **Search areas:** job search and auto-apply take an area (`area=city|metro|state`) and an option to include remote jobs open to the country (`remote=1`).
  - Results always stay inside the chosen country.
  - City only matches the city. City and surroundings matches its metro area (`metroAreas`), and whole state or region matches the state (`statesOf`, by name, local name, code or main cities). Both lists exist for Germany, the US and India.
  - Remote jobs count for a country only when they name it, unless remote jobs are included.
  - The Federal Employment Agency is searched with German place names and a radius (25, 50 or 150 km; a state uses 200 km around its main city), two pages deep. The search cache key is `job-results-v6`.
- **Auto-apply optimisations:**
  1. Each tailored résumé gets the ATS fixes the CV supports (skills from the CV, standard headings, single column, stronger openers), and the card shows the ATS score before → after.
  2. "Improve letter with AI" rewrites a cover letter through `/api/draft` when AI drafting is connected.
  3. At most N applications per company per run (default 2).
  4. An option to skip German-language postings.
  5. Seniority levels to include.
  6. A daily run when the page is opened (at most once every 20 hours), with the last run shown.
  7. "Open selected employer pages" opens up to 5 at once.
  8. Applications are prepared three at a time, then email applications are sent one by one.
  9. Search the queue by title or company.
  10. Export the applications to CSV.
- **Email rule and accounts:** email applications are sent only for US and India postings. Settings and the last run are stored per account, and requests carry `X-Workspace-Account`, so a changed sign-in is detected.
- **Sample résumé:** the résumé builder and Enhance CV never show a blank page. While the résumé is empty, the preview shows the sample résumé in the chosen template, labelled as a sample, and print and Word export wait for real content.
- **Auto-apply, round three:**
  - **Status panel:** whether email applications are ready, emails sent today out of the daily limit, the free plan's monthly allowance, whether AI letters are connected, and which keyed job sources are connected or missing (`GET /api/auto-apply/status`).
  - **Keys in `.env.local`:** the preview reads keys from `.env.local` (see `.env.example`; never commit it).
  - **Similar titles:** searches also cover similar job titles ("Data Engineer" adds "Analytics Engineer" and "ETL Developer"), up to 6 titles and 12 searches.
  - **Full descriptions:** Federal Employment Agency listings that came without their text get it from `GET /api/job-detail` before fit is scored.
  - **Learning:** fit learns from your choices. +5 for titles like ones you applied to, +5 more when one led to an interview, −15 for an employer you skipped twice, −5 for a title you skipped.
  - **AI letters:** cover letters are written with AI when it is connected, and in German for German-language postings if chosen. Otherwise the built-in letter is used.
  - **Answers:** answers to common form questions (notice period, start date, salary, work permit, experience, languages, relocation, links) are saved per account and copied with one click.
  - **Page length:** each tailored résumé keeps the source résumé's page length. The last bullet of the longest entry is left out until it fits, and the card shows "Trimmed N".
  - **Follow-ups:** a Follow up tab appears 7 days after applying when there is no reply, with a drafted message and "Mark followed up".
  - **Replies:** record a reply (interview, offer or rejected) on sent applications. It updates the tracker status and the stats line (replies, interviews, and replies for fit 60%+).
  - **Free plan:** auto-apply applications no longer use up résumé projects. They have their own allowance of `FREE_AUTO_APPLY_LIMIT` a month (default 10).
- **Not done:**
  - **Direct submission into employers' application systems** (Greenhouse, Lever, Ashby) needs each employer's own API key.
  - **A server-side daily run** needs résumé tailoring on the server and a Cron Trigger. The daily run currently starts when the page is opened.
- **Daily auto-apply on the server:**
  - **Settings:** the Auto-apply page saves its search settings to `auto_apply_settings` (migration `drizzle/0007_auto_apply_settings.sql`) via `GET/PUT /api/auto-apply/settings`. Answers to form questions stay in the browser.
  - **The run:** a Cron Trigger calls `scheduled()` → `runDailyAutoApply(env)`. For each account with the daily run on and no run in 20 hours (2 accounts per call, so schedule it hourly: `crons = ["0 * * * *"]`), it:
    - runs up to 4 searches
    - picks jobs with the shared `pickJobs`
    - tailors each résumé with `optimizeForJob` (the shared résumé code is bundled into the Worker as `StudioCore` by `build.mjs`)
    - writes the cover letter (AI when connected and allowed by the plan)
    - saves the applications through the normal project endpoint, so plan allowances apply
    - in automatic mode with consent, sends email applications through `/api/auto-apply/send`, so the US/India rule, daily limit and idempotency apply
    - saves a summary for the application workspace
  - **Not on the server:** the page-length trim, which needs a browser to measure. Server-prepared résumés can be checked in Enhance CV.
  - **Testing locally:** `POST /__run-daily?force=1` (preview only) runs it now, and `--fake-jobs=<file>` gives it fixed jobs for tests.
- **Account email:** `accountEmail()` reads the verified contact address from `account_contacts` for replies to sent applications.
- **SearchApi limits:** every SearchApi request goes through `searchApi()`, with at most `SEARCHAPI_DAILY_LIMIT` requests a day (default 40) and `SEARCHAPI_MAX_PAGES` pages per search (default 1).
  - The count is kept in memory per Worker instance. Use a shared counter (D1 or KV) before relying on it in production.
  - The local preview reuses identical searches for 15 minutes, and today's usage shows in the auto-apply status panel.
  - Google Jobs returns no results for Germany through SearchApi, where the Federal Employment Agency covers the market instead.
- **AI cover letters, hardened:**
  - **Cleaning (`cleanAiLetter`, shared by the page and the daily run):**
    - removes thinking text, Markdown, and a greeting, subject line or sign-off the model added itself
    - fills `[Company]`, `[Job title]` and `[Your name]`
    - rejects replies that are under 60 words or still contain placeholders, keeping the existing letter
    - warns when a letter is long, doesn't name the company, or isn't in the first person
    - adds the greeting and sign-off once, in English or German
  - **Saves run one at a time per application** (`updateApply` is queued), so an autosave and an AI result never overwrite each other.
  - **Before the AI writes:** text typed in the editor is saved first and kept as the previous version, and the editor is read-only while the AI writes.
  - **Requests:** they time out after 90 seconds and use the posting's language (German letters when chosen).
  - **Errors** are explained in plain words, always with "Your letter is unchanged".
  - **Label:** an AI letter the user edits is labelled "written with AI, edited".
  - **Each application stores its posting's language** (`autoApply.language`).

### Copilot browser extension (`extension/`)

An original Chrome/Edge extension (Manifest V3) that fills job application forms with the user's One Platform details. The user reviews and submits: it never submits for them.

- **Connecting:**
  - On Auto-apply, **Connect Copilot** creates a Copilot key (`POST /api/copilot/connect`, signed in). Only a SHA-256 hash is stored, in `copilot_tokens` (migration `drizzle/0009_copilot_tokens.sql`).
  - The key goes to the extension through `bridge.js`, which runs only on One Platform pages, together with the answers to common questions.
  - **Disconnect** (`DELETE /api/copilot/connect`) revokes every key for the account.
- **Endpoints for the extension** (Bearer key, checked before the sign-in cookie):
  - `GET /api/copilot/profile`: contact details, links, latest job and education, and the current résumé as a .docx.
  - `GET /api/copilot/application?url=`: the prepared Auto-apply application for that posting, with its tailored résumé and cover letter.
  - `POST /api/copilot/applied`: records the application as applied in the tracker.
- **Filling (`content.js`):**
  - **Where it runs:** automatically on Greenhouse, Lever, Ashby, Workday, SmartRecruiters, Workable, Recruitee, Personio, BambooHR, Breezy and Teamtailor pages. On any other page, through the popup's **Autofill this page**.
  - **How it reads fields:** each field is matched by its label, name, id, placeholder, ARIA label, `aria-labelledby` and the question text around it.
  - **What it fills:** first/last/full name, email, phone, location, LinkedIn, GitHub, website, current title and company, school, degree, salary, notice period, start date, work permit, years of experience, languages and relocation. It also pastes the cover letter and attaches the résumé (the tailored one when the job is in the Auto-apply queue).
  - **How it fills:**
    - It only fills empty fields.
    - It sets values the way typing does, so React and Angular forms register them.
    - Filled fields get a green outline.
    - Required questions it left unfilled are listed as "Still needs you".
  - **What it leaves alone:** sensitive questions (gender, ethnicity, disability, veteran status, date of birth, "how did you hear about us") and yes/no or dropdown answers.
  - **After the user submits:** it offers **Mark as applied**.
- **Install for development:** `chrome://extensions` → Developer mode → Load unpacked → the `extension` folder, then Connect on Auto-apply.
- **For the live site:**
  - Add the production origin to `manifest.json` (`host_permissions` and the `bridge.js` match) and to the bridge check in `background.js`.
  - Apply migration 0009.
  - Publish to the Chrome Web Store / Edge Add-ons.
- **Test:** `tests/browser/test_copilot.py` loads the extension into Edge and fills the practice forms in `tests/browser/fixtures/copilot-test/`.
- **Installing from the app:** browsers don't let websites install extensions directly.
  - **Before publishing:** Copilot's section offers **Download Copilot**. `GET /downloads/one-platform-copilot.zip` (signed in) serves the `extension` folder, zipped by `build.mjs`. Guided steps follow, with the right `edge://extensions` or `chrome://extensions` address to copy.
  - **After installing:** coming back to the tab reloads it once. The page then detects Copilot and connects it without another click.
  - **After publishing:** set `COPILOT_CHROME_URL` / `COPILOT_EDGE_URL` and the button becomes **Add to Chrome** / **Add to Edge**, opening the store page for one-click install.
  - **Other browsers** are told Copilot needs Chrome or Edge.
  - **Live site:** set `COPILOT_ORIGINS` (for example `https://app.example.com`) when building, so the downloaded extension connects on the live site.
- **Store submission and the confirmation after installing:**
  - **Confirmation:** after Copilot is installed, from the store or the download, it opens `/auto-apply?copilot=installed`. That page asks "Copilot was added to your browser. Connect it to your One Platform account?" with **Yes, connect** and **Not now**. Nothing connects without that confirmation.
  - **Signing in first:** signed-out users sign in or register and are sent back there. Sign-in and sign-up now return to the `next` address, checked by `safeSearchPath`, which now also allows `/auto-apply` with its query. Previously both always went to `/home`.
  - **Store package:** `COPILOT_ORIGINS=https://YOUR-DOMAIN node copilot-store.mjs` builds `dist/copilot-store/one-platform-copilot-<version>.zip`, with the manifest at the root and the local preview and test entries removed.
  - **Store material:**
    - `extension/store/listing.md`: descriptions, category, single purpose, permission reasons and data-use answers
    - `extension/icons/`: icons in 16, 32, 48 and 128 px
    - `python extension/store/make-screenshots.py`: makes the 1280 × 800 screenshots and the 440 × 280 and 1400 × 560 promo tiles in `extension/store/screenshots/`
    - `/copilot/privacy`: the public privacy policy page

### Job search in any country

- **The search page has a country picker:** Germany, the United States and India, plus the remaining ISO countries and territories (`worldCountries` in `job-geo.mjs`). Each other country has its own page, such as `/gb`, `/ca` or `/ae`.
- **Germany, the US and India** keep their own sources and region-aware area matching.
- **Every other country** uses `worldSearch`:
  - Google Jobs via SearchApi, with the place in the query and "posted within" as Google's date filter
  - JSearch and Adzuna, when their keys are set (Adzuna only for its countries)
  - global company career feeds and Remotive
- **Matching:** jobs are kept only when `matchedWorldPlaces` places them in the chosen country, and in the region and city when given. It uses country names and main cities, and trusts the country a source was asked for when a posting says nothing else.
- **Fields:** world countries have a region field and a city field. Every country has "Posted within" (24 hours, 3, 7 or 30 days), sent to the server as `days`.
- `GET /api/jobs?country=<ISO code>&role=&region=&location=&days=` also accepts `DE`, `US` and `IN` for the three main markets.
- **Errors are now logged:** server errors in requests are written to the console instead of being swallowed.

### Germany and India

- **More employer feeds:** 19 more German and 18 more Indian employers in `employerFeeds`. Each was checked in December 2026 to have at least 3 open roles in the country.
- **German and English titles match each other** (`germanTitle` in `studio-core.mjs`):
  - "Softwareentwickler (m/w/d)" matches a "Software Engineer" search, "Datenanalyst*in" matches "Data Analyst", and German searches find English titles.
  - Gender endings are removed first.
  - Used by job search scoring and by auto-apply title matching.
- **Employment types:** "Working student (Werkstudent)", "Internship" and "Apprenticeship (Ausbildung)" are separate types.
- **Experience filter** (`experienceLevel`): Fresher (0–1 years), 1–3, 3–5 or 5+ years. It's read from the source's field (Naukri's "2-5 Yrs"), from English or German posting text ("mindestens 3 Jahre Berufserfahrung"), or from the job level.
- **Salary:** the Indian salary filter reads in LPA.
- **Build safety:** `build.mjs` stops if `worker.mjs` calls a `StudioCore` function that isn't in `coreExports`.

### Profile (`/profile`)

- **One profile, reused everywhere.** Stored in `job_profiles` (migration `0010_job_profiles.sql`) and cleaned by `cleanProfile` in `worker.mjs`. It holds:
  - about you and links
  - target titles, countries, cities, work mode, type, level, minimum salary and companies to skip
  - notice period and start date
  - right to work for the countries on the profile
  - relocation and languages (with CEFR levels)
  - up to 40 saved question-and-answer pairs
  - optional voluntary (US equal-opportunity) answers
- **The page autosaves.** It also shows:
  - a profile strength meter, with the reason each item matters
  - application stats (applied, replies, interviews, offers, per-week chart)
  - where the profile is used
- **Auto-apply** fills its empty answers and job titles from the profile (`/api/profile/details` → `answers`).
- **Copilot** (`/api/copilot/profile`) gets:
  - the profile's links and answers
  - the saved-answer library, matched against form questions by word overlap
  - a yes/no for sponsorship dropdowns
  - the voluntary answers, only when "Let Copilot fill these questions" is on
- **"Not looking"** pauses the daily auto-apply run.
- **Data rights:** `GET /api/profile/export` downloads all account data as JSON. `POST /api/profile/delete` (body `{"confirm":"DELETE"}`) deletes the account and its data, and is refused while a subscription is active.
- **Production:** apply migration 0010 before deploying.

### ATS checker (`/ats-checker`)

- **Where:** signed-in users find it in the menu and on the home page. The CV is read in the browser (PDF, DOCX or TXT), or taken from the current résumé in the builder.
- **File checks** (`ats-checker.mjs`):
  - DOCX: tables, text boxes, column sections, images, icon symbols, and text in page headers and footers
  - PDF: page count, scanned pages (little text plus images), images, icon-font characters, and two-column layouts (from text positions)
- **Scoring** (`ats-rules.mjs`):
  - `cvChecks` runs one set of checks: readable text, file type, contact details in the body, name, LinkedIn, standard headings, month/year dates, single column, images and icons, length, file name, languages, and with a job description, keywords and title match.
  - `systemReport` weights them for each of 10 systems: Workday, Greenhouse, Lever, Ashby, SmartRecruiters, iCIMS, Oracle Taleo, SAP SuccessFactors, Personio, Darwinbox. Strict parsers fail tables and columns, PDF is marked down where DOCX parses better, and a scanned CV is capped at 15.
- The result shows an overall estimate and a score for each platform. A pasted description or imported job posting adds title and keyword matching.
- Selecting **Enhance CV** in the main menu opens the paid workspace with the checked résumé and posting. Free accounts see the plan options first. The handoff is tied to the account and browser tab and expires after 30 minutes.
- **Recent checks** are kept in the browser (last 6).
- **CV parser** (`parseCv`):
  - reads numeric month dates (03/2022, 03.2022), German month names and "heute"
  - splits "Title, Company, City" into its parts
  - attaches a dates-only line to the job or degree above it
  - starts a new job at a role line followed by its dates, even when the PDF dropped the bullet markers

#### Reading uploaded CVs (December 2026)

- **Column order:** `columnOrderedText` in `studio-ui.mjs` finds a vertical gutter on each PDF page and reads the header, then the left column, then the right column. This fixes sidebar and Canva-style CVs that store text row by row across both columns. Single-column pages are read as before. The résumé builder upload uses it too.
- **Name and title:** `parseCv` never takes "Resume", "Curriculum Vitae", "Lebenslauf" or a section heading as the name or title.
- **ATS checker, "Check what we read":** an editable review of the parsed CV. Misread fields are flagged (missing or sentence-like titles, dates inside titles, missing companies or start dates, joined bullets). Edits re-score live, and the ATS-ready DOCX is built only from the reviewed values.
- **ATS checker, "Choose the changes":** each automatic fix has its own checkbox. Fixes that write new text (the posting's title as headline, a generated summary) start unticked.
- **ATS-ready downloads:** `makeReady()` rebuilds the version from the current review fields, ticked changes and confirmed keywords for every comparison refresh and every download, so edits made after "Build" always reach the files. The layout is tidied into the standard section order, skills go on one comma-separated line, and languages read "English (C1)".
- **DOCX and PDF both:** the PDF comes from `resume-pdf.mjs`, a dependency-free writer producing a single-column, real-text PDF in standard Helvetica (Windows-1252, so umlauts, €, dashes and bullets work). It has right-aligned dates, page breaks that keep a heading with its first line, and A4 or Letter. `tests/resume-pdf.test.mjs` reads it back with pdf.js.
- **Parser:** `parseCv` picks up the location from the header (a city or country in a contact line).
- Browser tests cover document uploads, scoring, the subscription gate, and transfer to Enhance CV with isolated test accounts.
- **ATS-ready files in the Centred template:**
  - `centredBlocks()` in `studio-core.mjs` describes the Centred template's contact header, summary paragraph, section headings, experience entries and Core Competencies format.
  - `resumeDocxCentred()` (Cambria, the builder's serif) and `resumePdf()` (Times, the template's serif fallback, since Cambria/Caladea can't be redistributed) both draw from these blocks, with the template's sizes, colours and clickable links.
  - Links are written out as text (linkedin.com/in/…) because parsers read the visible text.
- **Languages:** `parseCv` splits "English (C1), German (B2)" into separate languages and reads levels in brackets.

### Search for jobs from a CV

Job Search stores one CV and its editable roles, skills and filters in the account. The same account can still search by title. The CV is included in account export and deletion. Providers receive role and location queries. The optional profile refinement uses the FAST model and accepts only titles supported by the CV.

Apply migrations through 0038_free_job_searches.sql before enabling FREE_JOB_SEARCH=1. Each registered account can run one successful AI Job Search. The server uses the ordinary job providers, caches and spend limits, returning at most five matches. Empty searches and failed requests release the allowance. An in-flight request holds it for up to two minutes. The account can reopen its matches for six hours. Scheduled cleanup clears expired listings and account deletion removes the use record. Additional searches, pagination and tracking require Pro. Keep the legacy CV_SEARCH_FREE_TEASER disabled. CV_SEARCH_AI_REFINE enables optional Pro title extraction.

## Public search and branding

See [SEO.md](SEO.md) for staging checks, production routing and Search Console. To rebuild the browser icons and social thumbnails, install Playwright with Edge and run `node scripts/render-brand.mjs`. The optional `PLAYWRIGHT_NODE_MODULE` variable selects an existing installation. The public homepage opens directly. Use `/?intro=1` to preview the full cinematic entrance.
