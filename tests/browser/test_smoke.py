import sys
from common import BASE, CV, JOB, LINKEDIN_JOB, OUT  # sets up the Playwright path first
from playwright.sync_api import sync_playwright, expect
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

    # Follow the same controls as the guided builder, including a reviewed rewrite.
    page.locator('[data-layout="modern"]').click()
    expect(page.locator("#sheet .tpl-modern")).to_be_visible()
    page.locator("#guide-next").click()
    page.get_by_label("Full name",exact=True).fill("Ada Test")
    page.locator("#resume-headline").fill("Data Analyst")
    page.get_by_label("Email", exact=True).fill("ada@example.com")
    page.locator("#guide-next").click()
    page.get_by_role("button", name="Add a position", exact=True).click()
    entry=page.locator(".entry-form:visible").first
    entry.locator('[data-field="title"] input').fill("Data Analyst")
    entry.locator('[data-field="company"] input').fill("Acme")
    source="I built SQL pipelines that cut report time by 40%."
    revised="Built SQL pipelines that cut report time by 40%."
    entry.locator("textarea").fill(source)
    page.route("**/api/draft",lambda route:route.fulfill(json={
        "edits":[{"id":0,"text":revised,"quote":source}],"benefits":[{"id":0,"kind":"clarity","evidence":source}],
        "outcome":"edited","localIds":[],"unavailable":False}))
    assistant=page.locator(".editor-assistant:visible").first
    assistant.locator("summary").first.click()
    assistant.get_by_role("button",name="Enhance section",exact=True).click()
    assistant.get_by_role("button",name="Apply",exact=False).first.click()
    expect(page.locator("#sheet")).to_contain_text(revised)
    expect(page.locator("#sheet")).to_contain_text("Acme")
    page.locator("#guide-full").click()
    page.locator("#editor-tab-review").click()
    expect(page.locator("#ats-panel")).to_be_visible()
    page.locator("#job").fill("Data Analyst. We need SQL, dashboards, Power BI and stakeholder reporting experience.")
    expect(page.locator(".ats-number")).to_contain_text("%")
    expect(page.locator("#checks")).to_contain_text("%")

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
assert not errors, errors
print("SMOKE PASSED")
