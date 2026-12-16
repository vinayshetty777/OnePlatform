"""Import a two-column searchable PDF with positional annotations, then verify both exports."""
import base64
import os
import re
from io import BytesIO
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

from reportlab.pdfgen import canvas
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect


def fixture_pdf():
    buf = BytesIO()
    doc = canvas.Canvas(buf, pagesize=(595, 842))
    def line(x, y, value, size=10, bold=False):
        doc.setFont("Helvetica-Bold" if bold else "Helvetica", size)
        doc.drawString(x, y, value)
    def link(x, y, label, url):
        line(x, y, label)
        doc.linkURL(url, (x, y-2, x+doc.stringWidth(label,"Helvetica",10), y+9), relative=0)
    line(35, 800, "Mohan Kumar Rajanna", 23, True)
    line(300, 800, "Software QA - Engineer", 12)
    line(35, 776, "+91 98765 43210")
    line(145, 776, "mohan@example.invalid")
    line(284, 776, "Benglore, India")
    link(410, 776, "in", "https://www.linkedin.com/in/mohan-example")
    line(35, 735, "SUMMARY", 13, True)
    line(35, 716, "I have overall Four years of experience in software QA.")
    line(35, 702, "My skills include release testing and defect tracking.")
    line(35, 670, "EXPERIENCE", 13, True)
    line(35, 650, "QA Engineer", 11, True)
    link(35, 635, "First Labs, Bangalore | Jan 2023 - Feb 2024", "https://first-employer.example/")
    line(35, 618, "• Designing tests. Regularly update scenarios.")
    line(35, 604, "• Evaluate coverage. Releasing builds.")
    line(35, 590, "• Conducting weekly checks Using Jenkins.")
    line(35, 562, "QA Tester", 11, True)
    link(35, 547, "Second Systems, Bangalore | Jan 2021 - Dec 2022", "https://second-employer.example/")
    line(35, 529, "• Deploying patches. Translating requirements.")
    line(35, 515, "• Testing production releases Using Bugzilla.")
    link(302, 515, "D", "https://drive.google.com/private-file")
    line(35, 485, "Software Tester", 11, True)
    link(35, 470, "Third Studio, Bangalore | Jun 2019 - Dec 2020", "https://third-employer.example/")
    line(35, 451, "• Designing release tests. Report defects.")
    line(35, 437, "• Conducting regression checks in Benglore.")
    link(302, 437, "*", "https://docs.google.com/document/private")
    line(380, 670, "SKILLS", 13, True)
    line(380, 650, "Software optimization l Machine learning l Test design", 8)
    line(380, 635, "Release testing")
    line(380, 621, "Jenkins and Bugzilla")
    line(380, 585, "LANGUAGES", 13, True)
    for y, language, level in [(563, "English", "C1 (IELTS)"),(548, "German", "A2"),(533, "Kannada", "Native"),(518, "Tamil", "Native")]:
        line(380, y, language)
        line(480, y, level)
    doc.save()
    return buf.getvalue()


BULLETS = [
    "Designed tests. Regularly updated scenarios.",
    "Evaluated coverage. Released builds.",
    "Conducted weekly checks using Jenkins.",
    "Deployed patches. Translated requirements.",
    "Tested production releases using Bugzilla.",
    "Designed release tests. Reported defects.",
    "Conducted regression checks in Bangalore.",
]


def normalized(value):
    return " ".join(value.split())


with worker() as (base, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    context = browser.new_context(accept_downloads=True)
    sign_in(context, base, db, "real-qa-pdf", country="us")
    subscribe(db, "real-qa-pdf")
    page = context.new_page()
    page.goto(base + "/enhance-cv")
    fixture=fixture_pdf()
    export_dir=os.getenv("TEST_REAL_CV_PDF_OUTPUT")
    if export_dir:
        output=Path(export_dir)
        output.mkdir(parents=True,exist_ok=True)
        (output/"qa-two-column.pdf").write_bytes(fixture)
    page.locator("#cv-file").set_input_files({"name":"qa-two-column.pdf","mimeType":"application/pdf","buffer":fixture})
    page.locator("#build-job").fill("QA Automation Engineer\nTest software releases and track defects using Jenkins and Bugzilla.")
    expect(page.locator("#cv-text")).to_have_value(re.compile("Mohan Kumar Rajanna"))
    content = page.locator("#cv-text").input_value()
    assert "private-file" not in content and "google.com" not in content, content
    review = page.locator("#import-review")
    page.evaluate("document.getElementById('import-review').open=true")
    expect(review.get_by_text("A private document link was found and left out")).to_be_visible()
    page.locator("#build").click()
    expect(page.locator("#build-status")).to_contain_text("Saved as project", timeout=45000)
    saved = page.locator("#project-name").evaluate("""async input=>{
      const response=await fetch('/api/resume-projects?name='+encodeURIComponent(input.value));
      return (await response.json()).document;
    }""")
    assert saved["personal"] == {
        "name":"Mohan Kumar Rajanna", "headline":"QA Automation Engineer", "email":"mohan@example.invalid",
        "phone":"+91 98765 43210", "location":"Bangalore, India", "links":"https://www.linkedin.com/in/mohan-example",
    }, (saved["personal"], content)
    languages = next(section["items"] for section in saved["sections"] if section["type"]=="languages")
    assert [(item["name"],item["level"]) for item in languages] == [
        ("English","C1 (IELTS)"),("German","A2"),("Kannada","Native"),("Tamil","Native")
    ], (languages, content)
    roles = next(section["items"] for section in saved["sections"] if section["type"]=="experience")
    assert [role["end"] for role in roles] == ["Feb 2024","Dec 2022","Dec 2020"], roles
    assert [bullet for role in roles for bullet in role["bullets"].splitlines()] == BULLETS, (roles, content)
    assert saved["summary"].startswith("Four years of experience"), saved["summary"]
    assert "Skills include" in saved["summary"], saved["summary"]
    tailored = [normalized(line) for line in page.locator('#change-list [data-review="tailored"]').all_text_contents()]
    assert set(BULLETS).issubset(set(tailored)), tailored

    sheet = normalized(page.locator("#sheet").inner_text())
    page.get_by_text("Download", exact=True).click()
    with page.expect_download() as downloaded:
        page.locator("#download-docx").click()
    with ZipFile(downloaded.value.path()) as archive:
        xml = ElementTree.fromstring(archive.read("word/document.xml"))
        word = normalized(" ".join("".join(p.itertext()) for p in xml.findall(".//{*}p")))
        relations = archive.read("word/_rels/document.xml.rels").decode()
        assert "https://www.linkedin.com/in/mohan-example" in relations
    if not page.locator("#download-pdf").is_visible():
        page.locator("#download-menu").click()
    with page.expect_download() as downloaded:
        page.locator("#download-pdf").click()
    raw_pdf=Path(downloaded.value.path()).read_bytes()
    if export_dir:
        (output/"qa-tailored.pdf").write_bytes(raw_pdf)
    encoded=base64.b64encode(raw_pdf).decode()
    pdf = normalized(page.evaluate(r"""async encoded=>{
      const pdfjs=await import('/cv-assets/pdf.js');pdfjs.GlobalWorkerOptions.workerSrc='/cv-assets/pdf-worker.js';
      const doc=await pdfjs.getDocument({data:Uint8Array.from(atob(encoded),char=>char.charCodeAt(0))}).promise;
      const all=[];
      for(let index=1;index<=doc.numPages;index++){
        const page=await doc.getPage(index), content=await page.getTextContent();
        // A font change can split a word from its punctuation. Keep PDF.js
        // spaces and line endings, without introducing spaces between runs.
        all.push(content.items.map(item=>item.str+(item.hasEOL?' ':'')).join(''));
      }
      return all.join(' ');
    }""", encoded))
    for surface in [sheet,word,pdf]:
        for phrase in [*BULLETS,*tailored,"English – C1 (IELTS)","German – A2","Kannada – Native","Tamil – Native","linkedin.com/in/mohan-example"]:
            assert phrase in surface, (phrase, surface)
        for link in ["first-employer.example","second-employer.example","third-employer.example","google.com","ADDITIONAL DETAILS"]:
            assert link not in surface, surface

    page.locator("#edit-built-headline").click()
    expect(page.locator("#resume-headline")).to_be_focused()
    page.locator("#resume-headline").fill("Software Quality Engineer")
    expect(page.locator("#sheet")).to_contain_text("Software Quality Engineer")
    panel = page.locator("#personal .header-links")
    panel.get_by_label("New link URL").fill("https://portfolio.example/")
    panel.get_by_label("New link label").fill("QA Portfolio")
    panel.get_by_role("button", name="Add header link").click()
    panel.get_by_role("button", name="Move link 2 up").click()
    expect(page.locator("#sheet a").filter(has_text="QA Portfolio")).to_be_visible()
    assert page.locator("#sheet").inner_text().index("QA Portfolio")<page.locator("#sheet").inner_text().index("linkedin.com/in/mohan-example")
    panel.get_by_role("button", name="Remove link 2").click()
    expect(page.locator("#sheet a").filter(has_text="linkedin.com/in/mohan-example")).to_have_count(0)
    page.wait_for_function("""async () => {
      const field=document.querySelector('#project-name');
      const response=await fetch('/api/resume-projects?name='+encodeURIComponent(field.value));
      const {document: saved}=await response.json();
      return saved?.personal?.headline==="Software Quality Engineer" && saved.personal.links==="https://portfolio.example/" &&
        saved.personal.linkLabels?.["https://portfolio.example/"]==="QA Portfolio";
    }""", timeout=15000)
    # Replacing a built résumé shows a staged import before the next build.
    # Both download paths must use the visible person, even while the old
    # project is still open behind the preview.
    page.locator("#editor-tab-setup").click()
    replacement=b"Sam Rivera   Email: sam@example.invalid\nEmployment History -   2019 - 2022\nExample Ltd: Systems Analyst\n- Documented service requirements.\nTechnical Skills: SQL"
    page.locator("#cv-file").set_input_files({"name":"replacement.txt","mimeType":"text/plain","buffer":replacement})
    expect(page.locator("#sheet")).to_contain_text("Sam Rivera",ignore_case=True)
    for selector in ("#download-docx","#download-pdf"):
        if not page.locator(selector).is_visible():
            page.locator("#download-menu").click()
        with page.expect_download(timeout=60000) as downloaded:
            page.locator(selector).click()
        path=downloaded.value.path()
        assert "samrivera" in re.sub("[^a-z]","",downloaded.value.suggested_filename.lower())
        if selector=="#download-docx":
            with ZipFile(path) as archive:
                text="".join(ElementTree.fromstring(archive.read("word/document.xml")).itertext())
            assert "sam rivera" in text.lower() and "mohan" not in text.lower()
    browser.close()

print("Two-column PDF import, private-link warning, past roles, header editing and export parity passed.")
