"""Verify the document controls and actual print output, using synthetic model responses."""
import base64
import unicodedata
from ats_fixture import worker, sign_in, subscribe
from common import CV, JOB
from playwright.sync_api import sync_playwright, expect


def pdf_text(page, pdf):
    extracted = page.evaluate("""async data => {
      const engine=await import('/cv-assets/pdf.js');
      engine.GlobalWorkerOptions.workerSrc='/cv-assets/pdf-worker.js';
      const task=engine.getDocument({data:Uint8Array.from(atob(data),c=>c.charCodeAt(0))});
      try {
        const doc=await task.promise, sheet=await doc.getPage(1);
        const text=[];
        let rtl=[];
        for (const item of (await sheet.getTextContent()).items) {
          if (item.dir==='rtl') rtl.push(item.str);
          else { text.push(...rtl.reverse(),item.str); rtl=[]; }
        }
        // Chromium emits contextual glyphs as separate runs in visual order.
        text.push(...rtl.reverse());
        return text.join(' ');
      } finally { await task.destroy(); }
    }""", base64.b64encode(pdf).decode("ascii"))
    # PDF.js splits font runs at combining marks, even within a word.
    return unicodedata.normalize("NFKC", "".join(extracted.split()))


def open_setup(page):
    page.locator("#editor-tab-setup").click()
    page.locator("#build-panel").evaluate("panel=>panel.open=true")
    page.get_by_text("Build options",exact=True).evaluate_all("nodes=>nodes.forEach(node=>node.parentElement.open=true)")


with worker() as (url, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    ctx = browser.new_context()
    sign_in(ctx, url, db, "multilingual-test")
    subscribe(db, "multilingual-test")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    french = {"Summary":"Profil", "Experience":"Expérience", "Education":"Formation", "Core Competencies":"Compétences",
              "Tech stack":"Technologies", "Key Highlights":"Points forts"}
    arabic = ["أتقدم إليكم للعمل ضمن فريق تحليل البيانات.",
              "استخدمت لغة SQL للتحقق من سجلات المبيعات ومراجعة التقارير مع فريق العمل.",
              "يسعدني أن أناقش معكم خبرتي في تحليل البيانات."]

    def generate(route):
        body = route.request.post_data_json
        if body["kind"] == "build_timing":
            route.fulfill(json={"ok":True})
        elif body["kind"] == "resume_import":
            route.fulfill(json={"plan":None})
        elif body["kind"] == "translate":
            assert body["language"] == "fr"
            route.fulfill(json={"lines":[french.get(line, "Analyse des données") for line in body["lines"]]})
        else:
            assert body["kind"] == "cover_letter" and body["language"] == "ar", body["kind"]
            route.fulfill(json={"validated":True,"source":"model","language":"ar","cover_letter":"\n\n".join(arabic),
                                "subject":"طلب توظيف","greeting":"تحية طيبة،","closing":"مع خالص التقدير"})

    page.route("**/api/draft", generate)
    page.goto(url+"/resume-builder")
    page.locator("#guide-full").click()
    page.locator("#editor-tab-edit").click()
    page.locator("#contact-panel").evaluate("panel=>panel.open=true")
    page.locator("#personal input").first.fill("Alex Morgan")
    page.locator("#summary-panel").evaluate("panel=>panel.open=true")
    page.locator("#summary textarea").first.fill("I analyze sales records.")
    open_setup(page)
    picker = page.locator("#output-language")
    expect(picker).to_have_value("")
    picker.select_option("fr")
    page.get_by_role("button", name="Translate current résumé").click()
    expect(page.locator("#sheet .doc[lang=fr]")).to_contain_text("Profil")
    page.locator("#preview-pages").click()
    expect(page.locator("#preview-print")).to_be_enabled(timeout=20000)
    frame = page.frame_locator("#preview-frame")
    expect(frame.locator(".pagedjs_page .doc[lang=fr]").first).to_contain_text("Analyse des données")
    # Print the same paginated DOM that the editor passes to the browser's print dialog.
    printed_html = frame.locator("html").evaluate("""el=>{
      const copy=el.cloneNode(true); copy.querySelectorAll('script').forEach(s=>s.remove()); return copy.outerHTML;
    }""")
    printed = ctx.new_page()
    printed.set_content(printed_html)
    resume_text = pdf_text(page, printed.pdf(prefer_css_page_size=True))
    assert "PROFIL" in resume_text.upper() and "DONNÉES" in resume_text.upper(), resume_text
    printed.close()

    page.goto(url+"/enhance-cv")
    open_setup(page)
    picker.select_option("other")
    code = page.get_by_role("textbox",name="Custom document language code")
    code.fill("fr-CH")
    code.press("Tab")
    expect(picker).to_have_value("fr-CH")
    picker.select_option("fr")
    page.locator("#build-source").select_option("cv")
    page.locator("#cv-text").fill(CV)
    page.locator("#build-job").fill(JOB)
    page.locator("#build-ai").uncheck()
    page.locator("#build").click()
    expect(page.locator("#sheet .doc[lang=fr]")).to_contain_text("Formation",timeout=30000)

    page.goto(url+"/cover-letter")
    if not page.locator("#letter-draft").evaluate("panel=>panel.open"):
        page.locator("#letter-draft summary").first.click()
    expect(page.locator("#letter-language")).to_have_value("en")
    page.locator("#letter-language").select_option("ar")
    page.locator("#cv-text").fill(CV)
    page.locator("#job").fill(JOB)
    page.locator("#generate").click()
    letter = page.locator("#sheet .doc[lang=ar][dir=rtl]")
    expect(letter.locator(".closing")).to_contain_text("التقدير")
    expect(letter.locator(".greeting")).to_have_text("تحية طيبة،")
    expect(letter.locator(".subject")).to_have_text("طلب توظيف")
    cover_text = pdf_text(page, page.pdf(prefer_css_page_size=True))
    assert "التقدير" in cover_text and "البيانات" in cover_text, cover_text
    expect(page.locator("#save-status")).to_contain_text("Saved")
    page.reload()
    expect(page.locator("#letter-language")).to_have_value("ar")
    expect(letter.locator(".closing")).to_contain_text("التقدير")
    assert not errors, errors
    browser.close()
    print("Verified both resume editors, Arabic cover letter, persistence and selectable PDF text.")
