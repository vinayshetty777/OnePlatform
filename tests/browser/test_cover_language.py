"""Exercise the actual letter form, Worker, preview and PDF with disposable data."""
import os
import re
import base64
from time import perf_counter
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
    if not page.locator("#cv-text").is_visible():
        page.locator("#letter-draft summary").first.click()
    page.locator("#cv-text").fill(profile)
    page.locator("#job").fill(posting)
    responses = []
    def collect(response):
        if response.url.endswith("/api/draft"):
            data=response.json()
            if live:
                print("Cover request",round(perf_counter()-started,2),"s",response.status,response.request.post_data_json.get("targetWords"),
                      "returned",len(data.get("cover_letter","").split()),"words",data.get("source"),
                      data.get("failedChecks",[]),flush=True)
            responses.append(data)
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
    def signature_position(pdf,subject=""):
        return page.evaluate("""async ([encoded,subject])=>{
          const engine=await import('/cv-assets/pdf.js');
          engine.GlobalWorkerOptions.workerSrc='/cv-assets/pdf-worker.js';
          const task=engine.getDocument({data:Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))});
          const doc=await task.promise;
          try{
            if(doc.numPages!==1)throw Error("The signature overflowed onto another page");
            const sheet=await doc.getPage(1), content=await sheet.getTextContent();
            const compact=value=>value.replace(/\\s+/gu,"");
            if(subject && !compact(content.items.map(item=>item.str).join("")).includes(compact(subject)))
              throw Error("The PDF subject differs from the preview");
            const matches=content.items.filter(item=>item.str.trim().toLowerCase()==='alex morgan');
            if(matches.length<2)throw Error('Missing PDF signature');
            return 1-Math.min(...matches.map(item=>item.transform[5]))/sheet.view[3];
          }finally{await task.destroy();}
        }""",[base64.b64encode(pdf).decode("ascii"),subject])

    for selected, length in cases:
        page.locator("#letter-language").select_option(selected)
        page.locator("#letter-length").select_option(length)
        started=perf_counter()
        first_request=len(responses)
        page.locator("#generate").click()
        if live:
            expect(page.locator("#draft-status")).to_contain_text(re.compile("ready|could not verify|failed",re.I),timeout=120000)
            assert "ready" in page.locator("#draft-status").inner_text(),responses[-1].get("failedChecks")
        else:
            expect(page.locator("#draft-status")).to_contain_text("ready" if short_model else "retry",timeout=15000)
        expect(page.locator("#generate")).to_be_enabled()
        if live:
            print("Generate to ready",selected,length,round(perf_counter()-started,2),"s",len(responses)-first_request,"requests",flush=True)
        result = responses[-1]
        language = "de" if selected == "de" else "en"
        assert result["language"] == language, result.keys()
        if live or short_model:
            assert result["validated"] and result["source"] == "model", "Live provider returned a starter"
        else:
            assert result["validated"] is False and result["source"] == "retry" and "cover_letter" not in result
            assert "provider_unavailable" in result["failedChecks"]
            expect(page.locator("#draft-status")).to_contain_text("AI drafting is off in this local preview")
            expect(page.locator("#draft-status")).not_to_contain_text("could not verify")
            expect(page.locator("#cv-text")).to_have_value(profile)
            expect(page.locator("#job")).to_have_value(posting)
            expect(page.locator("#generate")).to_have_text("Retry AI draft")
            continue
        sheet = page.locator("#sheet")
        expect(sheet.locator(".letter-blocks p")).to_have_count({"half":2,"three-quarter":3,"full":4}[length])
        expect(sheet.locator(".closing")).to_contain_text("Mit freundlichen Grüßen" if language=="de" else "Kind regards")
        expect(sheet.locator(".greeting")).to_contain_text("Sehr geehrte" if language=="de" else "Dear Hiring Manager")
        expect(sheet.locator(".subject")).to_contain_text("Bewerbung" if language=="de" else "Application")
        expect(sheet.locator(".subject")).to_contain_text("Reporting Analyst")
        expect(sheet.locator(".letter-blocks")).to_contain_text("Northbridge")
        assert "\u2014" not in sheet.locator(".letter-blocks").inner_text()
        expect(sheet.locator("h1")).to_contain_text("Alex Morgan")
        expect(page.locator("#print")).to_be_enabled()
        pdf=page.pdf(prefer_css_page_size=True)
        assert len(re.findall(rb"/Type\s*/Page\b",pdf))==1
        signature=signature_position(pdf)
        with page.expect_download(timeout=60000) as downloaded:
            page.locator("#download-pdf").click()
        pdf_signature=signature_position(downloaded.value.path().read_bytes())
        assert abs(signature-pdf_signature)<.035,(signature,pdf_signature)
        target={"full":.945,"three-quarter":.75,"half":.5}[length]
        assert target-.035<=signature<=target+.012,(selected,length,signature,page.locator("#page-meta").inner_text())
        expect(page.locator("#page-meta")).to_contain_text("Fits the")
        print("Verified",selected,length,result["source"],"PDF signature at",round(signature*100,1),"%")

    if not live and not short_model:
        verified = "I reconciled ledger totals with SQL."
        unverified = "I managed an unverified overseas office."
        page.route("**/api/draft", lambda route: route.fulfill(json={
            "language": "en", "source": "retry", "validated": False,
            "greeting": "Dear Hiring Manager,", "warnings": ["Paragraph 4: Copy jobQuote directly from job in its original language."],
            "verifiedParagraphs": [verified], "cover_letter": unverified,
        }))
        page.locator("#letter-language").select_option("en")
        page.locator("#generate").click()
        expect(page.locator("#draft-status")).to_contain_text("could not verify a complete letter")
        expect(page.locator("#draft-status")).not_to_contain_text("jobQuote")
        expect(page.locator("#draft-status")).to_contain_text("verified paragraphs below")
        page.locator("#verified-letter-paragraphs summary").click()
        expect(page.locator("#verified-letter-paragraphs")).to_contain_text(verified)
        expect(page.locator("#verified-letter-paragraphs")).not_to_contain_text(unverified)
        expect(page.locator("#sheet")).not_to_contain_text(unverified)
        expect(page.locator("#generate")).to_have_text("Retry AI draft")
        page.unroute("**/api/draft")
        # A reviewed body within normal typography limits needs no second AI generation.
        fitted=[
            "I am applying for the Reporting Analyst position at Northbridge. "
            + "I used SQL to compare ledger entries and discussed the differences with finance. "*5,
            "I documented the monthly reporting process and used Python to check incoming records. "*7,
            "I would compare each report with the ledger and explain any discrepancies to your team. "*5
            + "I would welcome a conversation about your reporting process."
        ]
        requests=[]
        def verified_draft(route):
            requests.append(route.request.post_data_json)
            route.fulfill(json={"language":"en","source":"model","validated":True,
                "cover_letter":"\n\n".join(fitted),"role":"Reporting Analyst","company":"Northbridge"})
        page.route("**/api/draft",verified_draft)
        page.locator("#letter-length").select_option("three-quarter")
        page.locator("#generate").click()
        expect(page.locator("#draft-status")).to_contain_text("ready",timeout=20000)
        assert len(requests)==1,[(r["targetWords"],r.get("resize",{}).get("direction")) for r in requests]
        expect(page.locator("#page-meta")).to_contain_text("Fits the")
        expect(page.locator("#sheet .letter-blocks p")).to_have_text(fitted)
        assert .715 <= signature_position(page.pdf(prefer_css_page_size=True)) <= .765
        page.unroute("**/api/draft")
        page.locator("#size").evaluate("el=>{el.value='10.5';el.dispatchEvent(new Event('change'));}")
        # A long, verified body must leave enough room for both lines of the closing,
        # even when the PDF renderer wraps a sentence earlier than the screen does.
        body=[
            "I am applying for the Reporting Analyst position at Northbridge. "
            + "I used SQL to compare ledger entries and discussed the differences with finance. "*13,
            "I documented the monthly reporting process and used Python to check incoming records. "*14,
            "I would compare each report with the ledger and explain any discrepancies to your team. "*15,
            "I would welcome the opportunity to discuss how I review reporting issues and document the results."
        ]
        exact_title="Senior Reporting Analyst II — Cost Optimisation"
        page.locator("#draft-role").evaluate("el=>el.value='Reporting Analyst'")
        page.locator("#job").fill("Job title: "+exact_title+" (m/f/d)\nCompany: Northbridge\nPrepare financial reports.")
        expect(page.locator("#draft-role")).to_have_attribute("placeholder",exact_title)
        expect(page.locator("#draft-role")).to_have_value("")
        previews=[]
        def overflow_draft(route):
            payload=route.request.post_data_json
            # Force an overflow even at the tightest supported spacing, then
            # return the measured revision for the final pagination check.
            draft=[text*2 for text in body[:-1]]+[body[-1]]
            if payload.get("resize"):
                previews.append((page.locator("#sheet .subject").inner_text(),page.locator("#download-pdf").is_disabled()))
                draft=body
            # Simulate a listing that returned the entire German pitch in its title field.
            returned_role=payload["job"] if payload["job"].startswith("Für unseren") else payload["role"]
            route.fulfill(json={"language":"en","source":"model","validated":True,
                "cover_letter":"\n\n".join(draft),"role":returned_role,"company":"Northbridge"})
        page.route("**/api/draft",overflow_draft)
        page.locator("#letter-length").select_option("full")
        page.locator("#generate").click()
        expect(page.locator("#draft-status")).to_contain_text("ready")
        expect(page.locator("#sheet .subject")).to_have_text("Application for "+exact_title)
        assert previews==[("Application for "+exact_title,True)],previews
        expect(page.locator("#download-pdf")).to_be_enabled()
        expect(page.locator("#size")).to_have_value("10.5")
        assert page.locator("#sheet .doc").evaluate("el=>el.style.fontSize")=="10.5pt"
        rendered=page.locator("#sheet .letter-blocks p").all_text_contents()
        assert len(rendered)==4 and all(block.startswith(source.split(". ")[0]) for block,source in zip(rendered,body))
        expect(page.locator("#page-meta")).to_contain_text("Fits the")
        with page.expect_download(timeout=60000) as downloaded:
            page.locator("#download-pdf").click()
        assert signature_position(downloaded.value.path().read_bytes(),"Application for "+exact_title)>.88
        assert signature_position(page.pdf(prefer_css_page_size=True))>.88
        job_de="Für unseren Geschäftsbereich **[Steuerberatung](https://jobs.pwc.de/de/de/tax-solutions)** suchen wir dich **zum nächstmöglichen Zeitpunkt** als **Data Engineer.**"
        page.locator("#job").fill(job_de)
        expect(page.locator("#draft-role")).to_have_attribute("placeholder","Data Engineer")
        page.locator("#generate").click()
        expect(page.locator("#sheet .subject")).to_have_text("Application for Data Engineer")
        expect(page.locator("#draft-status")).to_contain_text("ready")
        expect(page.get_by_label("Job title you are applying for",exact=True)).to_have_value("Data Engineer")
        with page.expect_download(timeout=60000) as downloaded:
            page.locator("#download-pdf").click()
        signature_position(downloaded.value.path().read_bytes(),"Application for Data Engineer")
        page.unroute("**/api/draft")
        page.locator("#letter-language").select_option(cases[-1][0])
    expect(page.locator("#save-status")).to_contain_text("Saved")
    page.reload()
    expect(page.locator("#letter-language")).to_have_value(cases[-1][0])
    if live or short_model:expect(page.locator("#sheet .letter-blocks")).to_contain_text("Northbridge")
    browser.close()
