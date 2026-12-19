"""Exercise a free build, paid handoff and direct PDF on a phone-sized viewport."""
from ats_fixture import worker, sign_in, subscribe
from common import CV, JOB, OUT
from playwright.sync_api import sync_playwright, expect
import base64, json, sqlite3
from contextlib import closing

with worker(india_upi=True) as (base, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    context = browser.new_context(viewport={"width":390,"height":844})
    sign_in(context,base,db,"preview-customer")
    page = context.new_page()
    page.goto(base+"/enhance-cv")
    form=page.locator("#preview-build")
    form.locator("input[type=file]").set_input_files({"name":"cv.txt","mimeType":"text/plain","buffer":CV.replace("jane@example.com","jane@example.com | (512) 555-0147").encode()})
    form.locator("textarea").fill(JOB)
    form.locator("button[type=submit]").click()
    canvas=page.locator("#free-result canvas")
    expect(canvas).to_be_visible(timeout=30000)
    assert "jane doe" in canvas.get_attribute("aria-label").lower()
    assert canvas.evaluate("""c=>{
      const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      let ink=0;
      for(let i=0;i<pixels.length;i+=4) if(pixels[i]<150 && pixels[i+3]) ink++;
      return ink>10000 && c.width>1400 && c.height>c.width && c.getBoundingClientRect().right<=innerWidth;
    }""")
    expect(page.locator("#free-result a[download],#download-pdf,#download-docx,iframe.preview-measure,object,embed")).to_have_count(0)
    expect(page.locator("#preview-upgrade")).to_have_attribute("href","/plans")
    expect(page.locator(".preview-pass")).to_contain_text("PDF or Word")
    expect(page.locator(".preview-pass")).to_contain_text("for 1 week")
    expect(page.locator(".preview-pass")).to_contain_text("no automatic renewal")
    assert page.locator("#preview-upgrade").evaluate("a=>a.getBoundingClientRect().right<=innerWidth")
    assert page.evaluate("async()=> (await fetch('/api/studio/resume-preview')).status")==402
    assert "document" not in page.evaluate("async()=> (await fetch('/api/resume-preview')).json()")
    page.screenshot(path=OUT / "free-pdf-mobile.jpg")
    page.locator("#preview-zoom").select_option("200")
    assert page.locator("#preview-viewport").evaluate("el=>el.scrollWidth>el.clientWidth && document.documentElement.scrollWidth<=innerWidth")
    page.emulate_media(media="print")
    expect(canvas).to_be_hidden()
    page.emulate_media(media="screen")
    expect(page.locator("#preview-upgrade")).to_be_visible()
    page.reload()
    expect(form).to_be_hidden()
    expect(page.locator("#preview-limit")).to_contain_text("used your one free")
    expect(page.locator("#preview-limit a")).to_have_attribute("href","/plans")
    expect(canvas).to_be_visible(timeout=30000)
    page.set_viewport_size({"width":1366,"height":920})
    page.screenshot(path=OUT / "free-pdf-desktop.jpg")
    page.set_viewport_size({"width":390,"height":844})
    page.locator("#preview-upgrade").click()
    expect(page.locator("#preview-benefit")).to_be_visible()
    expect(page.locator("#offers article").first).to_contain_text("1 week")
    order_id=subscribe(db,"preview-customer")
    assert page.evaluate("async()=> (await fetch('/api/studio/resume-preview')).json()")["document"]["personal"]["name"]=="Jane Doe"
    page.goto(base+"/plans?order="+order_id)
    saved=page.get_by_role("link",name="Open my saved résumé")
    expect(saved).to_have_attribute("href","/enhance-cv")
    saved.click()
    expect(page.locator("#sheet")).to_contain_text("Jane Doe", ignore_case=True)
    assert page.locator("#sheet").evaluate("el=>el.getBoundingClientRect().width <= innerWidth")
    page.locator("#editor-tab-edit").click()
    page.locator("#summary-panel").evaluate("panel=>panel.open=true")
    wrap_text="I like reviewing reporting workflows and checking data quality in Tableau before sharing the final numbers by 40+ teams across different locations."
    page.locator("#summary textarea").fill(wrap_text)

    with page.expect_download(timeout=60000) as downloaded:
        page.locator("#download-menu").click()
        page.locator("#download-pdf").click()
    data=base64.b64encode(downloaded.value.path().read_bytes()).decode()
    text=page.evaluate("""async data=>{
      const pdfjs=await import('/cv-assets/pdf.js');
      pdfjs.GlobalWorkerOptions.workerSrc='/cv-assets/pdf-worker.js';
      const pdf=await pdfjs.getDocument({data:Uint8Array.from(atob(data),c=>c.charCodeAt(0))}).promise;
      const first=await pdf.getPage(1);
      return (await first.getTextContent()).items.map(x=>x.str).join(' ');
    }""", data)
    assert "jane doe" in text.lower(), text
    assert "(512) 555-0147" in text, text
    assert " ".join(wrap_text.split()) in " ".join(text.split()), text
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("UPDATE prepaid_orders SET refunded=? WHERE id=?", (1,order_id))
    if not page.locator("#download-pdf").is_visible():
        page.locator("#download-menu").click()
    page.locator("#download-pdf").click()
    expect(page.locator("#notice")).to_contain_text("require an active Pro pass")
    print("Free PDF visible, zoomable and print-blocked. Upgrade exported the saved CV. Lapsed access blocked.")
    # Upload the exported PDF as a different free customer, then exercise a saved two-page layout.
    other=browser.new_context(viewport={"width":390,"height":844})
    sign_in(other,base,db,"second-preview")
    second=other.new_page()
    second.goto(base+"/enhance-cv")
    other_form=second.locator("#preview-build")
    other_form.locator("input[type=file]").set_input_files({
        "name":"cv.pdf","mimeType":"application/pdf","buffer":base64.b64decode(data)})
    other_form.locator("textarea").fill(JOB)
    other_form.locator("button[type=submit]").click()
    rendered=second.locator("#free-result canvas")
    expect(rendered).to_be_visible(timeout=30000)
    assert "jane doe" in rendered.get_attribute("aria-label").lower()

    from hashlib import sha256
    key=sha256(b"second-preview").hexdigest()
    with closing(sqlite3.connect(db)) as conn, conn:
        saved=json.loads(conn.execute("SELECT body FROM resume_previews WHERE account_key=?",(key,)).fetchone()[0])
        saved["settings"]["pages"]=2
        saved["pageBreakBefore"]=next(s["id"] for s in saved["sections"] if s["type"]=="education")
        conn.execute("UPDATE resume_previews SET body=? WHERE account_key=?",(json.dumps(saved),key))
    second.route("**/cv-assets/jspdf.js",lambda route: route.abort(),times=1)
    second.reload()
    second.locator("#preview-retry").click(timeout=15000)
    expect(second.locator("#preview-count")).to_have_text("Page 1 of 2",timeout=30000)
    second.locator("#preview-next").click()
    expect(second.locator("#preview-count")).to_have_text("Page 2 of 2")
    assert "education" in rendered.get_attribute("aria-label").lower()
    second.locator("#preview-prev").click()
    expect(second.locator("#preview-count")).to_have_text("Page 1 of 2")
    print("PDF upload, saved two-page layout, retry and page navigation passed.")

    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO local_pro_grant(slot,user_id) VALUES(1,?)",("second-preview",))
    second.reload()
    expect(second.locator("#sheet")).to_contain_text("Jane Doe", ignore_case=True)
    plan=second.evaluate("async()=> (await fetch('/api/plan')).json()")
    assert plan["plan"]=="pro" and plan["complimentary"]
    assert page.evaluate("async()=> (await fetch('/api/plan')).json()")["plan"]=="free"
    print("Local grant unlocked only the selected account on a non-default preview port.")
