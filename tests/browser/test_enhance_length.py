"""Exercise both requested output lengths with real uploaded and printed PDFs."""
from common import JOB
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect
import html
import os
from pathlib import Path
import re
import zipfile


def count_pages(pdf):
    return len(re.findall(rb"/Type\s*/Page\b", pdf))


def source_pdf(browser, pages):
    preview = browser.new_page()
    outcomes = [
        "Built SQL reconciliation checks for settlement data and documented ownership of failed records before the daily finance close.",
        "Compared Python transformation output against the source ledger and shared discrepancies with analysts before releasing reports.",
        "Diagnosed a streaming delay by tracing Kafka offsets across ingestion checkpoints and measuring the lag at each stage.",
        "Verified release candidates against archived records and reviewed unexpected changes with the product and operations teams.",
        "Wrote regression checks for missing dates and conflicting identifiers in historical records used by financial reporting.",
        "Presented pipeline health and data quality findings to stakeholders who prioritized follow-up work for the reporting team.",
    ]
    blocks = ["<h1>Robin Ellis</h1><p>Data Engineer</p><p>robin@example.com | Berlin, Germany</p>",
              "<h2>Summary</h2><p>Data engineer delivering traceable financial reporting with SQL and Python.</p><h2>Experience</h2>"]
    roles = ["Data Engineer, Acme Analytics, Berlin", "Data Analyst, Harbor Services, Berlin"]
    for i, role in enumerate(roles):
        blocks.append("<p>" + role + "<br>" + ["03/2022 – Present","01/2019 – 02/2022"][i] + "</p>")
        for line in outcomes[:6 if pages == 2 else 2]:
            blocks.append("<p>• " + html.escape(line) + "</p>")
    blocks.append(('<section style="break-before:page">' if pages == 2 else "<section>") + "<h2>Projects</h2>")
    for index,name in enumerate(["Settlement Audit","Payments Reconciliation","Sensor Monitoring"][:3 if pages == 2 else 1]):
        blocks.append("<p>PERSONAL PROJECT &nbsp;&nbsp; DATA ENGINEER &nbsp;&nbsp; PYTHON | SQL</p><p>" + name.upper() +
                      "</p><p>Built an internal dashboard that tracks reporting quality and explains daily exceptions to analysts.</p>")
        if pages == 2:
            for line in outcomes[index:index+4]:
                blocks.append("<p>• " + html.escape(line) + "</p>")
    blocks.append("<h2>Education</h2><p>M.Sc. Computer Science, North University</p><p>2016 – 2018</p>"
                  "<h2>Skills</h2><p>SQL, Python, Kafka, Airflow</p></section>")
    preview.set_content("<style>body{font:10pt Arial}p{margin:3px 0}h2{font-size:13pt}</style>"+"".join(blocks))
    pdf = preview.pdf(format="A4", margin={"top":"14mm","bottom":"14mm","left":"14mm","right":"14mm"})
    preview.close()
    assert count_pages(pdf) == pages
    return {"name":"Robin-CV.pdf","mimeType":"application/pdf","buffer":pdf}


def build(page, target):
    page.locator("#build-pages").select_option(str(target))
    page.locator("#build").click()
    expect(page.locator("#build")).to_be_enabled(timeout=90000)
    status = page.locator("#build-status").inner_text()
    assert "project" in status.lower() and "still exceeds" not in status and "Could not" not in status, status
    expect(page.locator("#sheet")).to_contain_text(re.compile("Robin Ellis",re.I))


def verify_pdf(page, target, restored=False):
    page.locator("#preview-pages").click()
    expect(page.locator("#preview-print")).to_be_enabled(timeout=30000)
    frame = page.frame_locator("#preview-frame")
    actual = frame.locator(".pagedjs_page").count()
    assert actual == target, (actual, page.locator("#build-status").inner_text())
    for paper in frame.locator(".pagedjs_page_content").all():
        assert len(paper.inner_text().strip()) > 90, paper.inner_text()
    markup = frame.locator("html").evaluate("""el => {
      const css = [...document.styleSheets].flatMap(s => [...s.cssRules].map(r=>r.cssText)).join(' ');
      return '<style>'+css+'</style>'+document.querySelector('.pagedjs_pages').outerHTML;
    }""")
    printed = page.context.new_page()
    printed.set_content(markup)
    pdf = printed.pdf(prefer_css_page_size=True)
    assert count_pages(pdf) == target
    if os.environ.get("CHECK_PDF_DIR"):
        (Path(os.environ["CHECK_PDF_DIR"]) / ("restored.pdf" if restored else f"length-{target}.pdf")).write_bytes(pdf)
    printed.close()
    page.locator("#preview-close").click()


with worker() as (url, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    page = browser.new_context().new_page()
    sign_in(page.context,url,db,"page-length")
    subscribe(db,"page-length")
    errors, requests = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    def edits(route):
        requests.append(route.request.post_data_json)
        # The Worker retained the source after a proposal failed its checks.
        route.fulfill(json={"edits":[], "keptOriginal":True})
    page.route("**/api/draft",edits)
    for source, target in [(1,2),(2,1)]:
        page.goto(url+"/enhance-cv")
        page.get_by_role("tab", name="Set up", exact=True).click()
        panel = page.locator("#build-panel")
        if not panel.evaluate("el => el.open"):
            panel.locator(":scope > summary").click()
        page.locator("#cv-file").set_input_files(source_pdf(browser,source))
        upload_marker = "Sensor Monitoring" if source == 2 else "Robin Ellis"
        expect(page.locator("#cv-text")).to_have_value(re.compile(upload_marker, re.I))
        if not page.locator("#build-source").is_visible():
            page.locator("#build-options > summary").click()
        page.locator("#build-source").select_option("cv")
        page.locator("#build-job").fill(JOB)
        requests.clear()
        build(page,target)
        expect(page.locator("#build-status")).to_contain_text("Original wording was kept")
        sections = [r for r in requests if r.get("kind") == "section"]
        assert sections and all(("One-page" if target==1 else "Two-page") in r["documentContext"] for r in sections)
        verify_pdf(page,target)
        print(f"Verified {source}-page PDF upload -> {target}-page printed PDF", flush=True)
        with page.expect_download() as downloaded:
            if not page.locator("#download-docx").is_visible():
                page.locator("#download-menu").click()
            page.locator("#download-docx").click()
        if os.environ.get("CHECK_PDF_DIR"):
            downloaded.value.save_as(Path(os.environ["CHECK_PDF_DIR"]) / f"length-{target}.docx")
        if target == 1:
            doc=page.evaluate("""async()=> (await (await fetch('/api/resume-projects?'+
                new URLSearchParams({name:document.querySelector('#project-list').value}))).json()).document""")
            assert doc["lengthChoice"] == "1", ("saved page choice", doc["lengthChoice"])
            assert "sensor monitoring" in doc["sourceCv"].lower(), "the saved project lost its uploaded source"
            if "condensed" in page.locator("#build-status").inner_text().lower():
                assert doc["lengthChanges"]
            if not page.locator("#build-source").is_visible():
                page.locator("#build-options > summary").click()
            page.locator("#build-source").select_option("current")
            build(page,2)
            verify_pdf(page,2,restored=True)
            assert "sensor monitoring" in page.locator("#sheet").inner_text().lower()
        else:
            with zipfile.ZipFile(downloaded.value.path()) as z:
                assert b"<w:pageBreakBefore/>" in z.read("word/document.xml")
    assert not errors, errors
    browser.close()
print("ENHANCE CV PAGE LENGTHS PASSED")
