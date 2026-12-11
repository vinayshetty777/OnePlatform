"""Verify section suggestions reach the displayed, saved, and exported résumé in both editors."""
import os
from zipfile import ZipFile
from xml.etree import ElementTree
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect


SOURCE = "Used SQL reports to reconcile ledger totals."
ENTRY_SOURCE = "Checked data quality in SQL before sharing reports."
ENTRY_REVISED = "Performed data validation in SQL before sharing reports."
CV = f"""Casey Example
Data Analyst
casey@example.invalid
Experience
Data Analyst, Example Company, Berlin
2021 - 2024
• {SOURCE}
Skills
SQL, Python"""
JOB = "Data Analyst\nExperience with ledger reconciliation, data validation and SQL reporting."
live = os.environ.get("CHECK_LIVE_SECTION_MODEL") == "1"
with worker(live_openai=live) as (url, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    for editor in (["enhance-cv"] if live else ["enhance-cv", "resume-builder"]):
        context = browser.new_context()
        sign_in(context, url, db, editor)
        subscribe(db, editor)
        page = context.new_page()
        if not live:
            def draft(route):
                body=route.request.post_data_json
                if body.get("kind")!="section":
                    route.continue_()
                    return
                source=body["units"][0]["source"]
                revised,term=(ENTRY_REVISED,"data validation") if source==ENTRY_SOURCE else (
                    "Performed ledger reconciliation using SQL reports.","ledger reconciliation")
                route.fulfill(json={"outcome":"edited","edits":[{"id":0,"quote":source,"text":revised}],
                                    "benefits":[{"id":0,"kind":"posting_term","evidence":term}],"localIds":[]})
            page.route("**/api/draft",draft)
        page.goto(url + "/home")
        page.evaluate("""async ([cv,job])=>{
          const {parseCv}=await import('/cv-assets/studio-core.js');
          const doc=parseCv(cv);doc.sourceCv=cv;doc.atsJob=job;
          const r=await fetch('/api/resume-projects?name=Reports',{method:'PUT',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({document:doc,cv,job,matchJob:job})});
          if(!r.ok)throw Error('Could not save fixture');
        }""", [CV, JOB])
        project = url + "/" + editor + "?project=Reports"
        page.goto(project)
        expect(page.locator("#sheet")).to_contain_text(SOURCE)
        page.get_by_role("tab", name="Edit", exact=True).click()
        panel = page.locator("#sections-panel")
        if not panel.evaluate("el=>el.open"):
            panel.locator(":scope > summary").click()
        section = page.locator("[data-section]").filter(has=page.locator("summary strong", has_text="Experience"))
        detail = section.locator(":scope > details")
        if not detail.evaluate("el=>el.open"):
            detail.locator(":scope > summary").click()
        section.get_by_text("AI wording suggestions", exact=True).click()
        section.get_by_label("Editing goal").select_option("concision")
        with page.expect_response(lambda r: r.url.endswith("/api/draft")) as response:
            section.get_by_role("button", name="Enhance section", exact=True).click()
        result = response.value.json()
        assert result["outcome"] == "edited", result
        if live:
            assert not result["unavailable"] and not result["localIds"], "Expected a model-authored change"
        revised = result["edits"][0]["text"]
        assert "SQL" in revised and revised != SOURCE
        expect(section.locator(".section-proposals")).to_contain_text(revised)
        expect(page.locator("#sheet")).to_contain_text(SOURCE)
        def revision_saved(response):
            req = response.request
            return (req.method == "PUT" and "/api/resume-projects?name=Reports" in response.url and
                    any(revised in item.get("bullets", "") for block in req.post_data_json["document"]["sections"]
                        for item in block.get("items", [])))
        with page.expect_response(revision_saved) as saved:
            section.get_by_role("button", name="Apply 1 change to résumé").click()
        assert saved.value.ok
        expect(page.locator("#sheet")).to_contain_text(revised)
        expect(page.locator("#sheet")).not_to_contain_text(SOURCE)
        page.reload()
        expect(page.locator("main.studio")).not_to_have_attribute("aria-busy","true")
        expect(page.locator("#project-name")).to_have_value("Reports")
        expect(page.locator("#sheet")).to_contain_text(revised)
        with page.expect_download() as downloaded:
            page.get_by_text("Download",exact=True).click()
            page.locator("#download-docx").click()
        with ZipFile(downloaded.value.path()) as archive:
            text = "".join(ElementTree.fromstring(archive.read("word/document.xml")).itertext())
            assert revised in text, (revised, text[:900])
        page.locator("#preview-pages").click()
        printed = page.frame_locator("#preview-frame").locator(".pagedjs_page_content")
        expect(printed.first).to_contain_text(revised, timeout=30000)
        page.locator("#preview-close").click()
        if not live:
            if not panel.evaluate("el=>el.open"):
                panel.locator(":scope > summary").click()
            if not detail.evaluate("el=>el.open"):
                detail.locator(":scope > summary").click()
            entry = section.locator(".entries .outline-item").first
            entry.locator(":scope > summary").click()
            bullets = entry.get_by_label("Achievements, one per line")
            bullets.fill(SOURCE)
            assistant = section.locator("details.editor-assistant")
            if not assistant.evaluate("el=>el.open"):
                assistant.locator(":scope > summary").click()
            section.get_by_role("button", name="Enhance section", exact=True).click()
            apply = section.get_by_role("button", name="Apply 1 change to résumé")
            expect(apply).to_be_visible()
            bullets.fill(ENTRY_SOURCE)
            apply.click()
            expect(assistant).to_contain_text("Your inputs changed")
            expect(page.locator("#sheet")).to_contain_text(ENTRY_SOURCE)
            entry.get_by_role("button",name="Improve with AI",exact=True).click()
            expect(page.locator("#sheet")).to_contain_text(ENTRY_REVISED)
        print(f"{editor}: verified {'live model' if live else 'fixture'} change through DOCX export", flush=True)
        context.close()
    browser.close()
print("SECTION ENHANCEMENT PASSED")
