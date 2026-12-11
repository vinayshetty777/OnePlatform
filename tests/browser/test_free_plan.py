import sys
from common import BASE, CV, JOB, LINKEDIN_JOB, OUT  # sets up the Playwright path first
from playwright.sync_api import sync_playwright
from authctx import fresh_context
JOBS = ["Data Engineer\nWe need Python, SQL, Kafka and Delta Lake pipelines for our analytics platform team.",
        "Data Analyst\nWe need SQL, Power BI dashboards and stakeholder reporting for our finance team weekly.",
        "Analytics Engineer\nBuild dbt models and Delta Lake tables with SQL and Azure Data Factory orchestration.",
        "BI Developer\nCreate Power BI reports and SQL data models for sales and operations teams every month."]
fails, errors = [], []
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (" | " + detail if detail else "")); fails.append(name) if not ok else None
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge"); page = fresh_context(b, viewport={"width":1400,"height":2200}).new_page()
    page.on("pageerror", lambda e: errors.append(str(e))); page.on("dialog", lambda d: d.accept())
    names = lambda: page.evaluate("async () => (await (await fetch('/api/resume-projects')).json()).projects.map(p => p.name)")
    page.goto(BASE + "/enhance-cv"); page.wait_for_selector("#sheet .doc"); page.wait_for_timeout(600)
    page.locator("#plan-text").evaluate("el => el.closest('details').open = true")
    page.wait_for_function("() => document.getElementById('plan-text').textContent.includes('0 of 3')")
    check("free plan line shown", "0 of 3" in page.locator("#plan-text").inner_text(), page.locator("#plan-text").inner_text())
    page.evaluate("document.querySelectorAll('details.pane-section').forEach(d => d.open = true)"); page.locator("#build-source").select_option("cv"); page.locator("#cv-text").fill(CV)
    for job in JOBS:
        page.locator("#build-job").fill(job); page.locator("#build").click(); page.wait_for_timeout(1800)
    check("only 3 projects on the free plan", len(names()) == 3, str(names()))
    check("limit explained", "free plan keeps up to 3" in page.locator("#project-status").inner_text(), page.locator("#project-status").inner_text())
    check("plan line shows the limit reached", "3 of 3" in page.locator("#plan-text").inner_text() and page.locator("#upgrade").is_visible())
    page.locator("#show-projects").click()
    existing = names()[0]
    page.locator("#project-list").select_option(existing)
    page.locator("#open-project").click()
    page.wait_for_function("name => document.getElementById('project-name').value === name", arg=existing)
    page.get_by_label("Location").first.fill("Remote"); page.wait_for_timeout(2400)
    check("editing an existing project still saves", page.evaluate("async n => (await (await fetch('/api/resume-projects?name=' + encodeURIComponent(n))).json()).document.personal.location", existing) == "Remote")
    page.locator("#show-projects").click()
    page.locator("#project-list").select_option(names()[-1]); page.locator("#delete-project").click(); page.wait_for_timeout(800)
    page.locator("#close-projects").click()
    page.locator("#build-job").fill(JOBS[3] + " More detail."); page.locator("#build").click(); page.wait_for_timeout(1800)
    check("after deleting one, a new project can be saved", len(names()) == 3 and any("BI Developer" in n for n in names()), str(names()))
    page.locator("#upgrade").click(); page.wait_for_timeout(800)
    check("upgrade explains when checkout is not configured", "not configured" in page.locator("#project-status").inner_text(), page.locator("#project-status").inner_text())
    plan = page.evaluate("async () => (await (await fetch('/api/plan')).json())")
    check("résumé project count leaves auto-apply out", plan["projectsUsed"] == 3, str(plan))
    check("no page errors", not errors, "; ".join(errors[:2]))
    b.close()
print("PLAN TEST PASSED" if not fails else "FAILURES: " + ", ".join(fails))
