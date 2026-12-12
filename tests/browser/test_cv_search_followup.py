"""A CV search that answers before every source is done shows those jobs at once, then fetches the rest by itself."""
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect

CV = """Sam Rivera
QA Engineer
sam@example.invalid | Berlin, Germany
Experience
Software QA Engineer
Acme GmbH | Jan 2021 – Present
Automated tests with Selenium, Postman and Jira.
Skills
Selenium, Postman, Jira, SQL, Python"""

with worker() as (base, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    context = browser.new_context(viewport={"width": 1366, "height": 900})
    sign_in(context, base, db, "job-followup"); subscribe(db, "job-followup")
    page = context.new_page()
    errors, calls = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    held = []

    def search(route):
        body = route.request.post_data_json
        calls.append(body)
        n = len(calls)
        jobs = [{"title": f"QA Engineer {n}-{i}", "company": f"Firma {n}-{i}", "location": "Berlin", "provider": "JSearch",
                 "description": "Selenium tests.", "url": f"https://example.invalid/{n}/{i}", "posted": "2026-12-09T10:00:00Z",
                 "cvMatch": {"score": 90 - i, "matched": ["Selenium"], "missing": [], "reasons": []}} for i in range(2)]
        if n == 1:
            route.fulfill(json={"jobs": jobs, "total": 2, "providers": ["JSearch"], "warnings": [], "pending": 1,
                                "next": "11111111-1111-1111-1111-111111111111", "teaser": False})
        else:
            held.append((route, jobs))

    page.route("**/api/jobs/from-cv", search)
    page.goto(base + "/germany")
    page.locator("#job-cv-file").set_input_files({"name": "cv.txt", "mimeType": "text/plain", "buffer": CV.encode()})
    page.locator("#run-cv-search").click()
    cards = page.locator("#results article")
    # The first jobs show while the page is still asking for the rest, without a click.
    expect(cards).to_have_count(2)
    expect(page.locator("#status")).to_contain_text("Checking a few more sources in the background")
    for _ in range(50):
        if held: break
        page.wait_for_timeout(100)
    assert len(calls) == 2 and calls[1].get("after") == "11111111-1111-1111-1111-111111111111", calls
    route, jobs = held.pop()
    route.fulfill(json={"jobs": jobs, "total": 4, "providers": ["JSearch"], "warnings": [], "pending": 0, "next": None, "teaser": False})
    expect(cards).to_have_count(4)
    expect(page.locator("#status")).not_to_contain_text("Checking a few more")
    page.wait_for_timeout(500)
    assert len(calls) == 2, "no further automatic requests once nothing is pending"
    assert not errors, errors
    browser.close()
print("CV search shows the first jobs at once and fetches the slower sources automatically PASSED.")
