import sys, json
from common import BASE, CV, JOB, LINKEDIN_JOB, OUT  # sets up the Playwright path first
from playwright.sync_api import sync_playwright, expect
from authctx import fresh_context
JOB_B = "Product Data Analyst – Growth (m/f/d)\nWe need Power BI dashboards, SQL reporting and stakeholder communication for our growth team."
JOB_C = "Analytics Engineer, Data Platform\nBuild dbt models and Delta Lake tables with SQL; Azure Data Factory orchestration."
A, B, C = "Senior Data Engineer", "Product Data Analyst – Growth", "Analytics Engineer, Data Platform"
fails, errors = [], []
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (" | " + detail if detail else "")); fails.append(name) if not ok else None

with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge"); page = fresh_context(b, viewport={"width": 1400, "height": 2200}).new_page()
    page.on("dialog", lambda d: d.accept()); page.on("pageerror", lambda e: errors.append(str(e)))
    project = lambda name: page.evaluate("async (n) => { const r = await fetch('/api/resume-projects?name=' + encodeURIComponent(n)); return r.ok ? await r.json() : null; }", name)
    names = lambda: page.evaluate("async () => (await (await fetch('/api/resume-projects')).json()).projects.map(p => p.name)")
    headline = lambda: page.locator("#resume-headline").input_value().strip()

    def source(name):
        page.locator("#editor-tab-setup").click()
        if not page.locator("#build-job").is_visible():
            page.locator("#build-panel > summary").click()
        if not page.locator("#build-source").is_visible():
            page.locator("#build-options > summary").click()
        page.locator("#build-source").select_option(name)

    def build(posting):
        page.locator("#build-job").fill(posting)
        with page.expect_response(lambda r: "/api/resume-projects?" in r.url and r.request.method == "PUT",timeout=60000) as saved:
            page.locator("#build").click()
        assert saved.value.ok
        expect(page.locator("#build")).to_be_enabled(timeout=45000)
        expect(page.locator("#build-status")).to_contain_text("Saved as project")

    page.goto(BASE + "/enhance-cv"); page.wait_for_selector("#sheet .doc")
    if not page.locator("#build-source").is_visible():
        page.locator("#build-options > summary").click()
    page.locator("#build-source").select_option("cv")
    page.locator("#cv-text").fill(CV); build(JOB)
    check("building for job A creates a project named after its exact title", A in names(), str(names()))
    check("the build status says it was saved", "Saved as project" in page.locator("#build-status").inner_text())

    page.locator("#editor-tab-edit").click()
    if not page.locator("#sections").is_visible():
        page.locator("#sections-panel > summary").click()
    work=page.locator("#sections > .card > details").filter(has=page.locator(":scope > summary strong", has_text="Experience")).first
    if not work.evaluate("el=>el.open"):
        work.locator(":scope > summary").click()
    entry=work.locator(".entries > .card > details").first
    if not entry.evaluate("el=>el.open"):
        entry.locator(":scope > summary").click()
    area=entry.locator("textarea").first
    area.fill(area.input_value() + "\nMentored two junior engineers on code reviews"); page.wait_for_timeout(2600)
    saved_a = project(A)
    check("edits auto-save into the active project", "Mentored two junior engineers" in json.dumps(saved_a["document"]))

    # Old résumé + new job description -> a new project.
    source("current")
    build(JOB_B)
    print("   status:", page.locator("#build-status").inner_text()[:260])
    check("tailoring to job B creates a new project", B in names(), str(names()))
    pb = project(B)
    check("the new project holds job B's description and tailored résumé",
          pb and "Power BI dashboards" in pb["job"] and pb["document"]["personal"]["headline"] == B)
    check("the user's edit carried over into the new project", "Mentored two junior engineers" in json.dumps(pb["document"]))
    pa = project(A)
    check("the original project is unchanged", pa["document"]["personal"]["headline"] == A and "Power BI dashboards" not in pa["job"])
    check("the new project is now the active one", page.locator("#project-name").input_value() == B)

    # Changes now go to the new project, not the original.
    page.locator("#editor-tab-edit").click()
    place=page.locator("#personal").get_by_label("Location",exact=True)
    if not place.is_visible():
        page.locator("#contact-panel > summary").click()
    place.fill("Remote, EU"); page.wait_for_timeout(2600)
    check("later edits save to the new project", "Remote, EU" in json.dumps(project(B)["document"]) and "Remote, EU" not in json.dumps(project(A)["document"]))

    # Saved project + another job -> another new project; repeated titles get a suffix.
    source("project:" + A)
    build(JOB_C)
    check("tailoring the saved project to job C creates its own project", C in names() and headline() == C, str(names()))
    source("current")
    build(JOB_B)
    check("a repeated job title gets a numbered project name", B + " (2)" in names(), str(names()))

    # Undo returns auto-saving to the previous project; the new project stays.
    page.locator("#review-built-resume").click()
    page.locator("#ats-undo").click(); page.wait_for_timeout(600)
    check("undo returns to the previous project", page.locator("#project-name").input_value() == C and headline() == C,
          page.locator("#project-name").input_value())
    check("the project created before undo stays saved", B + " (2)" in names())
    check("no page errors", not errors, "; ".join(errors[:2]))
    b.close()
print("REUSE TEST PASSED" if not fails else "FAILURES: " + ", ".join(fails))
