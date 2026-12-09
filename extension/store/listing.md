# One Platform Copilot: store listing

Use this text for the Chrome Web Store (developer dashboard) and Microsoft Edge Add-ons (Partner Center).

## Basics
- **Name:** One Platform Copilot
- **Short description (132 characters max):** Fill job applications on Greenhouse, Lever, Workday and more with your One Platform résumé, cover letter and answers.
- **Category:** Productivity (Chrome: "Workflow & Planning"; Edge: "Productivity")
- **Language:** English
- **Website:** https://oneplatformcareers.com/ · **Support:** support@oneplatformcareers.com
- **Privacy policy URL:** https://oneplatformcareers.com/copilot/privacy

## Detailed description
One Platform Copilot fills job application forms for you, so you spend your time on the applications that matter instead of retyping the same details.

Open an application on Greenhouse, Lever, Ashby, Workday, SmartRecruiters, Workable, Recruitee, Personio, BambooHR, Breezy or Teamtailor and choose Autofill. Copilot fills in:
• your name, email, phone and location
• your LinkedIn, GitHub and portfolio links
• your current job, school and degree
• answers you saved for common questions: salary expectation, notice period, start date, work permit, languages, relocation
• your cover letter, and it attaches your résumé as a Word file

If the job is in your One Platform Auto-apply queue, Copilot uses the résumé and cover letter tailored for that job.

You stay in control:
• Copilot only fills empty fields and never overwrites what you typed
• every filled field is outlined so you can check it
• questions it cannot answer are listed for you
• sensitive questions (gender, ethnicity, disability, date of birth) are left to you
• Copilot never submits: you review and submit yourself
• after submitting, one click records the application in your One Platform tracker

Copilot needs a free One Platform account. Connect it from the Auto-apply page; disconnect at any time.

## Single purpose (Chrome asks for this)
Fill job application forms with the user's own details from their One Platform account.

## Permission justifications
- **storage:** remembers the user's connection to One Platform and their saved answers.
- **activeTab and scripting:** fills a form on a site Copilot does not open on automatically, only when the user chooses "Autofill this page" in the extension menu.
- **Host permissions (application sites and the One Platform site):** shows the Autofill panel on job application pages and fetches the user's own résumé and answers from their One Platform account.
- **Remote code:** none. All code ships in the package.

## Data use (privacy practices form)
- **Collected:** personally identifiable information (name, email, phone, location), the user's résumé content, and the address of application pages the user fills.
- **Use:** only to fill the application forms the user opens; not sold, not used for advertising or credit decisions, not transferred to third parties apart from the employer forms the user submits.
- Certify: data is not sold; not used or transferred for purposes unrelated to the single purpose; not used to determine creditworthiness.

## Images
- Icon: `extension/icons/icon-128.png` (128 × 128)
- Screenshots (1280 × 800): `extension/store/screenshots/1-autofill.png`, `2-connect.png`, `3-tracker.png`
- Small promo tile (440 × 280): `extension/store/screenshots/promo-small.png`
- Marquee (1400 × 560, optional): `extension/store/screenshots/promo-marquee.png`
Make them with `python extension/store/make-screenshots.py` while the preview runs.

## Package
`COPILOT_ORIGINS=https://YOUR-DOMAIN node copilot-store.mjs` writes `dist/copilot-store/one-platform-copilot-<version>.zip`.
After the listing is approved, set `COPILOT_CHROME_URL` and `COPILOT_EDGE_URL` so the app's button opens the store pages.
