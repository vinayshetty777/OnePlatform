"""Auto-apply: status panel, similar titles, full descriptions, learning from choices, AI letters, answers,
follow-ups and replies. Needs the preview started with --mail-sink (run_all.py does this)."""
from common import BASE, CV, JOB, OUT  # sets up the Playwright path first
import json, datetime, urllib.parse
from playwright.sync_api import sync_playwright
from authctx import fresh_context

now = datetime.datetime.now(datetime.timezone.utc).isoformat()
DESC = "We build streaming pipelines with Python, SQL, Kafka, Spark and Delta Lake, model data in dbt, orchestrate with Airflow and ship with Docker. "
def job(i, title, company, **kw):
    base = {"title": title, "company": company, "location": "Berlin, Germany", "posted": now, "url": f"https://more.example.com/{i}", "source": "Greenhouse",
            "match": "Title match", "score": 2, "alternates": [], "workMode": "Hybrid", "employmentType": "Full-time", "seniority": "Mid-level",
            "language": "English", "visa": "Unspecified", "salaryMin": 0, "salaryCurrency": "", "applyEmail": "", "description": DESC + "Apply on our site."}
    base.update(kw); return base
JOBS = [job(1, "Data Engineer", "Alpha"), job(2, "Data Engineer", "Bravo"), job(3, "Data Engineer", "Skipme"), job(4, "Data Engineer, Streaming", "Skipme"),
        job(5, "Data Engineer (m/w/d)", "Agentur GmbH", source="Bundesagentur für Arbeit", description="Datenanalyst · Agentur GmbH", detailId="10000-1234567-S")]
fails, errors, searches = [], [], []
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (" | " + detail if detail else "")); fails.append(name) if not ok else None
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge"); ctx = fresh_context(b, viewport={"width": 1400, "height": 2400}); page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e))); page.on("dialog", lambda d: d.accept())
    def jobs_route(r):
        searches.append(urllib.parse.parse_qs(urllib.parse.urlparse(r.request.url).query)["role"][0])
        r.fulfill(status=200, content_type="application/json", body=json.dumps({"jobs": JOBS, "failed": 0, "partial": 0, "checked": 5, "providers": [], "broaderSearch": False}))
    ctx.route("**/api/jobs?*", jobs_route)
    ctx.route("**/api/job-detail?*", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"description": DESC * 2 + "Data Engineer role."})))
    ctx.route("**/api/draft", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"cover_letter": "I would like to join your data team. At Acme I built Kafka pipelines. They process two million events a day into Delta Lake, and I modelled the warehouse in dbt with tests and documentation so analysts could trust the numbers. I moved our nightly jobs to Azure Data Factory, which cut the runtime noticeably, and I containerised the batch jobs with Docker so every deployment became repeatable. I would bring the same care for reliable data to your team.", "warnings": []})))
    page.goto(BASE + "/enhance-cv"); page.wait_for_selector("#sheet .doc")
    page.evaluate("document.querySelectorAll('details.pane-section').forEach(d => d.open = true)"); page.locator("#build-source").select_option("cv"); page.locator("#cv-text").fill(CV); page.locator("#build-job").fill(JOB); page.locator("#build").click(); page.wait_for_timeout(2500)
    page.goto(BASE + "/auto-apply"); page.wait_for_selector("#aa-role"); page.evaluate("document.querySelectorAll('details.aa-group').forEach(d => d.open = true)"); page.wait_for_timeout(1500)
    health = page.locator("#aa-health").inner_text()
    print("   health:", health.replace("\n", " | ")[:300])
    check("status panel shows email, plan, AI and sources", "Email applications: ready" in health and "Pro plan" in health and "AI cover letters" in health and "Not connected" in health)
    page.locator("#aa-role").fill("Data Engineer"); page.locator("#aa-fit").select_option("30"); page.locator("#aa-max").fill("10"); page.locator("#aa-per-company").fill("5")
    page.locator(".answers summary").click()
    page.locator("#aa-ans-notice").fill("1 month"); page.locator("#aa-ans-permit").fill("EU Blue Card")
    page.locator("#aa-similar").check()  # off by default; this test checks that similar titles are searched when it is on
    page.locator("#aa-run").click(); page.wait_for_function("() => /prepared/.test(document.getElementById('aa-status').textContent)", timeout=120000)
    check("similar titles searched too", "Analytics Engineer" in searches and "Etl Developer" in searches, str(sorted(set(searches))))
    text = page.locator("#queue").inner_text()
    check("listing without text got its full description and was prepared", "Agentur GmbH" in text, text[:200])
    alpha = page.evaluate("async () => (await (await fetch('/api/resume-projects?name=' + encodeURIComponent('Data Engineer – Alpha'))).json()).autoApply")
    check("cover letter written with AI by default", alpha.get("letterByAi") is True and "At Acme I built Kafka pipelines." in alpha["coverLetter"])
    check("answers can be copied from each application", page.locator("#queue .app", has_text="Alpha").get_by_role("button", name="Copy answers").count() == 1)
    # Learning: skip both Skipme applications, then a new Skipme job scores lower than an identical job elsewhere.
    for app in page.locator("#queue .app", has_text="Skipme").all(): pass
    page.locator("#queue .app", has_text="Skipme").first.get_by_role("button", name="Skip").click(); page.wait_for_timeout(900)
    page.locator("#queue .app", has_text="Skipme").first.get_by_role("button", name="Skip").click(); page.wait_for_timeout(900)
    JOBS[:] = [job(6, "Data Engineer, Platform", "Skipme"), job(7, "Data Engineer, Platform", "Charlie")]
    page.locator("#aa-similar").uncheck(); page.locator("#aa-run").click()
    page.wait_for_function("() => /prepared/.test(document.getElementById('aa-status').textContent)", timeout=120000)
    fits = {a: page.evaluate("async (n) => (await (await fetch('/api/resume-projects?name=' + encodeURIComponent(n))).json()).autoApply.fit", "Data Engineer, Platform – " + a) for a in ["Skipme", "Charlie"]}
    check("employers you keep skipping score lower", fits["Skipme"] < fits["Charlie"], str(fits))
    # Follow-up: an application sent 8 days ago without a reply.
    page.evaluate("""async () => { const n = 'Data Engineer – Bravo'; const b = await (await fetch('/api/resume-projects?name=' + encodeURIComponent(n))).json();
      b.autoApply = {...b.autoApply, status: 'applied', sentAt: new Date(Date.now() - 8 * 86400000).toISOString()};
      await fetch('/api/resume-projects?name=' + encodeURIComponent(n), {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(b)}); }""")
    page.reload(); page.wait_for_selector("#aa-role"); page.evaluate("document.querySelectorAll('details.aa-group').forEach(d => d.open = true)"); page.wait_for_timeout(1500)
    page.locator("[data-tab='followup']").click(); page.wait_for_timeout(300)
    card = page.locator("#queue .app", has_text="Bravo")
    check("follow-up due after 7 days, with a drafted message", card.count() == 1 and "wanted to follow up" in card.inner_text())
    card.get_by_role("button", name="Mark followed up").click(); page.wait_for_timeout(900)
    check("marked followed up moves it to sent", page.locator("#queue .app", has_text="Bravo").count() == 0)
    page.locator("[data-tab='sent']").click(); page.wait_for_timeout(300)
    page.locator("#queue .app", has_text="Bravo").locator("select").select_option("interview"); page.wait_for_timeout(1000)
    stats = page.locator("#aa-stats").inner_text()
    status = page.evaluate("async () => (await (await fetch('/api/resume-projects?name=' + encodeURIComponent('Data Engineer – Bravo'))).json()).status")
    check("reply recorded, tracker updated and stats shown", status == "interview" and "1 interview" in stats, stats + " | " + str(status))
    check("no page errors", not errors, "; ".join(errors[:2]))
    page.screenshot(path=str(OUT / "auto_apply_more.png"), full_page=True)
    b.close()
print("AUTO-APPLY MORE TEST PASSED" if not fails else "FAILURES: " + ", ".join(fails))
