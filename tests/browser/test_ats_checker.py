"""ATS checker: clean PDF, two-column PDF and a messy DOCX; per-system scores, parse preview, keywords, ATS-ready version."""
from common import BASE, OUT  # sets up the Playwright path first
import zipfile, html, pathlib
from playwright.sync_api import sync_playwright
from authctx import fresh_context

fails, errors = [], []
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (" | " + detail if detail else "")); fails.append(name) if not ok else None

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
    return {r.locator(".sys b").inner_text(): int(r.locator(".score").inner_text()) for r in rows}
def check_status(page, label):
    item = page.locator("#d-checks li", has_text=label).first
    return item.locator(".mark").get_attribute("class").split()[-1], item.inner_text().replace("\n", " ")
def run_check(page, path):
    page.locator("#file-clear").click() if page.locator("#file-chip").is_visible() else None
    page.locator("#file").set_input_files(str(path))
    page.wait_for_function("() => !document.getElementById('run').disabled", timeout=30000)
    page.locator("#run").click(); page.wait_for_selector("#results:not([hidden])"); page.wait_for_timeout(300)

with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge")
    maker = b.new_page()
    clean_pdf, two_pdf, messy = OUT / "Jonas-Weber-CV.pdf", OUT / "Jonas-Weber-two-column.pdf", OUT / "resume.docx"
    maker.set_content(CLEAN); maker.pdf(path=str(clean_pdf), format="A4")
    maker.set_content(TWO_COL); maker.pdf(path=str(two_pdf), format="A4")
    messy_docx(messy); maker.close()

    ctx = fresh_context(b, viewport={"width": 1360, "height": 1000}); page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(BASE + "/home"); page.wait_for_load_state()
    check("home has the ATS checker tile", page.locator("a.tool[href='/ats-checker']").count() == 1)
    check("menu links to the ATS checker", page.locator("#op-main-menu a[href='/ats-checker']").count() == 1)
    page.goto(BASE + "/ats-checker"); page.wait_for_selector("#drop")

    # ---- Clean PDF with a job description ----
    page.locator("#job").fill(JOB)
    run_check(page, clean_pdf)
    s_clean = scores(page)
    print("   clean:", s_clean)
    check("ten systems scored", len(s_clean) == 10)
    check("clean CV scores well everywhere", min(s_clean.values()) >= 65, str(min(s_clean.values())))
    check("parse preview reads name, email and jobs", "Jonas Weber" in page.locator("#p-contact").inner_text() and "jonas.weber@example.com" in page.locator("#p-contact").inner_text()
          and "Acme Analytics" in page.locator("#p-jobs").inner_text() and "03/2022" in page.locator("#p-jobs").inner_text(), page.locator("#p-jobs").inner_text()[:160])
    check("keywords box lists missing dbt", page.locator("#kw button.chip", has_text="dbt").count() == 1)
    status, text = check_status(page, "Single-column layout"); check("clean PDF: single column", status == "pass", text)
    page.locator("#board tr", has_text="Workday").locator("button").click()
    check("Workday format note on PDF", check_status(page, "File type")[0] == "warn")
    check("Workday notes shown", "Autofill" in page.locator("#d-notes").inner_text())

    # ---- Two-column PDF ----
    run_check(page, two_pdf)
    status, text = check_status(page, "Single-column layout"); check("two columns detected", status == "fail" and "two columns" in text, text)
    s_two = scores(page)
    check("two-column scores lower in Workday than the clean CV", s_two["Workday"] < s_clean["Workday"], f"{s_two['Workday']} vs {s_clean['Workday']}")

    # ---- Messy DOCX ----
    run_check(page, messy)
    s_messy = scores(page)
    print("   messy:", s_messy)
    for label, want, words in [("Single-column layout", "fail", "tables"), ("Contact details in the body", "fail", "header or footer"),
                               ("Dates in the job history", "warn", "only the year"), ("Images and icons", "warn", "icon"), ("File name", "warn", "resume.docx")]:
        status, text = check_status(page, label); check("messy: " + label, status == want and words in text, text[:140])
    check("strict systems score lower than lenient ones", s_messy["Oracle Taleo"] < s_messy["Greenhouse"] and s_messy["Workday"] < s_messy["Ashby"], str(s_messy))
    check("fix-first list ranks problems with points", page.locator("#d-first li .pts").count() >= 3)

    # ---- ATS-ready version (with a confirmed keyword) ----
    page.locator("#job").fill(JOB); page.locator("#run").click(); page.wait_for_timeout(300)
    page.locator("#kw button.chip", has_text="dbt").click()
    check("keyword marked as added", "added" in page.locator("#kw button.chip", has_text="dbt").get_attribute("class"))
    page.locator("#build").click(); page.wait_for_selector("#after:not([hidden])")
    rows = {r.locator("td").nth(0).inner_text(): (int(r.locator("td").nth(1).inner_text()), int(r.locator("td").nth(2).inner_text())) for r in page.locator("#compare tr").all()}
    print("   before/after:", rows)
    check("ATS-ready version scores higher everywhere, most in strict systems", all(a > b for b, a in rows.values()) and rows["Oracle Taleo"][1] - rows["Oracle Taleo"][0] > rows["Greenhouse"][1] - rows["Greenhouse"][0], str(rows))
    changes = page.locator("#changes").inner_text()
    check("changes explained", "tables" in changes and "header" in changes and "dbt" in changes, changes[:300])
    with page.expect_download() as dl:
        page.locator("#download").click()
    check("download is a DOCX", dl.value.suggested_filename.endswith(".docx") and zipfile.is_zipfile(dl.value.path()), dl.value.suggested_filename)
    page.screenshot(path=str(OUT / "ats_checker.png"), full_page=True)
    page.locator("#save").click(); page.wait_for_url("**/resume-builder?project=*", timeout=15000)
    check("saved and opened in the builder", "ATS-ready" in page.url)

    # ---- Interleaved two-column PDF that starts with "RESUME" (Canva-style: text stored row by row across columns) ----
    left = ["RESUME", "Jonas Weber", "Data Engineer", "jonas.weber@example.com", "+49 151 23456789", "Berlin, Germany", "Skills", "Python", "SQL", "Spark", "Airflow", "Kafka", "Languages", "English (C1)", "German (B2)"]
    right = ["Summary", "Data engineer with four years of experience building pipelines.", "Experience", "Data Engineer, Acme Analytics, Berlin", "03/2022 – Present",
             "- Built Spark pipelines processing 2 TB a day", "- Migrated 120 Airflow jobs to Databricks", "Junior Data Analyst, Globex, Munich", "07/2020 – 02/2022",
             "- Automated weekly SQL reports for 15 teams", "Education", "M.Sc. Data Science, TU Munich", "10/2018 – 06/2020"]
    rows_html = "".join(
        (f'<div style="position:absolute;left:40px;top:{40 + i * 24}px;font:11pt Arial">{html.escape(left[i])}</div>' if i < len(left) else "") +
        (f'<div style="position:absolute;left:300px;top:{40 + i * 24}px;font:11pt Arial;width:440px">{html.escape(right[i])}</div>' if i < len(right) else "")
        for i in range(max(len(left), len(right))))
    inter = OUT / "Jonas-Weber-canva.pdf"
    maker = b.new_page(); maker.set_content(f"<html><body style='margin:0'>{rows_html}</body></html>"); maker.pdf(path=str(inter), format="A4"); maker.close()
    page.goto(BASE + "/ats-checker"); page.wait_for_selector("#drop")
    page.locator("#job").fill(JOB)
    run_check(page, inter)
    contact = page.locator("#p-contact").inner_text()
    check("interleaved PDF: name is not RESUME", "Jonas Weber" in contact and "RESUME" not in contact, contact.replace("\n", " ")[:120])
    jobs_text = page.locator("#p-jobs").inner_text()
    check("interleaved PDF: both jobs read with companies and dates", "Acme Analytics" in jobs_text and "Globex" in jobs_text and "07/2020" in jobs_text and "incomplete" not in jobs_text, jobs_text.replace("\n", " ")[:200])
    bullets = page.locator("#review-body textarea[data-path$='.bullets']").first.input_value()
    skills_box = page.locator("#review-body textarea[data-path$='.text']").first.input_value()
    check("interleaved PDF: skills not mixed into jobs", "Kafka" not in bullets and "Built Spark pipelines" in bullets and "Kafka" in skills_box, repr(bullets[:120]) + " | skills " + repr(skills_box[:60]))

    # ---- Review step and opt-in headline ----
    check("review form shows the headline", page.locator("#review-body input[data-path='personal.headline']").input_value() == "Data Engineer")
    check("detected export headline is visible for review", page.locator("#target-title").input_value()=="Senior Data Engineer")
    page.locator("#review-body input[data-path='personal.location']").fill("Berlin, Germany (open to remote)")
    page.locator("#review-body input[data-path='personal.name']").fill("")
    page.wait_for_timeout(700)
    check("empty name is flagged", "No name found" in page.locator("#review-body").inner_text())
    check("parse preview follows the edit", "Not found" in page.locator("#p-contact dd").first.inner_text())
    page.locator("#review-body input[data-path='personal.name']").fill("Jonas Weber"); page.wait_for_timeout(700)
    page.locator("#build").click(); page.wait_for_selector("#after:not([hidden])")
    with page.expect_download() as dl:
        page.locator("#download").click()
    with zipfile.ZipFile(dl.value.path()) as z:
        xml = z.read("word/document.xml").decode("utf8")
    check("posting headline and original experience titles exported", ">Senior Data Engineer<" in xml and ">Data Engineer<" in xml and ">Junior Data Analyst<" in xml)
    check("review edit used in the DOCX", "open to remote" in xml)
    check("no generated summary unless chosen", "written from" not in page.locator("#changes").inner_text().lower())

    # ---- Edits made after building are in both downloads; DOCX and PDF are tidy ----
    page.locator("#review-body input[data-path='personal.headline']").fill("Data Engineer (Spark, Databricks)")
    page.wait_for_function("() => /Up to date/.test(document.getElementById('ready-note').textContent)", timeout=5000)
    page.wait_for_timeout(700)
    with page.expect_download() as dl:
        page.locator("#download").click()
    with zipfile.ZipFile(dl.value.path()) as z:
        xml = z.read("word/document.xml").decode("utf8"); styles_xml = z.read("word/styles.xml").decode("utf8")
    import re as _re
    check("DOCX uses the Centred template's serif (Cambria)", 'w:ascii="Cambria"' in styles_xml)
    check("DOCX name in capitals and headline in the template green", ">JONAS WEBER<" in xml and "1F5C3A" in xml)
    paras = ["".join(_re.findall(r"<w:t[^>]*>([^<]*)</w:t>", p_)) for p_ in _re.findall(r"<w:p[ >].*?</w:p>", xml, _re.S)]
    check("DOCX has the edit made after building", "Data Engineer (Spark, Databricks)" in paras, str(paras[:3]))
    headings = [t for t in paras if t in ("SUMMARY", "EXPERIENCE", "EDUCATION", "SKILLS", "LANGUAGES")]
    check("DOCX sections in standard order", headings == ["SUMMARY", "EXPERIENCE", "EDUCATION", "SKILLS", "LANGUAGES"], str(headings))
    check("DOCX skills on one line", any(t.startswith("Python, SQL, Spark") for t in paras), str([t for t in paras if "Python" in t]))
    check("DOCX languages read as in the Centred template", "English – C1" in paras, str([t for t in paras if "English" in t]))
    check("DOCX contact line has the location", any("Berlin" in t and "@" in t for t in paras), str(paras[2:3]))
    with page.expect_download() as dl:
        page.locator("#download-pdf").click()
    pdf_path = dl.value.path()
    check("PDF downloaded with the CV name", dl.value.suggested_filename == "Jonas-Weber-CV.pdf", dl.value.suggested_filename)
    import base64
    pdf_text = page.evaluate("""async (b64) => {
      const pdfjs = await import('/cv-assets/pdf.js'); pdfjs.GlobalWorkerOptions.workerSrc = '/cv-assets/pdf-worker.js';
      const data = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      const pdf = await pdfjs.getDocument({data, isEvalSupported: false}).promise; let out = '';
      for (let i = 1; i <= pdf.numPages; i++) out += (await (await pdf.getPage(i)).getTextContent()).items.map(x => x.str).join(' ') + '\\n';
      return out; }""", base64.b64encode(open(pdf_path, "rb").read()).decode())
    check("PDF is readable text with the edit", "Data Engineer (Spark, Databricks)" in pdf_text and "Acme Analytics" in pdf_text and "03/2022 - Present" in pdf_text, pdf_text[:200])
    check("PDF sections in standard order", pdf_text.index("EXPERIENCE") < pdf_text.index("EDUCATION") < pdf_text.index("SKILLS"))
    # The uploaded PDF version checks out as well as the DOCX.
    page.goto(BASE + "/ats-checker"); page.wait_for_selector("#drop"); page.locator("#job").fill(JOB)
    run_check(page, pathlib.Path(pdf_path).replace(OUT / "Jonas-Weber-CV-ats.pdf"))
    s_ready = scores(page)
    check("the generated PDF scores well when checked again", min(s_ready.values()) >= 80, str(s_ready))

    # ---- History and mobile ----
    page.goto(BASE + "/ats-checker"); page.wait_for_selector("#drop")
    check("recent checks listed", page.locator("#history-list li").count() >= 3)
    page.set_viewport_size({"width": 390, "height": 860}); page.wait_for_timeout(300)
    overflow = page.evaluate("() => document.documentElement.scrollWidth - innerWidth")
    check("mobile has no sideways scroll", overflow <= 1, str(overflow))
    check("no page errors", not errors, "; ".join(errors[:3]))
    b.close()
print("ATS CHECKER TEST " + ("PASSED" if not fails else "FAILED")); print("FAILURES: " + ", ".join(fails)) if fails else None
