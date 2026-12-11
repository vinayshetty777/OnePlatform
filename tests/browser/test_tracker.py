import sys, json, datetime
from common import BASE, CV, JOB, LINKEDIN_JOB, OUT  # sets up the Playwright path first
from playwright.sync_api import sync_playwright
from authctx import fresh_context
JOB2 = "Data Analyst\nWe need SQL, Power BI dashboards and stakeholder reporting for our finance team every week."
fails, errors = [], []
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (" | " + detail if detail else "")); fails.append(name) if not ok else None
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge"); page = fresh_context(b, viewport={"width":1400,"height":2200}).new_page()
    page.on("pageerror", lambda e: errors.append(str(e))); page.on("dialog", lambda d: d.accept())
    proj = lambda n: page.evaluate("async (n) => (await (await fetch('/api/resume-projects?name=' + encodeURIComponent(n))).json())", n)
    page.goto(BASE + "/enhance-cv"); page.wait_for_selector("#sheet .doc")
    page.locator("#show-projects").click()
    page.locator("#app-status").select_option("applied"); page.wait_for_timeout(300)
    check("asks to save first when there is no project", "Save this résumé as a project first" in page.locator("#project-status").inner_text())
    page.locator("#app-status").select_option("")
    page.locator("#close-projects").click()
    page.evaluate("document.querySelectorAll('details.pane-section').forEach(d => d.open = true)"); page.locator("#build-source").select_option("cv"); page.locator("#cv-text").fill(CV); page.locator("#build-job").fill(JOB); page.locator("#build").click(); page.wait_for_timeout(1800)
    page.locator("#show-projects").click()
    page.locator("#app-status").select_option("applied"); page.wait_for_timeout(800)
    today = datetime.date.today().isoformat()
    check("date set to today", page.locator("#app-date").input_value() == today, page.locator("#app-date").input_value())
    d = proj("Senior Data Engineer (m/f/d)")
    check("status and date saved with project", d.get("status") == "applied" and d.get("appliedOn") == today, str((d.get("status"), d.get("appliedOn"))))
    label = page.locator("#project-list option").first.inner_text()
    check("list shows status", "Applied" in label, label)
    page.locator("#app-status").select_option("interview"); page.wait_for_timeout(800)
    check("status change saved", proj("Senior Data Engineer (m/f/d)")["status"] == "interview")
    page.locator("#close-projects").click()
    # new job → new project starts untracked
    page.locator("#build-job").fill(JOB2); page.locator("#build").click(); page.wait_for_timeout(1800)
    check("new application starts untracked", page.locator("#app-status").input_value() == "" and proj("Data Analyst").get("status") in ("", None))
    check("old project keeps its status", proj("Senior Data Engineer (m/f/d)")["status"] == "interview")
    # open the old one: fields restored
    page.locator("#show-projects").click()
    page.locator("#project-list").select_option("Senior Data Engineer (m/f/d)"); page.locator("#open-project").click(); page.wait_for_timeout(900)
    check("opening restores status", page.locator("#app-status").input_value() == "interview" and page.locator("#app-date").input_value() == today)
    # edits keep status
    page.get_by_label("Location").first.fill("Remote"); page.wait_for_timeout(2400)
    check("autosave keeps the status", proj("Senior Data Engineer (m/f/d)")["status"] == "interview")
    check("no page errors", not errors, "; ".join(errors[:2]))
    b.close()
print("TRACKER TEST PASSED" if not fails else "FAILURES: " + ", ".join(fails))
