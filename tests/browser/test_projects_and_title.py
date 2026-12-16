"""Project naming, rebuild, autosave, undo and deletion through the current editors."""
import re
from common import BASE, CV, JOB, LINKEDIN_JOB
from authctx import fresh_context
from playwright.sync_api import sync_playwright, expect


def mock_resume(route):
    payload = route.request.post_data_json
    if payload["kind"] == "resume_import":
        lines = payload["lines"]
        name = "Jane Doe"
        route.fulfill(json={"plan": {"name": {"line": lines.index(name), "text": name},
                                     "blocks": [], "additional": [], "skills": []}})
    elif payload["kind"] == "summary":
        route.fulfill(json={"verified": True, "summary": "Data engineer building batch and streaming pipelines."})
    else:
        route.fulfill(json={"edits": [], "evidenceReviewed": True})


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    page = fresh_context(browser, viewport={"width": 1400, "height": 1100}).new_page()
    errors, dialogs = [], []
    def on_dialog(dialog):
        dialogs.append(dialog.message)
        dialog.accept()
    page.on("dialog", on_dialog)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("**/api/draft", mock_resume)

    def names():
        return page.evaluate("async () => (await (await fetch('/api/resume-projects')).json()).projects.map(p => p.name)")

    def options():
        if not page.locator("#build-source").is_visible():
            page.locator("#build-options > summary").click()

    def build(updated=False):
        with page.expect_response(lambda r: "/api/resume-projects?" in r.url and r.request.method == "PUT", timeout=45000) as saved:
            page.locator("#build").click()
        assert saved.value.ok, saved.value.status
        expect(page.locator("#build-status")).to_contain_text("Updated project" if updated else "Saved as project", timeout=20000)
        expect(page.locator("#build")).to_be_enabled()

    role, other, renamed = "Senior Data Engineer", "Graduate Recruitment Analyst", "Acme data engineer"
    page.goto(BASE + "/enhance-cv")
    page.locator("#sheet .doc").wait_for(timeout=45000)
    expect(page.locator("#ats-job-field")).to_be_hidden()
    posting = page.locator("#build-job")
    detected = page.locator("#detected-title")
    posting.fill("Für unseren Geschäftsbereich **[Steuerberatung](https://jobs.pwc.de/de/de/tax-solutions)** suchen wir dich **zum nächstmöglichen Zeitpunkt** als **Data Engineer.**")
    expect(detected.locator("strong")).to_have_text("Data Engineer")
    posting.fill(JOB)
    expect(detected.locator("strong")).to_have_text(role)
    posting.fill(LINKEDIN_JOB)
    expect(detected.locator("strong")).to_have_text(other)
    posting.fill("We are a fast growing company in Berlin with a great culture and many benefits for everyone.")
    expect(detected).to_contain_text("No job title found")
    options()
    page.locator("#build-title").fill("Data Platform Engineer")
    expect(detected.locator("strong")).to_have_text("Data Platform Engineer")
    page.locator("#build-title").clear()
    page.locator("#build-source").select_option("cv")
    page.locator("#cv-text").fill(CV)
    posting.fill(JOB)
    expect(page.locator("#ats-score")).to_contain_text("%")
    build()
    assert not dialogs, dialogs
    assert names() == [role], names()
    expect(page.locator("#resume-headline")).to_have_value(role)
    build(updated=True)
    assert names() == [role], names()
    options()
    page.locator("#build-source").select_option("current")
    build(updated=True)
    assert names() == [role], names()
    print("Posting title detected and same-job rebuilds reused the project.")

    page.locator("#show-projects").click()
    expect(page.locator("#project-list option").first).to_contain_text(" · ")
    page.locator("#project-name").fill(renamed)
    with page.expect_response(lambda r: "/api/resume-projects?" in r.url and "rename=" in r.url) as rename:
        page.locator("#rename-project").click()
    assert rename.value.ok and names() == [renamed]
    page.locator("#close-projects").click()
    page.locator("#editor-tab-edit").click()
    location = page.locator("#personal").get_by_label("Location", exact=True)
    if not location.is_visible():
        page.locator("#contact-panel > summary").click()
    with page.expect_response(lambda r: "/api/resume-projects?" in r.url and r.request.method == "PUT") as saved:
        location.fill("Remote, EU")
    assert saved.value.ok
    saved_location = page.evaluate("""async name => {
        const response = await fetch('/api/resume-projects?' + new URLSearchParams({name}));
        return (await response.json()).document.personal.location;
    }""", renamed)
    assert saved_location == "Remote, EU", saved_location

    page.locator("#editor-tab-setup").click()
    options()
    page.locator("#build-source").select_option("cv")
    posting.fill(LINKEDIN_JOB)
    build()
    assert sorted(names()) == sorted([renamed, other]), names()
    expect(page.locator("#resume-headline")).to_have_value(other)
    page.locator("#review-built-resume").click()
    page.locator("#ats-undo").click()
    expect(page.locator("#resume-headline")).to_have_value(role)
    expect(page.locator("#sheet")).to_contain_text(role, ignore_case=True)
    page.locator("#show-projects").click()
    expect(page.locator("#project-name")).to_have_value(renamed)
    page.locator("#project-list").select_option(other)
    with page.expect_response(lambda r: "/api/resume-projects?" in r.url and r.request.method == "DELETE") as deleted:
        page.locator("#delete-project").click()
    assert deleted.value.ok and names() == [renamed], names()
    page.locator("#close-projects").click()
    print("Rename, autosave, undo and deletion preserved the original project.")

    page.goto(BASE + "/resume-builder")
    if page.locator("#guide-full").count():
        page.locator("#guide-full").click()
    page.locator("#editor-tab-review").click()
    if not page.locator("#job").is_visible():
        page.locator("#ats-job-field > summary").click()
    page.locator("#job").fill("Data Analyst\nWe need SQL, Power BI dashboards and stakeholder reporting for our finance team.")
    expect(page.locator("#build-job")).to_have_value(re.compile("Power BI"))
    assert not errors, errors
    browser.close()
    print("Résumé builder retained its own synchronized posting field.")
