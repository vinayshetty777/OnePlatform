"""Verify linked source credit and coverage on the paid jobs page."""
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect


with worker() as (base, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    context = browser.new_context()
    sign_in(context, base, db, "job-source-credit")
    subscribe(db, "job-source-credit")
    page = context.new_page()
    jobs = [
        {"title": "Data Analyst A", "company": "Example A", "location": "London", "source": "Adzuna",
         "attribution": {"label": "Adzuna", "url": "https://www.adzuna.co.uk/", "mark": "adzuna"},
         "url": "https://www.adzuna.co.uk/land/42?tracking=example"},
        {"title": "Data Analyst B", "company": "Example B", "location": "London", "source": "Jooble",
         "attribution": {"label": "Jooble", "url": "https://uk.jooble.org/"},
         "url": "https://uk.jooble.org/jdp/123?tracking=example"},
    ]
    optional={"title":"Data Analyst C","company":"Example C","location":"London","source":"JSearch",
              "publisher":"Local Jobs","attribution":{"label":"Local Jobs","url":"https://example.org/"},
              "alternates":[{"source":"Career Board","url":"https://example.org/alt"}],
              "url":"https://example.org/123"}
    page.route("**/api/jobs?*", lambda route: route.fulfill(json={
        "jobs": [*jobs,optional], "providers": ["Adzuna", "Jooble"], "checked": 2,
        "warnings": ["Google Jobs paused: monthly budget reached."],
        "sourceMetrics": {name: {"calls": 1, "results": 1, "unique": 1, "cacheHits": 0} for name in ["adzuna", "jooble"]},
    }))
    page.goto(base + "/gb")
    page.locator("#role").fill("Data Analyst")
    page.locator("#search").click()
    expect(page.locator("#coverage")).to_contain_text("3 relevant jobs")
    neutral=page.locator("#results article").filter(has_text="Data Analyst C")
    neutral.locator("summary").filter(has_text="Other ways to apply").click()
    expect(neutral.get_by_role("link",name="Open job posting")).to_have_attribute("href",optional["url"])
    for label in ("JSearch","Local Jobs","Career Board","Google Jobs","monthly budget"):
        expect(page.locator("body")).not_to_contain_text(label)
    expect(page.locator("#coverage")).not_to_contain_text("Google Jobs")
    for job in jobs:
        card = page.locator("#results article").filter(has_text=job["title"])
        credit = card.get_by_role("link", name="via " + job["source"])
        expect(credit).to_have_attribute("href", job["attribution"]["url"])
        expect(card.get_by_role("link", name="Open job posting")).to_have_attribute("href", job["url"])
        if job["source"] == "Adzuna":
            size = credit.bounding_box()
            assert size["width"] >= 116 and size["height"] >= 23, size
    browser.close()
print("Verified job-card credits, tracked redirects and coverage notices.")
