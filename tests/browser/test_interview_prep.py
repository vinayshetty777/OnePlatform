"""Exercise the Interview Prep workspace with a disposable account and a fixture posting."""
from common import BASE
from authctx import fresh_context
from playwright.sync_api import sync_playwright,expect
import re
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="msedge")
    ctx=fresh_context(browser)
    page=ctx.new_page()
    errors=[]
    page.on("pageerror",lambda e: errors.append(str(e)))
    page.route("**/api/draft",lambda r:r.fulfill(status=503,json={"error":"Model offline."}))
    page.route("**/api/job-text",lambda r:r.fulfill(json={"title":"Product Analyst","text":"Product Analyst\nInvestigate checkout abandonment and design experiments to measure customer activation."}))
    page.goto(BASE+"/auto-apply")
    expect(page).to_have_url(BASE+"/interview-prep")
    expect(page.locator("#source")).to_be_enabled()
    page.locator("#link").fill("https://example.com/product-analyst")
    page.locator("#build-guide").click()
    expect(page.locator("#heading")).to_have_text("Product Analyst")
    page.locator("#question-index").select_option("2")
    expect(page.locator("#prompt")).to_contain_text("Activation")
    page.locator("#answer").fill("I would segment new users by checkout step and compare event counts.")
    for checkbox in page.locator("#checks input").all(): checkbox.check()
    expect(page.locator("#progress")).to_contain_text(re.compile(r"1 of [789]"))
    page.reload()
    expect(page.locator("#answer")).to_have_value(re.compile("segment new users"))
    expect(page.locator("#progress")).to_contain_text(re.compile(r"1 of [789]"))
    page.set_viewport_size({"width":390,"height":820})
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.set_viewport_size({"width":1440,"height":900})
    page.goto(BASE+"/resume-builder")
    page.locator("#sheet .doc").wait_for()
    name=page.get_by_label("Full name",exact=True)
    name.evaluate("el=>el.closest('details').open=true")
    name.fill("Alex Example")
    page.get_by_label("Headline, for example Data Analyst").fill("Data Engineer")
    button=page.locator("#prep-from-resume")
    button.click()
    expect(page.locator("#resume")).to_have_value(re.compile("Alex Example"))
    page.locator("#jd").fill("Build reliable data pipelines and document schema changes for analytics teams.")
    page.on("dialog",lambda d:d.accept())
    page.locator("#build-guide").click()
    expect(page.locator("#heading")).to_have_text("Data Engineer")
    page.locator("#question-index").select_option("2")
    expect(page.locator("#prompt")).to_contain_text("pipeline")
    page.locator("#clear-practice").click()
    page.reload()
    expect(page.locator("#empty")).to_be_visible()
    project={"document":{"personal":{"name":"Sam Example","headline":"Product Analyst"},"sections":[]},
             "job":"Measure checkout conversion and design experiments for the product team."}
    page.route("**/api/resume-projects",lambda r:r.fulfill(json={"projects":[{"name":"Checkout"}]}))
    page.route("**/api/resume-projects?name=Checkout",lambda r:r.fulfill(json=project))
    page.goto(BASE+"/interview-prep?project=Checkout")
    expect(page.locator("#resume")).to_have_value(re.compile("Sam Example"))
    expect(page.locator("#jd")).to_have_value(project["job"])
    page.route("**/api/job-text",lambda r:r.fulfill(status=403,json={"error":"Posting is private. Paste the description."}))
    page.locator("#link").fill("https://example.com/private")
    page.locator("#read").click()
    expect(page.locator("#status")).to_contain_text("Posting is private")
    expect(page.locator("#jd")).to_have_value(project["job"])
    page.locator("#link").fill("")
    page.locator("#resume-file").set_input_files({"name":"experience.txt","mimeType":"text/plain",
        "buffer":b"Experience\nData Engineer, Example Co\n2022-2024\n- Built Kafka pipelines processing 2 million events daily.\n- Reconciled SQL joins against the ledger and corrected duplicate orders."})
    expect(page.locator("#resume")).to_have_value(re.compile("ledger"))
    page.locator("#jd").fill("Debug SQL joins that inflate order totals. Maintain Kafka ingestion pipelines.")
    page.locator("#build-guide").click()
    option=page.locator("#question-index option").filter(has_text="SQL")
    page.locator("#question-index").select_option(option.get_attribute("value"))
    expect(page.locator("#spoken")).to_contain_text("I reconciled SQL joins")
    page.locator("#use-answer").click()
    expect(page.locator("#answer")).to_have_value(re.compile("ledger"))
    expect(page.locator("#use-answer")).to_be_disabled()
    expect(page.locator("#status")).to_contain_text("Model offline")
    calls=[]
    def generate(route):
        body=route.request.post_data_json
        assert body["kind"]=="interview" and "ledger" in body["profile"] and "Kafka" in body["job"]
        calls.append(body)
        route.fulfill(json={"model":"fixture","questions":[["Interview practice",
            "How did you reconcile Kafka events with the ledger?","Explain the reconciliation.",
            "Which duplicates did you find?",""]]})
    page.route("**/api/draft",generate)
    page.locator("#build-guide").click()
    expect(page.locator("#prompt")).to_contain_text("ledger")
    page.reload()
    expect(page.locator("#context")).to_contain_text("tailored by fixture")
    page.locator("#build-guide").click()
    expect(page.locator("#prompt")).to_contain_text("ledger")
    assert len(calls)==1
    page.locator("#question-index").select_option(label=page.locator("#question-index option").filter(has_text="Evidence").inner_text())
    expect(page.locator("#sample-heading")).to_have_text("Your STAR answer")
    assert page.locator("#star dt").all_text_contents()==["Situation","Task","Action","Result"]
    page.locator("#use-answer").click()
    expect(page.locator("#answer")).to_have_value(re.compile(r"Situation:.*Task:.*Action:.*Result:",re.S))
    assert not errors,errors
    browser.close()
print("INTERVIEW PREP TEST PASSED")
