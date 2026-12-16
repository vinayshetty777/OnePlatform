import sys
from common import BASE, CV, JOB, LINKEDIN_JOB, OUT  # sets up the Playwright path first
from playwright.sync_api import sync_playwright
from authctx import fresh_context, RESET_JS
fails = []
def check(name, ok):
    print(("PASS " if ok else "FAIL ") + name)
    if not ok: fails.append(name)
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge")
    ctx = fresh_context(b, viewport={"width": 1400, "height": 1000})
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(BASE + "/resume-builder"); page.wait_for_selector("#sheet .doc")
    page.get_by_role("link", name="Enhance CV", exact=True).click()
    page.wait_for_url("**/enhance-cv"); page.wait_for_selector("#sheet .doc")
    check("Enhance CV tab navigates to /enhance-cv", page.url.endswith("/enhance-cv"))
    check("Enhance CV tab is highlighted", page.get_by_role("link", name="Enhance CV", exact=True).get_attribute("aria-current") == "page")
    check("Resume builder tab is not highlighted", page.locator('.op-tools a[href="/resume-builder"]').get_attribute("aria-current") is None)
    check("page title says Enhance CV", page.title().startswith("Enhance CV"))
    check("tailoring panel is open and first", page.locator("#cv-text").is_visible())
    check("manual contact panel is collapsed", not page.get_by_label("Full name").is_visible())
    page.locator('.op-tools a[href="/resume-builder"]').click()
    page.wait_for_url("**/resume-builder"); page.wait_for_selector("#sheet .doc")
    check("Resume builder tab is highlighted on its page", page.locator('.op-tools a[href="/resume-builder"]').get_attribute("aria-current") == "page")
    page.locator("#guide-next").click()
    check("guided editor shows contact fields", page.get_by_label("Full name").is_visible())
    check("build panel collapsed in the manual editor", not page.locator("#cv-text").is_visible())
    check("no page errors", not errors)
    b.close()
print("TAB TEST PASSED" if not fails else "FAILURES: " + ", ".join(fails))
