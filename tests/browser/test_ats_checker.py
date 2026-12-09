"""Score clean and two-column PDFs and a DOCX, then continue with the extracted document."""
from common import OUT  # sets up the Playwright path first
import zipfile, html, re
from playwright.sync_api import sync_playwright, expect
from ats_fixture import worker, sign_in, subscribe

JOBS = """<h2>Experience</h2>
<p><b>Data Engineer, Acme Analytics, Berlin</b><br>03/2022 – Present</p>
<ul><li>Built Spark pipelines processing 2 TB a day, cutting run time by 40%</li><li>Migrated 120 Airflow jobs to Databricks Workflows</li></ul>
<p><b>Junior Data Analyst, Globex, Munich</b><br>07/2020 – 02/2022</p>
<ul><li>Automated weekly SQL reports for 15 teams</li></ul>
<h2>Education</h2><p>M.Sc. Data Science, TU Munich<br>10/2018 – 06/2020</p>
<h2>Skills</h2><p>Python, SQL, Spark, Databricks, Airflow, Kafka</p>
<h2>Languages</h2><p>English (C1), German (B2)</p>"""
CLEAN = f"""<html><body style="font:11pt Arial;margin:40px"><h1 style="font-size:20pt;margin:0">Jonas Weber</h1><p>Data Engineer</p>
<p>jonas.weber@example.com | +49 151 23456789 | Berlin, Germany | linkedin.com/in/jonas-weber</p>
<h2>Summary</h2><p>Data engineer with four years of experience building batch and streaming pipelines.</p>{JOBS}</body></html>"""
TWO_COL = f"""<html><body style="font:10pt Arial;margin:30px;display:grid;grid-template-columns:200px 1fr;gap:40px">
<div><h1 style="font-size:18pt">Jonas Weber</h1><p>jonas.weber@example.com</p><p>+49 151 23456789</p><p>Berlin</p><h2>Skills</h2><p>Python</p><p>SQL</p><p>Spark</p><p>Databricks</p><p>Airflow</p><p>Kafka</p><h2>Languages</h2><p>English</p><p>German</p><p>Interests</p><p>Cycling</p><p>Chess</p></div>
<div><h2>Summary</h2><p>Data engineer with four years of experience building batch and streaming pipelines for analytics teams in Berlin.</p>{JOBS.replace('<h2>Skills</h2><p>Python, SQL, Spark, Databricks, Airflow, Kafka</p>', '').replace('<h2>Languages</h2><p>English (C1), German (B2)</p>', '')}</div></body></html>"""
JOB = """Senior Data Engineer
We are looking for a Data Engineer to build pipelines with Python, SQL, Spark, Kafka and dbt on AWS. Experience with Airflow and Terraform is a plus. You will own our data platform."""

def messy_docx(path):
    w = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
    p = lambda t: f"<w:p><w:r><w:t xml:space=\"preserve\">{html.escape(t)}</w:t></w:r></w:p>"
    cell = lambda inner: f"<w:tc><w:tcPr><w:tcW w:w=\"4500\" w:type=\"dxa\"/></w:tcPr>{inner}</w:tc>"
    body = (p("Jonas Weber") + p("Data Engineer") + p(" Berlin") +
            "<w:tbl><w:tblPr><w:tblW w:w=\"9000\" w:type=\"dxa\"/></w:tblPr><w:tblGrid><w:gridCol w:w=\"4500\"/><w:gridCol w:w=\"4500\"/></w:tblGrid><w:tr>" +
            cell(p("Skills") + p("Python, SQL, Spark, Airflow")) + cell(p("Work History") + p("Data Engineer, Acme Analytics, Berlin") + p("2022 – Present") +
            p("- Built Spark pipelines processing 2 TB a day") + p("Junior Data Analyst, Globex, Munich") + p("2020 – 2022") + p("- Automated SQL reports")) +
            "</w:tr></w:tbl>" + p("Education") + p("M.Sc. Data Science, TU Munich") + p("2018 – 2020"))
    doc = f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document {w}><w:body>{body}<w:sectPr><w:headerReference w:type="default" r:id="rIdH"/></w:sectPr></w:body></w:document>'
    header = f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr {w}>{p("jonas.weber@example.com | +49 151 23456789")}</w:hdr>'
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>')
        z.writestr("_rels/.rels", '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
        z.writestr("word/_rels/document.xml.rels", '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdH" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/></Relationships>')
        z.writestr("word/document.xml", doc); z.writestr("word/header1.xml", header)

def scores(page):
    rows = page.locator("#board tr").all()
    return {r.locator(".score-row b").inner_text(): int(r.locator(".score").inner_text()) for r in rows}
def run_check(page, path):
    page.locator("#file-clear").click() if page.locator("#file-chip").is_visible() else None
    page.locator("#file").set_input_files(str(path))
    expect(page.locator("#run")).to_be_enabled(timeout=30000)
    page.locator("#run").click(); page.wait_for_selector("#results:not([hidden])")

with worker() as (url, db), sync_playwright() as p:
    b = p.chromium.launch(channel="msedge")
    maker = b.new_page()
    clean_pdf, two_pdf, messy = OUT / "Jonas-Weber-CV.pdf", OUT / "Jonas-Weber-two-column.pdf", OUT / "resume.docx"
    maker.set_content(CLEAN); maker.pdf(path=str(clean_pdf), format="A4")
    maker.set_content(TWO_COL); maker.pdf(path=str(two_pdf), format="A4")
    messy_docx(messy); maker.close()

    ctx = b.new_context()
    sign_in(ctx, url, db, "format-check")
    subscribe(db, "format-check")
    page = ctx.new_page()
    page.goto(url + "/ats-checker")
    page.locator("#job").fill(JOB)
    run_check(page, clean_pdf)
    clean = scores(page)
    assert len(clean) == 10 and 0 <= min(clean.values()) <= max(clean.values()) <= 100
    run_check(page, two_pdf)
    assert scores(page)["Workday"] < clean["Workday"]
    run_check(page, messy)
    assert scores(page)["Oracle Taleo"] < scores(page)["Greenhouse"]
    page.locator('#op-main-menu a[href="/enhance-cv"]').click()
    expect(page.locator("#cv-text")).to_have_value(re.compile("Acme Analytics"))
    assert "Jonas Weber" in page.locator("#cv-text").input_value()
    assert page.locator("#build-job").input_value() == JOB
    b.close()
print("ATS FILE FORMAT AND SCORE TEST PASSED")
