"""Exercise the Enhance CV navigation and its live editing controls on both layouts."""
import os
from pathlib import Path
from common import CV, JOB
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect


def verify(page, url, width):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(url + "/enhance-cv")
    tabs = page.get_by_role("tablist", name="Résumé editing tools")
    setup = tabs.get_by_role("tab", name="Set up")
    edit = tabs.get_by_role("tab", name="Edit")
    review = tabs.get_by_role("tab", name="Review")
    expect(setup).to_have_attribute("aria-selected", "true")
    expect(page.locator(".editor-tools:visible > details[open]")).to_have_attribute("id","build-panel")
    expect(page.locator("#sheet .doc")).to_be_visible()
    setup.focus()
    page.keyboard.press("ArrowRight")
    expect(edit).to_be_focused()
    expect(page.locator("#contact-panel > summary")).to_be_visible()
    page.locator("#contact-panel > summary").click()
    page.get_by_label("Full name", exact=True).fill("Robin Example")
    page.locator("#summary-panel > summary").click()
    expect(page.get_by_label("Full name", exact=True)).to_be_hidden()
    expect(page.locator("#sheet")).to_contain_text("Robin Example", ignore_case=True)
    review.click()
    expect(page.locator("#ats-exact")).to_be_visible()
    expect(page.locator("#ats-target")).to_be_hidden()
    page.locator("#ats-options").click()
    expect(page.locator("#ats-target")).to_be_visible()
    setup.click()
    page.locator("#manual > summary").click()
    page.locator("#style-picker").click()
    expect(page.locator("#layout-dialog")).to_be_visible()
    page.locator("#close-layout").click()
    page.locator("#build-panel > summary").click()
    page.locator("#cv-text").fill(CV)
    page.locator("#build-job").fill(JOB)
    page.get_by_text("Build options",exact=True).click()
    page.locator("#build-pages").select_option("1")
    page.locator("#build-ai").uncheck()
    review.click()
    setup.click()
    expect(page.locator("#cv-text")).to_have_value(CV)
    page.locator("#build").click()
    expect(page.locator("#build-status")).to_contain_text("Saved as project", timeout=90000)
    page.locator("#edit-built-resume").click()
    expect(edit).to_have_attribute("aria-selected", "true")
    sections = page.locator("#sections > .card > details")
    assert sections.count() >= 3
    assert page.locator("#sections details[open]").count() == 0
    experience = sections.filter(has=page.locator(":scope > summary strong", has_text="Experience"))
    experience.locator(":scope > summary").click()
    entries = experience.locator(".entries > .card > details")
    entries.first.locator(":scope > summary").click()
    assert entries.first.locator("input").first.is_visible()
    experience.get_by_role("button", name="Add entry", exact=True).click()
    last = entries.last
    expect(last).to_have_attribute("open", "")
    last.locator("input").first.fill("Reporting Engineer")
    expect(last.locator(":scope > summary")).to_contain_text("Reporting Engineer")
    last.get_by_role("button", name="Up", exact=True).click()
    expect(experience.locator(".entries details[open] > summary")).to_contain_text("Reporting Engineer")
    review.click()
    page.locator("#adjust-menu").click()
    page.locator("#arrange").click()
    expect(edit).to_have_attribute("aria-selected", "true")
    expect(page.locator("#sections-panel > summary")).to_be_focused()
    if width <= 640:
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        for el in tabs.get_by_role("tab").all():
            assert el.bounding_box()["height"] >= 44
        page.locator("#sections-panel > summary").click()
    if os.environ.get("CHECK_SIDEBAR_DIR"):
        page.evaluate("window.scrollTo(0,0)")
        page.screenshot(path=Path(os.environ["CHECK_SIDEBAR_DIR"]) / f"sidebar-{width}.png")
    page.locator("#preview-pages").click()
    expect(page.locator("#preview-frame").content_frame.locator(".pagedjs_page").first).to_be_visible(timeout=45000)
    page.locator("#preview-close").click()
    page.goto(url + "/resume-builder")
    expect(page.locator("#guide-title")).to_have_text("Choose a template")
    page.locator("#guide-full").click()
    expect(page.locator("#sheet .doc")).to_be_visible()
    expect(tabs).to_be_visible()
    edit.click()
    expect(page.locator("#sections-panel > summary")).to_be_visible()
    assert page.locator(".editor-tools > details").count() == 8
    assert not errors, errors


with worker() as (url, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    for width in [1366, 360]:
        context = browser.new_context(viewport={"width":width, "height":820})
        user = f"sidebar-{width}"
        sign_in(context, url, db, user)
        subscribe(db, user)
        verify(context.new_page(), url, width)
        print(f"Verified Enhance CV sidebar at {width}px", flush=True)
        context.close()
    browser.close()
