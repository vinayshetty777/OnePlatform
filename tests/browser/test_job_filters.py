from common import BASE, CV  # sets up the Playwright path first
import datetime
from playwright.sync_api import sync_playwright, expect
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
errors = []
with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge")
    page = fresh_context(browser, viewport={"width": 1400, "height": 1000}).new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("**/api/jobs?*", lambda r: r.fulfill(json={
        "jobs": JOBS, "checked": 9, "providers": ["Greenhouse", "Adzuna"]}))
    page.goto(BASE + "/germany")
    titles = page.locator("#results h3")
    page.locator("#role").fill("Data Engineer")
    page.locator("#days").select_option("")
    page.locator("#search").click()
    expect(titles).to_have_count(4)
    page.locator("#toggle-filters").click()
    page.locator("#related").check()
    expect(titles).to_have_count(5)
    options = page.locator("#language option").all_inner_texts()
    assert "English (4)" in options and "German (1)" in options, options

    def choose(key, value, expected):
        page.locator("#"+key).select_option(value)
        expect(titles).to_have_count(len(expected))
        assert sorted(titles.all_inner_texts()) == sorted(expected)
        page.locator("#"+key).select_option("")
        expect(titles).to_have_count(5)

    choose("language", "German", ["Datenanalyst (m/w/d)"])
    choose("visa", "Offered", ["Data Engineer"])
    choose("salary", "EUR:60000", ["Data Engineer", "Senior Data Engineer"])
    choose("workMode", "Remote", ["Analytics Engineer"])
    page.locator("#days").select_option("3")
    page.locator("#search").click()
    expect(titles).to_have_text(["Data Engineer", "Senior Data Engineer"])
    page.locator("#days").select_option("")
    page.locator("#search").click()
    expect(titles).to_have_count(5)
    page.locator("#include").fill("dbt")
    expect(titles).to_have_text(["Data Engineer", "Analytics Engineer"])
    page.locator("#include").fill("")
    page.locator("#exclude").fill("senior, deutsch")
    expect(titles).to_have_text(["Data Engineer", "Analytics Engineer", "Data Engineer"])
    page.locator("#exclude").fill("")
    page.locator("#hide-companies").fill("acme, hooli")
    expect(titles).to_have_text(["Senior Data Engineer", "Datenanalyst (m/w/d)", "Analytics Engineer"])
    page.locator("#hide-companies").fill("")
    page.locator("#related").uncheck()
    expect(titles).to_have_count(4)
    page.locator("#related").check()
    page.locator("#with-salary").check()
    expect(titles).to_have_count(3)
    page.locator("#with-salary").uncheck()
    page.locator("#sort").select_option("salary")
    expect(titles.first).to_have_text("Senior Data Engineer")
    for tag in ["English posting", "Visa or relocation support", "Apply by email", "From €65,000 a year"]:
        expect(page.locator("#results")).to_contain_text(tag)
    page.locator("#language").select_option("English")
    expect(titles).to_have_count(4)
    assert "f_language=English" in page.url and "f_sort=salary" in page.url
    page.reload()
    expect(titles).to_have_count(4)
    page.locator("#toggle-filters").click()
    expect(page.locator("#language")).to_have_value("English")
    expect(page.locator("#sort")).to_have_value("salary")
    page.locator("#clear-filters").click()
    expect(page.locator("#related")).not_to_be_checked()
    expect(page.locator("#language")).to_have_value("")
    expect(page.locator("#sort")).to_have_value("relevance")
    assert "f_" not in page.url, page.url

    # A raw upload belongs to this tab. The URL must never serialize résumé text.
    page.locator("#search-cv").set_input_files({"name":"cv.txt","mimeType":"text/plain","buffer":CV.encode()})
    expect(page.locator("#cv-skills")).to_contain_text("Kafka")
    page.locator("#days").select_option("")
    page.locator("#search").click()
    expect(titles).to_have_count(5)
    page.locator("#sort").select_option("salary")
    expect(titles.first).to_have_text("Senior Data Engineer")
    page.locator("#sort").select_option("fit")
    expect(page.locator("#results .fit strong").first).to_be_visible(timeout=15000)
    expect(titles.first).to_have_text("Data Engineer")
    expect(page.locator("#results .job").first).to_contain_text("Acme")
    # The first score is synchronous. Wait for the worker to finish the other three eligible listings.
    expect(page.locator("#results .fit strong")).to_have_count(4, timeout=15000)
    scores = [int(s.rstrip("%")) for s in page.locator("#results .fit strong").all_inner_texts()]
    assert len(scores)>=2 and scores == sorted(scores, reverse=True), scores
    assert "jane" not in page.url and not errors, errors
    browser.close()
print("JOB FILTER TEST PASSED")
