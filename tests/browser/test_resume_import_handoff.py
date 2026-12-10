"""Use a real PDF and two accounts to check source mapping and the cover-letter handoff."""
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect
from html import escape
import re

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
            lines=body["lines"]
            ref=lambda text: {"line":lines.index(text),"text":text}
            route.fulfill(json={"plan":{"name":ref(cv[0]),"headline":ref(cv[1]),"summary":ref(cv[6]),
                "blocks":[{"line":lines.index("Outreach"),"type":"custom","heading":True}],
                "skills":[{"line":lines.index(cv[6]),"text":"SQL"}],"additional":[]}})
        elif body["kind"]=="cover_block":
            route.fulfill(json={"text":"I built weekly SQL reports and tested the reporting pipeline."})
        elif body["kind"]=="cover_letter":
            route.fulfill(json={"source":"starter","language":"en","cover_letter":"I built weekly SQL reports for client teams. I would welcome the opportunity to discuss that work at Nordlicht GmbH."})
        else:
            route.fulfill(json={"edits":[]})
    page.route("**/api/draft",handle)
    page.goto(url+"/enhance-cv")
    page.locator("#sheet .doc").wait_for()
    page.locator("#build-panel").evaluate("e=>e.open=true")
    page.locator("#cv-file").set_input_files({"name":"source.pdf","mimeType":"application/pdf","buffer":pdf})
    expect(page.locator("#build-status")).to_contain_text("Source sections mapped")
    assert requests[0]["kind"]=="resume_import" and requests[0]["template"]
    expect(page.locator("#build-name")).to_have_attribute("placeholder",cv[0])
    page.locator("#import-review").evaluate("e=>e.open=true")
    page.locator("#import-fields section").filter(has=page.get_by_role("heading",name="Outreach")).get_by_role("checkbox").uncheck()
    page.locator("#build-name").fill("Renée M.")
    page.get_by_text("Build options", exact=True).click()
    page.locator("#build-title").fill("Reporting Analyst")
    page.locator("#build-job").fill(job)
    page.locator("#build").click()
    expect(page.locator("#build-status")).to_contain_text("Saved as project",timeout=60000)
    expect(page.locator("#build-status")).to_contain_text("project cover letter is ready")
    letter=ctx.new_page()
    letter.route("**/api/draft",handle)
    letter.goto(url+"/cover-letter")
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
    assert any(r["kind"]=="section" and r["type"]=="summary" for r in requests)
    page.get_by_role("tab",name="Review").click()
    page.locator("#missing").evaluate("e=>{for(let p=e.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true}")
    dest=page.get_by_label("Keyword destination")
    assert len(dest.locator("option").all())>=2
    dest.select_option(index=1)
    page.get_by_label("Keyword or supporting sentence").fill("Used Python to inspect the dashboard output.")
    page.get_by_role("button",name="Add to résumé",exact=True).click()
    expect(sheet).to_contain_text("Used Python to inspect the dashboard output.")
    page.locator('.op-header a[href="/cover-letter"]').click()
    expect(page.locator("#cv-text")).to_have_value(re.compile("Used Python to inspect"))
    assert page.locator("#job").input_value()==job
    assert "Renée M." in page.locator("#cv-text").input_value()
    assert page.get_by_label("Company address (optional)").input_value()=="Marktstraße 18, 10115 Berlin"
    page.locator("#generate").evaluate("b=>b.closest('details').open=true")
    page.locator("#generate").click()
    expect(page.locator("#draft-status")).to_contain_text("ready",timeout=30000)
    assert any(r["kind"]=="cover_letter" and r["job"]==job and "Used Python" in r["profile"] for r in requests)
    expect(page.locator("#sheet")).to_contain_text("Marktstraße 18")
    other_device=browser.new_context()
    sign_in(other_device,url,db,"mapping-user")
    returning=other_device.new_page()
    returning.goto(url+"/cover-letter")
    expect(returning.locator("#cv-text")).to_have_value(re.compile("Used Python to inspect"))
    assert returning.locator("#job").input_value()==job
    other_device.close()
    sign_in(ctx,url,db,"another-user"); subscribe(db,"another-user")
    page.goto(url+"/cover-letter")
    expect(page.locator("#sheet .doc")).to_be_attached()
    assert "Renée" not in page.locator("#cv-text").input_value() and "Nordlicht" not in page.locator("#job").input_value()
    assert not errors, errors
    browser.close()
print("PDF import, keyword placement, cover-letter handoff and account isolation PASSED")
