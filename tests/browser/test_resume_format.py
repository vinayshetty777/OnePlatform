"""Verify typography, competency styles and exports through both résumé editors."""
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
        assert style.locator("option").count() == 4
        skills = doc.locator("section").filter(has=page.get_by_role("heading", name="Core Competencies"))
        style.select_option("bars")
        expect(skills).to_contain_text("SQL (DDL, DML) | C++ | .NET")
        style.select_option("lines")
        expect(skills.locator("p")).to_have_count(3)
        style.select_option("bullets")
        expect(skills.locator("li")).to_have_count(3)
        with page.expect_download() as downloaded:
            page.locator("#download-docx").click()
        with ZipFile(downloaded.value.path()) as archive:
            assert b'w:ascii="Georgia"' in archive.read("word/styles.xml")
            xml = ET.fromstring(archive.read("word/document.xml"))
            assert len(xml.findall(".//{*}numPr")) == 3
            assert "Builds reporting tools. Reviews integrations." in "".join(xml.itertext())
        page.locator("#print").click()
        expect(page.locator("#preview-print")).to_be_enabled(timeout=20000)
        frame = page.frame_locator("#preview-frame")
        expect(frame.locator(".pagedjs_page .competency-list li")).to_have_count(3)
        print_markup = frame.locator("html").evaluate("""el=>{
          const copy=el.cloneNode(true); copy.querySelectorAll('script').forEach(s=>s.remove()); return copy.outerHTML;
        }""")
        printed = ctx.new_page()
        printed.set_content(print_markup)
        pdf = printed.pdf(prefer_css_page_size=True)
        assert b"Georgia" in pdf and pdf.startswith(b"%PDF-"), "Font missing from printed PDF"
        printed.close()
        page.reload()
        expect(doc.locator(".competency-list li")).to_have_count(3)
        assert doc.locator("h1").evaluate("el=>getComputedStyle(el).fontFamily").startswith("Georgia")
        assert not errors, errors
        ctx.close()
    browser.close()
print("Both editors passed formatting, reload, PDF and Word checks.")
