"""ATS checker end to end: access, bad files, scanned and long PDFs, no job description, live job edits, review that
survives a re-check, add/remove entries, every section editable, keyboard, saving twice, PDF character warning, mobile."""
from common import BASE, OUT  # sets up the Playwright path first
import base64, json
from playwright.sync_api import sync_playwright
from authctx import fresh_context

fails, errors = [], []
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (" | " + detail if detail else "")); fails.append(name) if not ok else None

CV = """Jonas Weber
Data Engineer
jonas.weber@example.com | +49 151 23456789 | Berlin, Germany

Summary
Data engineer with four years of experience building batch and streaming pipelines.

Experience
Data Engineer, Acme Analytics, Berlin
03/2022 – Present
- Built Spark pipelines processing 2 TB a day, cutting run time by 40%

Education
M.Sc. Data Science, TU Munich
10/2018 – 06/2020

Projects
Personal project
Streaming dashboard | Kafka | Spark
Built a real-time dashboard for event data.

Certifications
Databricks Certified Data Engineer Associate, Databricks, 2023

Skills
Python, SQL, Spark, Airflow
"""
JOB = "Senior Data Engineer\nWe are looking for a Data Engineer to build pipelines with Python, SQL, Spark, Kafka and dbt on AWS. Experience with Airflow and Terraform is a plus."

def txt(name, text): return {"name": name, "mimeType": "text/plain", "buffer": text.encode("utf8")}
def choose(page, payload):
    if page.locator("#file-chip").is_visible(): page.locator("#file-clear").click()
    page.locator("#file").set_input_files(payload)
def wait_ready(page): page.wait_for_function("() => !document.getElementById('run').disabled || /err/.test(document.getElementById('status').className)", timeout=30000)
def run(page):
    page.locator("#run").click(); page.wait_for_selector("#results:not([hidden])"); page.wait_for_timeout(250)
def scores(page): return {r.locator(".sys b").inner_text(): int(r.locator(".score").inner_text()) for r in page.locator("#board tr").all()}
def status_of(page, label): return page.locator("#d-checks li", has_text=label).first.locator(".mark").get_attribute("class").split()[-1]

with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge")

    # ---- Signed out ----
    anon = b.new_context().new_page()
    anon.goto(BASE + "/ats-checker")
    check("signed out goes to sign-in and comes back", "next=%2Fats-checker" in anon.url, anon.url)
    anon.context.close()

    # Test files made with the browser: a scanned-looking PDF (text only as an image) and a five-page PDF.
    maker = b.new_page()
    maker.set_content("<canvas id=c width=900 height=400></canvas><script>const x=c.getContext('2d');x.font='40px Arial';x.fillText('Jonas Weber',40,80);x.fillText('Data Engineer',40,140);</script>")
    img = maker.evaluate("document.getElementById('c').toDataURL()")
    maker.set_content(f"<img src='{img}' style='width:700px'>"); maker.pdf(path=str(OUT / "scanned.pdf"), format="A4")
    maker.set_content("".join(f"<p style='page-break-after:always'>Page {i} " + "text " * 50 + "</p>" for i in range(5))); maker.pdf(path=str(OUT / "five-pages.pdf"), format="A4")
    maker.close()

    ctx = fresh_context(b, viewport={"width": 1360, "height": 1000}); page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    # The bad job link below is refused by the server on purpose (400); any other failed request counts.
    page.on("response", lambda r: errors.append(f"HTTP {r.status} {r.url}") if r.status >= 400 and "/api/job-text" not in r.url and "favicon" not in r.url else None)
    page.on("dialog", lambda d: d.accept())
    page.goto(BASE + "/ats-checker"); page.wait_for_selector("#drop")

    # ---- Bad files ----
    choose(page, {"name": "photo.png", "mimeType": "image/png", "buffer": base64.b64decode(img.split(",")[1])}); wait_ready(page)
    check("wrong file type explained", "PDF, DOCX or TXT" in page.locator("#status").inner_text() and page.locator("#run").is_disabled(), page.locator("#status").inner_text())
    choose(page, txt("empty.txt", "")); wait_ready(page)
    check("empty file explained", "non-empty" in page.locator("#status").inner_text(), page.locator("#status").inner_text())
    choose(page, str(OUT / "five-pages.pdf")); wait_ready(page)
    check("long PDF explained", "up to 4 pages" in page.locator("#status").inner_text(), page.locator("#status").inner_text())
    page.locator("#job-link").fill("not a link"); page.locator("#job-fetch").click(); page.wait_for_timeout(800)
    check("bad job link explained", "https" in page.locator("#job-link-status").inner_text(), page.locator("#job-link-status").inner_text())
    page.locator("#use-current").click(); page.wait_for_timeout(800)
    check("no saved résumé explained", "No résumé saved" in page.locator("#status").inner_text() or "Current résumé" in page.locator("#file-name").inner_text(), page.locator("#status").inner_text())

    # ---- Scanned PDF ----
    choose(page, str(OUT / "scanned.pdf")); wait_ready(page)
    if not page.locator("#run").is_disabled():
        run(page)
        check("scanned PDF: text cannot be read", status_of(page, "Text can be read") == "fail")
        check("scanned PDF: scores capped", max(scores(page).values()) <= 15, str(scores(page)))
        page.locator("#build").click(); page.wait_for_timeout(300)
        check("scanned PDF: no empty rebuild", page.locator("#after").is_hidden() and "no readable text" in page.locator("#build-blocked").inner_text())
    else:
        check("scanned PDF: explained on upload", "text" in page.locator("#status").inner_text().lower(), page.locator("#status").inner_text())

    # ---- Same file twice after removing it ----
    choose(page, txt("Jonas-Weber-CV.txt", CV)); wait_ready(page)
    page.locator("#file-clear").click(); page.locator("#file").set_input_files(txt("Jonas-Weber-CV.txt", CV)); wait_ready(page)
    check("same file can be chosen again", not page.locator("#run").is_disabled())

    # ---- No job description, then a job description typed afterwards ----
    page.locator("#job").fill(""); run(page)
    check("without a job: keyword box hidden and keywords skipped", page.locator("#kw-box").is_hidden() and status_of(page, "Job keywords") == "skip")
    before = scores(page)["Workday"]
    page.locator("#job").fill(JOB); page.wait_for_timeout(900)
    check("typing a job afterwards updates the results", page.locator("#kw-box").is_visible() and status_of(page, "Job keywords") != "skip", f"Workday {before} → {scores(page)['Workday']}")

    # ---- Every section editable; edits survive a re-check ----
    labels = page.locator("#review-body .ritem-head span").all_inner_texts()
    check("review shows projects and certifications", any("projects" in l.lower() for l in labels) and any("certifications" in l.lower() for l in labels), str(labels))
    check("education end date editable", page.locator("#review-body [data-path$='.end']").count() >= 2)
    page.locator("#review-body input[data-path='personal.headline']").fill("Senior Data Engineer"); page.wait_for_timeout(600)
    run(page)
    check("re-check keeps the review edits", page.locator("#review-body input[data-path='personal.headline']").input_value() == "Senior Data Engineer")
    page.locator("#review-body button", has_text="Add a job we missed").click()
    page.keyboard.type("Junior Data Analyst")
    jobs_before = page.locator("#review-body .ritem-head span").filter(has_text="Job ").count()
    page.locator("#review-body [data-path$='.company']").last.fill("Globex"); page.wait_for_timeout(700)
    check("added job shows in the preview", "Junior Data Analyst" in page.locator("#p-jobs").inner_text() and "Globex" in page.locator("#p-jobs").inner_text(), page.locator("#p-jobs").inner_text()[:160])
    check("added job flagged for its missing start date", "Missing start date" in page.locator("#review-body").inner_text())
    page.locator("#review-body .ritem", has=page.locator("[value='Globex']")).locator("button", has_text="Remove").click() if False else page.locator("#review-body .ritem").filter(has_text="Job 2").locator("button", has_text="Remove").click()
    page.wait_for_timeout(600)
    check("removing a job works", page.locator("#review-body .ritem-head span").filter(has_text="Job ").count() == jobs_before - 1 and "Globex" not in page.locator("#p-jobs").inner_text())

    # ---- Keyboard ----
    page.locator("#board tr").nth(2).locator("button").focus(); page.keyboard.press("Enter"); page.wait_for_timeout(200)
    focused = page.evaluate("document.activeElement.closest('tr')?.className || ''")
    check("keyboard focus stays on the chosen system", focused == "on" and page.locator("#d-name").inner_text().startswith("Lever"), page.locator("#d-name").inner_text())

    # ---- Build, PDF character warning, save twice ----
    page.locator("#review-body input[data-path='personal.name']").fill("Jonas Weber (योनस)"); page.wait_for_timeout(600)
    page.locator("#build").click(); page.wait_for_selector("#after:not([hidden])")
    check("PDF warns about characters it cannot show", "cannot show" in page.locator("#ready-note").inner_text(), page.locator("#ready-note").inner_text())
    page.locator("#review-body input[data-path='personal.name']").fill("Jonas Weber"); page.wait_for_timeout(700)
    check("warning goes away when fixed", "cannot show" not in page.locator("#ready-note").inner_text())
    for _ in range(2):
        page.locator("#save").click(); page.wait_for_url("**/resume-builder?project=*", timeout=15000)
        page.go_back(); page.wait_for_selector("#drop")
        page.locator("#file").set_input_files(txt("Jonas-Weber-CV.txt", CV)); wait_ready(page); run(page)
        page.locator("#build").click(); page.wait_for_selector("#after:not([hidden])")
    names = page.evaluate("async () => (await (await fetch('/api/resume-projects')).json()).projects.map(p => p.name)")
    check("saving twice keeps both versions", "ATS-ready – Jonas-Weber-CV" in names and "ATS-ready – Jonas-Weber-CV (2)" in names, str(names))

    # ---- Mobile ----
    page.set_viewport_size({"width": 390, "height": 860}); page.wait_for_timeout(300)
    overflow = page.evaluate("() => document.documentElement.scrollWidth - innerWidth")
    check("mobile: no sideways scroll with the review open", overflow <= 1, str(overflow))
    check("no page or console errors", not errors, "; ".join(errors[:3]))
    b.close()
print("ATS E2E TEST " + ("PASSED" if not fails else "FAILED")); print("FAILURES: " + ", ".join(fails)) if fails else None
