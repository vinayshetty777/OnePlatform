"""Use a real PDF and two accounts to check source mapping and the cover-letter handoff."""
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect
from html import escape
import re
import time

cv = ["Renée Müller", "Systems Analyst", "renee@example.org | Berlin, Germany",
      "Experience", "Analyst, Example Systems", "2022 - 2024",
      "Built weekly SQL reports for client teams and tested the reporting pipeline.",
      "Projects", "PERSONAL PROJECT", "DATA QUALITY MONITOR",
      "Built a dashboard to identify reporting errors for the finance team.",
      "Outreach", "Prepared community workshops for volunteers."]
job = "Systems Analyst\nCompany: Nordlicht GmbH\nFirmenanschrift: Marktstraße 18\n10115 Berlin\nBuild SQL and Python reporting systems for our customers."

with worker() as (url, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    ctx = browser.new_context()
    sign_in(ctx,url,db,"mapping-user"); subscribe(db,"mapping-user")
    page=ctx.new_page()
    page.set_content("".join("<p>"+escape(line)+"</p>" for line in cv))
    pdf=page.pdf()
    errors, requests=[], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    def handle(route):
        body=route.request.post_data_json
        requests.append(body)
        if body["kind"]=="resume_import":
            if sum(item["kind"]=="resume_import" for item in requests)==1:
                # Exercise a valid STANDARD response past the previous 10.5-second client deadline.
                time.sleep(11.25)
            lines=body["lines"]
            ref=lambda text: {"line":lines.index(text),"text":text}
            route.fulfill(json={"plan":{"name":ref(cv[0]),"headline":ref(cv[1]),"summary":ref(cv[6]),
                "blocks":[{"line":lines.index("Outreach"),"type":"custom","heading":True}],
                "skills":[{"line":lines.index(cv[6]),"text":"SQL"}],"additional":[]}})
        elif body["kind"]=="summary" and body.get("automatic"):
            assert "SQL reports" in body["profile"] and "renee@example.org" not in body["profile"]
            assert "community workshops" not in body["profile"]
            route.fulfill(json={"verified":True,"summary":"Analyst experienced in SQL reporting and testing reporting pipelines for client teams."})
        elif body["kind"]=="ats_review" and body.get("focusKeyword")=="python":
            assert body.get("assigned") and all(u["type"]=="projects" for u in body["units"])
            edits=[{"id":unit["id"],"quote":unit["source"],"text":"Built a dashboard with Python to identify reporting errors for the finance team."}
                   for unit in body["units"] if "Built a dashboard" in unit["source"]]
            route.fulfill(json={"edits":edits,"evidenceReviewed":True})
        elif body["kind"]=="cover_block":
            route.fulfill(json={"text":"I built weekly SQL reports and tested the reporting pipeline."})
        elif body["kind"]=="cover_letter":
            route.fulfill(json={"source":"model","validated":True,"language":"en","cover_letter":"I built weekly SQL reports for client teams. I applied SQL in my analyst role. I tested the reporting pipeline. Thank you for considering my application."})
        else:
            route.fulfill(json={"edits":[]})
    page.route("**/api/draft",handle)
    page.goto(url+"/enhance-cv")
    page.locator("#sheet .doc").wait_for()
    page.locator("#build-panel").evaluate("e=>e.open=true")
    page.locator("#cv-file").set_input_files({"name":"source.pdf","mimeType":"application/pdf","buffer":pdf})
    expect(page.locator("#build-status")).to_contain_text("Source sections mapped",timeout=27000)
    assert requests[0]["kind"]=="resume_import" and requests[0]["template"]
    expect(page.locator("#build-name")).to_have_attribute("placeholder",cv[0])
    page.locator("#import-review").evaluate("e=>e.open=true")
    page.locator("#import-fields section").filter(has=page.get_by_role("heading",name="Outreach")).get_by_role("checkbox").uncheck()
    page.get_by_text("Build options", exact=True).click()
    page.locator("#build-name").fill("Renée M.")
    page.locator("#build-title").fill("Reporting Analyst")
    page.locator("#build-job").fill(job)
    page.locator("#build").click()
    expect(page.locator("#build-status")).to_contain_text("Saved as project",timeout=60000)
    assert not any(request["kind"]=="cover_letter" for request in requests)
    letter=ctx.new_page()
    letter.route("**/api/draft",handle)
    letter.goto(url+"/cover-letter?project=Reporting%20Analyst&generate=1")
    expect(letter.locator("#cv-text")).to_have_value(re.compile("Renée M."))
    expect(letter.locator("#page-meta")).to_contain_text("Sample cover letter")
    assert not any(request["kind"]=="cover_letter" for request in requests)
    letter.locator("#letter-draft").evaluate("el=>el.open=true")
    letter.locator("#generate").click()
    expect(letter.locator("#sheet .letter-blocks p")).to_have_count(4)
    expect(letter.locator("#sheet")).to_contain_text("Renée M.")
    before=letter.locator("#sheet .letter-blocks p").all_text_contents()
    letter.locator("#edit-letter").click()
    letter.locator("#body details > summary").nth(1).click()
    letter.locator("#body details").nth(1).get_by_role("button",name="Enhance this block").click()
    expect(letter.locator("#sheet .letter-blocks p").nth(1)).to_have_text("I built weekly SQL reports and tested the reporting pipeline.")
    after=letter.locator("#sheet .letter-blocks p").all_text_contents()
    assert before[:1]+before[2:]==after[:1]+after[2:]
    expect(letter.locator("#save-status")).to_contain_text("Saved")
    letter.close()
    sheet=page.locator("#sheet")
    expect(sheet).to_contain_text("Renée M.",ignore_case=True)
    expect(sheet).to_contain_text("Reporting Analyst",ignore_case=True)
    expect(sheet).not_to_contain_text("community workshops")
    assert any(r["kind"]=="summary" and r.get("automatic") for r in requests)
    expect(sheet).to_contain_text("Analyst experienced in SQL reporting")
    page.get_by_role("tab",name="Review").click()
    page.locator("#missing").evaluate("e=>{for(let p=e.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true}")
    page.locator("#missing").get_by_role("button",name="Python",exact=True).click()
    page.locator("#ats-placement-options summary").click()
    dest=page.get_by_label("Section for Python")
    expect(dest).to_be_visible()
    project=next(option.get_attribute("value") for option in dest.locator("option").all() if "DATA QUALITY MONITOR" in option.inner_text().upper())
    dest.select_option(project)
    expect(page.locator("#ats-keywords textarea")).to_have_count(0)
    page.get_by_role("button",name="Draft selected rewrites",exact=True).click()
    expect(page.locator("#ats-keyword-editor")).to_contain_text("Built a dashboard with Python to identify reporting errors for the finance team.")
    expect(page.locator("#ats-keyword-editor")).not_to_contain_text("local CV checks")
    expect(sheet).to_contain_text("Built a dashboard with Python to identify reporting errors for the finance team.")
    expect(page.locator("#keyword-preview-bar")).to_be_visible()
    page.get_by_role("button",name="Apply rewrite",exact=True).click()
    expect(page.locator("#keyword-preview-bar")).to_be_hidden()
    expect(sheet).to_contain_text("Built a dashboard with Python to identify reporting errors for the finance team.")
    toggle = page.locator(".op-menu-toggle")
    if toggle.is_visible():
        toggle.click()
    page.locator('.op-header a[href="/cover-letter"]').click()
    expect(page.locator("#cv-text")).to_have_value(re.compile("Built a dashboard with Python"))
    assert page.locator("#job").input_value()==job
    assert "Renée M." in page.locator("#cv-text").input_value()
    assert page.get_by_label("Company address (optional)").input_value()=="Marktstraße 18, 10115 Berlin"
    page.locator("#generate").evaluate("b=>b.closest('details').open=true")
    page.locator("#generate").click()
    expect(page.locator("#draft-status")).to_contain_text("ready",timeout=30000)
    assert any(r["kind"]=="cover_letter" and r["job"]==job and "Built a dashboard with Python" in r["profile"] for r in requests)
    expect(page.locator("#sheet")).to_contain_text("Marktstraße 18")
    other_device=browser.new_context()
    sign_in(other_device,url,db,"mapping-user")
    returning=other_device.new_page()
    returning.goto(url+"/cover-letter")
    expect(returning.locator("#cv-text")).to_have_value(re.compile("Built a dashboard with Python"))
    assert returning.locator("#job").input_value()==job
    other_device.close()
    sign_in(ctx,url,db,"another-user"); subscribe(db,"another-user")
    page.goto(url+"/cover-letter")
    expect(page.locator("#sheet .doc")).to_be_attached()
    assert "Renée" not in page.locator("#cv-text").input_value() and "Nordlicht" not in page.locator("#job").input_value()
    assert not errors, errors
    browser.close()
print("PDF import, keyword placement, cover-letter handoff and account isolation PASSED")
