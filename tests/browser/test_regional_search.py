"""Verify the regional job search controls on an authenticated, disposable Worker."""
from urllib.parse import parse_qs, urlparse
from datetime import datetime, timezone
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect


with worker() as (base, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    ctx = browser.new_context()
    sign_in(ctx, base, db, "regional-search")
    subscribe(db, "regional-search")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    # Home quick search uses the same country-specific choices. Keystrokes and
    # rejected spellings must never send a job request or navigate off the form.
    searches = []
    def quick_result(route):
        searches.append(parse_qs(urlparse(route.request.url).query))
        route.fulfill(json={"jobs": [], "providers": [], "checked": 1})
    page.route("**/api/jobs?*", quick_result)
    page.goto(base + "/home")
    role = page.locator('#quick-search [name="role"]')
    city_input = page.get_by_role("combobox", name="City or region")
    page.locator("#search-country").select_option("/india")
    role.fill("data")
    city_input.fill("Mumabi")
    city_input.press("Enter")
    expect(page.locator("#city-feedback")).to_contain_text("Choose")
    page.get_by_role("option", name="Mumbai Maharashtra", exact=True).click()
    expect(city_input).to_have_value("Mumbai")
    page.locator("#search-country").select_option("/germany")
    expect(city_input).to_have_value("")
    city_input.fill("München")
    page.get_by_role("option", name="Munich Bavaria", exact=True).click()
    role.press("Enter")
    expect(page.locator("#status")).to_contain_text("No matches")
    assert len(searches)==1 and searches[0]["location"]==["Munich"] and searches[0]["country"]==["germany"], searches
    # Choose from identically named places, keeping the state on the wire.
    page.goto(base + "/us")
    page.get_by_role("button", name="Search by title instead").click()
    page.locator("#role").fill("analyst")
    city_input.fill("Portland")
    city_input.press("Enter")
    expect(page.locator("#city-feedback")).to_contain_text("region")
    page.get_by_role("option", name="Portland Maine", exact=True).click()
    page.locator("#search").click()
    expect(page.locator("#status")).to_contain_text("No matches")
    assert searches[-1]["location"]==["Portland, Maine"] and searches[-1]["placeChoice"]==["selected"]
    # An unlisted town requires explicit confirmation. Its saved search can reopen.
    city_input.fill("Exampleton")
    page.get_by_role("option",name="Use “Exampleton” as entered").click()
    page.locator("#search").click()
    expect(page.locator("#status")).to_contain_text("No matches")
    assert searches[-1]["location"]==["Exampleton"] and searches[-1]["placeChoice"]==["custom"]
    page.reload()
    expect(page.locator("#status")).to_contain_text("No matches")
    assert len(searches)==4
    # A mobile-sized viewport still offers the country-wide option and local cities.
    page.set_viewport_size({"width":390,"height":844})
    page.goto(base + "/fr")
    page.get_by_role("button", name="Search by title instead").click()
    page.locator("#role").fill("analyst")
    page.get_by_role("button",name="Browse cities").click()
    expect(page.get_by_role("option",name="All cities",exact=True)).to_be_visible()
    city_input = page.locator("#location")
    city_input.fill("Parsi")
    expect(page.get_by_role("option",name="Paris Île-de-France",exact=True)).to_be_visible()
    city_input.press("Escape")
    expect(page.get_by_role("listbox")).to_be_hidden()
    assert len(searches)==4
    page.set_viewport_size({"width":1280,"height":850})
    page.unroute("**/api/jobs?*",quick_result)
    for country, city in [("india", "Mumbai"), ("germany", "Munich")]:
        queries = []
        days = "14" if country == "germany" else "7"

        def respond(route):
            query = parse_qs(urlparse(route.request.url).query)
            queries.append(query)
            after = query.get("after", [""])[0]
            jobs = []
            if after:
                jobs.append({"title": "Data Engineer " + after, "company": "Example", "location": city,
                             **({"posted": datetime.now(timezone.utc).isoformat()} if country == "india" else {}),
                             "match": "Title match",
                             "description": "Build data pipelines.", "url": "https://example.org/" + after,
                             "source": "Employer", "seniority": "Entry / associate"})
            data = {"jobs": jobs, "next": {"": "two", "two": "three"}.get(after),
                    "providers": ["Employer"], "warnings": [] if after else ["Source rate limit reached"],
                    "diagnostics": {"greenhouse": {"fetched": 2, "matched": len(jobs), "location": 1,
                      "level": 0, "role": 0, "date": 0, "failed": 0, "invalid": 0, "duplicates": 0}}}
            route.fulfill(json=data)

        page.route("**/api/jobs?*", respond)
        page.goto(base + "/" + country)
        page.get_by_role("button", name="Search by title instead").click()
        page.locator("#role").fill("data")
        page.locator("#location").fill(city)
        page.locator("#entry-scope").select_option("entry")
        page.locator("#days").select_option(days)
        page.locator("#search").click()
        expect(page.locator("#results h3")).to_have_text("Data Engineer two")
        if country == "germany":
            expect(page.locator("#results")).to_contain_text("Date unavailable")
        expect(page.locator("#posted")).to_be_hidden()
        expect(page.locator("#load-more")).to_be_enabled()
        expect(page.locator("#coverage")).to_contain_text("rate limit")
        assert len(queries) == 2, queries
        page.locator("#load-more").click()
        expect(page.locator("#results h3")).to_have_count(2)
        expect(page.locator("#load-more")).to_be_hidden()
        page.locator("#source-detail summary").click()
        expect(page.locator("#source-counts")).to_contain_text("6 fetched, 2 unique matches")
        assert [q.get("after", [""])[0] for q in queries] == ["", "two", "three"]
        assert queries[2]["more"] == ["1"] and "more" not in queries[1]
        assert all(q["days"] == [days] and q["entry"] == ["1"] and q["location"] == [city] and
                   q["country"] == [country] and q["role"] == ["data"] for q in queries)
        page.locator("#entry-scope").select_option("unknown")
        expect(page.locator("#status")).to_contain_text("Search again")
        page.locator("#search").click()
        expect(page.locator("#load-more")).to_be_enabled()
        assert queries[-1]["unknown"] == ["1"]
        page.locator("#location").fill("Another city")
        expect(page.locator("#load-more")).to_be_hidden()
        page.unroute("**/api/jobs?*", respond)
    history = []
    def variant_result(route):
        q = parse_qs(urlparse(route.request.url).query, keep_blank_values=True)
        history.append(q)
        variants = [] if "variants" in q else ["Software Tester"]
        dated = datetime.now(timezone.utc).timestamp() - 15 * 86400
        job = {"title":"Software Tester","company":"Example","location":"Berlin","match":"Title match",
               "posted":datetime.fromtimestamp(dated, timezone.utc).isoformat(),"description":"Test software.",
               "source":"Employer","url":"https://example.org/cached"}
        route.fulfill(json={"jobs":[], "variants":variants, "widerJobs":[job] if variants else [], "checked":1})
    page.route("**/api/jobs?*", variant_result)
    page.goto(base + "/germany")
    page.get_by_role("button", name="Search by title instead").click()
    expect(page.locator("#days")).to_have_value("30")
    page.locator("#role").fill("QA Engineer")
    page.locator("#days").select_option("7")
    page.locator("#search").click()
    expect(page.locator("#widen")).to_contain_text("1 in the last 30 days")
    page.locator("#widen").click()
    expect(page.locator("#results h3")).to_have_text("Software Tester")
    assert len(history) == 1
    page.get_by_role("button", name="Remove Software Tester").click()
    expect(page.locator("#variants")).to_be_empty()
    assert history[-1]["variants"] == [""]
    assert not errors, errors
    browser.close()
print("India and Germany search, automatic second page, manual continuation and query edits passed.")
