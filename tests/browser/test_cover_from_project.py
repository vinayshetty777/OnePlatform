import sys
from common import BASE, CV, JOB, LINKEDIN_JOB, OUT  # sets up the Playwright path first
from playwright.sync_api import sync_playwright
from authctx import fresh_context
JOB = "Senior Data Engineer (m/f/d)\nAt Zalando, we build pipelines with Python, SQL, Kafka and Delta Lake. You will model data in dbt and run Airflow."
fails, errors = [], []
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (" | " + detail if detail else "")); fails.append(name) if not ok else None
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge"); page = fresh_context(b, viewport={"width":1400,"height":2200}).new_page()
    page.on("pageerror", lambda e: errors.append(str(e))); page.on("dialog", lambda d: d.accept())
    page.goto(BASE + "/cover-letter")
    page.locator("#sheet .doc").wait_for()
    page.locator("#letter-length").evaluate("e => e.closest('details').open = true")
    page.locator("#letter-length").select_option("half")
    paragraphs = [
        "I am applying for the Senior Data Engineer role at Zalando. Your posting asks for someone who can build pipelines and work with the people who use them. At Acme I worked on streaming data and the reports that depended on it. I would bring that experience to your analytics team.",
        "I built Kafka and Spark Structured Streaming pipelines that delivered two million events a day into Delta Lake. I also worked on Power BI dashboards. Building models in dbt gave me a way to test and document their assumptions before sharing the results. Moving jobs to Azure Data Factory cut runtime by thirty percent. Working across these parts of the process gave me a clear view of how an upstream change affects a report. I used Docker to package batch jobs so the environment was consistent. I would welcome the opportunity to discuss how that experience relates to your team's pipeline work.",
        "I would be glad to walk you through the streaming pipeline and the tests behind the dbt models. Thank you for considering my application."
    ]
    page.route("**/api/draft", lambda r: r.fulfill(json={"validated":True,"language":"en","cover_letter":"\n\n".join(paragraphs),"warnings":[]}))
    page.goto(BASE + "/enhance-cv"); page.wait_for_selector("#sheet .doc")
    page.evaluate("document.querySelectorAll('details.pane-section').forEach(d => d.open = true)"); page.locator("#build-source").select_option("cv"); page.locator("#cv-text").fill(CV); page.locator("#build-job").fill(JOB); page.locator("#build").click(); page.wait_for_timeout(1800)
    page.get_by_label("Location").first.fill("Hamburg, Germany"); page.wait_for_timeout(300)
    page.locator("#show-projects").click()
    page.locator("#cover-from-project").click()
    page.wait_for_url("**/cover-letter*", timeout=15000)
    page.locator("#generate").evaluate("b=>b.closest('details').open=true")
    page.wait_for_function("() => document.getElementById('job').value.includes('Zalando')")
    check("sample displayed before generation", "Sample cover letter" in page.locator("#page-meta").inner_text())
    page.locator("#generate").click()
    page.wait_for_function("() => /ready|did not fill|could not|Add your/i.test(document.getElementById('draft-status').textContent)", timeout=30000)
    assert "ready" in page.locator("#draft-status").inner_text(),page.locator("#draft-status").inner_text()
    check("Project stays linked after loading", "workspace=1" in page.url and "generate=" not in page.url, page.url)
    check("job description loaded", "Zalando" in page.locator("#job").input_value())
    check("résumé loaded with latest edit", "Hamburg" in page.locator("#cv-text").input_value())
    sheet = page.locator("#sheet").inner_text()
    check("role filled from headline", "Senior Data Engineer (m/f/d)" in sheet or page.get_by_label("Job title you are applying for").input_value() == "Senior Data Engineer (m/f/d)")
    check("company filled from posting", page.get_by_label("Company", exact=True).input_value() == "Zalando", page.get_by_label("Company", exact=True).input_value())
    print("   status:", page.locator("#draft-status").inner_text()); print("   sheet:", repr(sheet[:400]))
    check("letter written for this job and company", "Dear Hiring Manager" in sheet and "at Zalando" in sheet)
    page.goto(BASE + "/profile")
    page.locator("#projects").get_by_role("link", name="Write cover letter for " + JOB.splitlines()[0]).click()
    expect_job = page.locator("#job")
    page.wait_for_function("() => document.getElementById('job').value.includes('Zalando')")
    check("profile shortcut loads the saved job for review", expect_job.input_value() == JOB)
    check("no page errors", not errors, "; ".join(errors[:2]))
    b.close()
print("COVER FLOW TEST PASSED" if not fails else "FAILURES: " + ", ".join(fails))
