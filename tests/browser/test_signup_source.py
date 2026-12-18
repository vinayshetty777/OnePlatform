"""Verify campaign handoff, optional source and signed-in checks using disposable accounts."""
from contextlib import closing
import re
import sqlite3
from urllib.parse import parse_qs, urlsplit

from ats_fixture import worker
from common import CV, JOB
from playwright.sync_api import expect, sync_playwright


def journey(browser, path, tags, suggested, mobile=False, skip=False):
    with worker(capture_mail=True) as (base, db):
        context = browser.new_context(viewport={"width": 390 if mobile else 1366, "height": 844},
                                      is_mobile=mobile, has_touch=mobile, service_workers="block")
        context.route("**/*", lambda route: route.continue_()
                      if route.request.url.startswith(base + "/") else route.abort())
        page = context.new_page()
        page.set_default_timeout(12000)
        errors, signals = [], []
        page.on("pageerror", lambda error: errors.append(str(error)))
        endpoint = base + "/api/ats-first-completion"
        page.on("request", lambda r: signals.append(r) if r.url == endpoint else None)

        def channels():
            with closing(sqlite3.connect(db)) as conn:
                return conn.execute("SELECT channel,first_check FROM signup_channels JOIN accounts USING(user_id)").fetchall()

        page.goto(base + path + "?" + tags + "&utm_campaign=example&fbclid=private-click")
        page.locator("a.check.cta" if path == "/" else ".next a.pill").first.click()
        page.wait_for_url(base + "/ats-checker?via=" + suggested)
        page.locator("#file").set_input_files({"name": "Sample.txt", "mimeType": "text/plain", "buffer": CV.encode()})
        page.locator("#jd").fill(JOB)
        page.locator("#run").click()
        expect(page.locator("#results")).to_be_visible()
        score = page.locator("#overall").inner_text()
        page.locator("#guest-signup").click()
        assert parse_qs(urlsplit(page.url).query) == {"next": ["/ats-checker"], "via": [suggested]}
        source = page.get_by_label("How did you find us?")
        expect(source).to_have_value(suggested)
        expect(page.locator("#signup-note")).to_be_visible()
        if skip:
            source.select_option(label="Prefer not to say")
            expect(source).to_have_value("")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        page.locator("#email").fill("source-test@example.invalid")
        page.locator("#display-name").fill("Test Applicant")
        page.locator("#country").select_option("germany")
        page.locator("#password").fill("Local test password 2026!")
        page.get_by_role("button", name="Register", exact=True).click()
        page.wait_for_url("**/verify-email*")
        assert channels() == []
        message = (db.parents[2] / "signup-email.txt").read_text(encoding="utf-8")
        code = re.search(r"\b\d{8}\b", message).group()
        page.get_by_label("Verification code").fill(code)
        page.get_by_role("button", name="Verify email").click()
        page.wait_for_url(base + "/ats-checker")
        expect(page.locator("#overall")).to_have_text(score)
        expect(page.locator("#jd")).to_have_value(JOB)
        expected = "unknown" if skip else suggested
        assert channels() == [(expected, None)]
        assert not signals, "A guest or restored result counted as a signed-in check"

        page.locator("#jd").fill(JOB + " SQL reporting.")
        with page.expect_response(endpoint) as response:
            page.locator("#run").click()
        assert response.value.status == 204
        assert signals[0].method == "POST" and not signals[0].post_data
        first = channels()
        assert len(first) == 1 and first[0][0] == expected and first[0][1] > 0
        page.locator("#jd").fill(JOB)
        page.locator("#run").click()
        expect(page.locator("#overall")).to_have_text(score)
        assert len(signals) == 1 and channels() == first
        assert not errors, errors
        context.close()
        print("PASS", "mobile" if mobile else "desktop", path, suggested, "saved as", expected)


with sync_playwright() as pw:
    with pw.chromium.launch(channel="msedge") as browser:
        journey(browser, "/", "utm_source=linkedin&utm_medium=organic_social", "linkedin")
        journey(browser, "/tools/ats-checker", "utm_source=instagram&utm_medium=paid_social",
                "instagram_paid", mobile=True)
        journey(browser, "/", "utm_source=reddit&utm_medium=cpc", "paid", mobile=True, skip=True)
