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
    page.locator("#ats-keyword-evidence summary").click()
    expect(page.locator("#ats-keyword-lines span")).to_have_text("Sales dashboards, Data quality, Terraform")
    page.locator("#ats-keyword-evidence summary").click()
    sales=terms.get_by_role("button",name="Sales dashboards")
    validation=terms.get_by_role("button",name="Data quality")
    terraform=terms.get_by_role("button",name="Terraform")
    score=page.locator("#ats-score .ats-number")
    before=int(score.inner_text().removesuffix("%"))
    sheet=page.locator("#sheet")
    sales.click()
    validation.click()
    expect(terraform).to_have_attribute("aria-pressed","false")
    page.get_by_role("button",name="Draft selected rewrites").click()
    expect(page.locator("#ats-keyword-editor")).to_contain_text("2 of 2 selected keywords")
    expect(sheet).to_contain_text(REWRITTEN)
    expect(sheet).not_to_contain_text("Terraform")
    assert set(requests[-1]["focusKeywords"])=={"sales dashboards","data quality"}

    page.get_by_role("button",name="Select all",exact=True).click()
    expect(sheet).to_contain_text(SOURCE)
    expect(score).to_have_text(f"{before}%")
    expect(terraform).to_have_attribute("aria-pressed","true")
    page.get_by_role("button",name="Draft selected rewrites").click()
    editor=page.locator("#ats-keyword-editor")
    expect(editor).to_contain_text("3 of 3 selected keywords")
    expect(sheet).to_contain_text("Terraform")
    expect(editor).to_contain_text("Confirm these skills")
    editor.get_by_role("button",name="Use CV matches only").click()
    expect(editor).to_contain_text("2 of 3 selected keywords")
    expect(editor).to_contain_text("Terraform")
    expect(editor.get_by_role("button",name="Choose section")).to_have_count(0)
    expect(page.locator("#ats-keywords textarea")).to_have_count(0)
    expect(sheet).to_contain_text(REWRITTEN)
    expect(sheet).not_to_contain_text("Terraform")
    after=int(score.inner_text().removesuffix("%"))
    editor.get_by_role("button",name="Apply rewrite",exact=True).click()
    expect(sheet).to_contain_text(REWRITTEN)
    expect(sheet).not_to_contain_text("Terraform")
    expect(score).to_have_text(f"{after}%")
    assert after > before, f"Expected the ATS score to rise after applying two supported keywords: {before} -> {after}"
    expect(page.locator("#ats-score .ats-meter")).to_have_attribute("aria-label", re.compile(f"^ATS score {after} percent,"))
    page.get_by_role("button",name="Undo last change").click()
    expect(sheet).to_contain_text(SOURCE)
    # Set destinations before drafting. Changing a destination discards only the preview.
    terraform.click()
    page.locator("#ats-placement-options summary").click()
    target=page.get_by_label("Section for Terraform",exact=True)
    target.select_option(label="Summary")
    page.locator("#ats-draft").click()
    expect(editor).to_contain_text("1 of 1 selected keywords")
    expect(editor.locator(".ats-revision")).to_contain_text("Summary")
    expect(editor.locator(".ats-revision")).to_contain_text("Terraform")
    expect(sheet).to_contain_text("Terraform")
    page.locator("#ats-placement-options summary").click()
    target.select_option(label="Skills (new section)")
    expect(sheet).not_to_contain_text("Terraform")
    expect(score).to_have_text(f"{before}%")
    expect(editor.locator(".ats-revision")).to_have_count(0)
    page.locator("#ats-draft").click()
    expect(editor).to_contain_text("Terraform")
    editor.get_by_role("button",name=re.compile("^Apply rewrite")).click()
    expect(sheet).to_contain_text("Terraform")
    expect(page.locator("#ats-applied-fields")).to_contain_text("Core Competencies")
    expect(page.locator("#ats-applied-fields")).not_to_contain_text("Summary")
    page.locator("#ats-undo").click()
    expect(sheet).not_to_contain_text("Terraform")
    # A quick first review after creating a project must keep its selection.
    def saved_text():
        return page.evaluate("""async()=> {
            const {resumeText}=await import('/cv-assets/studio-core.js');
            const name=document.querySelector('#project-name').value;
            const r=await fetch('/api/resume-projects?name='+encodeURIComponent(name));
            return resumeText((await r.json()).document);
        }""")
    expect(page.locator("#missing button")).to_have_count(3)
    page.get_by_role("button",name="Select all",exact=True).click()
    page.locator("#ats-placement-options").evaluate("el=>el.open=true")
    target.select_option(label="Skills (new section)")
    page.locator("#ats-draft").click()
    expect(editor).to_contain_text("3 of 3 selected keywords")
    confirmed=score.inner_text()
    assert int(confirmed.strip("%"))>after
    assert "Terraform" not in saved_text(), "draft persisted before Apply"
    page.locator("#keyword-preview-bar").get_by_role("button",name="Apply draft").click()
    expect(page.locator("#keyword-preview-bar")).to_be_hidden()
    page.wait_for_function("""async()=> {
        const name=document.querySelector('#project-name').value;
        const r=await fetch('/api/resume-projects?name='+encodeURIComponent(name));
        return (await r.json()).document.sections.some(s=>s.type==='skills' && s.text.includes('Terraform'));
    }""",timeout=10000)
    assert REWRITTEN in saved_text()
    page.reload()
    expect(sheet).to_contain_text("Terraform")
    expect(sheet).to_contain_text(REWRITTEN)
    expect(score).to_have_text(confirmed)
    expect(page.locator("#ats-score .ats-fill")).to_have_attribute("style",f"width:{confirmed}")
    browser.close()
print("ATS keyword selection, shared-line rewrites, section choices, apply and undo PASSED.")
