"""Exercise a multi-block agent response through the actual editor. Live provider opt-in."""
import sys
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import expect, sync_playwright


live = "--live" in sys.argv
job = "Reporting Analyst\nPrepare and validate sales reports and dashboards for monthly reporting."
original = ["I build reports in order to support sales.", "Tested dashboards in order to validate revenue."]
shorter = ["I build reports to support sales.", "Tested dashboards to validate revenue."]
alternate = ["To support sales, I build reports.", "To validate revenue, I tested dashboards."]
with worker(live_openai=live) as (url, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    ctx = browser.new_context()
    sign_in(ctx,url,db,"block-review")
    subscribe(db,"block-review")
    page = ctx.new_page()
    page.goto(url+"/home")
    page.evaluate("""async ([job,source])=>{
        const {migrateResume,markAgentTuned}=await import('/cv-assets/studio-core.js');
        const {pushRemote}=await import('/cv-assets/studio-ui.js');
        const d=migrateResume({personal:{name:'Avery Reed',headline:'Reporting Analyst'},atsJob:job,
            summary:source[0],sections:[
              {type:'experience',items:[{title:'Analyst',company:'Example Co',bullets:source[1]}]},
              {type:'education',items:[{degree:'Statistics',school:'Example University'}]},
              {type:'custom',title:'Private notes',visible:false,text:'Hidden fixture'}]});
        markAgentTuned(d,job);await pushRemote('resume',d);
    }""",[job,original])
    page.goto(url+"/enhance-cv")
    sheet = page.locator("#sheet")
    expect(sheet).to_contain_text(original[0])
    page.get_by_role("tab",name="ATS & Review",exact=True).click()
    page.locator("#ats-panel > summary").click()
    calls = []
    def reply(route):
        body = route.request.post_data_json
        out = shorter if body["target"]==90 else alternate
        edits = []
        for u in body["units"]:
            for idx,quote in enumerate(["build reports","Tested dashboards"]):
                if quote in u["source"]:
                    edits.append({"id":u["id"],"text":out[idx],"quote":quote})
        route.fulfill(json={"edits":edits})
    if not live:
        page.route("**/api/draft",reply)
    page.on("request", lambda r: calls.append(r.post_data_json) if r.url.endswith("/api/draft") else None)
    for target,wording in [(90,shorter)] if live else [(90,shorter),(65,alternate)]:
        page.locator("#ats-exact").fill(str(target))
        with page.expect_response("**/api/draft",timeout=100000) as pending:
            page.locator("#ats-optimize").click()
        response = pending.value
        assert response.ok,(response.status,response.text()[:250])
        edits = response.json()["edits"]
        expect(page.locator("#ats-optimize")).to_be_enabled(timeout=30000)
        body = calls[-1]
        assert body["target"]==target and body["job"]==job
        assert {u["type"] for u in body["units"]}=={"headline","summary","education","experience"}
        assert "Hidden fixture" not in str(body) and "Example University" in str(body)
        if live:
            applied = [e for e in edits if e["text"] in sheet.inner_text()]
            assert applied,("No live edit reached the preview",edits,page.locator("#ats-status").inner_text())
            print(f"Live provider returned {len(edits)} verified edits, {len(applied)} visible in the preview.")
        else:
            for line in wording:
                expect(sheet).to_contain_text(line)
                expect(page.locator("#ats-applied-fields")).to_contain_text(line)
    if not live:
        page.reload()
        expect(sheet).to_contain_text(alternate[0])
        expect(sheet).to_contain_text(alternate[1])
    browser.close()
print("Verified review request, posting, visible blocks and applied agent wording.")
