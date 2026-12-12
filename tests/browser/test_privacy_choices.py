"""Exercise account privacy choices without external email or job API calls."""
import sqlite3
import time
from contextlib import closing
from hashlib import sha256
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect

with worker() as (base, db), sync_playwright() as pw:
    with pw.chromium.launch(channel="msedge") as browser:
        ctx = browser.new_context(reduced_motion="reduce")
        sign_in(ctx, base, db, "privacychoices")
        subscribe(db, "privacychoices")
        with closing(sqlite3.connect(db)) as conn, conn:
            if sqlite3.sqlite_version_info < (3, 38, 0):
                conn.create_function("unixepoch", 0, lambda: int(time.time()))
            conn.execute("INSERT INTO job_profiles(account_key,body,updated_at) VALUES(?,?,1)",
                         (sha256(b"privacychoices").hexdigest(), '{"search":{"cvText":"Sample historical search"}}'))
        page = ctx.new_page()
        page.goto(base + "/profile#settings")
        page.locator("#remove-search-cv").click()
        expect(page.locator("#privacy-result")).to_contain_text("filters removed")
        page.locator("#remember-postings").uncheck()
        page.locator("#auto-search").uncheck()
        page.locator("#save-privacy").click()
        expect(page.locator("#privacy-result")).to_contain_text("saved")
        page.reload()
        expect(page.locator("#legacy-search")).to_be_hidden()
        expect(page.locator("#auto-search")).not_to_be_checked()
        expect(page.locator("#remember-postings")).not_to_be_checked()
        for query, status in [("auto=1&role=Engineer",409), ("role=contact%40example.org",400)]:
            result = page.evaluate("q=>fetch('/api/jobs?'+q,{headers:{'X-Data-Role-Desk':'session'}}).then(r=>r.status)",query)
            assert result == status, result
        requests = []
        def block(route):
            requests.append(route.request.url)
            route.fulfill(json={"jobs":[]})
        page.route("**/api/jobs?*", block)
        page.goto(base + "/germany")
        expect(page.locator("#search-disclosure")).to_contain_text("Review your filters first")
        cv = b"Alex Chen\nData Engineer\nSummary\nData Engineer building SQL reports.\nSkills\nSQL, Python"
        page.locator("#search-cv").set_input_files({"name":"Alex.txt","mimeType":"text/plain","buffer":cv})
        expect(page.locator("#role")).to_have_value("Data Engineer")
        page.wait_for_timeout(800)
        assert not requests
        print("Privacy settings persisted, automatic queries stopped and contact filters blocked")
