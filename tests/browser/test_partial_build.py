"""A failed AI call never replaces the imported CV with a sample."""
from ats_fixture import worker, sign_in, subscribe
from common import CV, JOB
from playwright.sync_api import sync_playwright, expect

with worker() as (base, db), sync_playwright() as pw:
    with pw.chromium.launch(channel="msedge") as browser:
        context = browser.new_context()
        sign_in(context, base, db, "partial-build", "us")
        subscribe(db, "partial-build")
        page = context.new_page()
        failed_calls = {}
        attempts = {}
        fail = ["experience"]

        def draft(route):
            request = route.request.post_data_json
            if request.get("kind") == "section":
                heading = request["heading"]
                failed_calls[heading] = failed_calls.get(heading, 0) + 1
                batch = tuple(unit["source"] for unit in request["units"])
                attempts[batch] = attempts.get(batch, 0) + 1
                if fail[0] in ("all", request["type"]):
                    route.fulfill(status=502, json={"error":"Fixture outage"})
                    return
            route.fulfill(json={"edits":[]})

        page.route("**/api/draft", draft)
        page.goto(base + "/enhance-cv")
        page.locator("#cv-text").fill(CV)
        page.locator("#build-job").fill(JOB)
        page.locator("#build").click()
        expect(page.locator("#sheet")).to_contain_text("Jane Doe")
        expect(page.locator("#build-status")).to_contain_text("Saved as project", timeout=60000)
        expect(page.locator("#build-status")).to_contain_text("Some sections weren’t tailored.")
        initial = dict(failed_calls)
        assert 2 in attempts.values() and max(attempts.values()) == 2, attempts
        fail[0] = None
        page.get_by_role("button", name="Retry these sections").click()
        expect(page.get_by_role("button", name="Retry these sections")).to_have_count(0)
        expect(page.locator("#build-status")).to_contain_text("Reviewed")
        expect(page.locator("#sheet")).to_contain_text("Jane Doe")
        assert failed_calls["Experience"] > initial["Experience"]
        assert {k:v for k,v in failed_calls.items() if k != "Experience"} == {k:v for k,v in initial.items() if k != "Experience"}

        fail[0] = "all"
        failed_calls.clear()
        context = browser.new_context()
        sign_in(context, base, db, "unavailable-build", "us")
        subscribe(db, "unavailable-build")
        page = context.new_page()
        page.route("**/api/draft", draft)
        page.goto(base + "/enhance-cv")
        page.locator("#cv-text").fill(CV.replace("Jane Doe", "Alex Morgan"))
        page.locator("#build-job").fill(JOB)
        page.locator("#build").click()
        expect(page.locator("#build-status")).to_contain_text("Saved as project", timeout=60000)
        expect(page.locator("#build-status")).to_contain_text("Some sections weren’t tailored.")
        expect(page.locator("#sheet")).to_contain_text("Alex Morgan")
        assert failed_calls and all(count >= 2 for count in failed_calls.values()), failed_calls
        print("A failed section was retried on its own. A complete drafting outage still saved the imported résumé.")
