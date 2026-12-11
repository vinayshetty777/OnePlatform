import sys, json
from common import BASE, CV, JOB, LINKEDIN_JOB, OUT  # sets up the Playwright path first
from playwright.sync_api import sync_playwright
from authctx import fresh_context
fails, errors, dialogs = [], [], []
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (" | " + detail if detail else "")); fails.append(name) if not ok else None
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge"); ctx = fresh_context(b, viewport={"width":1400,"height":2200}); page = ctx.new_page()
    def on_dialog(d): dialogs.append(d.message); d.accept()
    page.on("dialog", on_dialog); page.on("pageerror", lambda e: errors.append(str(e)))
    names = lambda: page.evaluate("async () => (await (await fetch('/api/resume-projects')).json()).projects.map(p => p.name)")
    page.goto(BASE + "/enhance-cv"); page.wait_for_selector("#sheet .doc"); page.evaluate("document.querySelectorAll('details.pane-section').forEach(d => d.open = true)")
    # Step 1: one job box on Enhance CV
    check("ATS job box hidden on Enhance CV", page.locator("#ats-job-field").is_hidden())
    # Step 4: detected title shown before building
    page.locator("#build-job").fill(JOB); page.wait_for_timeout(200)
    check("detected title shown before build", "Senior Data Engineer (m/f/d)" in page.locator("#detected-title").inner_text(), page.locator("#detected-title").inner_text())
    page.locator("#build-job").fill(LINKEDIN_JOB); page.wait_for_timeout(200)
    check("LinkedIn title shown", "Graduate Recruitment Analyst" in page.locator("#detected-title").inner_text())
    page.locator("#build-job").fill("We are a fast growing company in Berlin with a great culture and many benefits for everyone.")
    check("missing title warned", "No job title found" in page.locator("#detected-title").inner_text())
    page.locator("#build-title").fill("Data Platform Engineer")
    check("typed title shown", "Data Platform Engineer" in page.locator("#detected-title").inner_text())
    page.locator("#build-title").fill("")
    # Step 3: no prompt on build
    page.evaluate("document.querySelectorAll('details.pane-section').forEach(d => d.open = true)"); page.locator("#build-source").select_option("cv"); page.locator("#cv-text").fill(CV); page.locator("#build-job").fill(JOB); page.wait_for_timeout(300)
    check("ATS score follows the job typed above", "%" in (page.locator("#ats-score").text_content() or ""), page.locator("#ats-score").text_content()[:60])
    page.locator("#build").click(); page.wait_for_timeout(1800)
    check("no prompt on build", not dialogs, str(dialogs))
    check("first build saves a project", names() == ["Senior Data Engineer (m/f/d)"], str(names()))
    # Step 2: rebuilding for the same job updates the project
    page.locator("#build").click(); page.wait_for_timeout(1800)
    check("rebuild for same job updates, no (2)", names() == ["Senior Data Engineer (m/f/d)"], str(names()))
    check("status says updated", "Updated project" in page.locator("#build-status").inner_text())
    page.locator("#build-source").select_option("current"); page.locator("#build").click(); page.wait_for_timeout(1800)
    check("tailoring to the same job updates too", names() == ["Senior Data Engineer (m/f/d)"], str(names()))
    # dates in the list
    label = page.locator("#project-list option").first.inner_text()
    check("project list shows date", " · " in label, label)
    # rename
    page.locator("#show-projects").click()
    page.locator("#project-name").fill("Acme data engineer"); page.locator("#rename-project").click(); page.wait_for_timeout(900)
    check("rename works", names() == ["Acme data engineer"], str(names()))
    page.locator("#close-projects").click()
    page.get_by_label("Location").first.fill("Remote, EU"); page.wait_for_timeout(2600)
    saved = page.evaluate("async () => (await (await fetch('/api/resume-projects?name=Acme%20data%20engineer')).json()).document.personal.location")
    check("autosave follows the renamed project", saved == "Remote, EU", str(saved))
    # undo after build
    page.evaluate("document.querySelectorAll('details.pane-section').forEach(d => d.open = true)"); page.locator("#build-source").select_option("cv"); page.locator("#build-job").fill(LINKEDIN_JOB); page.locator("#build").click(); page.wait_for_timeout(2000)
    print("   build status:", page.locator("#build-status").inner_text()[:300]); print("   project status:", page.locator("#project-status").inner_text())
    check("new job makes a new project", "Graduate Recruitment Analyst" in names(), str(names()))
    page.locator("#ats-undo").click(); page.wait_for_timeout(600)
    check("undo after build restores previous résumé", page.locator("#sheet .fhl").inner_text().strip() == "Senior Data Engineer (m/f/d)", page.locator("#sheet .fhl").inner_text())
    # delete
    page.locator("#show-projects").click()
    page.locator("#project-list").select_option("Graduate Recruitment Analyst"); page.locator("#delete-project").click(); page.wait_for_timeout(800)
    page.locator("#close-projects").click()
    check("delete works", names() == ["Acme data engineer"], str(names()))
    # Resume builder still has its own job box
    page.goto(BASE + "/resume-builder"); page.wait_for_selector("#sheet .doc"); page.evaluate("document.querySelectorAll('details.pane-section').forEach(d => d.open = true)")
    check("ATS job box visible on Resume builder", page.locator("#job").is_visible())
    page.locator("#job").fill("Data Analyst\nWe need SQL, Power BI dashboards and stakeholder reporting for our finance team.")
    page.wait_for_timeout(400)
    check("Resume builder box syncs to the build panel", "Power BI" in page.locator("#build-job").input_value())
    check("no page errors", not errors, "; ".join(errors[:2]))
    b.close()
print("STEPS TEST PASSED" if not fails else "FAILURES: " + ", ".join(fails))
