"""Job search, both document editors and the cross-device submission record."""
from urllib.parse import urlsplit, parse_qs
from ats_fixture import worker, sign_in, subscribe
from common import CV
from playwright.sync_api import sync_playwright, expect

with worker() as (base, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    ctx = browser.new_context(reduced_motion="reduce")
    sign_in(ctx, base, db, "applications")
    subscribe(db, "applications")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("dialog", lambda dialog: dialog.accept())
    description = ("Product Analyst\nCompany: Example\n" + "Review product adoption metrics and explain changes to the product team.\n"*185
                   + "Validate incoming data with SQL and use Tableau for the quarterly review.")
    assert 12000 < len(description) < 24000

    def layout(tab, width):
        tab.set_viewport_size({"width":width, "height":900})
        return tab.locator("main.studio").evaluate("""main => {
            const editor=main.querySelector(".editor-pane").getBoundingClientRect();
            const preview=main.querySelector(".preview-pane").getBoundingClientRect();
            return {children:[...main.children].filter(e => e.getBoundingClientRect().width).map(e => e.tagName),
                    positions:[editor.x, editor.width, preview.x, preview.width].map(Math.round),
                    sideBySide:Math.abs(editor.y-preview.y)<2 && preview.x>=editor.right-1};
        }""")

    # Capture the actual editors reached through the header, then compare both ways in.
    reference = ctx.new_page()
    reference.goto(base + "/home")
    editor_layouts = {}
    for path in ("/enhance-cv", "/cover-letter"):
        reference.locator('.op-header a[href="'+path+'"]').first.evaluate("(a) => a.click()")
        expect(reference.locator("#editor-tab-setup")).to_be_visible()
        editor_layouts[path] = {width:layout(reference,width) for width in (1280,390)}
        assert editor_layouts[path][1280]["sideBySide"]
        assert not editor_layouts[path][390]["sideBySide"]
        reference.set_viewport_size({"width":1280, "height":900})
    reference.close()

    def check_editor(path, panel):
        assert urlsplit(page.url).path == path
        expect(page.locator("#editor-tab-setup")).to_have_attribute("aria-selected","true")
        expect(page.locator(panel+" > summary")).to_contain_text("Product Analyst · Example")
        for width in (1280,390):
            assert layout(page,width) == editor_layouts[path][width], (path,width)
        page.set_viewport_size({"width":1280,"height":900})

    def search():
        page.goto(base + "/germany")
        page.locator("#role").fill(job["title"])
        page.locator("#search").click()
        expect(page.locator("#results .job")).to_have_count(1)
        for label in ("Prepare application", "Tailor documents"):
            expect(page.get_by_role("button", name=label)).to_have_count(0)

    for complete in (True, False):
        url = f"https://jobs.example.org/product?full={int(complete)}&lang=en"
        job = dict(title="Product Analyst", company="Example", url=url, location="Berlin",
                   description=description if complete else "", source="Company", skills=["SQL","Tableau"],score=3)
        page.route("**/api/jobs?*", lambda r: r.fulfill(json={"jobs":[job], "providers":["Company"]}))
        page.route("**/api/job-text", lambda r: r.fulfill(json={"text":description, "title":job["title"], "company":job["company"]}))
        search()
        page.get_by_role("button", name="Use in Enhance CV").click()
        expect(page.locator("#job-url")).to_be_visible()
        expect(page.locator("#build-job")).to_have_value(description)
        expect(page.locator("#build-title")).to_have_value(job["title"])
        expect(page.locator("#job-url")).to_have_value(url)
        check_editor("/enhance-cv", "#build-panel")
        query = parse_qs(urlsplit(page.url).query)
        assert query["workspace"] == ["1"]
        if complete:
            page.evaluate("document.querySelectorAll('details.pane-section').forEach(d => d.open = true)")
            page.locator("#build-options > summary").click()
            page.locator("#build-source").select_option("cv")
            page.locator("#build-ai").uncheck()
            page.locator("#cv-text").fill(CV)
            page.locator("#build").click()
            expect(page.locator("#build-status")).to_contain_text("Updated project", timeout=30000)
        search()
        page.get_by_role("button", name="Write cover letter").click()
        expect(page.locator("#job-url")).to_be_visible()
        expect(page.locator("#job-url")).to_have_value(url)
        expect(page.locator("#job")).to_have_value(description)
        check_editor("/cover-letter", "#letter-draft")
        assert parse_qs(urlsplit(page.url).query) == query
        expect(page.get_by_label("Job title you are applying for")).to_have_value(job["title"])
        expect(page.get_by_label("Company", exact=True)).to_have_value(job["company"])
        expect(page.locator("#page-meta")).to_contain_text("Sample cover letter")
        if complete:
            expect(page.locator("#cv-text")).to_have_value(CV)
            saved_bodies = []
            def fail_first_save(route):
                if route.request.method=="PUT" and "kind=cover" in route.request.url:
                    doc=route.request.post_data_json["document"]
                    if doc.get("draftSource"):
                        saved_bodies.append(doc)
                        if len(saved_bodies)==1:
                            return route.fulfill(status=503,json={"error":"Temporary save failure."})
                route.continue_()
            page.route("**/api/application?*",fail_first_save)
            # Keep the save-failure and recovery check independent of provider credentials.
            def letter_draft(route):
                request=route.request.post_data_json
                assert request["kind"]=="cover_letter" and request["job"]==description
                route.fulfill(json={"validated":True,"language":"en","source":"model","cover_letter":"\n\n".join([
                    "I am applying for the Product Analyst position at Example. Your focus on explaining adoption metrics to the product team appeals to me.",
                    "I used SQL to check the data behind team reports. I would start by agreeing on clear definitions of adoption and checking how they are measured.",
                    "I would discuss changes in product use with the team and look at which customer journeys explain them.",
                    "I would welcome a conversation about the quarterly review. Thank you for considering my application."
                ])})
            page.route("**/api/draft",letter_draft)
            page.locator("#generate").click()
            expect(page.get_by_role("button",name="Retry save")).to_be_visible(timeout=30000)
            page.get_by_role("button",name="Retry save").click()
            expect(page.locator("#draft-status")).to_contain_text("saved to your account")
            assert len(saved_bodies)==2 and saved_bodies[0]==saved_bodies[1]
            assert saved_bodies[1]["sourceJob"]==description
            page.unroute("**/api/application?*",fail_first_save)
            search()
            page.get_by_text("Compare skills with my résumé").click()
            expect(page.get_by_text("In your résumé: SQL",exact=True)).to_be_visible()
            expect(page.get_by_text("Mentioned in the posting, not found in your résumé: Tableau",exact=True)).to_be_visible()
            expect(page.get_by_text("Résumé ready · Letter ready")).to_be_visible()
            page.get_by_role("button", name="Continue editing résumé").click()
            expect(page.locator("#build-job")).to_be_visible()
            check_editor("/enhance-cv", "#build-panel")
            search()
            page.locator("#results .prep-link").click()
            expect(page.locator("#jd")).to_have_value(description)
            expect(page.locator("#role")).to_have_value(job["title"])
            search()
            page.get_by_role("button", name="Saved listings").click()
            page.get_by_role("button",name="In progress").click()
            expect(page.get_by_role("button",name="Continue editing cover letter")).to_be_visible()
            page.get_by_role("button", name="Record as submitted").click()
            expect(page.get_by_text("No applications in progress yet.",exact=False)).to_be_visible()
            page.get_by_role("button",name="Submitted",exact=True).click()
            expect(page.get_by_role("link", name="View application")).to_be_visible()
        page.unroute("**/api/jobs?*")
        page.unroute("**/api/job-text")

    for owner in ("applications", "someone-else"):
        fresh = browser.new_context()
        sign_in(fresh, base, db, owner)
        if owner != "applications":
            subscribe(db, owner)
        tab = fresh.new_page()
        tab.goto(base + "/india")
        tab.get_by_role("button", name="Saved listings").click()
        if owner == "applications":
            tab.get_by_text("Compare skills with my résumé").click()
            expect(tab.get_by_text("In your résumé: SQL",exact=True)).to_be_visible()
            tab.get_by_role("link", name="View application").click()
            expect(tab.get_by_text("Recorded as submitted on", exact=False)).to_be_visible()
            for label, content in (("Job description", description), ("Résumé saved at submission", "Jane Doe"),
                                   ("Cover letter saved at submission", "Dear Hiring Manager")):
                details = tab.locator("details").filter(has=tab.get_by_text(label, exact=True))
                details.locator("summary").click()
                expect(details).to_contain_text(content)
            tab.get_by_role("link", name="Open saved cover letter").click()
            expect(tab.locator("#job")).to_have_value(description)
            expect(tab.locator("#cv-text")).to_have_value(CV)
        else:
            expect(tab.get_by_text("No submissions recorded yet.")).to_be_visible()
            tab.get_by_role("button",name="In progress").click()
            expect(tab.get_by_text("No applications in progress yet.",exact=False)).to_be_visible()
        fresh.close()
    assert not errors, errors
    browser.close()
    print("Both editors, URL-only jobs, saved documents and account-isolated submission history passed.")
