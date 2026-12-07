"""Verify that each search result opens the intended editor with its own posting."""
from common import BASE
from authctx import fresh_context
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    page = fresh_context(browser).new_page()
    reads = []
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    description = "Review product adoption metrics and explain changes to the product team."
    for has_description in (True, False):
        url = f"https://jobs.example.org/product?full={int(has_description)}&lang=en"
        job = dict(title="Product Analyst", company="Example", url=url, location="Berlin",
                   description=description if has_description else "", source="Company", score=3)
        page.route("**/api/jobs?*", lambda route: route.fulfill(json={"jobs":[job], "checked":1, "providers":["Company"]}))
        def read(route):
            reads.append(route.request.post_data_json["url"])
            route.fulfill(json={"text":description, "title":job["title"], "company":job["company"]})
        page.route("**/api/job-text", read)
        for action, path, field in (("Use in Enhance CV", "/enhance-cv", "#build-job"),
                                    ("Write cover letter", "/cover-letter", "#job")):
            reads.clear()
            page.goto(BASE + ("/germany" if has_description else "/ca"))
            if not has_description:
                page.locator("#region").fill("Ontario")
            page.locator("#role").fill(job["title"])
            page.locator("#search").click()
            page.get_by_role("button", name=action).click()
            expect(page.locator("#job-url")).to_be_visible()
            expect(page.locator("#job-url")).to_have_value(url)
            expect(page.locator(field)).to_have_value(description)
            expect(page).to_have_url(BASE + path)
            assert reads == ([] if has_description else [url]), reads
        page.unroute("**/api/jobs?*")
        page.unroute("**/api/job-text")
    assert not errors, errors
    print("Both editors passed with complete and link-only listings.")
    browser.close()
