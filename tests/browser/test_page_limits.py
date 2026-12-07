import re, sys
from common import BASE, CV, JOB, LINKEDIN_JOB, OUT  # sets up the Playwright path first
from playwright.sync_api import sync_playwright
from authctx import fresh_context, RESET_JS

failures = []

def pdf_pages(data: bytes) -> int:
    return len(re.findall(rb"/Type\s*/Page[^s]", data))

def fill_resume(page, jobs, bullets_per_job, words_per_bullet, skills=6):
    page.get_by_label("Full name").fill("Ada Test")
    page.get_by_label("Headline, for example Data Analyst").fill("Data Analyst")
    page.get_by_label("Email", exact=True).fill("ada@example.com")
    page.get_by_label("Phone").fill("+49 30 1234567")
    page.locator("#personal").get_by_label("Location").fill("Berlin")
    page.locator("#summary textarea").fill("Data analyst with five years of experience in SQL reporting and dashboards for finance teams.")
    exp = page.locator("[data-section]").first
    for i in range(jobs):
        exp.get_by_role("button", name="Add entry").click()
        page.get_by_label("Job title", exact=True).nth(i).fill(f"Role {i+1}")
        page.get_by_label("Company").nth(i).fill(f"Company {i+1}")
        page.get_by_label("Start", exact=True).nth(i).fill("2019")
        page.get_by_label("End (or Present)").nth(i).fill("2021")
        text = "\n".join(
            f"Delivered project {j+1} for stakeholders, improving reporting speed by {10+j}% using SQL and Power BI " +
            " ".join(["workstream"] * max(0, words_per_bullet - 14))
            for j in range(bullets_per_job))
        page.get_by_label("Achievements, one per line").nth(i).fill(text)
    if skills:
        page.locator("[data-section]").nth(2).locator("textarea").fill(", ".join(f"Skill {i}" for i in range(skills)))

def check(name, cond, detail=""):
    print(("PASS " if cond else "FAIL ") + name + (" " + detail if detail else ""))
    if not cond:
        failures.append(name)

with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge")

    # 1. Short resume, 1-page target -> exactly 1 page in the PDF
    page = fresh_context(browser, viewport={"width": 1400, "height": 900}).new_page()
    page.goto(BASE + "/resume-builder")
    page.wait_for_selector("#sheet .doc")
    page.evaluate(RESET_JS)
    page.reload(); page.wait_for_selector("#sheet .doc")
    fill_resume(page, jobs=1, bullets_per_job=2, words_per_bullet=16)
    page.locator("#pages").select_option("1")
    page.wait_for_timeout(400)
    data = page.pdf(format="A4", print_background=True, prefer_css_page_size=True)
    n = pdf_pages(data)
    check("short resume, 1-page target -> PDF has 1 page", n == 1, f"(PDF pages: {n})")
    check("short resume print button enabled", page.locator("#print").is_enabled())

    # 2. Medium resume, 2-page target -> PDF is at most 2 pages
    page.locator("#pages").select_option("2")
    fill_resume(page, jobs=4, bullets_per_job=4, words_per_bullet=18)
    page.wait_for_timeout(400)
    meta = page.locator("#page-meta").inner_text()
    data = page.pdf(format="A4", print_background=True, prefer_css_page_size=True)
    n = pdf_pages(data)
    check("medium resume, 2-page target -> PDF has at most 2 pages", n <= 2, f"(PDF pages: {n}; meta: {meta[:90]})")
    check("medium resume, 2-page target -> print enabled when it fits", page.locator("#print").is_enabled() == ("Too long" not in meta))

    # 3. Very long resume, 1-page target -> must not claim to fit; printing disabled
    page.locator("#pages").select_option("1")
    fill_resume(page, jobs=8, bullets_per_job=6, words_per_bullet=22)
    page.wait_for_timeout(400)
    meta = page.locator("#page-meta").inner_text()
    check("very long resume, 1-page target -> says too long", "Too long for 1 page" in meta, f"(meta: {meta[:120]})")
    check("very long resume, 1-page target -> print disabled", page.locator("#print").is_disabled())

    # 4. Very long resume, 2-page target -> must not claim to fit; printing disabled
    page.locator("#pages").select_option("2")
    page.wait_for_timeout(400)
    meta = page.locator("#page-meta").inner_text()
    check("very long resume, 2-page target -> says too long or fits after reduction", ("Too long for 2 pages" in meta) or ("Fits 2 pages" in meta), f"(meta: {meta[:120]})")
    if "Too long" in meta:
        check("very long resume, 2-page target -> print disabled", page.locator("#print").is_disabled())

    # 5. US Letter with 1-page target and short content -> 1 page
    page.evaluate(RESET_JS)
    page.reload(); page.wait_for_selector("#sheet .doc")
    fill_resume(page, jobs=1, bullets_per_job=2, words_per_bullet=16)
    page.get_by_label("Paper").select_option("letter")
    page.locator("#pages").select_option("1")
    page.wait_for_timeout(400)
    data = page.pdf(format="Letter", print_background=True, prefer_css_page_size=True)
    n = pdf_pages(data)
    check("letter paper, 1-page target -> PDF has 1 page", n == 1, f"(PDF pages: {n})")

    # 6. Cover letter must fit one page; long letter disables printing
    cover = fresh_context(browser, viewport={"width": 1400, "height": 900}).new_page()
    cover.goto(BASE + "/cover-letter")
    cover.wait_for_selector("#sheet .doc")
    cover.evaluate(RESET_JS)
    cover.reload(); cover.wait_for_selector("#sheet .doc")
    cover.get_by_label("Your name").fill("Ada Test")
    cover.get_by_label("Company", exact=True).fill("Acme")
    cover.get_by_label("Job title you are applying for").fill("Data Analyst")
    cover.get_by_role("button", name="Add paragraph").click()
    cover.locator("#body textarea").nth(0).fill("I am applying for the Data Analyst role at Acme.")
    cover.locator("#body textarea").nth(1).fill("I have built SQL reporting for five years.")
    cover.wait_for_timeout(300)
    data = cover.pdf(format="A4", print_background=True, prefer_css_page_size=True)
    n = pdf_pages(data)
    check("short cover letter -> PDF has 1 page", n == 1, f"(PDF pages: {n})")
    cover.locator("#body textarea").nth(0).fill(" ".join(["Long paragraph sentence with detail about delivery."] * 400))
    cover.wait_for_timeout(300)
    meta = cover.locator("#page-meta").inner_text()
    check("long cover letter -> says too long and disables printing", "Too long for one page" in meta and cover.locator("#print").is_disabled(), f"(meta: {meta[:100]})")

    browser.close()

print("ALL PAGE LIMIT CHECKS PASSED" if not failures else "FAILURES: " + ", ".join(failures))
