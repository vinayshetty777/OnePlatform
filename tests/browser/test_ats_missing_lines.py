"""Exercise repeated Draft clicks when none of the five skills has a source line."""
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect
import sys

LIVE = "--live" in sys.argv
JOB = "Web Analyst\nDein Profil\nKenntnisse in Google Analytics 4, GA4, Analytisches Denkvermögen, Data Analytics, BI."
CV = """Taylor Example
Web Analyst
taylor@example.invalid
Summary
Prepared weekly reports for retail teams.
Experience
Analyst, Example Co, Hamburg
2021 - 2024
• Checked monthly figures and prepared reports for stores."""
TERMS = ["Google Analytics 4", "GA4", "Data Analytics", "BI", "analytical thinking"]

def exercise(browser, base, db, builder):
    user="analytics-builder" if builder else "analytics-enhance"
    context=browser.new_context(viewport={"width":390 if builder else 1366,"height":920})
    sign_in(context,base,db,user)
    subscribe(db,user)
    page=context.new_page()
    errors,requests,phrases=[],[],[]
    page.on("pageerror",lambda e: errors.append(str(e)))
    page.goto(base+"/home")
    page.evaluate("""async ([cv,job])=>{
        const {parseCv}=await import('/cv-assets/studio-core.js');
        const {pushRemote}=await import('/cv-assets/studio-ui.js');
        const d=parseCv(cv);
        d.sourceCv=cv; d.atsJob=job; d.settings.pages=1; d.language='en';
        await pushRemote('resume',d);
    }""",[CV,JOB])
    def respond(route):
        if mode=="busy": route.fulfill(status=503,json={"error":"Busy"})
        else: route.fulfill(json={"edits":[],"evidenceReviewed":True})
    def trace(response):
        if response.url.endswith("/api/draft") and response.request.post_data_json.get("kind")=="ats_review":
            requests.append(response.status)
            if response.request.post_data_json.get("skillPhrases"):
                phrases.append(response.json().get("groups"))
    if not LIVE: page.route("**/api/draft",respond)
    page.on("response",trace)
    page.goto(base+("/resume-builder" if builder else "/enhance-cv"))
    if builder: page.locator("#guide-full").click()
    page.locator("#editor-tab-review").click()
    sheet,score,editor=page.locator("#sheet"),page.locator("#ats-score .ats-number"),page.locator("#ats-keyword-editor")
    expect(page.locator("#missing button")).to_have_count(5)
    before,original=score.inner_text(),sheet.inner_text()
    page.locator("#ats-select-all").click()
    for mode in (["live"] if LIVE else ["empty","busy"]):
        start=len(requests)
        page.locator("#ats-draft").click()
        expect(editor).to_contain_text("5 of 5 selected keywords",timeout=60000)
        expect(editor).not_to_contain_text("No matching line")
        expect(editor).not_to_contain_text("unchanged")
        expect(sheet).to_contain_text("Google Analytics 4 (GA4)")
        expect(sheet).not_to_contain_text("Denkvermögen")
        for term in TERMS: expect(sheet).to_contain_text(term,ignore_case=True)
        assert sheet.inner_text().count("GA4")==1
        assert len(requests)>start and all(s==(503 if mode=="busy" else 200) for s in requests[start:])
        after=score.inner_text()
        assert int(after[:-1])>int(before[:-1])
        print(user,mode,before,after,editor.locator(".ats-revision p").last.inner_text()[:250],flush=True)
        if mode=="empty":
            editor.get_by_role("button",name="Discard draft").click()
            expect(score).to_have_text(before)
            assert sheet.inner_text()==original
    if LIVE: assert any(phrases), "Live grouping returned no phrases"
    preview=sheet.inner_text()
    editor.get_by_role("button",name="Confirm and apply all").click()
    expect(score).to_have_text(after)
    expect(page.locator("#ats-score .ats-fill")).to_have_attribute("style","width:"+after)
    expect(page.locator("#missing button")).to_have_count(0)
    assert sheet.inner_text()==preview
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.locator("#ats-undo").click()
    expect(score).to_have_text(before)
    assert sheet.inner_text()==original and not errors,errors
    context.close()

with worker(live_openai=LIVE) as (base,db),sync_playwright() as pw,pw.chromium.launch(channel="msedge") as browser:
    for builder in [False,True]: exercise(browser,base,db,builder)
