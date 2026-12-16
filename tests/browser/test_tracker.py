"""Check application state and draft isolation using two real projects on an isolated Worker."""
from common import BASE, CV, JOB
from playwright.sync_api import sync_playwright, expect
from authctx import fresh_context

JOB2 = "Data Analyst\nWe need SQL, Power BI dashboards and stakeholder reporting for our finance team every week."

with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge")
    page = fresh_context(browser, viewport={"width":1400,"height":1200}).new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("dialog", lambda d: d.accept())
    page.goto(BASE + "/enhance-cv")
    expect(page.locator("#sheet .doc")).to_be_visible(timeout=20000)
    projects = page.locator("#project-list")
    status = page.locator("#app-status")
    date = page.locator("#app-date")
    message = page.locator("#project-status")
    page.locator("#show-projects").click()
    status.select_option("applied")
    expect(message).to_contain_text("Save this résumé as a project first")
    status.select_option("")
    page.locator("#close-projects").click()

    def build(posting, role):
        if not page.locator("#build-source").is_visible():
            page.locator("#build-options > summary").click()
        page.locator("#build-source").select_option("cv")
        page.locator("#cv-text").fill(CV)
        page.locator("#build-job").fill(posting)
        page.locator("#build").click()
        expect(page.locator("#build-status")).to_contain_text("Saved as project “"+role, timeout=60000)
        page.locator("#show-projects").click()
        expect(projects.locator("option:checked")).to_contain_text(role)
        return projects.input_value()

    def reopen(name):
        projects.select_option(name)
        page.locator("#open-project").click()
        expect(page.locator("#projects-drawer")).to_be_hidden()
        page.locator("#show-projects").click()
        expect(projects).to_have_value(name)

    first = build(JOB, "Senior Data Engineer")
    status.select_option("applied")
    expect(message).to_contain_text("as applied.")
    today = page.evaluate("new Date(Date.now() - new Date().getTimezoneOffset()*60000).toISOString().slice(0,10)")
    expect(date).to_have_value(today)
    expect(projects.locator("option:checked")).to_contain_text("Applied")
    status.select_option("interview")
    expect(message).to_contain_text("as interview.")
    page.locator("#close-projects").click()

    second = build(JOB2, "Data Analyst")
    assert first != second
    expect(projects.locator("option")).to_have_count(2)
    expect(status).to_have_value("")
    expect(date).to_have_value("")
    reopen(first)
    expect(status).to_have_value("interview")
    expect(date).to_have_value(today)
    page.locator("#close-projects").click()

    # An automatic draft save must keep the interview state and date.
    headline = page.locator("#resume-headline")
    if not headline.is_visible():
        page.locator("#contact-panel > summary").click()
    with page.expect_response(lambda r: "/api/resume-projects?" in r.url and r.request.method=="PUT") as saved:
        headline.fill("Data Engineering Specialist")
    assert saved.value.ok
    page.reload()
    page.locator("#show-projects").click()
    reopen(second)
    expect(status).to_have_value("")
    expect(date).to_have_value("")
    reopen(first)
    expect(status).to_have_value("interview")
    expect(date).to_have_value(today)
    expect(headline).to_have_value("Data Engineering Specialist")
    assert not errors, errors
    browser.close()
print("TRACKER TEST PASSED")
