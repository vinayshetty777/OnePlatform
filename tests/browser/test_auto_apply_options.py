"""Auto-apply options: per-company cap, language and level filters, ATS score, queue search, CSV export,
batch open, AI cover letter and the daily run. Needs the preview started with --mail-sink (run_all.py does this)."""
from common import BASE, CV, JOB, OUT  # sets up the Playwright path first
import json, datetime
from playwright.sync_api import sync_playwright
from authctx import fresh_context

now = datetime.datetime.now(datetime.timezone.utc).isoformat()
DESC = "We build streaming pipelines with Python, SQL, Kafka, Spark and Delta Lake, model data in dbt, orchestrate with Airflow and ship with Docker. Responsible for dashboards. "
def job(i, title, company, **kw):
    base = {"title": title, "company": company, "location": "Berlin, Germany", "posted": now, "url": f"https://opt.example.com/{i}", "source": "Greenhouse",
            "match": "Title match", "score": 2, "alternates": [], "workMode": "Hybrid", "employmentType": "Full-time", "seniority": "Mid-level",
            "language": "English", "visa": "Unspecified", "salaryMin": 0, "salaryCurrency": "", "applyEmail": "", "description": DESC + "Apply on our site."}
    base.update(kw); return base
JOBS = [job(1, "Data Engineer", "Megacorp"), job(2, "Data Engineer, Platform", "Megacorp GmbH"), job(3, "Data Engineer, Streaming", "Megacorp"),
        job(4, "Data Engineer", "Deutschfirma", language="German"), job(5, "Data Engineer", "Seniorco", seniority="Executive / director"),
        job(6, "Data Engineer", "Smallco")]
fails, errors = [], []
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (" | " + detail if detail else "")); fails.append(name) if not ok else None
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge"); ctx = fresh_context(b, viewport={"width": 1400, "height": 2200}, accept_downloads=True); page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e))); page.on("dialog", lambda d: d.accept())
    ctx.route("**/api/jobs?*", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(
        {"jobs": JOBS, "failed": 0, "partial": 0, "checked": 6, "providers": ["Greenhouse"], "broaderSearch": False})))
    ctx.route("**/api/draft", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(
        {"cover_letter": "I would like to join your data team. At Acme I built Kafka pipelines. They process two million events a day into Delta Lake, and I modelled the warehouse in dbt with tests and documentation so analysts could trust the numbers. I moved our nightly jobs to Azure Data Factory, which cut the runtime noticeably, and I containerised the batch jobs with Docker so every deployment became repeatable. I would bring the same care for reliable data to your team.", "warnings": []})))
    page.goto(BASE + "/enhance-cv"); page.wait_for_selector("#sheet .doc")
    page.evaluate("document.querySelectorAll('details.pane-section').forEach(d => d.open = true)"); page.locator("#build-source").select_option("cv"); page.locator("#cv-text").fill(CV); page.locator("#build-job").fill(JOB); page.locator("#build").click(); page.wait_for_timeout(2500)
    page.goto(BASE + "/auto-apply"); page.wait_for_selector("#aa-role"); page.evaluate("document.querySelectorAll('details.aa-group').forEach(d => d.open = true)")
    page.locator("#aa-role").fill("Data Engineer"); page.locator("#aa-fit").select_option("30"); page.locator("#aa-max").fill("10")
    page.locator("#aa-skip-german").check()
    page.locator("#aa-run").click(); page.wait_for_function("() => /prepared/.test(document.getElementById('aa-status').textContent)", timeout=90000)
    text = page.locator("#queue").inner_text()
    companies = [t.split(" · ")[0] for t in page.locator("#queue .app .meta:first-of-type").all_inner_texts()]
    check("at most 2 applications per company", sum(c.startswith("Megacorp") for c in companies) == 2, str(companies))
    check("German-language posting skipped", "Deutschfirma" not in text)
    check("unchecked level skipped", "Seniorco" not in text)
    check("other jobs prepared", "Smallco" in text and len(companies) == 3, str(companies))
    badges = page.locator("#queue .badge.ats").all_inner_texts()
    check("ATS score shown for each application", len(badges) == 3 and all(b.startswith("ATS") for b in badges), str(badges))
    proj = page.evaluate("async () => (await (await fetch('/api/resume-projects?name=' + encodeURIComponent('Data Engineer – Smallco'))).json())")
    check("tailored résumé improved by ATS fixes", proj["autoApply"]["ats"] >= proj["autoApply"]["atsBefore"], f'{proj["autoApply"]["atsBefore"]} -> {proj["autoApply"]["ats"]}')
    bullets = " ".join(i["bullets"] for s in proj["document"]["sections"] if s["type"] == "experience" for i in s["items"])
    check("weak opener replaced", "Responsible for dashboards" not in bullets, bullets[:160])
    check("last run remembered", "Last run" in page.locator("#aa-last").inner_text())
    page.locator("#queue-search").fill("small"); page.wait_for_timeout(200)
    check("queue search", page.locator("#queue .app").count() == 1)
    page.locator("#queue-search").fill("")
    with page.expect_download() as info: page.locator("#export-csv").click()
    csv = open(info.value.path(), encoding="utf-8-sig").read()
    check("CSV export lists the applications", csv.startswith('"Title","Company"') and csv.count("\n") == 3 and "Smallco" in csv, csv[:80])
    page.locator("#queue .app", has_text="Smallco").get_by_role("button", name="Improve letter with AI").click(); page.wait_for_timeout(1200)
    letter = page.evaluate("async () => (await (await fetch('/api/resume-projects?name=' + encodeURIComponent('Data Engineer – Smallco'))).json()).autoApply")
    check("AI cover letter saved", "At Acme I built Kafka pipelines." in letter["coverLetter"] and letter.get("letterByAi") is True)
    page.locator("#select-all").check()
    # Count the pages batch open asks for instead of opening real tabs to the made-up example addresses.
    page.evaluate("() => { window.__opened = []; window.open = url => { window.__opened.push(url); return {opener: window}; }; }")
    page.locator("#batch-open").click()
    page.wait_for_timeout(500)
    opened = page.evaluate("window.__opened")
    check("batch open opens the selected employer pages", len(opened) == 3 and all(u.startswith("https://opt.example.com/") for u in opened)
          and "Opened 3 employer page(s)" in page.locator("#queue-status").inner_text(), str(opened))
    # Daily run: with an old last run it starts on its own when the page opens.
    page.locator("#aa-daily").check()
    JOBS[:] = [job(9, "Data Engineer", "Dailyco")]
    page.evaluate("async () => { const a = await (await fetch('/api/account')).json(); localStorage.setItem('auto-apply:last-run:' + a.storageKey, JSON.stringify({at: new Date(Date.now() - 2 * 86400000).toISOString(), prepared: 0, sent: 0})); }")
    page.reload(); page.wait_for_function("() => /prepared|No new jobs/.test(document.getElementById('aa-status').textContent)", timeout=90000)
    check("daily run starts on its own", "Dailyco" in page.locator("#queue").inner_text(), page.locator("#aa-status").inner_text()[:80])
    page.reload(); page.wait_for_timeout(2500)
    check("but only once a day", "Running your daily search" not in page.locator("#aa-status").inner_text())
    check("no page errors", not errors, "; ".join(errors[:2]))
    b.close()
print("AUTO-APPLY OPTIONS TEST PASSED" if not fails else "FAILURES: " + ", ".join(fails))
