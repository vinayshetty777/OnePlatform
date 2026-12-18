"""Verify the free preview imports a posting without spending the build or an ATS check."""
import re
from common import CV, JOB
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect


def monochrome(page, selectors):
    styles = page.locator(selectors).evaluate_all("""els => els.flatMap(el => {
        const s=getComputedStyle(el);
        return [s.color,s.backgroundColor,s.borderTopColor,getComputedStyle(el,"::after").backgroundColor];
    })""")
    assert styles
    for color in styles:
        rgb = re.findall(r"\d+", color)[:3]
        assert len(set(rgb)) == 1, color


with worker() as (base, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    for width in (390, 1366):
        context = browser.new_context(viewport={"width": width, "height": 860})
        user = f"free-import-{width}"
        sign_in(context, base, db, user)
        page = context.new_page()
        errors, imports = [], []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.goto(base + "/ats-checker")
        expect(page.locator("#run")).to_be_enabled()
        monochrome(page, ".sheet,.cv-upload-target,.cv-upload-target span,#run,#run span,#paste,#link-mode,#jd,#balance")
        page.locator("#link-mode").click()
        monochrome(page, "#link-mode,#read,#url")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.goto(base + "/enhance-cv")
        link, job = page.locator("#preview-url"), page.locator("#preview-job")
        fetch_button = page.get_by_role("button", name="Fetch description")
        expect(fetch_button).to_be_visible()
        second = context.new_page()
        second.goto(base + "/enhance-cv")
        expect(second.locator("#preview-build")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        job.fill("Keep my existing text")
        link.fill("http://127.0.0.1/private")
        fetch_button.click()
        expect(page.locator("#preview-import-status")).to_contain_text("public https")
        expect(job).to_have_value("Keep my existing text")

        def posting(route):
            imports.append(route.request.post_data_json)
            route.fulfill(json={"text":JOB,"company":"Example Labs","title":"Data Engineer"})

        page.route("**/api/ats-job-text", posting)
        link.fill("https://careers.example.org/job")
        page.locator("#preview-file").set_input_files({"name":"cv.txt","mimeType":"text/plain","buffer":CV.encode()})
        if width == 390:
            fetch_button.click()
            expect(job).to_have_value(JOB.strip())
            assert page.evaluate("async()=> (await (await fetch('/api/resume-preview')).json()).preview") is None
            assert page.evaluate("async()=> (await (await fetch('/api/ats-score')).json()).unlimited") is True
            job.fill(JOB.strip() + " Review edited requirements.")
            link.fill("https://careers.example.org/another")
            page.get_by_role("button", name="Build preview").click()
            expect(page.locator("#preview-import-status")).to_contain_text("Fetch the new description")
            link.fill("https://careers.example.org/job")
        else:
            job.fill("")
        with page.expect_response(lambda r:r.url.endswith("/api/resume-preview") and r.request.method=="POST") as response:
            page.get_by_role("button", name="Build preview").click()
        assert response.value.ok
        body = response.value.request.post_data_json
        assert imports == [{"url":"https://careers.example.org/job"}]
        assert body["company"] == "Example Labs"
        assert body["jobText"] == JOB.strip() + (" Review edited requirements." if width == 390 else "")
        expect(page.locator("#free-result canvas")).to_be_visible(timeout=45000)
        expect(page.locator("#free-result a[download]")).to_have_count(0)
        # A tab opened before the successful build must not suggest that the next CV was accepted.
        second.locator("#preview-file").set_input_files({"name":"other.txt","mimeType":"text/plain","buffer":CV.replace("Jane Doe","Another Person").encode()})
        second.locator("#preview-job").fill(JOB)
        second.get_by_role("button", name="Build preview").click()
        expect(second.locator("#preview-limit")).to_contain_text("used your one free")
        expect(second.locator("#preview-limit a")).to_have_attribute("href", "/plans")
        expect(second.locator("#free-result canvas")).to_be_visible(timeout=45000)
        assert "jane doe" in second.locator("#free-result canvas").get_attribute("aria-label").lower()
        assert second.evaluate("document.documentElement.scrollWidth <= innerWidth")
        second.close()
        subscribe(db, user)
        page.goto(base + "/ats-checker")
        expect(page.locator("#run")).to_be_visible()
        page.locator("#file").set_input_files({"name":"cv.txt","mimeType":"text/plain","buffer":CV.encode()})
        expect(page.locator("#run")).to_be_enabled()
        monochrome(page, ".cv-upload-target,.cv-upload-target span,#run,#job")
        assert not errors, errors
        print(width, "ATS theme, link import and free PDF preview passed")
        context.close()
    browser.close()
