"""Use disposable confirmation and local scoring, without sending email."""
from urllib.parse import parse_qs, urlparse
from ats_fixture import worker
from common import CV, JOB
from playwright.sync_api import sync_playwright, expect

with worker(hosted_confirmation=True, capture_mail=True) as (base, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    context = browser.new_context(viewport={"width": 390, "height": 844})
    page = context.new_page()
    errors = []
    context.on("page", lambda p: p.on("pageerror", lambda exc: errors.append(str(exc))))
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    guide = "/guides/english-speaking-jobs-germany"
    page.goto(base + guide + "?utm_source=instagram&utm_campaign=student_jobs")
    expect(page.locator("link[rel=canonical]")).to_have_attribute("href", "https://oneplatformcareers.com" + guide)
    for width in [320, 1366, 390]:
        page.set_viewport_size({"width":width, "height":844})
        for summary in page.locator(".phrases summary").all():
            if not summary.evaluate("el => el.parentElement.open"):
                summary.click()
            expect(summary.locator("xpath=../p")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
    page.get_by_role("link", name="Check my CV free").first.click()
    assert urlparse(page.url).path=="/ats-checker"
    page.locator(".op-account-toggle").click()
    page.locator('#op-account-menu a[href^="/register"]').click()
    assert parse_qs(urlparse(page.url).query) == {"next":["/ats-checker"]}
    page.locator("#email").fill("qa@example.invalid")
    page.locator("#display-name").fill("Student QA")
    page.locator("#country").select_option("germany")
    page.locator("#password").fill("Browser test password!")
    page.get_by_role("button", name="Register", exact=True).click()
    expect(page.get_by_role("heading", name="Check your email")).to_be_visible()
    cookie = next(c for c in context.cookies() if c["name"] == "__Host-role-desk-signup-tool")
    assert cookie["value"] == "/ats-checker" and cookie["httpOnly"] and cookie["secure"]
    check = context.new_page()
    check.goto((db.parents[2] / "hosted-confirmation.txt").read_text(encoding="utf-8"))
    check.get_by_role("button", name="Confirm my email").click()
    expect(check.get_by_role("heading", name="Email confirmed")).to_be_visible()
    assert not any(c["name"] == "__Host-role-desk-signup-tool" for c in context.cookies())
    check.get_by_role("link", name="Log in", exact=True).click()
    check.locator("#email").fill("qa@example.invalid")
    check.locator("#password").fill("Browser test password!")
    check.get_by_role("button", name="Log in", exact=True).click()
    check.wait_for_url(base + "/ats-checker", timeout=7000)
    check.locator("#file").set_input_files({"name":"Example.txt", "mimeType":"text/plain", "buffer":CV.encode()})
    check.locator("#jd").fill(JOB)
    check.locator("#run").click()
    expect(check.locator("#results")).to_be_visible()
    expect(check.locator("#balance")).to_have_text("1 of 2 free checks remaining")
    assert 0 <= int(check.locator("#overall").inner_text()) <= 100
    assert not errors, errors
    print("Guide, hosted confirmation, login and first free ATS check passed.")
    browser.close()
