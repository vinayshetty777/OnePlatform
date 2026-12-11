"""Use the real editor, local save endpoint and layout measurement with a synthetic tuned draft."""
from zipfile import ZipFile
from xml.etree import ElementTree
import base64
import sys
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect


SOURCE = """Casey Example
Data Engineer
casey@example.org   +49 123 456 7890
Summary
Built and tested data pipelines for daily reporting.
Experience
Data Engineer, Example Co, Berlin
2022 - 2024
• Maintained SQL reports for operations.
• Built pipelines for 20 teams.
• Measured ingestion delays for hourly reporting.
Skills
Python, SQL, Kafka, dbt, Docker, Airflow, Terraform, Kubernetes, Spark, Power BI
Education
M.Sc Computing, North University 2019 - 2021"""
JOB = "Data Engineer\nBuild pipelines with Python, SQL, Kafka, dbt, Docker, Airflow, Terraform, Kubernetes, Spark and Power BI. Python."


def open_review(page):
    page.get_by_role("tab", name="Review").click()
    if not page.locator("#ats-panel").evaluate("panel=>panel.open"):
        page.locator("#ats-panel > summary").click()

def open_build(page):
    page.get_by_role("tab",name="Set up").click()
    if not page.locator("#build-panel").evaluate("panel=>panel.open"):
        page.locator("#build-panel > summary").click()

def downloaded_skills(page, skills):
    with page.expect_download() as downloaded:
        page.get_by_text("Download",exact=True).click()
        page.locator("#download-docx").click()
    with ZipFile(downloaded.value.path()) as archive:
        text=" ".join(ElementTree.fromstring(archive.read("word/document.xml")).itertext())
        assert skills in text,skills


with worker() as (url, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    context = browser.new_context()
    sign_in(context, url, db, "ats-target")
    subscribe(db, "ats-target")
    page = context.new_page()
    page_errors, drafts = [], []
    page.on("pageerror", lambda e: page_errors.append(str(e)))
    pending=[]
    hold=False
    neutral_review=False
    proposed=[]
    def review(route):
        data=route.request.post_data_json
        assert data["kind"]=="ats_review"
        drafts.append(data)
        if hold:
            pending.append(route)
        else:
            edits=[]
            for unit in data["units"] if neutral_review else ():
                if unit["source"]=="Built and tested data pipelines for daily reporting.":
                    edits.append({"id":unit["id"],"quote":unit["source"],
                        "text":"Built and tested data pipelines used for daily reporting."})
            proposed.extend(edits)
            route.fulfill(json={"edits":edits})
    page.route("**/api/draft",review)
    page.goto(url+"/home")
    page.evaluate("""async ([cv,job])=>{
      const {parseCv,markAgentTuned}=await import('/cv-assets/studio-core.js');
      const {pushRemote}=await import('/cv-assets/studio-ui.js');
      const doc=parseCv(cv);
      doc.settings.pages=1; doc.personal.phone='';
      doc.sections.find(s=>s.type==='skills').text='Python';
      const role=doc.sections.find(s=>s.type==='experience').items[0];
      role.bullets='Responsible for SQL reports.\\n'+role.bullets;
      doc.sourceCv=cv; doc.atsJob=job;
      markAgentTuned(doc,job);
      await pushRemote('resume',doc);
      const response=await fetch('/api/resume-projects?name=Engineering',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({document:doc,cv,job,matchJob:job})});
      if(!response.ok)throw Error('Unable to create fixture project');
    }""",[SOURCE,JOB])
    editor="resume-builder" if "--builder" in sys.argv else "enhance-cv"
    page.goto(url+"/"+editor+"?project=Engineering")
    expect(page.locator("#project-name"), f"Project restore failed on {page.url}: {page_errors}").to_have_value("Engineering", timeout=21000)
    open_review(page)
    score=page.locator("#ats-score .ats-number")
    slider=page.locator("#ats-target")
    button=page.locator("#ats-optimize")
    status=page.locator("#ats-status")
    expect(score).to_have_text("64%")
    exact=page.get_by_role("textbox",name="Exact ATS target")
    exact.fill("9")
    expect(button).to_be_disabled()
    exact.fill("90")
    expect(slider).to_have_value("90")
    expect(button).to_have_text("Optimize to 90%")
    button.click()
    expect(status).to_contain_text("Target reached.")
    high=int(score.inner_text().strip("%"))
    assert high==90, high
    expect(page.locator("#ats-score .ats-meter")).to_have_attribute("aria-label",f"ATS score {high} percent, target 90 percent")
    expect(page.locator("#ats-score .ats-fill")).to_have_attribute("style",f"width:{high}%")
    expect(status).to_contain_text(f"Before 64% → After {high}%")
    sheet=page.locator("#sheet")
    assert page.locator("#ats-applied-fields .ats-revision").count()>0
    before_undo=sheet.inner_text()
    assert any(r["target"]==90 and "Python" in r["job"] for r in drafts)
    page.locator("#ats-undo").click()
    expect(score).to_have_text("64%")
    assert sheet.inner_text()!=before_undo
    hold=True
    with page.expect_request("**/api/draft"):
        button.click()
    for _ in range(50):
        if pending: break
        page.wait_for_timeout(100)
    pending.pop().fulfill(status=429,json={"code":"AI_DAILY_LIMIT","error":"The daily AI allowance is used up. Try again after 00:00 UTC."})
    expect(status).to_contain_text("Applied the changes supported by your CV.")
    expect(status).to_contain_text("daily AI allowance is used up")
    expect(status.get_by_role("button",name="Retry")).to_have_count(0)
    expect(score).to_have_text(f"{high}%")
    hold=False
    page.wait_for_function("""async()=>{
      const {document:doc}=await (await fetch('/api/studio/resume')).json();
      return doc?.settings?.atsTarget===90 && doc.sections.find(s=>s.type==='skills').text!=='Python';
    }""")
    page.wait_for_function("""async()=>{const r=await (await fetch('/api/resume-projects?name=Engineering')).json();return r.document.sections.find(s=>s.type==='skills').text!=='Python'}""")
    skill_text=page.evaluate("""async()=>(await (await fetch('/api/resume-projects?name=Engineering')).json()).document.sections.find(s=>s.type==='skills').text""")
    expect(sheet).to_contain_text(skill_text)
    # A 90% target uses only as many CV-backed keywords as it needs, not every one.
    for term in ("Python","SQL","Kafka","Docker","Spark"):
        expect(sheet).to_contain_text(term)
    downloaded_skills(page,skill_text)
    page.reload()
    expect(page.locator("#project-name"), f"Project restore failed on {page.url}: {page_errors}").to_have_value("Engineering", timeout=21000)
    expect(sheet).to_contain_text(skill_text)
    open_build(page)
    options=page.get_by_text("Build options",exact=True)
    if options.count() and not options.evaluate("summary=>summary.parentElement.open"):
        options.click()
    page.locator("#view-layout").click()
    expect(page.locator("#layout-paper")).to_contain_text(skill_text)
    page.locator("#layout-dialog").evaluate("dialog=>dialog.close()")
    page.locator("#build-panel > summary").click()
    open_review(page)
    expect(score).to_have_text(f"{high}%")
    expect(slider).to_have_value("90")
    slider.fill("86")
    button.click()
    expect(score).to_have_text("86%")
    assert any(r["target"]==86 for r in drafts)
    expect(status).to_contain_text(f"Before {high}% → After 86%. Target reached.")
    expect(page.locator("#ats-applied-fields")).to_be_visible()
    page.wait_for_function("""async old=>{const r=await (await fetch('/api/resume-projects?name=Engineering')).json();
        return r.document.settings.atsTarget===86 && r.document.sections.find(s=>s.type==='skills').text!==old}""",arg=skill_text)
    revised=page.evaluate("""async()=>(await (await fetch('/api/resume-projects?name=Engineering')).json()).document.sections.find(s=>s.type==='skills').text""")
    expect(sheet).to_contain_text(revised)
    expect(sheet).not_to_contain_text(skill_text)
    downloaded_skills(page,revised)
    page.reload()
    expect(sheet).to_contain_text(revised)
    page.locator("#preview-pages").click()
    expect(page.locator("#preview-print")).to_be_enabled(timeout=30000)
    assert page.frame_locator("#preview-frame").locator(".pagedjs_page").count()==1
    frame=page.frame_locator("#preview-frame")
    expect(frame.locator(".pagedjs_page")).to_contain_text(revised)
    # Print the same paginated document that the editor sends to the print dialog.
    printed=context.new_page()
    printed.set_content(frame.locator("html").evaluate("""el=>{const copy=el.cloneNode(true);
        copy.querySelectorAll('script').forEach(node=>node.remove());return copy.outerHTML}"""))
    encoded=base64.b64encode(printed.pdf(prefer_css_page_size=True)).decode()
    printed.close()
    pdf_text=page.evaluate(r"""async encoded=>{
        const pdfjs=await import('/cv-assets/pdf.js');pdfjs.GlobalWorkerOptions.workerSrc='/cv-assets/pdf-worker.js';
        const pdf=await pdfjs.getDocument({data:Uint8Array.from(atob(encoded),ch=>ch.charCodeAt(0))}).promise;
        const content=await (await pdf.getPage(1)).getTextContent();
        return content.items.map(item=>item.str).join(' ').replace(/\s+/g,' ').replace(/ +,/g,',');
    }""",encoded)
    assert revised in pdf_text and skill_text not in pdf_text,(revised,skill_text,pdf_text)
    page.locator("#preview-close").click()
    open_review(page)
    expect(score).to_have_text("86%")
    lower_sheet=sheet.inner_text()
    slider.fill("90")
    button.click()
    expect(score).to_have_text(f"{high}%")
    assert sheet.inner_text()!=lower_sheet
    open_build(page)
    page.locator("#build-job").fill("Platform Security Specialist\nEY Consulting GmbH\nStandort: Bonn\nÜber uns\nBei uns arbeitet die BWI für die Bundeswehr.\nDein Profil\nErfahrung mit Fortran und Solidity.\nKenntnisse in OpenShift.")
    open_review(page)
    hold=True
    slider.fill("100")
    content=page.locator("#sheet").inner_text()
    with page.expect_request("**/api/draft"):
        button.click()
    expect(status).to_contain_text("Reviewing résumé wording")
    exact.fill("90")
    pending.pop().fulfill(json={"edits":[]})
    expect(status).to_contain_text("inputs changed")
    assert page.locator("#sheet").inner_text()==content
    with page.expect_request("**/api/draft"):
        button.click()
    expect(status).to_contain_text("Reviewing résumé wording")
    pending.pop().fulfill(status=503,json={"error":"Drafting is busy."})
    # An AI failure no longer blocks the optimizer: the CV-backed edits still apply.
    expect(status).to_contain_text("The AI wording review was unavailable, so only edits taken directly from your CV were used.")
    expect(status).not_to_contain_text("No blocks changed")
    retry=status.get_by_role("button",name="Retry with AI review",exact=True)
    expect(retry).to_be_visible()
    before_retry=int(score.inner_text().strip("%"))
    failed_target=drafts[-1]["target"]
    hold=False
    with page.expect_request("**/api/draft"):
        retry.click()
    expect(status).to_contain_text("Keywords to add:")
    assert drafts[-1]["target"]==failed_target==90
    expect(status).not_to_contain_text("needs more evidence")
    for term in ("Fortran","Solidity","OpenShift"):
        expect(status).to_contain_text(term)
    actual=int(score.inner_text().strip("%"))
    assert actual<90
    if before_retry!=actual:
        expect(status).to_contain_text(f"Before {before_retry}% → After {actual}%")
    else:
        expect(status).not_to_contain_text("Before")
    expect(status).to_contain_text("To reach 90%, select the remaining keywords")
    expect(page.locator("#ats-score .ats-meter")).to_have_attribute("aria-label",f"ATS score {actual} percent, target 90 percent")
    expect(page.locator("#ats-score .ats-verdict")).to_have_text("Measured match for this posting")
    expect(status).not_to_contain_text("tuned for your")
    expect(status).not_to_contain_text("Add a specific example")
    for noise in ["bundeswehr","bwi","bonn"," uns","91%","ey consulting","gmbh"]:
        assert noise not in status.inner_text().lower()
    assert "Solidity" not in page.locator("#sheet").inner_text()

    # Even a valid rewrite cannot change the résumé if it earns no ATS points.
    neutral_review=True
    snapshot=sheet.inner_text()
    button.click()
    expect(status).to_contain_text("To reach 90%, select the remaining keywords")
    expect(status).not_to_contain_text("Before")
    expect(status).not_to_contain_text("No blocks changed.")
    assert proposed
    assert sheet.inner_text()==snapshot
    assert not page_errors,page_errors
    browser.close()
print(f"Verified {editor}: 64% to {high}% for a 90% target, down to 86%, undo, saved projects, DOCX and PDF, stale AI response and unreachable target.")
