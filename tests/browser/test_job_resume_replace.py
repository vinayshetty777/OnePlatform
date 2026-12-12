"""Replace a CV on the job page after a search, a restored link and a slow response."""
from html import escape
from urllib.parse import parse_qs, urlsplit
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect

FIRST = """Alex Jordan
Data Engineer
alex@example.invalid | Berlin, Germany
Experience
Data Engineer, Example, Berlin
Jan 2021 - Jan 2025
- Developed ETL pipelines in Python for 12 teams.
Skills
SQL, Python, Tableau"""
SECOND = """Riley Roy
Product Manager
riley@example.invalid | Pune, India
Experience
Product Manager, Example, Pune
Jan 2017 - Feb 2024
- Managed retail services.
Skills
Market research, Roadmaps, Jira"""
THIRD = """Riley Roy
Data Analyst
riley@example.invalid | London, United Kingdom
Experience
Data Analyst, Example, London
Jan 2022 - Feb 2023
- Managed retail services.
Skills
Tableau, SQL"""
NO_TITLE = """Riley Roy
riley@example.invalid
Skills
Inventory planning, Bookkeeping, Excel"""

with worker() as (base, db), sync_playwright() as pw:
    with pw.chromium.launch(channel="msedge") as browser:
        ctx = browser.new_context(reduced_motion="reduce")
        sign_in(ctx, base, db, "cvreplace")
        subscribe(db, "cvreplace")
        page = ctx.new_page()
        errors, requests, pending = [], [], []
        page.on("pageerror", lambda error: errors.append(str(error)))
        def response(role):
            return {"jobs":[{"title":role,"company":"Example","location":"Berlin",
                     "url":"https://example.org/job","description":"Work with Python and SQL to prepare monthly reports."}],
                    "variants":["Old title variant"],"providers":["Example"],"checked":1,
                    "sourceMetrics":{"example":{"calls":1,"unique":1,"results":1}},"next":"next-page"}
        def jobs(route):
            query = parse_qs(urlsplit(route.request.url).query)
            requests.append(query)
            role = query["role"][0]
            if role == "Slow Engineer":
                pending.append(route)
                return
            if query.get("auto")==["1"]:
                result=response(role)
                result.update(variants=[], next=None, providers=["New board"], sourceMetrics={"fresh":{"calls":1,"unique":1,"results":1}})
                result["jobs"][0].update(location=query.get("location",[""])[0],source="New board")
                route.fulfill(json=result)
                return
            route.fulfill(json=response(role))
        page.route("**/api/jobs?*", jobs)
        def upload(text):
            # Two different CVs can have the same file name.
            page.locator("#search-cv").set_input_files(
                {"name":"Resume.txt","mimeType":"text/plain","buffer":text.encode()})

        def fresh_product_search():
            expect(page.locator("#cv-skills")).to_contain_text("Roadmaps")
            expect(page.locator("#role")).to_have_value("Product Manager")
            expect(page.locator("#cv-note")).to_contain_text("Senior")
            expect(page.locator("#cv-note")).to_contain_text("7 years")
            expect(page.locator("#cv-titles [aria-pressed=true]")).to_have_text("Product Manager")
            expect(page.locator("#cv-skills")).not_to_contain_text("Python")
            expect(page.locator("#country-pick")).to_have_value("india")
            expect(page.locator("#location")).to_have_value("")
            expect(page.locator("#region")).to_have_value("")
            expect(page.locator("#entry-scope")).to_have_value("")
            expect(page.locator("#area")).to_have_value("city")
            expect(page.locator("#days")).to_have_value("30")
            expect(page.locator("#remote-wide")).not_to_be_checked()
            expect(page.locator("#include")).to_have_value("")
            expect(page.locator("#results .job")).to_have_count(1)
            expect(page.locator("#results .job")).to_contain_text("Product Manager")
            expect(page.locator("#cv-progress")).to_contain_text("India")
            expect(page.locator("#location")).to_have_attribute("placeholder","All cities")
            expect(page.locator("#area")).to_be_disabled()
            assert not {"location","region","area","placeChoice"} & requests[-1].keys()
            assert requests[-1].get("auto")==["1"]
            assert "Engineer" not in str(requests[-1])
            expect(page.locator("#variants button")).to_have_count(0)
            expect(page.locator("#load-more")).to_be_hidden()
            expect(page.locator("#source-counts,#board-links")).to_have_count(0)
            expect(page.locator("#coverage")).not_to_contain_text("New board")
            expect(page.locator("#heading")).not_to_contain_text("Engineer")
            assert urlsplit(page.url).path == "/india" and not urlsplit(page.url).query

        page.goto(base+"/germany")
        upload(FIRST)
        expect(page.locator("#role")).to_have_value("Data Engineer")
        page.locator("#location").fill("Hamburg")
        page.locator("#location").press("Escape")
        expect(page.locator("#area")).to_be_enabled()
        page.locator("#role").fill("Senior Cloud Engineer")
        page.locator("#days").select_option("7")
        page.locator("#remote-wide").check()
        page.locator("#search").click()
        expect(page.locator("#results .job")).to_have_count(1)
        page.locator("#toggle-filters").click()
        page.locator("#include").fill("Python")
        page.locator("#entry-scope").select_option("Senior")
        upload(SECOND)
        fresh_product_search()
        assert len([r for r in requests if "auto" not in r])==1
        page.locator("#search").click()
        expect(page.locator("#results .job")).to_contain_text("Product Manager")
        assert requests[-1]["role"]==["Product Manager"] and "location" not in requests[-1]
        assert requests[-1]["country"]==["india"] and requests[-1]["days"]==["30"]
        assert not {"after","level","remote","variants","f_include"} & requests[-1].keys()
        assert "Python" not in str(requests[-1]) and "Engineer" not in str(requests[-1])

        page.locator("#paste-cv").click()
        page.locator("#cv-text").fill(THIRD)
        page.locator("#use-text").click()
        expect(page.locator("#role")).to_have_value("Data Analyst")
        expect(page.locator("#cv-note")).to_contain_text("Entry")
        expect(page.locator("#country-pick")).to_have_value("gb")
        expect(page.locator("#location")).to_have_value("")
        expect(page.locator("#results .job")).to_contain_text("Data Analyst")
        expect(page.locator("#cv-progress")).to_contain_text("United Kingdom")
        expect(page.locator("#location")).to_have_attribute("placeholder","All cities")
        assert "location" not in requests[-1] and "region" not in requests[-1]
        page.locator("#region").fill("England")
        upload(NO_TITLE)
        expect(page.locator("#cv-skills")).to_contain_text("Bookkeeping")
        expect(page.locator("#role")).to_have_value("")
        expect(page.locator("#location")).to_have_value("")
        expect(page.locator("#region")).to_have_value("")
        expect(page.locator("#cv-message")).to_contain_text("Enter the job title")

        page.goto(base+"/germany?role=Senior+Cloud+Engineer&variants=Product+Engineer&level=Senior&area=metro&days=3")
        expect(page.locator("#results .job")).to_have_count(1)
        upload(SECOND)
        fresh_product_search()
        page.locator("#role").fill("Slow Engineer")
        with page.expect_request("**/api/jobs?*"):
            page.locator("#search").click()
        expect(page.locator("#search")).to_be_disabled()
        upload(SECOND)
        fresh_product_search()
        assert len(pending)==1
        pending.pop().fulfill(json=response("Slow Engineer"))
        page.locator("#search").click()
        expect(page.locator("#results .job")).to_have_count(1)
        expect(page.locator("#results .job")).to_contain_text("Product Manager")
        # A failed upload must not masquerade as a successful replacement.
        upload("Unreadable")
        expect(page.locator("#cv-message")).to_contain_text("previous résumé is still selected")
        expect(page.locator("#role")).to_have_value("Product Manager")

        # Switch between two PDFs and a saved account résumé, without a reload between them.
        saved = page.evaluate("async cv=>(await import('/cv-assets/studio-core.js')).parseCv(cv)", THIRD)
        page.route("**/api/studio/resume", lambda route: route.fulfill(json={"document":saved}))
        page.goto(base+"/germany")
        printed=ctx.new_page()
        def pdf(text):
            printed.set_content("<pre>"+escape(text)+"</pre>")
            page.locator("#search-cv").set_input_files(
                {"name":"MyCV.pdf","mimeType":"application/pdf","buffer":printed.pdf()})
        pdf(FIRST)
        expect(page.locator("#role")).to_have_value("Data Engineer",timeout=12000)
        expect(page.locator("#location")).to_have_value("")
        page.locator("#search").click()
        expect(page.locator("#results .job")).to_have_count(1)
        pdf(SECOND)
        fresh_product_search()
        printed.close()
        page.locator("#use-saved").click()
        expect(page.locator("#role")).to_have_value("Data Analyst")
        expect(page.locator("#location")).to_have_value("")
        expect(page.locator("#cv-skills")).not_to_contain_text("Roadmaps")
        expect(page.locator("#cv-note")).to_contain_text("Entry")
        assert not errors,errors
        print("Repeated PDFs, text, paste, saved résumé, manual edits, filters, missing data, restored URL and late responses passed.")
