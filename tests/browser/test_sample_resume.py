from common import BASE, OUT  # sets up the Playwright path first
from playwright.sync_api import sync_playwright
from authctx import fresh_context

fails, errors = [], []
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (" | " + detail if detail else "")); fails.append(name) if not ok else None
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge"); page = fresh_context(b, viewport={"width": 1400, "height": 1800}).new_page()
    page.on("pageerror", lambda e: errors.append(str(e))); page.on("dialog", lambda d: d.accept())
    for path in ["/resume-builder", "/enhance-cv"]:
        page.goto(BASE + path); page.wait_for_selector("#sheet .doc"); page.wait_for_timeout(400)
        check(path + ": sample shown on an empty résumé", "Alex Morgan" in page.locator("#sheet").inner_text().title() and "sample-sheet" in page.locator("#sheet").get_attribute("class"))
        check(path + ": printing waits for real content", page.locator("#print").is_disabled())
    page.goto(BASE + "/resume-builder"); page.wait_for_selector("#sheet .doc"); page.wait_for_timeout(300)
    page.reload(); page.wait_for_selector("#sheet .doc"); page.wait_for_timeout(300)
    check("sample shown again on every visit", "Alex Morgan" in page.locator("#sheet").inner_text().title())
    page.locator("#style-picker").evaluate("b => b.closest('details').open = true")
    page.locator("#style-picker").click()
    page.locator('#gallery button[value="classic"]').click()
    page.locator("#use-layout").click()
    page.get_by_label("Full name").evaluate("input => input.closest('details').open = true")
    check("sample follows the chosen template", "tpl-classic" in page.locator("#sheet .doc").get_attribute("class"))
    page.get_by_label("Full name").fill("Priya Sharma"); page.wait_for_timeout(600)
    text = page.locator("#sheet").inner_text().title()
    check("typing replaces the sample with the user's résumé", "Priya Sharma" in text and "Alex Morgan" not in text and "sample-sheet" not in page.locator("#sheet").get_attribute("class"))
    check("printing available once there is content", page.locator("#print").is_enabled())
    page.get_by_label("Full name").fill(""); page.wait_for_timeout(600)
    check("clearing everything brings the sample back", "Alex Morgan" in page.locator("#sheet").inner_text().title())
    check("no page errors", not errors, "; ".join(errors[:2]))
    page.screenshot(path=str(OUT / "sample_resume.png"))
    b.close()
print("SAMPLE RESUME TEST PASSED" if not fails else "FAILURES: " + ", ".join(fails))
