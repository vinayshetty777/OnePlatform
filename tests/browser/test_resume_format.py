"""Verify typography, competency styles and exports through both résumé editors."""
import base64
import json
from xml.etree import ElementTree as ET
from zipfile import ZipFile
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect


with worker() as (url, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    for path, template in [("enhance-cv", "centred"), ("resume-builder", "folio")]:
        ctx = browser.new_context()
        sign_in(ctx, url, db, path)
        subscribe(db, path)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(url + "/" + path)
        if path=="resume-builder": page.locator("#guide-full").click()
        page.locator("#sheet .doc").wait_for()
        draft = {"template":template, "personal":{"name":"• Riley Baker","headline":"▪ QA Engineer","email":"riley@example.org"},
                 "summary":"• Builds reporting tools.\n- Reviews integrations.",
                 "sections":[{"type":"skills", "title":"Skills", "text":"SQL (DDL, DML), C++"},
                             {"type":"custom","title":"Interests","text":"Hiking"},
                             {"type":"skills","title":"Core Competencies","text":"C++, .NET"}]}
        page.locator("#import-json").set_input_files({"name":"draft.json", "mimeType":"application/json", "buffer":json.dumps(draft).encode()})
        doc = page.locator("#sheet .doc")
        expect(doc.locator("h1")).to_have_text("Riley Baker")
        page.locator("#editor-tab-setup").click()
        page.locator("#manual > summary").click()
        page.get_by_label("Font family").select_option("Georgia")
        assert doc.locator("h1").evaluate("el=>getComputedStyle(el).fontFamily").startswith("Georgia")
        page.locator("#editor-tab-edit").click()
        page.locator("#sections-panel > summary").click()
        page.locator("#new-type").select_option("skills")
        page.get_by_role("button",name="Edit section",exact=True).click()
        expect(page.locator("#sections summary").filter(has_text="Core Competencies")).to_have_count(1)
        style = page.get_by_label("Competency format")
        assert style.locator("option").count() == 2
        skills = doc.locator("section").filter(has=page.get_by_role("heading", name="Core Competencies"))
        style.select_option("bars")
        expect(skills).to_contain_text("SQL (DDL, DML) | C++ | .NET")
        style.select_option("comma")
        expect(skills).to_contain_text("SQL (DDL, DML), C++, .NET")
        style.select_option("bars")
        with page.expect_download() as downloaded:
            page.locator("#download-menu").click()
            page.locator("#download-docx").click()
        with ZipFile(downloaded.value.path()) as archive:
            assert b'w:ascii="Georgia"' in archive.read("word/styles.xml")
            xml = ET.fromstring(archive.read("word/document.xml"))
            assert len(xml.findall(".//{*}numPr")) == 0
            assert "Builds reporting tools. Reviews integrations." in "".join(xml.itertext())
        page.locator("#preview-pages").click()
        expect(page.locator("#preview-print")).to_be_enabled(timeout=20000)
        frame = page.frame_locator("#preview-frame")
        expect(frame.locator(".pagedjs_page").first).to_contain_text("SQL (DDL, DML) | C++ | .NET")
        print_markup = frame.locator("html").evaluate("""el=>{
          const copy=el.cloneNode(true); copy.querySelectorAll('script').forEach(s=>s.remove()); return copy.outerHTML;
        }""")
        printed = ctx.new_page()
        printed.set_content(print_markup)
        pdf = printed.pdf(prefer_css_page_size=True)
        assert b"Georgia" in pdf and pdf.startswith(b"%PDF-"), "Font missing from printed PDF"
        printed.close()
        page.reload()
        expect(doc).to_contain_text("SQL (DDL, DML) | C++ | .NET")
        assert doc.locator("h1").evaluate("el=>getComputedStyle(el).fontFamily").startswith("Georgia")
        # Build from wrapped CV text, then verify the actual downloads in both editors.
        source = ("Riley Baker\nReporting Analyst\nriley@example.org\nCore Competencies\n"
                  "Cloud: Azure (Functions, Storage), AWS,\nDocker, CI/CD, Git, Jenkins\n"
                  "Engineering: Data Quality &\nValidation Routines, Data Governance\nDashboards\nAutomation")
        jd="Für unseren Geschäftsbereich **[Steuerberatung](https://jobs.pwc.de/de/de/tax-solutions)** suchen wir dich **zum nächstmöglichen Zeitpunkt** als **Data Engineer.**"
        grouped = page.evaluate("""async ([cvText,jobText]) => {
          const {buildResume}=await import('/cv-assets/studio-core.js');
          return buildResume({cvText,jobText,jobTitle:jobText}).doc;
        }""",[source,jd])
        assert grouped["personal"]["headline"]=="Data Engineer"
        grouped["template"]=template
        grouped["language"]="en"
        page.locator("#import-json").set_input_files({"name":"skills.json","mimeType":"application/json","buffer":json.dumps(grouped).encode()})
        rows=["Cloud: Azure (Functions, Storage), AWS, Docker, CI/CD, Git, Jenkins",
              "Engineering: Data Quality & Validation Routines, Data Governance, Dashboards, Automation"]
        expect(skills.locator("p")).to_have_count(2)
        expect(doc.locator(".fhl,.headline")).to_have_text("Data Engineer")
        assert sorted(skills.locator("p").all_text_contents())==rows
        with page.expect_download() as downloaded:
            page.locator("#download-menu").click()
            page.locator("#download-docx").click()
        with ZipFile(downloaded.value.path()) as archive:
            paragraphs=["".join(p.itertext()) for p in ET.fromstring(archive.read("word/document.xml")).findall(".//{*}p")]
            assert all(row in paragraphs for row in rows),paragraphs
            assert "Data Engineer" in paragraphs and "Geschäftsbereich" not in "".join(paragraphs)
        with page.expect_download(timeout=60000) as downloaded:
            page.locator("#download-menu").click()
            page.locator("#download-pdf").click()
        text=page.evaluate("""async encoded => {
          const engine=await import('/cv-assets/pdf.js');
          engine.GlobalWorkerOptions.workerSrc='/cv-assets/pdf-worker.js';
          const task=engine.getDocument({data:Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))});
          try{
            const pdf=await task.promise;
            const content=await (await pdf.getPage(1)).getTextContent();
            return content.items.map(i=>i.str).join("");
          }finally{await task.destroy();}
        }""",base64.b64encode(downloaded.value.path().read_bytes()).decode("ascii"))
        assert all("".join(row.split()) in "".join(text.split()) for row in rows),text
        assert "DataEngineer" in "".join(text.split()) and "Geschäftsbereich" not in text
        assert not errors, errors
        ctx.close()
    browser.close()
print("Both editors passed formatting, reload, PDF and Word checks.")
