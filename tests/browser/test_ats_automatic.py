"""Draft all selected skills, check confirmation and exclude unsupported credentials."""
from ats_fixture import worker, sign_in, subscribe
from common import OUT
from playwright.sync_api import sync_playwright, expect
import re
import sys
from zipfile import ZipFile
from xml.etree import ElementTree

CV = """Taylor Example
Data Engineer
taylor@example.invalid | +49 30 555 0100
Summary
Data engineer building pipelines for operations teams.
Experience
Data Engineer, Example Co, Berlin
2020 - 2024
• Built pipelines to load monthly reports.
• Maintained deployments across 3 environments.
• Checked data quality and documented errors.
Education
M.Sc Computing, Example University 2017 - 2019
Skills
SQL, Python, Docker, Airflow, Spark, dbt, Google Cloud, Infrastructure as Code, Terraform, Tableau, Looker"""
JOB = """Data Engineer
Dein Profil
Kenntnisse in Marketing, Google Cloud, Terraform (Infrastructure as Code), Datenqualität, Tableau, Looker und Vertrieb.
Erfahrung mit SQL, Python, Docker, Airflow, Spark und dbt."""
terms = ["Marketing", "sales", "Google Cloud", "Infrastructure as Code", "Terraform", "Tableau", "Looker"]
live = "--live" in sys.argv
with worker(live_openai=live) as (base,db), sync_playwright() as pw:
    with pw.chromium.launch(channel="msedge") as browser:
        context=browser.new_context(viewport={"width":390,"height":844})
        sign_in(context,base,db,"placement-user")
        subscribe(db,"placement-user")
        page=context.new_page()
        errors, calls=[], []
        page.on("pageerror",lambda e: errors.append(str(e)))
        page.on("response",lambda r:calls.append(r.status) if r.url.endswith("/api/draft") else None)
        page.goto(base+"/home")
        page.evaluate("""async ([cv,job])=>{
          const {parseCv}=await import('/cv-assets/studio-core.js');
          const {pushRemote}=await import('/cv-assets/studio-ui.js');
          const d=parseCv(cv);
          d.sections.find(s=>s.type==='skills').text='SQL, Python, Docker, Airflow, Spark, dbt';
          d.sourceCv=cv; d.atsJob=job; d.settings.pages=1; d.language='en';
          await pushRemote('resume',d);
        }""",[CV,JOB])
        if not live:
            page.route("**/api/draft",lambda route:route.fulfill(json={"edits":[],"evidenceReviewed":True}))
        def review():
            page.locator("#editor-tab-review").click()
            expect(page.locator("#ats-exact")).to_be_visible()
            expect(page.locator("#ats-headline")).to_be_hidden()
            expect(page.locator("#ats-draft")).to_be_hidden()
        page.goto(base+("/resume-builder" if "--builder" in sys.argv else "/enhance-cv"))
        if "--builder" in sys.argv: page.locator("#guide-full").click()
        review()
        score=page.locator("#ats-score .ats-number")
        sheet=page.locator("#sheet")
        editor=page.locator("#ats-keyword-editor")
        draft=page.locator("#ats-draft")
        before=score.inner_text()
        assert 0 < int(before.strip("%")) < 100
        expect(score).to_have_text(before)
        expect(page.locator("#missing button")).to_have_count(7)
        original=sheet.inner_text()
        page.get_by_role("button",name="Select all",exact=True).click()
        expect(page.locator(".ats-placements select")).to_have_count(7)
        expect(page.locator(".ats-placements select").first).to_be_hidden()
        expect(page.locator("#ats-placement-options summary")).to_contain_text("Automatic")
        expect(draft).to_be_visible()
        assert all(v=="" for v in page.locator(".ats-placements select").evaluate_all("els=>els.map(e=>e.value)"))
        draft.click()
        expect(draft).to_be_enabled(timeout=56000)
        print(editor.locator(".status").inner_text(),flush=True)
        expect(editor).to_contain_text("7 of 7 selected keywords")
        expect(page.locator("#ats-optimize")).to_be_hidden()
        expect(page.locator(".ats-verdict")).to_have_text("Draft match")
        expect(draft).to_be_hidden()
        expect(editor).not_to_contain_text(re.compile("choose a section|draft again",re.I))
        for term in terms:
            expect(sheet).to_contain_text(term,ignore_case=True)
        after=int(score.inner_text().strip("%"))
        assert after>int(before.strip("%"))
        expect(page.locator("#ats-score .ats-fill")).to_have_attribute("style",f"width:{after}%")
        expect(sheet).to_contain_text("Maintained deployments across 3 environments")
        if not live:
            expect(sheet).to_contain_text("Checked data quality and documented errors.")
            expect(sheet).not_to_contain_text("Interested in roles focused on")
            expect(sheet).not_to_contain_text(re.compile("Vertrieb|Datenqualität",re.I))
            expect(editor).to_contain_text("Confirm these skills")
            expect(page.locator("#keyword-preview-bar")).not_to_contain_text("Apply draft")
            expect(sheet).not_to_contain_text(re.compile("Areas of interest|willing to learn",re.I))
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.screenshot(path=OUT / "automatic-preview.jpg")
        editor.get_by_role("button",name="Preview pages").click()
        pdf=page.frame_locator("#preview-frame").locator(".pagedjs_page").first
        for term in terms:
            expect(pdf).to_contain_text(term,ignore_case=True,timeout=20000)
        page.locator("#preview-close").click()
        preview=sheet.inner_text()
        with page.expect_download() as downloaded:
            page.locator("#download-menu").click()
            page.locator("#download-docx").click()
        with ZipFile(downloaded.value.path()) as archive:
            text="".join(ElementTree.fromstring(archive.read("word/document.xml")).itertext())
            assert all(t.lower() in text.lower() for t in terms), text
        if not live:
            editor.get_by_role("button",name="Discard draft").click()
            expect(score).to_have_text(before)
            assert sheet.inner_text()==original
            draft.click()
            expect(editor).to_contain_text("7 of 7 selected keywords")
            assert sheet.inner_text()==preview
        editor.get_by_role("button",name="Confirm and apply all").click()
        expect(page.locator("#missing button")).to_have_count(0)
        assert sheet.inner_text()==preview
        expect(score).to_have_text(f"{after}%")
        expect(page.locator("#ats-status")).to_contain_text(f"Before {before} → After {after}%")
        page.locator("#ats-undo").click()
        expect(score).to_have_text(before)
        assert sheet.inner_text()==original
        if not live:
            # Unsupported credentials must stay out of the sheet and score.
            page.locator("#build-job").evaluate("""(el,value)=>{
                el.value=value; el.dispatchEvent(new Event('input',{bubbles:true}));
            }""",JOB+"\nAdditional requirements: ISTQB.")
            term=page.locator("#missing").get_by_role("button",name="ISTQB",exact=True)
            term.click()
            start_score=score.inner_text()
            draft.click()
            expect(editor).to_contain_text("Check these separately before adding them: ISTQB")
            expect(editor.get_by_role("button",name=re.compile("^Apply"))).to_have_count(0)
            expect(sheet).not_to_contain_text("ISTQB")
            expect(score).to_have_text(start_score)
            editor.get_by_role("button",name="Review placement").click()
            expect(page.get_by_label("Section for ISTQB",exact=True)).to_be_focused()
        assert calls and all(c==200 for c in calls),calls
        assert not errors,errors
        print(f"Automatic 7/7, sheet and PDF, Apply {before} -> {after}%, Undo {before}. Responses {calls}.")
