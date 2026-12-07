"""Exercise regional filtering, preview-only search, and the empty latest-run queue."""
import datetime
from common import BASE, CV, JOB
from authctx import fresh_context
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="msedge")
    ctx=fresh_context(browser)
    page=ctx.new_page()
    page.goto(BASE+"/enhance-cv")
    page.evaluate("document.querySelectorAll('details.pane-section').forEach(d => d.open = true)"); page.locator("#build-source").select_option("cv"); page.locator("#cv-text").fill(CV)
    page.locator("#build-job").fill(JOB)
    page.locator("#build").click()
    expect(page.locator("#build-status")).to_contain_text("Saved as project")
    today=datetime.datetime.now(datetime.timezone.utc).isoformat()
    def listing(city,mode="Remote",date=today):
        return dict(title="Data Engineer",company=city+" "+mode,location=city+", India",description="Python SQL Kafka and Spark data pipelines for Power BI and ETL. "*6,
                    url="https://example.com/"+city+mode+("dated" if date else "unknown"),posted=date,seniority="Mid-level",workMode=mode,language="English")
    jobs=[listing("Bengaluru"),listing("Mumbai"),listing("Bengaluru","Hybrid"),listing("Bengaluru",date="")]
    ctx.route("**/api/jobs?*",lambda r:r.fulfill(json={"jobs":jobs}))
    page.on("pageerror",lambda e: print(e.stack,flush=True))
    page.goto(BASE+"/auto-apply")
    page.locator("#aa-role").fill("Data Engineer")
    page.locator("[name=aa-country][value=germany]").uncheck()
    page.locator("[name=aa-country][value=india]").check()
    page.locator("#aa-city").fill("Bangalore")
    page.select_option("#aa-mode-work","Remote")
    page.select_option("#aa-fit","30")
    page.select_option("#aa-days","2")
    page.locator("#aa-preview").click()
    expect(page.locator("#aa-status")).to_contain_text("Preview complete",timeout=12000)
    expect(page.locator("#aa-result-list li")).to_have_count(1)
    expect(page.locator("#aa-result-list")).to_contain_text("Bengaluru")
    expect(page.locator("#queue .app")).to_have_count(0)
    page.locator("summary",has_text="Résumé, letters and answers").click()
    page.locator("#aa-ai-letters").uncheck()
    page.locator("#aa-run").click()
    expect(page.locator("#queue .app")).to_have_count(1,timeout=20000)
    page.locator("#aa-city").fill("Pune")
    page.locator("#aa-run").click()
    expect(page.locator("#aa-status")).to_contain_text("No new jobs matched")
    expect(page.locator("#queue .app")).to_have_count(0)
    expect(page.locator("#aa-result-list li")).to_have_count(0)
    page.select_option("#queue-scope","all")
    expect(page.locator("#queue .app")).to_have_count(1)
    page.set_viewport_size({"width":390,"height":820})
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    browser.close()
    print("REGIONAL AUTO APPLY TEST PASSED")

