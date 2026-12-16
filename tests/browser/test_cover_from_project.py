"""Build a project, edit its contact details and generate a letter only when requested."""
from common import BASE, CV
from authctx import fresh_context
from playwright.sync_api import sync_playwright, expect
from urllib.parse import parse_qs, urlparse
import re

JOB = "Senior Data Engineer (m/f/d)\nAt Zalando, we build pipelines with Python, SQL, Kafka and Delta Lake. You will model data in dbt and run Airflow."
ROLE = "Senior Data Engineer"


def mock_resume(route):
    payload = route.request.post_data_json
    if payload["kind"] == "resume_import":
        lines = payload["lines"]
        name = "Jane Doe"
        route.fulfill(json={"plan": {"name": {"line": lines.index(name), "text": name},
                                     "blocks": [], "additional": [], "skills": []}})
    elif payload["kind"] == "summary":
        route.fulfill(json={"verified": True, "summary": "Data engineer building batch and streaming pipelines."})
    else:
        route.fulfill(json={"edits": [], "evidenceReviewed": True})


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    page = fresh_context(browser, viewport={"width": 1400, "height": 1100}).new_page()
    errors, letters = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    paragraphs = [
        "I am applying for the Senior Data Engineer role at Zalando. Your posting asks for someone who can build pipelines and work with the people who use them. At Acme I worked on streaming data and the reports that depended on it. I would bring that experience to your analytics team.",
        "I built Kafka and Spark Structured Streaming pipelines that delivered two million events a day into Delta Lake. I also worked on Power BI dashboards. Building models in dbt gave me a way to test and document their assumptions before sharing the results. Moving jobs to Azure Data Factory cut runtime by thirty percent. Working across these parts of the process gave me a clear view of how an upstream change affects a report. I used Docker to package batch jobs so the environment was consistent. I would welcome the opportunity to discuss how that experience relates to your team's pipeline work.",
        "I would be glad to walk you through the streaming pipeline and the tests behind the dbt models. Thank you for considering my application."
    ]

    def draft(route):
        data = route.request.post_data_json
        if data["kind"] != "cover_letter":
            return mock_resume(route)
        letters.append(data)
        route.fulfill(json={"source": "model", "validated": True, "language": "en",
                            "cover_letter": "\n\n".join(paragraphs), "warnings": [],
                            "lengthOptions": ["I repeated the same internship after verification."]})

    page.route("**/api/draft", draft)
    page.goto(BASE + "/enhance-cv")
    page.locator("#sheet .doc").wait_for(timeout=45000)
    expect(page.locator("#build-source")).to_have_value("cv")
    page.locator("#cv-text").fill(CV)
    page.locator("#build-job").fill(JOB)
    page.locator("#build").click()
    expect(page.locator("#build-status")).to_contain_text("Saved as project", timeout=45000)
    page.locator("#editor-tab-edit").click()
    location = page.locator("#personal").get_by_label("Location", exact=True)
    if not location.is_visible():
        page.locator("#contact-panel > summary").click()
    location.fill("Hamburg, Germany")
    page.locator("#show-projects").click()
    project = page.locator("#project-name").input_value()
    assert project == ROLE, project
    expect(page.locator("#resume-headline")).to_have_value(ROLE)
    page.locator("#cover-from-project").click()
    page.wait_for_url("**/cover-letter*")
    expect(page.locator("#job")).to_have_value(JOB)
    expect(page.locator("#cv-text")).to_have_value(re.compile("Hamburg"))
    expect(page.locator("#page-meta")).to_contain_text("Sample cover letter")
    params = parse_qs(urlparse(page.url).query)
    assert params.get("project") == [project] and params.get("workspace") == ["1"] and "generate" not in params
    assert not letters, "The handoff must wait for Generate"
    if not page.locator("#letter-length").is_visible():
        page.locator("#letter-draft > summary").click()
    page.locator("#choose-letter").click()
    page.locator('#gallery button[value="modern"]').click()
    page.locator("#use-layout").click()
    page.locator("#letter-length").select_option("half")
    page.locator("#generate").click()
    expect(page.locator("#draft-status")).to_contain_text("ready", timeout=30000)
    assert letters and all("Hamburg" in data["profile"] and data["job"] == JOB for data in letters)
    assert all(data["format"] == "modern" and data["lengthMode"] == "half" and
               data["paper"] == page.locator("#paper").input_value() for data in letters)
    expect(page.locator("#sheet .cover.tpl-modern")).to_have_count(1)
    assert all(data["company"] == "Zalando" and data["role"] == ROLE for data in letters)
    sheet = page.locator("#sheet")
    for value in ["Dear Hiring Manager", "at Zalando", ROLE, "Hamburg", "Jane Doe"]:
        expect(sheet).to_contain_text(value, ignore_case=True)
    expect(sheet).not_to_contain_text("(m/f/d)")
    expect(sheet).not_to_contain_text("after verification")
    expect(sheet.locator(".letter-blocks p")).to_have_count(2)
    expect(sheet.locator(".subject")).to_have_text("Application for "+ROLE)
    expect(page.get_by_label("Job title you are applying for", exact=True)).to_have_value(ROLE)
    expect(page.get_by_label("Company", exact=True)).to_have_value("Zalando")
    print("Explicit generation received the current résumé and cleaned role and employer.")

    count = len(letters)
    page.goto(BASE + "/profile#settings")
    page.locator("#projects").get_by_role("link", name="Write cover letter for " + project, exact=True).click()
    expect(page.locator("#job")).to_have_value(JOB)
    expect(page.locator("#sheet")).to_contain_text("at Zalando")
    expect(page.locator("#sheet .cover.tpl-modern")).to_have_count(1)
    assert len(letters) == count, "Opening a saved letter must not redraft it"
    expect(page.locator("#sheet .subject")).to_have_text("Application for "+ROLE)
    page.locator("#editor-tab-edit").click()
    title=page.get_by_label("Job title you are applying for",exact=True)
    if not title.is_visible():
        page.locator("#letter-details > summary").click()
    title.fill("Senior Data Engineer II – Streaming")
    expect(page.locator("#sheet .subject")).to_have_text("Application for Senior Data Engineer II – Streaming")
    subject=page.get_by_label("Subject line (optional)",exact=True)
    subject.fill("Referral for job 618")
    title.fill("Senior Data Engineer II")
    expect(page.locator("#sheet .subject")).to_have_text("Referral for job 618")
    assert not errors, errors
    browser.close()
    print("Saved project and letter reopened from Profile.")
