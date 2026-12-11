from common import BASE, CV, OUT  # sets up the Playwright path first
import json, datetime
from playwright.sync_api import sync_playwright
from authctx import fresh_context

now = datetime.datetime.now(datetime.timezone.utc)
ago = lambda days: (now - datetime.timedelta(days=days)).isoformat()
def job(i, title, company, days, **kw):
    base = {"title": title, "company": company, "location": "Berlin, Germany", "posted": ago(days), "url": f"https://jobs.example.com/{i}",
            "source": kw.pop("source", "Greenhouse"), "match": "Title match", "score": 2, "alternates": [], "workMode": "Hybrid",
            "employmentType": "Full-time", "seniority": "Mid-level", "language": "English", "visa": "Unspecified",
            "salaryMin": 0, "salaryCurrency": "", "applyEmail": "", "description": "Python SQL Kafka pipelines dashboards."}
    base.update(kw); return base
JOBS = [
    job(1, "Data Engineer", "Acme", 0, salaryMin=65000, salaryCurrency="EUR", visa="Offered", description="Python SQL Kafka Spark Delta Lake dbt Airflow pipelines Docker. Visa sponsorship."),
    job(2, "Senior Data Engineer", "Globex", 2, seniority="Senior / lead", salaryMin=85000, salaryCurrency="EUR", description="Senior role, Scala, Java, Kubernetes, Terraform."),
    job(3, "Datenanalyst (m/w/d)", "Initech", 5, language="German", description="Wir suchen SQL und Excel Kenntnisse, Deutsch C1."),
    job(4, "Analytics Engineer", "Umbrella", 20, workMode="Remote", applyEmail="jobs@umbrella.example", description="dbt Snowflake SQL Python Looker. Send your CV to jobs@umbrella.example"),
    job(5, "Data Engineer", "Hooli", 40, source="Adzuna", salaryMin=50000, salaryCurrency="EUR", match="Related role", description="Python pipelines AWS."),
]
fails, errors = [], []
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (" | " + detail if detail else "")); fails.append(name) if not ok else None
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge"); page = fresh_context(b, viewport={"width": 1400, "height": 2000}).new_page()
    page.on("pageerror", lambda e: errors.append(str(e))); page.on("dialog", lambda d: d.accept())
    page.route("**/api/jobs?*", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(
        {"jobs": JOBS, "failed": 0, "partial": 0, "checked": 9, "providers": ["Greenhouse", "Adzuna"], "broaderSearch": True})))
    # A résumé for the fit sort.
    page.goto(BASE + "/enhance-cv"); page.wait_for_selector("#sheet .doc")
    page.evaluate("document.querySelectorAll('details.pane-section').forEach(d => d.open = true)"); page.locator("#build-source").select_option("cv"); page.locator("#cv-text").fill(CV); page.locator("#build-job").fill("Data Engineer\nPython SQL Kafka Spark Delta Lake dbt Airflow Docker pipelines for analytics.")
    page.locator("#build").click(); page.wait_for_timeout(2500)
    page.goto(BASE + "/germany")
    page.get_by_role("button", name="Search by title instead").click()
    page.wait_for_selector("#role")
    page.locator("#role").fill("Data Engineer"); page.locator("#search").click(); page.wait_for_timeout(1200)
    page.locator("#related").check(); page.wait_for_timeout(300)  # related roles are off by default; this test starts with everything
    titles = lambda: [t.strip() for t in page.locator("#results h3").all_inner_texts()]
    count = lambda: len(titles())
    check("all results shown", count() == 5, str(titles()))
    opts = page.locator("#language option").all_inner_texts()
    check("choices show counts", "English (4)" in opts and "German (1)" in opts, str(opts))
    page.locator("#language").select_option("German"); page.wait_for_timeout(200)
    check("language filter", titles() == ["Datenanalyst (m/w/d)"], str(titles()))
    page.locator("#language").select_option("")
    page.locator("#visa").select_option("Offered"); page.wait_for_timeout(200)
    check("visa filter", titles() == ["Data Engineer"], str(titles())); page.locator("#visa").select_option("")
    page.locator("#days").select_option("3"); page.locator("#search").click()
    page.wait_for_function("document.querySelectorAll('#results h3').length === 2")
    check("date posted filter", set(titles()) == {"Data Engineer", "Senior Data Engineer"}, str(titles()))
    page.locator("#days").select_option(""); page.locator("#search").click()
    page.wait_for_function("document.querySelectorAll('#results h3').length === 5")
    page.locator("#salary").select_option("EUR:60000"); page.wait_for_timeout(200)
    check("minimum salary filter", set(titles()) == {"Data Engineer", "Senior Data Engineer"}, str(titles())); page.locator("#salary").select_option("")
    page.locator("#include").fill("dbt"); page.wait_for_timeout(400)
    check("must-mention filter", set(titles()) == {"Data Engineer", "Analytics Engineer"}, str(titles())); page.locator("#include").fill("")
    page.locator("#exclude").fill("senior, deutsch"); page.wait_for_timeout(400)
    check("leave-out filter", "Senior Data Engineer" not in titles() and "Datenanalyst (m/w/d)" not in titles(), str(titles())); page.locator("#exclude").fill("")
    page.locator("#hide-companies").fill("acme, hooli"); page.wait_for_timeout(400)
    check("hide companies", count() == 3, str(titles())); page.locator("#hide-companies").fill("")
    page.locator("#related").uncheck(); page.wait_for_timeout(200)
    check("related roles toggle", count() == 4); page.locator("#related").check()
    page.locator("#with-salary").check(); page.wait_for_timeout(200)
    check("only jobs with a salary", count() == 3, str(titles())); page.locator("#with-salary").uncheck()
    page.locator("#sort").select_option("salary"); page.wait_for_timeout(200)
    check("sort by salary", titles()[0] == "Senior Data Engineer", str(titles()))
    page.locator("#sort").select_option("fit"); page.wait_for_timeout(1200)
    fits = page.locator("#results .fit").all_inner_texts()
    check("fit sort puts the best match first", titles()[0] == "Data Engineer" and fits and fits[0].startswith("Fit"), str((titles()[:2], fits[:3])))
    cards = page.locator("#results").inner_text()
    check("tags show language, visa and apply by email", "English posting" in cards and "Visa or relocation support" in cards and "Apply by email" in cards)
    check("salary shown from the parsed figure", "From €65,000 a year" in cards)
    page.locator("#language").select_option("English"); page.wait_for_timeout(200)
    check("filters kept in the address", "f_language=English" in page.url and "f_sort=fit" in page.url, page.url)
    page.reload(); page.wait_for_selector("#role"); page.wait_for_timeout(1500)
    check("filters restored after reload", page.locator("#language").input_value() == "English" and page.locator("#sort").input_value() == "fit",
          page.locator("#language").input_value() + " / " + page.locator("#sort").input_value())
    page.locator("#clear-filters").click(); page.wait_for_timeout(200)
    check("clear filters (related roles off again)", count() == 4 and "f_" not in page.url, page.url)
    check("no page errors", not errors, "; ".join(errors[:2]))
    page.screenshot(path=str(OUT / "job_filters.png"), full_page=True)
    b.close()
print("JOB FILTER TEST PASSED" if not fails else "FAILURES: " + ", ".join(fails))
