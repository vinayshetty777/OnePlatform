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
    form.locator("input[type=file]").set_input_files({"name":"cv.txt","mimeType":"text/plain","buffer":CV.encode()})
    form.locator("summary").click()
    form.locator("textarea").fill(JOB)
    form.locator("button").click()
    expect(page.locator("#free-result")).to_contain_text("Jane Doe")
    expect(page.locator("#preview-upgrade")).to_be_visible()
    page.reload()
    expect(form).to_be_hidden()
    subscribe(db,"preview-customer")
    page.goto(base+"/enhance-cv")
    expect(page.locator("#sheet")).to_contain_text("Jane Doe")
    with page.expect_download(timeout=60000) as downloaded:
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
    print("Saved preview reopened and mobile PDF downloaded with readable candidate text.")