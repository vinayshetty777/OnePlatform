"""Exercise drag handles, template switching and draft persistence in real local editors."""
import re
from common import BASE
from playwright.sync_api import sync_playwright, expect
from authctx import fresh_context


def expand(details):
    if details.get_attribute("open") is None:
        details.locator(":scope > summary").click()


def layout(page, name):
    page.locator("#style-picker").click()
    page.locator(f'#gallery button[value="{name}"]').click()
    page.locator("#use-layout").click()
    expect(page.locator("#sheet .doc")).to_have_class(re.compile("tpl-"+name))


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    errors = []

    def editor(route):
        page = fresh_context(browser, viewport={"width":1400,"height":1200}, reduced_motion="reduce").new_page()
        page.set_default_timeout(12000)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(BASE+"/"+route)
        expect(page.locator("#sheet .doc")).to_be_visible(timeout=20000)
        return page

    page = editor("resume-builder")
    page.locator("#guide-full").click()
    page.get_by_label("Full name", exact=True).fill("Ada Test")
    expand(page.locator("#sections-panel"))
    sections = page.locator("#sections > .card")
    experience = sections.filter(has=page.locator("summary .outline-caption strong").filter(has_text="Experience")).first
    expand(experience.locator(":scope > details"))
    for title in ["First Role", "Second Role"]:
        experience.get_by_role("button", name="Add entry", exact=True).click()
        experience.locator('.entry-form:visible [data-field="title"] input').fill(title)
    sheet = page.locator("#sheet")
    expect(sheet).to_contain_text(re.compile("First Role.*Second Role", re.S))
    entries = experience.locator(".entries > .card")
    expect(entries).to_have_count(2)
    entries.nth(1).locator("summary .handle").drag_to(entries.first.locator("summary"))
    expect(sheet).to_contain_text(re.compile("Second Role.*First Role", re.S))

    # Collapse the active section to keep both drag handles in the viewport.
    exp_details = experience.locator(":scope > details")
    if exp_details.get_attribute("open") is not None:
        exp_details.locator(":scope > summary").click()
    headings = page.locator("#sections > .card > details > summary .outline-caption strong")
    original = headings.all_inner_texts()
    skills_index = next(i for i, t in enumerate(original) if re.search("skills|competenc", t, re.I))
    assert skills_index > 0, original
    sections.nth(skills_index).locator(":scope > details > summary .handle").drag_to(
        sections.first.locator(":scope > details > summary"))
    reordered = [original[skills_index], *original[:skills_index], *original[skills_index+1:]]
    expect(headings).to_have_text(reordered)
    page.locator("#editor-tab-setup").click()
    expand(page.locator("#manual"))
    for name in ["modern", "sidebar", "minimal", "executive", "compact", "classic"]:
        layout(page, name)
    page.reload()
    expect(headings).to_have_text(reordered)
    expect(sheet).to_contain_text(re.compile("Second Role.*First Role", re.S))
    page.close()

    cover = editor("cover-letter")
    expand(cover.locator("#letter-style"))
    layout(cover, "executive")
    cover.locator("#editor-tab-edit").click()
    expand(cover.locator("#letter-body"))
    cover.get_by_role("button", name="Add paragraph", exact=True).click()
    paragraphs = cover.locator("#body > .card")
    expand(cover.locator("#body .outline-item").nth(0))
    paragraphs.nth(0).locator("textarea").fill("FIRST PARA")
    expand(cover.locator("#body .outline-item").nth(1))
    paragraphs.nth(1).locator("textarea").fill("SECOND PARA")
    expect(cover.locator("#sheet")).to_contain_text(re.compile("FIRST PARA.*SECOND PARA", re.S))
    paragraphs.nth(1).locator(".handle").drag_to(paragraphs.first)
    expect(cover.locator("#sheet")).to_contain_text(re.compile("SECOND PARA.*FIRST PARA", re.S))
    assert not errors, errors
    browser.close()
print("DRAG TEST PASSED")
