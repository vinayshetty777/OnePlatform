"""Exercise a free build, paid handoff and direct PDF on a phone-sized viewport."""
from ats_fixture import worker, sign_in, subscribe
from common import CV, JOB
from playwright.sync_api import sync_playwright, expect
import base64

with worker() as (base, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    context = browser.new_context(viewport={"width":390,"height":844})
    sign_in(context,base,db,"preview-customer")
    page = context.new_page()
    page.goto(base+"/enhance-cv")
    form=page.locator("#preview-build")
    form.locator("input[type=file]").set_input_files({"name":"cv.txt","mimeType":"text/plain","buffer":CV.replace("jane@example.com","jane@example.com | (512) 555-0147").encode()})
    form.locator("textarea").fill(JOB)
    form.locator("button[type=submit]").click()
    # The free preview shows the tailored résumé as paginated PDF-style pages in a frame.
    expect(page.frame_locator("#free-result iframe").locator(".pagedjs_page").first).to_contain_text("Jane Doe")
    assert page.locator("#free-result iframe").evaluate("el=>el.getBoundingClientRect().width <= innerWidth")
    expect(page.locator("#preview-upgrade")).to_be_visible()
    page.reload()
    expect(form).to_be_hidden()
    subscribe(db,"preview-customer")
    page.goto(base+"/enhance-cv")
    expect(page.locator("#sheet")).to_contain_text("Jane Doe")
    assert page.locator("#sheet").evaluate("el=>el.getBoundingClientRect().width <= innerWidth")
    page.locator("#editor-tab-edit").click()
    page.locator("#summary-panel").evaluate("panel=>panel.open=true")
    wrap_text="I like reviewing reporting workflows and checking data quality in Tableau before sharing the final numbers by 40+ teams across different locations."
    page.locator("#summary textarea").fill(wrap_text)

    with page.expect_download(timeout=60000) as downloaded:
        page.get_by_text("Download",exact=True).click()
        page.locator("#download-pdf").click()
    data=base64.b64encode(downloaded.value.path().read_bytes()).decode()
    text=page.evaluate("""async data=>{
      const pdfjs=await import('/cv-assets/pdf.js');
      pdfjs.GlobalWorkerOptions.workerSrc='/cv-assets/pdf-worker.js';
      const pdf=await pdfjs.getDocument({data:Uint8Array.from(atob(data),c=>c.charCodeAt(0))}).promise;
      const first=await pdf.getPage(1);
      return (await first.getTextContent()).items.map(x=>x.str).join(' ');
    }""", data)
    assert "Jane Doe" in text, text
    assert "(512) 555-0147" in text, text
    assert " ".join(wrap_text.split()) in " ".join(text.split()), text
    print("Saved preview reopened and mobile PDF downloaded with readable candidate text.")