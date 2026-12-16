"""QA résumé builds keep source structure and agree across the review, preview and exports."""
import base64
import os
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree

from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect


CV = """Riley Example
QA Engineer
riley@example.invalid
Summary
QA engineer with experience in release checks &amp; defect tracking.
Experience
Senior QA Engineer
Example Labs, Seattle | Mar 2023 - Present
• Perform release testing for the application&#39;s checkout flow.
• Understand Bugzila reports and triage defects.
• Attending weekly BguTracking meetings.
• Reported issues found in Producation.
QA Tester
Earlier Systems, Portland | Jan 2021 - Feb 2023
• Test Execution: Execute automated test scripts in the CI/CD pipeline using Junkins.
• Report defects to engineers using Bugzila.
• Maintained testing notes for production &amp; staging.
Skills
Jenkins, Bugzilla, CI/CD"""
JOB = "QA Engineer\nRun release checks and automated test scripts in Jenkins. Track defects through completion."
CURRENT = [
    "Perform release testing for the application's checkout flow.",
    "Understand Bugzilla reports and triage defects.",
    "Attend weekly Bug tracking meetings.",
    "Report issues found in production.",
]
PREVIOUS = [
    "Executed automated test scripts in the CI/CD pipeline using Jenkins.",
    "Reported defects to engineers using Bugzilla.",
    "Maintained testing notes for production & staging.",
]


def normalize(text):
    return " ".join(text.split())


live = os.getenv("TEST_LIVE_QA_CV") == "1"
with worker(live_openai=live) as (url, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    for mode in (["pasted"] if live else ["pasted", "uploaded"]):
        context = browser.new_context()
        user = f"qa-review-{mode}"
        sign_in(context, url, db, user, country="us")
        subscribe(db, user)
        page = context.new_page()
        mapped = []

        def capture(route):
            body = route.request.post_data_json
            if body["kind"] != "resume_import":
                route.continue_()
                return
            lines = body["lines"]
            mapped.append(lines)
            if live:
                route.continue_()
                return
            first = lines.index("Senior QA Engineer")
            second = lines.index("QA Tester")
            # Simulate the model assigning the dates and next title to the first bullet field.
            route.fulfill(json={"plan": {"blocks": [{"line": second, "type": "experience", "heading": False}],
                "entries": [{"type": "experience", "fields": [{"key": "title", "first": first, "last": first, "quote": ""},
                    {"key": "bullets", "first": first + 1, "last": second + 3, "quote": ""}]}]}})

        page.route("**/api/draft", capture)
        page.goto(url + "/enhance-cv")
        page.locator("#build-job").fill(JOB)
        if mode == "uploaded":
            page.locator("#cv-file").set_input_files({"name": "qa-cv.txt", "mimeType": "text/plain", "buffer": CV.encode()})
        else:
            page.locator("#cv-text").fill(CV)
        page.locator("#build").click()
        expect(page.locator("#build-status")).to_contain_text("Saved as project", timeout=45000)
        assert mapped and all("&#39;" not in line and "&amp;" not in line for lines in mapped for line in lines), mapped
        assert any("the application's checkout flow" in line for line in mapped[-1])

        saved = page.locator("#project-name").evaluate("""async input=>{
          const response=await fetch('/api/resume-projects?name='+encodeURIComponent(input.value));
          return (await response.json()).document;
        }""")
        roles = next(section["items"] for section in saved["sections"] if section["type"] == "experience")
        assert [(role["title"],role["company"],role["location"],role["start"],role["end"]) for role in roles] == [
            ("Senior QA Engineer","Example Labs","Seattle","Mar 2023","Present"),
            ("QA Tester","Earlier Systems","Portland","Jan 2021","Feb 2023"),
        ]
        bullets = [role["bullets"].splitlines() for role in roles]
        if live:
            assert bullets[0] == CURRENT and bullets[1][:2] == PREVIOUS[:2], bullets
        else:
            assert bullets == [CURRENT, PREVIOUS]
        tailored = page.locator('#change-list [data-review="tailored"]').all_text_contents()
        assert set(CURRENT[1:] + PREVIOUS[:-1]).issubset(set(map(normalize, tailored))), tailored
        kept = page.locator("#change-list section").filter(has=page.get_by_text("Kept as written", exact=True))
        assert kept.count()
        if not live:
            assert any(PREVIOUS[-1] in text for text in kept.all_text_contents())

        sheet = normalize(page.locator("#sheet").inner_text())
        menu = page.get_by_text("Download", exact=True)
        menu.click()
        with page.expect_download() as downloaded:
            page.locator("#download-docx").click()
        with ZipFile(downloaded.value.path()) as archive:
            xml = ElementTree.fromstring(archive.read("word/document.xml"))
            word = normalize(" ".join("".join(paragraph.itertext()) for paragraph in xml.findall(".//{*}p")))
        if not page.locator("#download-pdf").is_visible():
            page.locator("#download-menu").click()
        with page.expect_download() as downloaded:
            page.locator("#download-pdf").click()
        encoded = base64.b64encode(Path(downloaded.value.path()).read_bytes()).decode()
        pdf = normalize(page.evaluate(r"""async encoded=>{
          const pdfjs=await import('/cv-assets/pdf.js');pdfjs.GlobalWorkerOptions.workerSrc='/cv-assets/pdf-worker.js';
          const doc=await pdfjs.getDocument({data:Uint8Array.from(atob(encoded),char=>char.charCodeAt(0))}).promise;
          const all=[];
          for(let index=1;index<=doc.numPages;index++){
            const page=await doc.getPage(index), content=await page.getTextContent();
            // Text items are styled runs, not necessarily separate words.
            all.push(content.items.map(item=>item.str+(item.hasEOL?' ':'')).join(''));
          }
          return all.join(' ');
        }""", encoded))
        for surface in (sheet, pdf, word):
            for line in [*bullets[0],*bullets[1],*tailored]:
                assert normalize(line) in surface, (mode, line, surface)
            for old in ("&#39;", "&amp;", "Junkins", "Bugzila", "BguTracking", "Producation", "Test Execution:"):
                assert old not in surface, (mode, old, surface)
        assert "&#39;" not in page.locator("#change-list").text_content()
        context.close()
        print(f"{mode} QA CV: role dates, unchanged lines, sheet, PDF, and Word verified", flush=True)
    browser.close()
