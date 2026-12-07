"""Batch actions in the auto-apply queue. Needs the preview started with --mail-sink (run_all.py does this)."""
from common import BASE, CV, JOB, OUT, jobs_in_country  # sets up the Playwright path first
import json, os, datetime, pathlib
from playwright.sync_api import sync_playwright
from authctx import fresh_context

LOG = pathlib.Path(os.environ.get("PREVIEW_LOG", pathlib.Path(os.environ.get("TEMP", "/tmp")) / "preview.log"))
now = datetime.datetime.now(datetime.timezone.utc)
DESC = "We build streaming pipelines with Python, SQL, Kafka, Spark and Delta Lake, model data in dbt, orchestrate with Airflow and ship with Docker. "
def job(i, title, company, email=""):
    return {"title": title, "company": company, "location": "Berlin, Germany", "posted": (now - datetime.timedelta(hours=i)).isoformat(),
            "url": f"https://batch.example.com/{i}", "source": "Greenhouse", "match": "Title match", "score": 2, "alternates": [],
            "workMode": "Hybrid", "employmentType": "Full-time", "seniority": "Mid-level", "language": "English", "visa": "Unspecified",
            "salaryMin": 0, "salaryCurrency": "", "applyEmail": email,
            "description": DESC + ("Python " * i) + (f"Send your CV to {email}." if email else "Apply on our careers site.")}
JOBS = [job(1, "Data Engineer", "Zeta", "a@zeta.example"), job(2, "Data Engineer", "Alpha", "b@alpha.example"), job(3, "Data Engineer", "Mango"),
        job(4, "Data Engineer", "Kilo", "c@kilo.example"), job(5, "Data Engineer", "Bravo"), job(6, "Data Engineer", "Echo"),
        # The Zeta job again, listed on another board with a different link and the company's legal name.
        job(7, "Data Engineer (m/f/d)", "Zeta GmbH", "a@zeta.example")]
fails, errors = [], []
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (" | " + detail if detail else "")); fails.append(name) if not ok else None
def sink():
    try: return LOG.read_text(encoding="utf8", errors="ignore").count("[mail sink]")
    except FileNotFoundError: return 0
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge"); ctx = fresh_context(b, viewport={"width": 1400, "height": 2200}); page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e))); page.on("dialog", lambda d: d.accept())
    ctx.route("**/api/jobs?*", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(
        {"jobs": jobs_in_country(r.request.url, JOBS), "failed": 0, "partial": 0, "checked": 6, "providers": ["Greenhouse"], "broaderSearch": False})))
    page.goto(BASE + "/enhance-cv"); page.wait_for_selector("#sheet .doc")
    page.evaluate("document.querySelectorAll('details.pane-section').forEach(d => d.open = true)"); page.locator("#build-source").select_option("cv"); page.locator("#cv-text").fill(CV); page.locator("#build-job").fill(JOB); page.locator("#build").click(); page.wait_for_timeout(2500)
    page.goto(BASE + "/auto-apply"); page.wait_for_selector("#aa-role"); page.evaluate("document.querySelectorAll('details.aa-group').forEach(d => d.open = true)")
    page.locator("#aa-ai-letters").uncheck()  # letters written without AI, so the run is quick and predictable
    page.locator("#aa-role").fill("Data Engineer"); page.locator("#aa-fit").select_option("30"); page.locator("#aa-max").fill("10")
    page.locator("input[name='aa-country'][value='germany']").uncheck(); page.locator("input[name='aa-country'][value='us']").check()  # email applications are for US and India postings
    page.locator("#aa-run").click(); page.wait_for_function("() => /prepared/.test(document.getElementById('aa-status').textContent)", timeout=90000)
    cards = page.locator("#queue .app")
    check("six applications ready for review, the duplicate listing left out", cards.count() == 6, str(cards.count()))
    check("batch toolbar shown", page.locator("#batch").is_visible() and page.locator("#batch-send").is_disabled())
    page.locator("#queue-sort").select_option("company"); page.wait_for_timeout(200)
    companies = [t.split(" · ")[0] for t in page.locator("#queue .app .meta:first-of-type").all_inner_texts()]
    check("sort by company", companies == sorted(companies), str(companies))
    page.locator("#queue-sort").select_option("new"); page.wait_for_timeout(200)
    page.locator("#select-all").check(); page.wait_for_timeout(200)
    check("select all", page.locator("#selected-count").inner_text() == "6 selected" and page.locator("#batch-send").inner_text().endswith("(3)"), page.locator("#batch-send").inner_text())
    before = sink()
    page.locator("#batch-send").click()
    page.wait_for_function("() => /Sending done/.test(document.getElementById('queue-status').textContent)", timeout=60000)
    print("   ", page.locator("#queue-status").inner_text())
    check("batch send sends only the email applications", sink() == before + 3, str(sink() - before))
    check("the rest stay for review", cards.count() == 3 and "Mango" in page.locator("#queue").inner_text())
    page.locator("#queue .app", has_text="Mango").locator(".app-select").check()
    page.locator("#queue .app", has_text="Bravo").locator(".app-select").check()
    page.locator("#batch-skip").click(); page.wait_for_function("() => /Skipping done/.test(document.getElementById('queue-status').textContent)", timeout=30000)
    check("batch skip", cards.count() == 1)
    page.locator("[data-tab='skipped']").click(); page.locator("#select-all").check()
    check("move back shown on skipped tab", page.locator("#batch-restore").is_visible())
    page.locator("#batch-restore").click(); page.wait_for_function("() => /Moving back done/.test(document.getElementById('queue-status').textContent)", timeout=30000)
    page.locator("[data-tab='review']").click()
    check("moved back to review", cards.count() == 3)
    page.locator("#select-all").check(); page.locator("#batch-applied").click()
    page.wait_for_function("() => /Marking as applied done/.test(document.getElementById('queue-status').textContent)", timeout=30000)
    page.locator("[data-tab='sent']").click()
    check("all six now sent or applied", cards.count() == 6 and page.locator("#batch").is_hidden(), str(cards.count()))
    statuses = page.evaluate("async () => (await (await fetch('/api/resume-projects')).json()).projects.filter(p => p.auto_apply).map(p => p.status)")
    check("tracker shows them all as applied", statuses.count("applied") == 6, str(statuses))
    check("no page errors", not errors, "; ".join(errors[:2]))
    page.screenshot(path=str(OUT / "batch_apply.png"), full_page=True)
    b.close()
print("BATCH APPLY TEST PASSED" if not fails else "FAILURES: " + ", ".join(fails))
