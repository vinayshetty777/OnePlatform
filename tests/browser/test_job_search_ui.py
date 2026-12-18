"""Exercise résumé and manual job searches with local results and a disposable tracker."""
import json
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlsplit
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
    sign_in(context, base, db, "job-ui"); subscribe(db, "job-ui")
    page = context.new_page()
    errors, calls = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))

    def search(route):
        query = parse_qs(urlsplit(route.request.url).query, keep_blank_values=True)
        calls.append(query)
        title = query["role"][0]
        offset = 3 if query.get("after") else 0
        now = datetime.now(timezone.utc)
        jobs = [{"title": f"{title} {i}", "company": f"Firma {i}", "skills":["Jira","SQL","Cypress"], "location": "Berlin", "provider": "JSearch",
                 "description": "Automate software tests using Selenium, Postman and Jira. Write Python test scripts and SQL queries for the QA team.",
                 "url": f"https://example.invalid/{i}", "posted": (now - timedelta(hours=i)).isoformat(),
                 "workMode": "Hybrid" if i % 2 == 0 else "On-site", "seniority": "Senior"}
                for i in range(offset, offset+3)]
        variants = [v for v in query.get("variants", ["Software Tester|Test Engineer"])[0].split("|") if v]
        route.fulfill(json={"jobs": jobs, "checked": 3, "providers": ["JSearch"], "variants": variants,
                            "next": None if offset else "page-two"})

    page.route("**/api/jobs?*", search)
    with page.expect_response("**/api/account") as account:
        page.goto(base + "/germany")
    assert account.value.ok
    expect(page.get_by_role("heading", name="AI Job Search", exact=True)).to_be_visible()
    page.locator("#search-cv").set_input_files({"name": "cv.txt", "mimeType": "text/plain", "buffer": CV.encode()})
    expect(page.locator("#cv-titles [aria-pressed=true]")).to_contain_text("Engineer")
    expect(page.locator("#cv-skills")).to_contain_text("Selenium")
    expect(page.locator("#location")).to_have_value("")
    expect(page.locator("#sort")).to_have_value("fit")
    title = page.locator("#role").input_value()
    assert "Engineer" in title
    cards = page.locator("#results article")

    page.locator("#location").fill("Berlin")
    page.locator("#location").press("Escape")
    page.locator("#entry-scope").select_option("Senior")
    page.locator("#days").select_option("7")
    page.locator("#remote-wide").check()
    page.get_by_role("button", name="Search jobs").dblclick()
    expect(page.locator("#heading")).to_contain_text("Berlin")
    expect(cards).to_have_count(3, timeout=15000)
    manual = [q for q in calls if not q.get("auto")]
    assert len(manual) == 1, f"double click sent {len(manual)} searches"
    assert manual[0]["role"] == [title]
    expect(cards.first.locator(".fit")).to_contain_text("ATS match", timeout=15000)
    expect(cards.locator(".fit")).to_have_count(3)
    for card in cards.all():
        expect(card.locator(".matched")).to_contain_text("Jira")
        expect(card.locator(".matched")).not_to_contain_text("Cypress")
    assert manual[0]["location"] == ["Berlin"] and manual[0]["days"] == ["7"]
    assert manual[0]["level"] == ["Senior"] and manual[0]["remote"] == ["1"]
    assert all("sam@example.invalid" not in str(q) for q in calls)
    page.locator("#sort").select_option("newest")
    first = cards.first
    expect(first.get_by_role("link", name="Open job posting")).to_have_attribute("href", "https://example.invalid/0")
    expect(first.get_by_role("link", name="Practise this interview")).to_be_visible()
    for label in ["Edit résumé", "Edit cover letter"]:
        expect(first.get_by_role("button", name=label)).to_be_enabled()
    page.get_by_role("button", name="Filters", exact=True).click()
    page.locator("#workMode").select_option("Hybrid")
    expect(cards).to_have_count(2)
    total=len(calls)
    page.reload()
    expect(page.locator("#cv-name")).to_have_text("cv.txt")
    expect(page.locator("#workMode")).to_have_value("Hybrid")
    expect(page.locator("#sort")).to_have_value("newest")
    expect(page.locator("#entry-scope")).to_have_value("Senior")
    expect(page.locator("#remote-wide")).to_be_checked()
    expect(cards.locator(".fit")).to_have_count(2)
    assert len(calls)==total
    page.locator("#workMode").select_option("")
    expect(cards).to_have_count(3)
    page.locator("#load-more").click()
    expect(cards).to_have_count(6)
    assert calls[-1]["after"] == ["page-two"]
    expect(page.locator("#load-more")).to_be_hidden()
    page.get_by_role("button", name="Remove Software Tester").click()
    expect(page.locator("#variants")).not_to_contain_text("Software Tester")
    expect(cards).to_have_count(3)
    assert calls[-1]["variants"] == ["Test Engineer"]
    page.once("dialog", lambda dialog: dialog.accept())
    first.get_by_role("button", name="Record as submitted").click()
    expect(first.get_by_role("link", name="View application")).to_be_visible()
    page.get_by_role("button", name="Saved listings").click()
    expect(page.locator("#heading")).to_contain_text("submitted applications")
    expect(cards).to_have_count(1)
    expect(first).to_contain_text("Firma 0")
    page.get_by_role("button", name="Back to results").click()
    expect(cards).to_have_count(3)

    page.locator("#remove-cv").click()
    expect(page.locator("#cv-profile")).to_be_hidden()
    page.locator("#role").fill("Product Manager")
    page.get_by_role("button", name="Search jobs").click()
    expect(cards.first).to_contain_text("Product Manager")
    expect(cards.locator(".fit, .matched")).to_have_count(0)
    assert calls[-1]["role"] == ["Product Manager"] and "signals" not in calls[-1]
    total=len(calls)
    page.goto(base+"/jobs")
    expect(cards.first).to_contain_text("Product Manager")
    expect(cards.locator(".fit, .matched")).to_have_count(0)
    assert len(calls)==total
    # A partial response should offer a usable retry and keep the requested market.
    country_calls = []
    def retry_search(route):
        query = parse_qs(urlsplit(route.request.url).query)
        country_calls.append(query)
        if len(country_calls) == 1:
            route.fulfill(json={"jobs": [], "checked": 6, "failed": 1})
        else:
            route.fulfill(json={"jobs": [{"title":"AI Engineer", "company":"Example", "location":"Warszawa",
                                         "url":"https://example.invalid/pl", "description":"Build ML models."}],
                                "checked":7, "failed":1})
    page.route("**/api/jobs?*", retry_search)
    page.locator("#country-pick").select_option("pl")
    page.locator("#role").fill("Artificial Intelligence Engineer")
    page.locator("#location").fill("Warsaw")
    page.get_by_role("button", name="Search jobs").click()
    expect(page.locator("#status")).to_contain_text("No matches in the listings checked")
    page.get_by_role("button", name="Retry search").click()
    expect(cards.first).to_contain_text("Warszawa")
    expect(page.locator("#retry-search")).to_be_hidden()
    assert len(country_calls)==2 and all(q["country"]==["pl"] and q["location"]==["Warsaw"] for q in country_calls),country_calls
    page.goto(base+"/jobs")
    expect(cards.first).to_contain_text("Warszawa")
    expect(page.locator("#country-pick")).to_have_value("pl")
    expect(page.locator("#location")).to_have_value("Warsaw")
    assert len(country_calls)==2
    def limited(route):
        route.fulfill(json={"jobs":[],"checked":5,"sourceMetrics":{"jsearch":{"skipped":"monthly budget reached"}}})
    page.route("**/api/jobs?*", limited)
    page.locator("#search").click()
    expect(page.locator("#status")).to_contain_text("A search limit prevented a full check")
    expect(page.locator("#status")).not_to_contain_text("JSearch")
    # Switching days must refilter existing cards before a fresh submission.
    # Return the same mixed set on purpose, including a misleading recent edit.
    def freshness(route):
        now = datetime.now(timezone.utc)
        rows = []
        for i, hours in enumerate([23, 25, None, -1]):
            job = {"title":"AI Engineer", "company":f"Time {i}", "location":"Warszawa",
                   "url":f"https://example.invalid/t{i}", "description":"Build ML models.",
                   "updated":now.isoformat(), "agencyWindowDays":1}
            if hours is not None:
                job["posted"] = (now - timedelta(hours=hours)).isoformat()
            rows.append(job)
        route.fulfill(json={"jobs":rows, "checked":1})
    page.route("**/api/jobs?*", freshness)
    for width in [1366,390]:
        page.set_viewport_size({"width":width,"height":850})
        page.locator("#days").select_option("")
        page.locator("#search").click()
        expect(cards).to_have_count(4)
        page.locator("#days").select_option("1")
        expect(cards).to_have_count(1)
        expect(cards.first).to_contain_text("Time 0")
        expect(cards.first).to_contain_text("Posted ")
        page.locator("#search").click()
        expect(page.locator("#coverage")).to_contain_text("1 job posted in the last 24 hours")
        expect(cards).to_have_count(1)
        expect(cards.first).to_contain_text("Time 0")
        expect(page.locator("#widen")).to_contain_text("last 24 hours")
        page.locator("#widen").click()
        expect(page.locator("#days")).to_have_value("30")
        expect(cards).to_have_count(3)
    # A provider publishing only calendar dates can confirm today's date.
    # Do not invent a time, and do not count yesterday based on discovery.
    def calendar_dates(route):
        now = datetime.now(timezone.utc)
        rows = [{"title":"AI Engineer", "company":f"Day {i}", "provider":"theirStack",
                 "location":"Warszawa", "url":f"https://example.invalid/day{i}",
                 "posted":(now-timedelta(days=i)).date().isoformat(),
                 "updated":now.isoformat()} for i in [0,1]]
        route.fulfill(json={"jobs":rows, "checked":1})
    page.route("**/api/jobs?*", calendar_dates)
    page.locator("#days").select_option("1")
    page.locator("#search").click()
    expect(cards).to_have_count(1)
    expect(cards.first).to_contain_text("Day 0")
    expect(cards.first).to_contain_text("time unavailable")
    expect(cards.first).not_to_contain_text("TheirStack")
    page.unroute("**/api/jobs?*", calendar_dates)
    page.locator("#days").select_option("30")
    page.locator("#search").click()
    expect(cards).to_have_count(3)
    # Repeating the same request should keep the last valid cards on network
    # failure, then replace them with a fresh page on explicit retry.
    attempts = []
    def interrupted(route):
        attempts.append(parse_qs(urlsplit(route.request.url).query))
        if len(attempts) == 1:
            route.abort("connectionrefused")
        elif len(attempts) == 2:
            route.fulfill(content_type="application/x-ndjson", body=json.dumps({"status":503,"page":{"error":"Service offline"}}))
        elif len(attempts) == 3:
            fresh = {"title":"AI Engineer", "company":"Fresh result", "location":"Warszawa",
                     "url":"https://example.invalid/new", "posted":datetime.now(timezone.utc).isoformat()}
            route.fulfill(content_type="application/x-ndjson", body=json.dumps({"page":{"jobs":[fresh],"checked":1}}))
        else:
            route.fulfill(content_type="application/x-ndjson", body='{"searching":true}\n')
    page.route("**/api/jobs?*", interrupted)
    page.locator("#search").click()
    expect(page.locator("#status")).to_contain_text("lost connection")
    expect(cards).to_have_count(3)
    expect(page.locator("#results")).not_to_contain_text("took longer")
    page.locator("#retry-search").click()
    expect(page.locator("#status")).to_contain_text("temporarily unavailable")
    expect(cards).to_have_count(3)
    page.locator("#retry-search").click()
    expect(cards).to_have_count(1)
    expect(cards.first).to_contain_text("Fresh result")
    expect(page.locator("#retry-search")).to_be_hidden()
    assert len(attempts)==3 and attempts[0]==attempts[1]==attempts[2]
    page.locator("#role").fill("Marketing Manager")
    page.locator("#search").click()
    expect(page.locator("#status")).to_contain_text("connection closed")
    expect(cards).to_have_count(0)
    assert not errors, errors
    browser.close()
print("Job search upload, filters, ATS ranking, pagination, application tracking and manual search passed.")
