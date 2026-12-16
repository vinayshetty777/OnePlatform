"""Confirm short and long résumé and cover letter print limits on a disposable account."""
import re
from common import BASE
from playwright.sync_api import sync_playwright, expect
from authctx import fresh_context


def expand(details):
    if details.get_attribute("open") is None:
        details.locator(":scope > summary").click()


def print_pages(page, paper, maximum):
    data = page.pdf(format=paper, print_background=True, prefer_css_page_size=True)
    count = len(re.findall(rb"/Type\s*/Page\b", data))
    assert 1 <= count <= maximum, (paper, maximum, count)
    assert data.startswith(b"%PDF-")
    return count


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    errors = []

    def editor(route):
        page = fresh_context(browser, viewport={"width":1400,"height":1000}, reduced_motion="reduce").new_page()
        page.set_default_timeout(12000)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(BASE+"/"+route)
        expect(page.locator("#sheet .doc")).to_be_visible(timeout=20000)
        return page

    page = editor("resume-builder")
    page.locator("#guide-full").click()
    page.get_by_label("Full name", exact=True).fill("Ada Test")
    page.locator("#resume-headline").fill("Data Analyst")
    page.locator("#personal").get_by_label("Email", exact=True).fill("ada@example.invalid")
    page.locator("#personal").get_by_label("Phone").fill("+49 30 1234567")
    page.locator("#personal").get_by_label("Location").fill("Berlin")
    expand(page.locator("#summary-panel"))
    page.locator("#summary textarea").first.fill("Data analyst with five years of experience in SQL reporting and dashboards for finance teams.")

    def append_roles(first, last, bullet_count, extra_words):
        page.locator("#editor-tab-edit").click()
        expand(page.locator("#sections-panel"))
        experience = page.locator("#sections > .card").filter(has=page.locator("summary .outline-caption strong").filter(has_text="Experience")).first
        expand(experience.locator(":scope > details"))
        for index in range(first, last+1):
            experience.get_by_role("button", name="Add entry", exact=True).click()
            entry = experience.locator(".entry-form:visible").last
            for key, value in [("title", f"Role {index}"), ("company", f"Company {index}"), ("start", "2019"), ("end", "2021")]:
                entry.locator(f'[data-field="{key}"] input').fill(value)
            bullets = "\n".join(
                f"Delivered project {index}-{j+1} for stakeholders, improving reporting speed by {10+j}% using SQL and Power BI" +
                " workstream"*extra_words for j in range(bullet_count))
            entry.locator("textarea").first.fill(bullets)
        expect(page.locator("#sheet")).to_contain_text(f"Company {last}")

    def setup(pages, paper="a4"):
        page.locator("#editor-tab-setup").click()
        expand(page.locator("#manual"))
        page.locator("#paper").select_option(paper)
        page.locator("#pages").select_option(str(pages))

    meta = page.locator("#page-meta")
    append_roles(1,1,2,2)
    for paper, label in [("a4", "A4"), ("letter", "Letter")]:
        setup(1,paper)
        expect(meta).to_contain_text(label)
        expect(page.locator("#print")).to_be_enabled()
        print_pages(page, label, 1)
    append_roles(2,4,4,4)
    setup(2)
    expect(meta).to_contain_text("A4")
    expect(page.locator("#print")).to_be_enabled()
    print_pages(page, "A4", 2)
    append_roles(5,10,8,20)
    for pages in [1,2]:
        setup(pages)
        expect(meta).to_contain_text(f"Too long for {pages} page")
        expect(page.locator("#print")).to_be_disabled()
    page.close()

    cover = editor("cover-letter")
    cover.locator("#editor-tab-edit").click()
    expand(cover.locator("#letter-details"))
    cover.get_by_label("Your name",exact=True).fill("Ada Test")
    cover.get_by_label("Company",exact=True).fill("Acme")
    cover.get_by_label("Job title you are applying for").fill("Data Analyst")
    expand(cover.locator("#letter-body"))
    cover.get_by_role("button",name="Add paragraph",exact=True).click()
    paragraphs = cover.locator("#body textarea")
    expand(cover.locator("#body .outline-item").nth(0))
    paragraphs.nth(0).fill("I am applying for the Data Analyst role at Acme.")
    expand(cover.locator("#body .outline-item").nth(1))
    paragraphs.nth(1).fill("I have built SQL reporting for five years.")
    expect(cover.locator("#sheet")).to_contain_text("SQL reporting")
    expect(cover.locator("#print")).to_be_enabled()
    print_pages(cover, "A4", 1)
    expand(cover.locator("#body .outline-item").nth(0))
    paragraphs.first.fill("Long paragraph sentence with detail about delivery. "*160)
    expect(cover.locator("#page-meta")).to_contain_text("Too long for the selected length")
    expect(cover.locator("#print")).to_be_disabled()
    assert not errors, errors
    browser.close()
print("ALL PAGE LIMIT CHECKS PASSED")
