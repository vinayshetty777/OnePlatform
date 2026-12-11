"""Exercise the actual letter form, Worker, preview and PDF with disposable data."""
import os
import re
import base64
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect

profile = """Alex Morgan
Reporting Analyst
alex@example.org
Experience
Reporting Analyst | Example Services
I reconciled ledger totals with SQL — and reviewed discrepancies with the finance team.
I documented the monthly reporting process and used Python to check incoming records.
Skills
Python, SQL"""
posting = """Reporting Analyst
Company: Northbridge
Maintain monthly financial reports, reconcile ledger totals with SQL and investigate discrepancies with the finance team."""
live = os.environ.get("TEST_LIVE_COVER") == "1"
short_model = os.environ.get("TEST_SHORT_COVER") == "1"
with worker(live_openai=live) as (url, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    ctx = browser.new_context()
    sign_in(ctx,url,db,"cover-language")
    subscribe(db,"cover-language")
    page = ctx.new_page()
    page.goto(url+"/cover-letter")
    page.locator("#letter-draft summary").first.click()
    page.locator("#cv-text").fill(profile)
    page.locator("#job").fill(posting)
    responses = []
    def collect(response):
        if response.url.endswith("/api/draft"):
            responses.append(response.json())
    page.on("response",collect)
    if short_model:
        # Return the same short reviewed body twice, even on the sizing retry.
        # Keep the real Worker's localized length options and use US Letter.
        def shorten(route):
            payload=route.request.post_data_json
            data=route.fetch().json()
            de=data["language"]=="de"
            body=["Ich bewerbe mich bei Northbridge als Reporting Analyst.","Ich habe mit SQL die Summen im Hauptbuch abgeglichen.","Vielen Dank für Ihre Zeit."] if de else [
                "I am applying for the Reporting Analyst position at Northbridge.","I reconciled ledger totals with SQL.","Thank you for considering my application."]
            data["lengthOptions"]=data["cover_letter"].split("\n\n")[1:-1]+data["lengthOptions"]
            data.update(cover_letter="\n\n".join(body),validated=True,source="model")
            route.fulfill(json=data)
        page.route("**/api/draft",shorten)
        page.locator("#paper").evaluate("el=>{el.value='letter';el.dispatchEvent(new Event('change'));}")
    cases = [("de","full"),("en","three-quarter")] if live else [(lang,length) for lang in ("en","de") for length in ("half","three-quarter","full")]+[("original","half")]
    for selected, length in cases:
        page.locator("#letter-language").select_option(selected)
        page.locator("#letter-length").select_option(length)
        page.locator("#generate").click()
        expect(page.locator("#draft-status")).to_contain_text("ready" if live or short_model else "retry",timeout=240000 if live else 15000)
        expect(page.locator("#generate")).to_be_enabled()
        result = responses[-1]
        language = "de" if selected == "de" else "en"
        assert result["language"] == language, result.keys()
        if live or short_model:
            assert result["validated"] and result["source"] == "model", "Live provider returned a starter"
        else:
            assert result["validated"] is False and result["source"] == "retry" and "cover_letter" not in result
            expect(page.locator("#generate")).to_have_text("Retry AI draft")
            continue
        sheet = page.locator("#sheet")
        expect(sheet.locator(".letter-blocks p")).to_have_count({"half":2,"three-quarter":3,"full":4}[length])
        expect(sheet.locator(".closing")).to_contain_text("Mit freundlichen Grüßen" if language=="de" else "Kind regards")
        expect(sheet.locator(".greeting")).to_contain_text("Sehr geehrte" if language=="de" else "Dear Hiring Manager")
        expect(sheet.locator(".subject")).to_contain_text("Bewerbung" if language=="de" else "Application")
        expect(sheet.locator(".letter-blocks")).to_contain_text("Northbridge")
        assert "\u2014" not in sheet.locator(".letter-blocks").inner_text()
        expect(sheet.locator("h1")).to_contain_text("Alex Morgan")
        expect(page.locator("#print")).to_be_enabled()
        pdf=page.pdf(prefer_css_page_size=True)
        assert len(re.findall(rb"/Type\s*/Page\b",pdf))==1
        signature=page.evaluate("""async encoded=>{
          const engine=await import('/cv-assets/pdf.js');
          engine.GlobalWorkerOptions.workerSrc='/cv-assets/pdf-worker.js';
          const task=engine.getDocument({data:Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))});
          const doc=await task.promise;
          try{
            const sheet=await doc.getPage(1), content=await sheet.getTextContent();
            const matches=content.items.filter(item=>item.str.trim().toLowerCase()==='alex morgan');
            if(matches.length<2)throw Error('Missing PDF signature');
            return 1-Math.min(...matches.map(item=>item.transform[5]))/sheet.view[3];
          }finally{await task.destroy();}
        }""",base64.b64encode(pdf).decode("ascii"))
        target={"full":.945,"three-quarter":.75,"half":.5}[length]
        assert target-.035<=signature<=target+.012,(selected,length,signature,page.locator("#page-meta").inner_text())
        expect(page.locator("#page-meta")).to_contain_text("Fits the")
        print("Verified",selected,length,result["source"],"PDF signature at",round(signature*100,1),"%")

    if not live and not short_model:
        verified = "I reconciled ledger totals with SQL."
        unverified = "I managed an unverified overseas office."
        page.route("**/api/draft", lambda route: route.fulfill(json={
            "language": "en", "source": "retry", "validated": False,
            "greeting": "Dear Hiring Manager,", "warnings": ["One sentence did not pass verification."],
            "verifiedParagraphs": [verified], "cover_letter": unverified,
        }))
        page.locator("#letter-language").select_option("en")
        page.locator("#generate").click()
        expect(page.locator("#draft-status")).to_contain_text("could not verify a complete letter")
        page.locator("#verified-letter-paragraphs summary").click()
        expect(page.locator("#verified-letter-paragraphs")).to_contain_text(verified)
        expect(page.locator("#verified-letter-paragraphs")).not_to_contain_text(unverified)
        expect(page.locator("#sheet")).not_to_contain_text(unverified)
        expect(page.locator("#generate")).to_have_text("Retry AI draft")
        page.unroute("**/api/draft")
        page.locator("#letter-language").select_option(cases[-1][0])
    expect(page.locator("#save-status")).to_contain_text("Saved")
    page.reload()
    expect(page.locator("#letter-language")).to_have_value(cases[-1][0])
    if live or short_model:expect(page.locator("#sheet .letter-blocks")).to_contain_text("Northbridge")
    browser.close()
