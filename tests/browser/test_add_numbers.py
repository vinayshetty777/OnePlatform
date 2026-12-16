import sys
from common import BASE, CV, JOB, LINKEDIN_JOB, OUT  # sets up the Playwright path first
from playwright.sync_api import sync_playwright
from authctx import fresh_context
fails, errors = [], []
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (" | " + detail if detail else "")); fails.append(name) if not ok else None
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge"); page = fresh_context(b, viewport={"width":1400,"height":2200}).new_page()
    page.on("pageerror", lambda e: errors.append(str(e))); page.on("dialog", lambda d: d.accept())
    page.goto(BASE + "/enhance-cv"); page.wait_for_selector("#sheet .doc")
    if not page.locator("#build-source").is_visible():
        page.locator("#build-options > summary").click()
    page.locator("#build-source").select_option("cv")
    page.locator("#cv-text").fill(CV); page.locator("#build-job").fill(JOB); page.locator("#build-pages").select_option("1")
    page.locator("#build").click()
    page.wait_for_selector("#build:enabled", timeout=25000)
    page.locator("#editor-tab-review").click()
    if not page.locator("#ats-panel").evaluate("panel => panel.open"):
        page.locator("#ats-panel > summary").click()

    fold = page.locator("details.review-fold").filter(has=page.locator("#numbers-list"))
    if not fold.evaluate("d => d.open"):
        fold.locator("> summary").click()
    status = page.locator("#numbers-status").inner_text(); print("   ", status)
    cards = page.locator("#numbers-list .ai-change"); n = cards.count()
    check("bullets without numbers are listed", n >= 1 and "bullets have numbers" in status, str(n))
    card = page.locator("#numbers-list .ai-change", has_text="dashboards")
    check("dashboard bullet gets a fitting question", "users or reports" in card.inner_text(), card.inner_text()[:120])
    # typing in one answer must survive edits elsewhere
    other = cards.last.locator("input"); other.fill("for 12 clients")
    page.locator("#editor-tab-edit").click()
    if not page.locator("#contact-panel").evaluate("d => d.open"):
        page.locator("#contact-panel > summary").click()
    page.locator("#contact-panel").get_by_label("Location", exact=True).fill("Berlin, Germany")
    page.locator("#editor-tab-review").click()
    if not page.locator("#ats-panel").evaluate("panel => panel.open"):
        page.locator("#ats-panel > summary").click()
    if not fold.evaluate("d => d.open"):
        fold.locator("> summary").click()
    check("typed answer survives other edits", page.locator("#numbers-list .ai-change").last.locator("input").input_value() == "for 12 clients")
    card.locator("input").fill("used by 40 managers"); card.get_by_role("button", name="Add to bullet").click(); page.wait_for_timeout(700)
    sheet = page.locator("#sheet").inner_text()
    check("answer added to the bullet in the résumé", "used by 40 managers" in sheet)
    check("bullet leaves the list", page.locator("#numbers-list .ai-change", has_text="dashboards").count() == 0)
    check("count updates", page.locator("#numbers-list .ai-change").count() == n - 1)
    huge = page.locator("#numbers-list .ai-change").first
    huge.locator("input").evaluate("(el) => el.removeAttribute('maxlength')")
    huge.locator("input").fill("saving time " * 1500); huge.get_by_role("button", name="Add to bullet").click(); page.wait_for_timeout(700)
    print("   HUGE:", repr(huge.inner_text()[-150:]), "| sheet has:", "saving time saving time" in page.locator("#sheet").inner_text(), "| meta:", page.locator("#page-meta").inner_text()[:50], "| cards:", page.locator("#numbers-list .ai-change").count())
    check("answer that breaks the page limit is refused", "Not added" in page.locator("#numbers-list").inner_text() and "saving time saving time" not in page.locator("#sheet").inner_text())
    check("no page errors", not errors, "; ".join(errors[:2]))
    b.close()
print("NUMBERS TEST PASSED" if not fails else "FAILURES: " + ", ".join(fails))
