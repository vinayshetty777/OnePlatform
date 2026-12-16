# One Platform search visibility

The public site and XML sitemap use https://oneplatformcareers.com. The app, sign-in links, account APIs and checkout stay on https://app.oneplatformcareers.com. The Google Search Console Domain property for oneplatformcareers.com was verified via Cloudflare on 12 December 2026. Preserve the verification TXT record.

## Release check for both hosts

The apex previously served the testing Worker as its custom domain. Google had already selected the apex homepage as canonical. The production route on oneplatformcareers.com/* takes precedence over that binding. Keep the route in the production configuration. The testing database and its sessions are separate from production. Avoid removing the route without first reviewing the old origin. Use a testing version URL for previews. Deploying a new testing version directly to its live hostname before the production route is in place changes the public website.

1. Upload a version to the testing Worker with `wrangler versions upload --config wrangler.testing.jsonc --keep-vars --preview-alias mono-release`. Verify its URL and bindings. Run `node scripts/check-public-release.mjs --staging`. The staging version shares testing bindings. Never use live billing secrets for this check.
2. Run the existing sign-in, email, pricing and browser regression tests. Verify the app’s settings before production deployment. Keep the production database, payment, authentication and private project settings separate from testing.
3. Deploy with the production configuration after approval. Check both hostnames, every redirect and the live XML sitemap with `node scripts/check-public-release.mjs` before submitting the sitemap. Test public access with no login. Check active sessions and billing inside the app separately.

## What is public

- The homepage, six tool introductions, guide directory and thirteen articles are listed in `search-visibility.mjs`. Public responses include an English title, description, canonical link, Open Graph and Twitter cards, a site and organization graph, and breadcrumbs on subpages. The directory uses an ItemList in reading order. Article headlines match the visible headings.
- The homepage links to three English-language campaigns in `regional-guides.mjs`. Europe covers multi-country searches, the US covers career changes and India covers off-campus applications. The Europe guide links to the Germany student guide. Campaign links use public canonical paths with optional channel tags. Registration retains only the selected tool.
- The public introductions to ATS Checker and Interview Prep are separate from the tools. The tools still require their existing account and pass checks. Job search introduces the service. It does not publish private search results as JobPosting records.
- The guides include examples and explain how matches and edits work. Keep content and markup consistent. Publish genuinely translated pages before adding hreflang. Add regional guides only for distinct local questions.
- Links and article content work without client JavaScript. Keep the public site's text readable by search crawlers. Google describes [AI search visibility](https://developers.google.com/search/docs/appearance/ai-features). [OpenAI's crawler documentation](https://developers.openai.com/api/docs/bots) distinguishes OAI-SearchBot from GPTBot. The site uses the same public search policy for crawlers and visitors. Check external CDN bot controls independently.
- The Worker adds noindex to signed-in pages, APIs, login, account, checkout, individual projects, duplicate market pages, unlisted responses and non-production HTML. API paths are also disallowed in robots.txt. Only approved public routes enter the sitemap. [Robots directives](https://developers.google.com/search/docs/crawling-indexing/block-indexing) complement server-side authorization. Keep private customer content out of public content and diagnostics.

## OpenSEO checks

Run `npm run seo:audit` from the application directory after installing development dependencies. The command builds the Worker, reads the public pages without a session and writes `.seo-reports/local.html`, `local.json` and `local-keywords.txt`. A failing check returns a nonzero exit code. The regression suite also runs the auditor. For a read-only comparison with production, run `node scripts/open-seo.mjs --live`. The output filenames start with `live`. The live site can have fewer articles while changes await deployment.

The audit runs [OpenSEO’s page analyzer and issue reporters](https://github.com/every-app/open-seo/tree/e00d5d6a1d06842a056f7cb75c858d6cc7c7c6e9/src/server/lib/audit) on HTML from the existing public sitemap check. It looks for duplicate visible text, title and description issues, heading order, absent alt attributes and thin content. The One Platform checks cover public route restrictions, canonical links, breadcrumbs, sharing images, crawl depth and private-page exclusions. The tool reads only anonymous public URLs, approved images, robots.txt and sitemap.xml. Reports are local and excluded from Git. No additional code runs in the customer browser or production Worker.

Each suggested query is an editorial starting point. To research these in a separate private OpenSEO instance, paste the keyword file into Saved Keywords, one query per line. Configure the relevant market and language before running any paid checks. [OpenSEO setup and credentials](https://github.com/every-app/open-seo/blob/e00d5d6a1d06842a056f7cb75c858d6cc7c7c6e9/docs/DATAFORSEO_API_KEY.md) are separate from One Platform. Keep provider credentials in that instance. This integration does not start paid requests, rank tracking, MCP, a dashboard server or automated submissions.

The MIT license and generated audit module live in `scripts/vendor/open-seo/`. To reproduce them, clone the upstream repository and run `node scripts/import-open-seo.mjs /path/to/open-seo`. The importer reads the pinned commit with Git. Review source, parser version, license and regression results when updating the pin.

## Before release

Run `npm run seo:audit`, `node --test tests/*.test.mjs` and `python tests/browser/test_seo_pages.py`. The audit exercises the compiled Worker with production-format requests locally. It checks every sitemap URL and follows plain links from the homepage. The browser test checks three widths with scripting off. On a preview host expect a sitewide robots disallow and noindex even when the sitemap is available for testing.

## Search Console release checks

1. Select the existing [Search Console](https://search.google.com/search-console) [domain property](https://support.google.com/webmasters/answer/34592?hl=en) for oneplatformcareers.com, or verify it through DNS if necessary. Retain the verification record. Never replace other TXT records.
2. As an alternative for a URL-prefix property, set the optional Worker variable `GOOGLE_SITE_VERIFICATION` to the content value of Google's verification tag. `BING_SITE_VERIFICATION` serves the corresponding Bing tag. These are public verification strings. Do not supply credentials, HTML or API keys. No tag is needed for DNS verification.
3. After the approved production deployment, run `node scripts/seo-audit.mjs --live`. This contacts only the public site, without login or cookies. Confirm that HTTPS requests to /robots.txt and /sitemap.xml return 200 without a challenge and that the live audit passes. Check DNS, redirects, canonical and robots output for the apex as well.
4. [Submit the sitemap](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap) at https://oneplatformcareers.com/sitemap.xml once the live check passes. Inspect the homepage, an introduction and a guide in Search Console. Check the rendered text, selected canonical and crawl access. [Request indexing](https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl) for key URLs. Check the article and breadcrumb markup with the [Rich Results Test](https://search.google.com/test/rich-results).
5. Revisit Pages and Sitemaps for errors. Track non-brand impressions, clicks, click-through rate and queries by page, device and country. Monitor Core Web Vitals with field data when available, especially homepage LCP, INP and CLS. Use aggregate Search Console data. This change adds no tracking pixels or analytics cookies.

A successful crawl test indicates eligibility only. Search engines decide what gets indexed, ranked or cited.
