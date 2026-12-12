"""Saved projects and their documents remain private to the signed-in user."""
from hashlib import sha256
from urllib.parse import urlencode
from ats_fixture import worker, sign_in, subscribe
from common import OUT
from playwright.sync_api import sync_playwright, expect

with worker() as (base, db), sync_playwright() as pw:
    browser=pw.chromium.launch(channel="msedge")
    owner=browser.new_context(viewport={"width":1366,"height":920},reduced_motion="reduce")
    page=owner.new_page()
    errors=[]
    page.on("pageerror",lambda e: errors.append(str(e)))
    page.on("response",lambda r: errors.append((r.url.split("?")[0],r.status)) if r.status>=500 else None)
    page.goto(base+"/applications")
    assert "/login?next=" in page.url, page.url
    assert owner.request.get(base+"/api/applications").status==401
    sign_in(owner,base,db,"history-owner")
    subscribe(db,"history-owner")
    key=sha256(b"history-owner").hexdigest()
    # Chromium sends the fixture's Secure cookie to localhost. Playwright's
    # separate HTTP client requires the synthetic cookie explicitly over HTTP.
    def fixture_cookie(ctx):
        return {"Cookie":"; ".join(c["name"]+"="+c["value"] for c in ctx.cookies())}
    headers={"Origin":base,"X-Workspace-Account":key,**fixture_cookie(owner)}
    def save(url,body):
        response=owner.request.put(base+url,data=body,headers=headers)
        assert response.ok,(url,response.status,response.text()[:120])
    name="Platform PM & Design"
    project={"document":{"version":1,"personal":{"name":"Avery","headline":"Product Manager"},
              "sections":[],"summary":"Confidential experience","builtFor":"Product Manager at Acme"},
             "cv":"Private original","title":"Product Manager","company":"Acme","job":"Product Manager at Acme"}
    save("/api/resume-projects?"+urlencode({"name":name}),project)
    letter={"sender":{"name":"Avery"},"job":{"role":"Product Manager"},"recipient":{"company":"Acme"},
            "paragraphs":["I designed team dashboards."],"sourceJob":project["job"],"draftSource":"model"}
    save("/api/application?"+urlencode({"project":name,"kind":"cover"}),{"document":letter})
    standalone={**letter,"job":{"role":"UX Researcher"},"sourceJob":"UX Researcher position at Example Labs",
                "recipient":{"company":"Example Labs"},"paragraphs":["I conduct interviews."]}
    save("/api/studio/cover",{"document":standalone})
    listing={"title":"Test Engineer","description":"Software QA testing","company":"Example <script>","url":"https://example.org/qa","recordSubmitted":True}
    response=owner.request.post(base+"/api/application",data=listing,headers=headers)
    assert response.ok,response.text()
    response=owner.request.get(base+"/api/applications",headers=headers)
    assert response.ok,response.text()[:100]
    assert all(value not in response.text() for value in ("Confidential experience","Private original","I designed","I conduct"))
    page.goto(base+"/home")
    page.locator('.op-tools a[href="/applications"]').click()
    expect(page.locator('.op-tools a[aria-current="page"]')).to_have_text("Applications")
    expect(page.locator("#records article")).to_have_count(3)
    expect(page.locator("#records script")).to_have_count(0)
    expect(page.locator("[data-view=applied] span")).to_have_text("1")
    expect(page.locator("[data-view=draft] span")).to_have_text("2")
    pm=page.locator("article").filter(has_text="Product Manager")
    expect(pm.get_by_role("link",name="Résumé")).to_have_attribute("href","/enhance-cv?project=Platform+PM+%26+Design&workspace=1")
    for width in [1366,1100,390,320]:
        page.set_viewport_size({"width":width,"height":920})
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"),width
        if width in (1366,390):
            page.screenshot(path=str(OUT/("history-"+str(width)+".png")))
    page.locator("#query").fill("acme")
    expect(page.locator("#records article")).to_have_count(1)
    pm.get_by_text("Mark as applied").click()
    page.locator("dialog").get_by_text("Cancel").click()
    expect(pm.locator(".stage-label")).to_have_text("Draft")
    pm.get_by_text("Mark as applied").click()
    page.locator("dialog").get_by_role("button",name="Mark as applied").click()
    expect(pm.locator(".stage-label")).to_have_text("Applied")
    expect(page.locator("[data-view=applied] span")).to_have_text("2")
    page.locator("#query").fill("")
    page.locator("[data-view=applied]").click()
    expect(page.locator("#records article")).to_have_count(2)
    project["document"]["summary"]="Newer document"
    save("/api/resume-projects?"+urlencode({"name":name}),project)
    pm.get_by_role("link",name="Job details").click()
    expect(page.locator("body")).to_contain_text("Confidential experience")
    expect(page.locator("body")).to_contain_text("I designed team dashboards")
    page.goto(base+"/applications")
    pm.get_by_role("link",name="Cover letter").click()
    expect(page.locator("#sheet")).to_contain_text("I designed team dashboards")
    page.goto(base+"/applications")
    page.locator("[data-view=draft]").click()
    expect(page.locator("#records article")).to_have_count(1)
    page.locator("article").get_by_text("Cover letter").click()
    expect(page.locator("#sheet")).to_contain_text("I conduct interviews")
    expect(page.locator("#job")).to_have_value(standalone["sourceJob"])
    # Changing a standalone posting preserves the outgoing letter once.
    save("/api/studio/cover",{"document":{**standalone,"subject":"Revised subject"}})
    assert len(owner.request.get(base+"/api/applications",headers=headers).json()["applications"])==3
    save("/api/studio/cover",{"document":{**letter,"sourceJob":"A new job posting","job":{"role":"Director"}}})
    page.goto(base+"/applications")
    expect(page.locator("article")).to_have_count(4)
    previous=page.locator("article").filter(has_text="UX Researcher")
    expect(previous.get_by_text("Job details",exact=False)).to_be_visible()
    previous.get_by_text("Cover letter").click()
    expect(page.locator("#sheet")).to_contain_text("I conduct interviews")
    expect(page.locator("#job")).to_have_value(standalone["sourceJob"])
    page.goto(base+"/applications")
    director=page.locator("article").filter(has_text="Director")
    director.get_by_text("Mark as applied").click()
    page.locator("dialog").get_by_role("button",name="Mark as applied").click()
    expect(director.locator(".stage-label")).to_have_text("Applied")
    expect(page.locator("#feedback")).to_have_text("Recorded Director as applied.")
    expect(page.locator("#records article")).to_have_count(4)
    second=browser.new_context()
    sign_in(second,base,db,"second-account")
    subscribe(db,"second-account")
    assert second.request.get(base+"/api/applications",headers=fixture_cookie(second)).json()=={"applications":[]}
    headers.update(fixture_cookie(second))
    assert second.request.post(base+"/api/application?action=record&project=other",headers=headers).status==409
    assert not errors,errors
    browser.close()
    print("Application history, applied snapshots, document handoff, responsive layout and account isolation passed.")
