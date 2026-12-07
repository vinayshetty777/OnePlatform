import sys
from common import BASE, CV, JOB, LINKEDIN_JOB, OUT  # sets up the Playwright path first
from playwright.sync_api import sync_playwright
from authctx import fresh_context, RESET_JS

errors = []

def watch(page, label):
    page.on("pageerror", lambda e: errors.append(f"{label} pageerror: {e}"))
    page.on("console", lambda m: errors.append(f"{label} console.{m.type}: {m.text}") if m.type == "error" else None)

with sync_playwright() as p:
    browser = None
    for channel in ("msedge", "chrome", None):
        try:
            browser = p.chromium.launch(channel=channel) if channel else p.chromium.launch()
            break
        except Exception as exc:
            errors.append(f"launch {channel}: {str(exc).splitlines()[0]}")
    if browser is None:
        print("NO BROWSER", errors)
        sys.exit(1)

    context = fresh_context(browser, viewport={"width": 1400, "height": 900}, accept_downloads=True)
    page = context.new_page()
    watch(page, "resume")
    page.goto(BASE + "/resume-builder")
    page.wait_for_selector("#sheet .doc")

    # Contact details
    page.get_by_label("Full name").fill("Ada Test")
    page.get_by_label("Headline, for example Data Analyst").fill("Data Analyst")
    page.get_by_label("Email", exact=True).fill("ada@example.com")

    # Add an experience entry and fill it
    page.locator("[data-section]").first.get_by_role("button", name="Add entry").click()
    page.get_by_label("Job title", exact=True).first.fill("Data Analyst")
    page.get_by_label("Company").first.fill("Acme")
    page.get_by_label("Achievements, one per line").first.fill("Responsible for dashboards\nBuilt SQL pipelines that cut report time by 40%")

    # Improve bullets (local) and check the rewrite
    page.get_by_role("button", name="Improve bullets").first.click()
    preview = page.locator("#sheet").inner_text()
    assert "Owned dashboards" in preview, "local bullet rewrite not applied"
    assert "Acme" in preview, "company missing from preview"

    # Switch template and check class change
    page.locator("input[name=template][value=sidebar]").check()
    assert "tpl-sidebar" in page.locator("#sheet .doc").get_attribute("class")

    # Job match adds missing keyword chip
    page.locator("#job").fill("We need SQL, dashboards, Power BI and stakeholder reporting experience.")
    page.wait_for_timeout(300)
    assert "Job keywords in your résumé" in page.locator("#match").inner_text()

    # Checks render with a score
    assert "% of checks passed" in page.locator("#checks").inner_text()

    # Reload: saved data persists
    page.wait_for_timeout(600)
    page.reload()
    page.wait_for_selector("#sheet .doc")
    assert "Ada Test" in page.locator("#sheet").inner_text(), "resume did not persist after reload"

    # Cover letter page
    cover = context.new_page()
    watch(cover, "cover")
    cover.goto(BASE + "/cover-letter")
    cover.wait_for_selector("#sheet .doc")
    assert cover.locator("#generate").count() == 1, "cover letter generator present"

    # Print preview CSS is applied (media print emulation)
    page.emulate_media(media="print")
    assert page.locator(".editor-pane").is_hidden(), "editor pane should hide when printing"
    page.emulate_media(media="screen")

    browser.close()

print("ERRORS:" if errors else "NO PAGE ERRORS")
for e in errors:
    print(" -", e)
print("SMOKE PASSED")
