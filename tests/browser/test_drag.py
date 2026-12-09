import sys
from common import BASE, CV, JOB, LINKEDIN_JOB, OUT  # sets up the Playwright path first
from playwright.sync_api import sync_playwright
from authctx import fresh_context, RESET_JS

errors = []

with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge")
    page = fresh_context(browser, viewport={"width": 1400, "height": 900}).new_page()
    page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    page.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" and "404" not in m.text else None)
    page.goto(BASE + "/resume-builder")
    page.wait_for_selector("#sheet .doc")

    page.get_by_label("Full name").fill("Ada Test")
    # Add two entries to experience so we can reorder them
    exp = page.locator('[data-section]').first
    exp.get_by_role("button", name="Add entry").click()
    page.get_by_label("Job title", exact=True).nth(0).fill("First Role")
    exp.get_by_role("button", name="Add entry").click()
    page.get_by_label("Job title", exact=True).nth(1).fill("Second Role")
    page.wait_for_timeout(300)  # the preview redraws shortly after typing

    before = page.locator("#sheet").inner_text()
    assert before.index("First Role") < before.index("Second Role")

    # Drag the second entry above the first using its handle
    entries = page.locator(".entries > .card")
    entries.nth(0).evaluate("e => e.scrollIntoView({block: 'start'})")
    entries.nth(1).locator(".handle").drag_to(entries.nth(0))
    page.wait_for_timeout(300)
    after = page.locator("#sheet").inner_text()
    print("entry order after drag:", after.index("Second Role") < after.index("First Role"))
    assert after.index("Second Role") < after.index("First Role"), "entry drag did not reorder"

    # Drag the Skills section above Experience using its section handle
    sections = page.locator("#sections > .card")
    count = sections.count()
    print("sections:", count)
    # Dispatch the drag events directly: the Skills card sits below the visible pane, so a pointer drag would start off-screen.
    page.evaluate("""() => {
      const cards = [...document.querySelectorAll('#sections > .card')];
      const src = cards[cards.length - 1], dst = cards[0];
      const dt = new DataTransfer();
      src.dispatchEvent(new DragEvent('dragstart', {bubbles: true, dataTransfer: dt}));
      dst.dispatchEvent(new DragEvent('dragover', {bubbles: true, cancelable: true, dataTransfer: dt}));
      dst.dispatchEvent(new DragEvent('drop', {bubbles: true, cancelable: true, dataTransfer: dt}));
      src.dispatchEvent(new DragEvent('dragend', {bubbles: true, dataTransfer: dt}));
    }""")
    page.wait_for_timeout(300)
    titles = page.locator("#sections > .card > details > summary .outline-caption strong").all_inner_texts()
    print("section order:", titles)
    assert titles[0] == "Core Competencies", "section drag did not reorder"

    # Reordering sections should not reorder entries (group isolation): entries still Second, First
    page.wait_for_timeout(400)
    preview = page.locator("#sheet").inner_text()
    assert preview.index("Second Role") < preview.index("First Role")

    # New templates render
    for template in ["modern", "sidebar", "minimal", "executive", "compact", "classic"]:
        page.locator(f'input[name="template"][value="{template}"]').check()
        cls = page.locator("#sheet .doc").get_attribute("class")
        assert ("tpl-" + template) in cls, template
    page.locator("#sheet").screenshot(path=str(OUT / "resume_creative.png"))

    # Reload: the reordered document persists (local cache)
    page.wait_for_timeout(500)
    page.reload()
    page.wait_for_selector("#sheet .doc")
    assert page.locator("#sections > .card > details > summary .outline-caption strong").first.inner_text() == "Core Competencies", "order not persisted"

    # Cover letter: elegant template and paragraph drag
    cover = fresh_context(browser, viewport={"width": 1400, "height": 900}).new_page()
    cover.on("pageerror", lambda e: errors.append("cover pageerror: " + str(e)))
    cover.goto(BASE + "/cover-letter")
    cover.wait_for_selector("#sheet .doc")
    cover.locator('input[name="cover-template"][value="executive"]').check()
    assert "tpl-executive" in cover.locator("#sheet .doc").get_attribute("class")
    cover.get_by_role("button", name="Add paragraph").click()
    cover.locator("#body textarea").nth(0).fill("FIRST PARA")
    cover.locator("#body textarea").nth(1).fill("SECOND PARA")
    paras = cover.locator("#body > .card")
    paras.nth(0).evaluate("e => e.scrollIntoView({block: 'start'})")
    paras.nth(1).locator(".handle").drag_to(paras.nth(0))
    cover.wait_for_timeout(300)
    body = cover.locator("#sheet").inner_text()
    assert body.index("SECOND PARA") < body.index("FIRST PARA"), "paragraph drag failed"
    cover.screenshot(path=str(OUT / "cover_elegant.png"))
    browser.close()

print("ERRORS:" if errors else "NO PAGE ERRORS")
for e in errors:
    print(" -", e)
print("DRAG TEST PASSED")
