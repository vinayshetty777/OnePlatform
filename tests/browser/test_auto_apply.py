"""Auto-apply in both modes. Needs the preview started with --mail-sink (run_all.py does this for this test)."""
from common import BASE, CV, JOB, OUT, jobs_in_country  # sets up the Playwright path first
import json, os, datetime, pathlib
from playwright.sync_api import sync_playwright
from authctx import fresh_context

LOG = pathlib.Path(os.environ.get("PREVIEW_LOG", pathlib.Path(os.environ.get("TEMP", "/tmp")) / "preview.log"))
now = datetime.datetime.now(datetime.timezone.utc).isoformat()
DESC = "We build streaming pipelines with Python, SQL, Kafka, Spark and Delta Lake, model data in dbt, orchestrate with Airflow and ship with Docker. "
def job(i, title, company, email="", desc=DESC):
    return {"title": title, "company": company, "location": "Berlin, Germany", "posted": now, "url": f"https://jobs.example.com/{i}",
            "source": "Greenhouse", "match": "Title match", "score": 2, "alternates": [], "workMode": "Hybrid", "employmentType": "Full-time",
            "seniority": "Mid-level", "language": "English", "visa": "Unspecified", "salaryMin": 0, "salaryCurrency": "", "applyEmail": email,
            "description": desc + (f"Send your CV to {email}." if email else "Apply on our careers site.")}
JOBS = [job(1, "Data Engineer", "Acme", "jobs@acme.example"), job(2, "Senior Data Engineer (m/f/d)", "Globex"),
        job(3, "Analytics Engineer", "Initech", "careers@initech.example"), job(4, "Platform Data Engineer", "Umbrella"),
        job(5, "Nurse", "City Hospital", desc="Patient care, ward rounds, medication, night shifts, nursing degree required. " * 3)]
fails, errors = [], []
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (" | " + detail if detail else "")); fails.append(name) if not ok else None
def sink_count():
    try: return LOG.read_text(encoding="utf8", errors="ignore").count("[mail sink]")
    except FileNotFoundError: return 0
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge"); ctx = fresh_context(b, viewport={"width": 1400, "height": 2000}); page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e))); page.on("dialog", lambda d: d.accept())
    searches = []
    def jobs_route(r):
        searches.append(r.request.url)
        r.fulfill(status=200, content_type="application/json", body=json.dumps(
            {"jobs": jobs_in_country(r.request.url, JOBS), "failed": 0, "partial": 0, "checked": 5, "providers": ["Greenhouse"], "broaderSearch": False}))
    ctx.route("**/api/jobs?*", jobs_route)
    page.goto(BASE + "/enhance-cv"); page.wait_for_selector("#sheet .doc")
    page.evaluate("document.querySelectorAll('details.pane-section').forEach(d => d.open = true)"); page.locator("#build-source").select_option("cv"); page.locator("#cv-text").fill(CV); page.locator("#build-job").fill(JOB); page.locator("#build").click(); page.wait_for_timeout(2500)
    names = lambda: page.evaluate("async () => (await (await fetch('/api/resume-projects')).json()).projects.map(p => p.name)")
    project = lambda n: page.evaluate("async (n) => (await (await fetch('/api/resume-projects?name=' + encodeURIComponent(n))).json())", n)
    page.goto(BASE + "/auto-apply"); page.wait_for_selector("#aa-role"); page.evaluate("document.querySelectorAll('details.aa-group').forEach(d => d.open = true)")
    page.locator("#aa-ai-letters").uncheck()  # letters written without AI, so the run is quick and predictable
    page.locator("#aa-similar").uncheck()  # this test checks the searches for exactly the titles typed
    check("menu links to Auto-apply", page.locator("a[href='/auto-apply']").count() >= 1)
    # ---- Review mode ----
    page.locator("#aa-role").fill("Data Engineer"); page.locator("#aa-fit").select_option("30"); page.locator("#aa-max").fill("5")
    page.locator("input[name='aa-country'][value='germany']").uncheck(); page.locator("input[name='aa-country'][value='us']").check()  # email applications are for US and India postings
    before = sink_count()
    page.locator("#aa-run").click(); page.wait_for_function("() => /prepared/.test(document.getElementById('aa-status').textContent)", timeout=60000)
    print("   status:", page.locator("#aa-status").inner_text())
    cards = page.locator("#queue .app")
    check("only jobs with the searched title prepared (Analytics Engineer left out without similar titles)", cards.count() == 3 and "Initech" not in page.locator("#queue").inner_text(), str(cards.count()))
    check("poor fit left out", "Nurse" not in page.locator("#queue").inner_text())
    check("nothing sent in review mode", sink_count() == before)
    acme = project("Data Engineer – Acme")
    check("each application is a project with a tailored résumé", acme["document"]["personal"]["headline"] == "Data Engineer" and acme["autoApply"]["channel"] == "email", str(acme["document"]["personal"]["headline"]))
    check("cover letter written for the job and company", "Acme" in acme["autoApply"]["coverLetter"] and "Dear Hiring Manager" in acme["autoApply"]["coverLetter"])
    card = page.locator("#queue .app", has_text="Acme")
    card.get_by_role("button", name="Approve and send by email").click(); page.wait_for_timeout(1500)
    check("approved email application sent", sink_count() == before + 1)
    log = LOG.read_text(encoding="utf8", errors="ignore")
    check("email goes to the posting's address with the résumé attached", '"to":"jobs@acme.example"' in log and ".docx" in log)
    a2 = project("Data Engineer – Acme")
    check("sent application recorded in the tracker", a2["autoApply"]["status"] == "sent" and a2["status"] == "applied")
    page.locator("#queue .app", has_text="Globex").get_by_role("button", name="Mark as applied").click(); page.wait_for_timeout(900)
    page.locator("#queue .app", has_text="Umbrella").get_by_role("button", name="Skip").click(); page.wait_for_timeout(900)
    page.locator("[data-tab='sent']").click()
    check("sent tab lists both", page.locator("#queue .app").count() == 2, page.locator("[data-tab='sent']").inner_text())
    page.locator("[data-tab='skipped']").click()
    check("skipped tab", page.locator("#queue .app").count() == 1)
    # ---- Same search again: no duplicates ----
    page.locator("#aa-run").click(); page.wait_for_timeout(2500)
    check("already prepared jobs are not repeated", any(t in page.locator("#aa-status").inner_text() for t in ("No new jobs matched", "No applications prepared")), page.locator("#aa-status").inner_text()[:90])
    # ---- Automatic mode ----
    JOBS[:] = [job(6, "Data Engineer", "Hooli", "talent@hooli.example"), job(7, "Data Engineer", "Pied Piper")]
    page.locator("input[name='aa-mode'][value='auto']").check()
    page.locator("#aa-run").click(); page.wait_for_timeout(600)
    check("automatic mode needs consent", "consent" in page.locator("#aa-status").inner_text())
    page.locator("#aa-consent").check()
    before = sink_count()
    page.locator("#aa-run").click(); page.wait_for_function("() => /prepared/.test(document.getElementById('aa-status').textContent)", timeout=60000)
    print("   status:", page.locator("#aa-status").inner_text())
    check("automatic mode sent the email application", sink_count() == before + 1)
    check("employer-site job waits as ready", project("Data Engineer – Pied Piper")["autoApply"]["status"] == "ready")
    page.locator("[data-tab='ready']").click()
    check("ready tab shows it", "Pied Piper" in page.locator("#queue").inner_text())
    # ---- Broader search: several titles and countries in one run ----
    JOBS[:] = [job(8, "Analytics Engineer", "Stark", "hr@stark.example"), job(9, "Data Engineer", "Wayne")]
    page.locator("input[name='aa-mode'][value='review']").check()
    page.locator("#aa-role").fill("Data Engineer, Analytics Engineer")
    page.locator("input[name='aa-country'][value='germany']").check()
    searches.clear()
    page.locator("#aa-run").click(); page.wait_for_function("() => /prepared|No new jobs/.test(document.getElementById('aa-status').textContent)", timeout=60000)
    print("   status:", page.locator("#aa-status").inner_text())
    check("one search per title and country", len(searches) == 4 and sum("country=us" in u for u in searches) == 2, str(len(searches)))
    check("results merged without duplicates", "2 applications prepared" in page.locator("#aa-status").inner_text() and "in 4 searches" in page.locator("#aa-status").inner_text())
    page.reload(); page.wait_for_selector("#aa-role"); page.evaluate("document.querySelectorAll('details.aa-group').forEach(d => d.open = true)"); page.wait_for_timeout(500)
    check("titles and countries remembered", page.locator("#aa-role").input_value() == "Data Engineer, Analytics Engineer" and page.locator("input[name='aa-country'][value='us']").is_checked())
    # ---- Edit résumé opens the project ----
    page.locator("[data-tab='ready']").click(); page.wait_for_timeout(300)
    # Pied Piper came from an earlier search than the latest one, so show all applications first.
    page.locator("#queue-scope").select_option("all"); page.wait_for_timeout(300)
    check("latest search hides the earlier search's applications until All is chosen", page.locator("#queue .app", has_text="Pied Piper").count() == 1)
    with ctx.expect_page() as info: page.locator("#queue .app", has_text="Pied Piper").get_by_role("link", name="Edit résumé").click()
    editor = info.value; editor.on("dialog", lambda d: d.accept())
    editor.wait_for_selector("#sheet .doc"); editor.wait_for_timeout(1500)
    check("Edit résumé opens that project in a new tab", editor.locator("#project-name").input_value() == "Data Engineer – Pied Piper", editor.locator("#project-name").input_value())
    check("no page errors", not errors, "; ".join(errors[:2]))
    b.close()
print("AUTO-APPLY TEST PASSED" if not fails else "FAILURES: " + ", ".join(fails))
