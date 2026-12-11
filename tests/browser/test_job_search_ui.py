"""Every control on the redesigned CV job search responds: filters, chips, cards, Show more jobs and mode switches."""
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
        body = route.request.post_data_json
        calls.append(body)
        n = len(calls)
        jobs = [{"title": f"QA Engineer {n}-{i}", "company": f"Firma {n}-{i}", "location": "Berlin", "provider": "JSearch",
                 "description": "Selenium and Jira tests.", "url": f"https://example.invalid/{n}/{i}", "posted": "2026-12-09T10:00:00Z",
                 "cvMatch": {"score": 90 - i, "matched": ["Selenium"], "missing": ["Cypress"], "reasons": ["Title matches your CV"]}}
                for i in range(3)]
        route.fulfill(json={"jobs": jobs, "total": 3 * n, "providers": ["JSearch"], "warnings": [],
                            "next": "11111111-1111-1111-1111-111111111111" if not body.get("after") else None, "teaser": False})

    page.route("**/api/jobs/from-cv", search)
    page.goto(base + "/germany")
    expect(page.get_by_role("heading", name="Find jobs")).to_be_visible()
    page.get_by_text("More filters").click()
    expect(page.locator("#cv-work")).to_be_visible()
    page.locator("#cv-work").select_option("Hybrid")
    page.locator("#job-cv-file").set_input_files({"name": "cv.txt", "mimeType": "text/plain", "buffer": CV.encode()})
    page.locator("#cv-cities").fill("Berlin")
    page.get_by_role("button", name="Find jobs").dblclick()
    cards = page.locator("#results article")
    expect(cards).to_have_count(3)
    assert len(calls) == 1, f"double click sent {len(calls)} searches"
    assert calls[0]["filters"]["workMode"] == "Hybrid" and calls[0]["filters"]["cities"] == ["Berlin"]
    expect(page.locator("#cv-roles")).to_contain_text("Engineer")

    first = cards.first
    expect(first.get_by_role("link", name="View job")).to_have_attribute("href", "https://example.invalid/1/0")
    first.locator(".more-actions summary").click()
    expect(first.get_by_text("Practise this interview")).to_be_visible()
    first.get_by_role("button", name="Save to tracker").click()
    expect(page.locator("#status")).to_contain_text("Saved to My applications")

    page.locator("#cv-sort").select_option("newest")
    expect(cards).to_have_count(3)
    page.get_by_role("button", name="Show more jobs").click()
    expect(cards).to_have_count(6)
    expect(page.get_by_role("button", name="Show more jobs")).to_be_hidden()

    page.get_by_role("textbox", name="Add a role").fill("Software Tester")
    page.get_by_role("button", name="Add role").click()
    expect(page.locator("#cv-roles")).to_contain_text("Software Tester")
    page.get_by_text("Skills and level used for ranking").click()
    expect(page.locator("#cv-skills")).to_contain_text("Selenium")
    page.locator("#cv-level").select_option("Senior")
    expect(page.locator("#cv-level")).to_have_value("Senior")
    page.locator("#cv-roles").get_by_role("button", name="Software Tester ×").click()
    expect(page.locator("#cv-roles")).not_to_contain_text("Software Tester")

    page.get_by_role("button", name="Change location or filters").click()
    expect(page.locator("#cv-country")).to_be_visible()
    page.get_by_role("button", name="Change CV").click()
    expect(page.locator("#cv-file-step")).to_be_visible()

    page.get_by_role("button", name="My applications").first.click()
    expect(page.locator("#heading")).to_contain_text("applications")
    page.get_by_role("button", name="Back to results").first.click()

    page.get_by_role("button", name="Search by title instead").click()
    expect(page.locator("#role")).to_be_visible()
    page.get_by_role("button", name="Search from my CV").click()
    expect(page.locator("#cv-search")).to_be_visible()
    assert not errors, errors
    browser.close()
print("Redesigned job search: every control responds, and a double click sends one search PASSED.")
