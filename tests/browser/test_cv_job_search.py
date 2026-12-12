"""Upload a CV in the job workspace and keep the search after a reload."""
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect
from contextlib import closing
from hashlib import sha256
import json
import re
import sqlite3

CV = """Alex Morgan
Data Engineer
alex@example.invalid | Bengaluru, India
Summary
Data engineer building analytics pipelines.
Experience
Data Engineer
Acme | Jan 2020 – Dec 2023
Built SQL and Python data pipelines and orchestrated them with Airflow.
Skills
SQL, Python"""

with worker() as (base, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    context = browser.new_context(viewport={"width": 1366, "height": 900})
    sign_in(context, base, db, "cv-job-search")
    subscribe(db, "cv-job-search")
    page = context.new_page()
    seen = []
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))

    def search(route):
        filters = route.request.post_data_json["filters"]
        seen.append(filters)
        with closing(sqlite3.connect(db)) as conn:
            body, = conn.execute("SELECT body FROM job_profiles WHERE account_key=?", (sha256(b"cv-job-search").hexdigest(),)).fetchone()
        profile = json.loads(body)["search"]["profile"]
        assert filters["cities"] == ["Bengaluru"]
        roles = profile["titles"]
        jobs = [
            {"title": role, "company": "Example " + role, "location": "Bengaluru",
             "description": "Build SQL and Python pipelines.", "url": "https://example.invalid/" + str(i),
             "cvMatch": {"score": 90 - i * 5, "matched": ["SQL", "Python"], "missing": ["dbt"],
                         "reasons": ["Title matches your CV", "Mid level"]}}
            for i, role in enumerate(roles)
        ]
        route.fulfill(json={"jobs": jobs, "total": len(jobs), "providers": ["Mock board"], "warnings": [], "next": None, "teaser": False})

    page.route("**/api/jobs/from-cv", search)
    page.goto(base + "/india")
    expect(page.get_by_role("heading", name="Search from your CV")).to_be_visible()
    page.locator("#job-cv-file").set_input_files({"name": "sample-cv.txt", "mimeType": "text/plain", "buffer": CV.encode()})
    page.get_by_label("City (optional)").fill("Bengaluru")
    page.get_by_role("button", name="Find jobs").click()
    expect(page.locator("#cv-roles")).to_contain_text("Data Engineer")
    expect(page.locator("#cv-skills")).to_contain_text("Airflow")
    cards = page.locator("#results article")
    expect(cards.first).to_contain_text("90% match")
    expect(cards.first).to_contain_text("Your skills: 2 of 3")
    expect(cards.first).to_contain_text("Missing: dbt")
    expect(page.locator("#count")).to_contain_text(re.compile(r"[1-9]\d* match"))
    page.get_by_role("button", name="Data Engineer ×", exact=True).click()
    expect(cards.first).not_to_contain_text("Example Data Engineer")
    assert len(seen) == 2

    page.reload()
    # After a search the upload step hides, but country and city stay editable.
    expect(page.locator("#cv-file-step")).to_be_hidden()
    expect(page.get_by_label("City (optional)")).to_be_editable()
    expect(page.get_by_role("button", name="Change CV")).to_be_visible()
    expect(cards.first).to_contain_text(re.compile(r"Big Data Engineer|Analytics Engineer|Etl Developer", re.I))
    expect(cards.first).to_contain_text("90% match")
    assert len(seen) == 3

    page.get_by_role("button", name="Search by title instead").click()
    expect(page.get_by_label("What role are you looking for?")).to_be_visible()
    page.get_by_role("button", name="Search from my CV").click()
    expect(cards.first).to_contain_text("90% match")
    cards.first.get_by_role("button", name="Save to tracker").click()
    expect(cards.first).to_contain_text("Saved")
    cards.first.get_by_role("button", name="Tailor my CV for this job").click()
    expect(page.locator("#cv-text")).to_have_value(CV)
    expect(page.locator("#build-job")).to_have_value("Build SQL and Python pipelines.")
    assert not errors, errors
    browser.close()

print("CV-first job search, ranked cards, chips, persisted profile, and title fallback PASSED.")
