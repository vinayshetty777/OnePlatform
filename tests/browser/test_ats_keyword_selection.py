"""Verify selecting a subset and all job keywords against an existing résumé line."""
import re
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect

SOURCE = "Built dashboards to track sales in Python and used regular data checks to find errors."
REWRITTEN = "Built sales dashboards in Python and used regular data quality checks to find errors."
JOB = "Data Analyst\nRequirements: Sales dashboards, Data quality, Terraform."

with worker() as (url, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    ctx = browser.new_context()
    sign_in(ctx, url, db, "keyword-selection")
    subscribe(db, "keyword-selection")
    page = ctx.new_page()
    requests = []

    def draft(route):
        data = route.request.post_data_json
        requests.append(data)
        if data.get("kind")=="resume_import":
            route.fulfill(json={"plan":{"blocks":[],"entries":[]}})
            return
        if data.get("kind")=="build_timing":
            route.fulfill(status=204,body="")
            return
        if data.get("kind")!="ats_review":
            route.fulfill(json={"edits":[]})
            return
        edits = [{"id": unit["id"], "quote": SOURCE, "text": REWRITTEN}
                 for unit in data["units"] if unit["source"] == SOURCE]
        route.fulfill(json={"edits": edits, "evidenceReviewed": True})

    page.route("**/api/draft", draft)
    page.goto(url + "/enhance-cv")
    cv="\n".join(("Sam Example","Data Analyst","sam@example.com","Summary","Data analyst working with sales reports.",
                  "Projects","Reporting Monitor",SOURCE))
    page.locator("#cv-text").fill(cv)
    page.locator("#build-job").fill(JOB)
    page.locator("#build").click()
    expect(page.locator("#build-status")).to_contain_text("Saved as project",timeout=45000)
    page.get_by_role("tab",name="Review").click()
    if not page.locator("#ats-panel").evaluate("panel=>panel.open"):
        page.locator("#ats-panel > summary").click()
    terms=page.locator("#missing")
    sales=terms.get_by_role("button",name="Sales dashboards")
    validation=terms.get_by_role("button",name="Data quality")
    terraform=terms.get_by_role("button",name="Terraform")
    sales.click()
    validation.click()
    expect(terraform).to_have_attribute("aria-pressed","false")
    page.get_by_role("button",name="Draft selected rewrites").click()
    expect(page.locator("#ats-keyword-editor")).to_contain_text("2 of 2 selected keywords")
    assert set(requests[-1]["focusKeywords"])=={"sales dashboards","data quality"}

    page.get_by_role("button",name="Select all",exact=True).click()
    expect(terraform).to_have_attribute("aria-pressed","true")
    page.get_by_role("button",name="Draft selected rewrites").click()
    editor=page.locator("#ats-keyword-editor")
    # A selected keyword with no CV evidence is still inserted (into skills), never refused.
    expect(editor).to_contain_text("3 of 3 selected keywords")
    expect(editor).to_contain_text("Added because you selected Terraform.")
    expect(editor).not_to_contain_text("Needs an example")
    expect(editor).not_to_contain_text("could be added")
    score=page.locator("#ats-score .ats-number")
    before=int(score.inner_text().removesuffix("%"))
    sheet=page.locator("#sheet")
    expect(sheet).not_to_contain_text("sales dashboards")
    expect(sheet).not_to_contain_text("Terraform")
    editor.get_by_role("button",name="Apply rewrites",exact=True).click()
    expect(sheet).to_contain_text(REWRITTEN)
    expect(sheet).to_contain_text("Terraform")
    after=int(score.inner_text().removesuffix("%"))
    assert after > before, f"Expected the ATS score to rise after applying the selected keywords: {before} -> {after}"
    expect(page.locator("#ats-score .ats-meter")).to_have_attribute("aria-label", re.compile(f"^ATS score {after} percent,"))
    page.get_by_role("button",name="Undo last change").click()
    expect(sheet).to_contain_text(SOURCE)
    expect(sheet).not_to_contain_text("Terraform")
    browser.close()
print("ATS keyword selection, shared-line rewrites, keywords without evidence added to skills, apply and undo PASSED.")
