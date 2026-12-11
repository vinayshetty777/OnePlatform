# Interface localization

Interface language is an account preference, with a browser default before sign-in and an explicit language switch. It is independent of document language, posting language, billing country, prices, and stored user text.

| Release group | Languages | Accountable roles |
| --- | --- | --- |
| Foundation | English (fallback), German | Frontend maintainer owns message IDs and routing. A German-language reviewer approves copy. |
| Latin scripts | French and Spanish, followed by Brazilian Portuguese | Product copy owner supplies source strings. A native reviewer per locale approves complete workflows. |
| RTL and non-Latin | Arabic, Hebrew, Hindi, Japanese, Simplified Chinese, Korean, Russian and Thai | Frontend accessibility owner reviews direction and fonts. Native reviewers approve screen and validation copy. |

These are proposed roles. Assign named owners before a locale enters release review. Support owns support content, finance owns billing and receipt wording, and the legal owner approves terms, privacy notices, and transactional translations.

1. Extract navigation, authentication, plans and document-build messages into ICU catalogs. Use stable IDs and named interpolation parameters. Then localize profile, ATS, interview, job search and support. Include button states, retries, errors, empty states and accessibility labels.
2. Set HTML language and direction at the page boundary. Keep user documents in their own direction. Exercise RTL and long translations at 320 and 390 CSS pixels and with 200% zoom.
3. Add a CI catalog check. For each enabled locale, compare IDs and interpolation parameter names with English, validate ICU syntax and plural categories, and fail on missing, extra or malformed messages. Allow fallback only for locales that are still disabled. Report translated counts by workflow in the check output.
4. Require end-to-end sign-in, build, retry, checkout preview and support tests before enabling a locale. Include links, keyboard controls, screen-reader announcements and formatting of dates, amounts and country names.
