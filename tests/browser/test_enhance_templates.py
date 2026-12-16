"""Choose a design before upload, on an uploaded PDF and on a saved build."""
from io import BytesIO
from reportlab.pdfgen.canvas import Canvas
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect

def fixture(name):
    stream = BytesIO()
    pdf = Canvas(stream, pagesize=(595, 842))
    for n, line in enumerate([name,"Data Engineer","data@example.org","Summary",
            "Data engineer building SQL reporting for analytics teams.","Experience",
            "Data Engineer, Example Systems, Berlin","2021 - 2024",
            "Built data pipelines for daily sales reports.","Skills","SQL, Python, Tableau"]):
        pdf.drawString(48, 797-n*22, line)
    pdf.save()
    return {"name":"example.pdf","mimeType":"application/pdf","buffer":stream.getvalue()}

def choose(page, button, template, name=None):
    page.locator(button).click()
    expect(page.locator("#gallery button")).to_have_count(28)
    if name:
        expect(page.locator("#layout-paper")).to_contain_text(name, ignore_case=True)
    page.locator('#gallery button[value="'+template+'"]').click()
    expect(page.locator("#layout-paper .tpl-"+template)).to_have_count(1)
    page.locator("#use-layout").click()
    expect(page.locator("#sheet .tpl-"+template)).to_have_count(1)
    expect(page.locator("#build-layout")).to_have_value(template)

with worker() as (base,db), sync_playwright() as pw:
    browser=pw.chromium.launch(channel="msedge")
    for width in [1366,390]:
        ctx=browser.new_context(viewport={"width":width,"height":844})
        user="template-"+str(width)
        sign_in(ctx,base,db,user)
        subscribe(db,user)
        page=ctx.new_page()
        page.set_default_timeout(12000)
        errors=[]
        page.on("pageerror",lambda e: errors.append(str(e)))
        page.goto(base+"/enhance-cv")
        page.wait_for_selector("#sheet .doc")
        expect(page.locator("#build-options")).not_to_have_attribute("open","")
        choose(page,"#view-layout","modern")
        page.locator("#cv-file").set_input_files(fixture("Jamie Rivers"))
        expect(page.locator("#sheet .tpl-modern")).to_contain_text("Jamie Rivers",ignore_case=True,timeout=20000)
        choose(page,"#view-layout","sidebar","Jamie Rivers")
        page.locator("#build-job").fill("Data Engineer\nBuild and maintain SQL and Python pipelines for an analytics team in Berlin.")
        page.locator("#build-options > summary").click()
        page.locator("#build-ai").uncheck()
        page.locator("#build").click()
        expect(page.locator("#build-status")).to_contain_text("Saved as project",timeout=45000)
        expect(page.locator("#sheet .tpl-sidebar")).to_contain_text("Jamie Rivers",ignore_case=True)
        project=page.locator("#project-name").input_value()
        assert project
        before=page.evaluate("async n=>(await (await fetch('/api/resume-projects?name='+encodeURIComponent(n))).json()).document",project)
        with page.expect_response(lambda r: "/api/resume-projects?" in r.url and r.request.method=="PUT" and '"template":"classic"' in (r.request.post_data or "")):
            choose(page,"#preview-layout","classic","Jamie Rivers")
        expect(page.locator("#built-template")).to_have_text("Classic")
        page.locator("#preview-pages").click()
        expect(page.frame_locator("#preview-frame").locator(".pagedjs_page .tpl-classic").first).to_be_visible(timeout=30000)
        page.locator("#preview-close").click()
        after=page.evaluate("async n=>(await (await fetch('/api/resume-projects?name='+encodeURIComponent(n))).json()).document",project)
        assert before["template"]=="sidebar" and after["template"]=="classic"
        for field in ["personal","summary","sections","builtFor"]:
            assert before[field]==after[field],field
        page.reload()
        expect(page.locator("#sheet .tpl-classic")).to_contain_text("Jamie Rivers",ignore_case=True)
        page.locator("#editor-tab-setup").click()
        if not page.locator("#build-panel").evaluate("n=>n.open"):
            page.locator("#build-panel > summary").click()
        page.locator("#cv-file").set_input_files(fixture("Taylor Woods"))
        expect(page.locator("#sheet")).to_contain_text("Taylor Woods",ignore_case=True)
        choose(page,"#view-layout","minimal","Taylor Woods")
        original=page.evaluate("async n=>(await (await fetch('/api/resume-projects?name='+encodeURIComponent(n))).json())",project)
        assert original["layout"]=="classic" and "Taylor Woods" not in original["cv"]
        assert not errors,errors
        print("PASS",width,"PDF upload, build, template switch, saved content, reload and replacement")
        ctx.close()
    browser.close()
