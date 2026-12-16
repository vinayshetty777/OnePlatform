"""Build from typed fields, then place, preview and save keywords without a source CV."""
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect
import re

JOB = """Data Engineer
Your profile
Experience with Python, SQL, Docker, Airflow, Terraform, Tableau and Looker.
Maintain cloud pipelines and reporting dashboards."""
INTRO = "I am a reporting analyst supporting 22 local charities. I have overall Four years of experience validating their financial reports."


def check(page, base, width):
    errors, requests = [], []
    page.on("pageerror", lambda exc: errors.append(str(exc)))

    def agent(route):
        requests.append(route.request.post_data_json)
        route.fulfill(json={"edits": [], "evidenceReviewed": True})

    page.route("**/api/draft", agent)
    page.set_default_timeout(10000)
    page.goto(base + "/resume-builder")
    page.locator("#guide-full").click()
    sheet = page.locator("#sheet")
    expect(page.locator("#build-source")).to_have_value("current")
    page.get_by_label("Full name", exact=True).fill("Riley Chen")
    page.locator("#resume-headline").fill("Reporting Analyst")
    page.get_by_label("Email", exact=True).fill("riley@example.invalid")
    page.locator("#summary-panel > summary").click()
    page.locator("#summary > textarea").fill(INTRO)
    page.locator("#sections-panel > summary").click()
    sections = page.locator("#sections > .card > details")
    work = sections.filter(has=page.locator(":scope > summary strong", has_text="Experience"))
    work.locator(":scope > summary").click()
    work.get_by_role("button", name="Add entry", exact=True).click()
    entry = work.locator(".entry-form")
    for field, value in [("title","Reporting Analyst"), ("company","Example Co"), ("start","2020"), ("end","2024")]:
        entry.locator(f'[data-field="{field}"] input').fill(value)
    entry.locator("textarea").fill("Maintained data pipelines across 3 environments.\nBuilt dashboards to track weekly donations.")
    skills = sections.filter(has=page.locator(":scope > summary strong", has_text="Core Competencies"))
    skills.locator(":scope > summary").click()
    skills.locator("textarea").fill("Python, SQL, Docker, Airflow")
    expect(sheet).to_contain_text("3 environments")
    if width == 390:
        page.locator("#editor-tab-review").click()
        page.locator("#job").fill(JOB)
        expect(page.locator("#ats-optimize")).to_be_enabled()
        page.locator("#editor-tab-edit").click()
    page.locator("#tailor-draft").click()
    expect(page.locator("#cv-inputs")).to_be_hidden()
    if width != 390:
        page.locator("#build-job").fill(JOB)
    expect(page.locator("#build-job")).to_have_value(JOB)
    expect(page.locator("#detected-title")).to_contain_text("Data Engineer")
    page.locator("#build-options > summary").click()
    page.locator("#build-pages").select_option("1")
    page.locator("#build").click()
    expect(page.locator("#build-status")).to_contain_text("Saved as project",timeout=30000)
    assert any(r.get("kind") == "section" and r["type"] == "experience" for r in requests)
    assert not any(r.get("kind") == "resume_import" for r in requests)
    expect(page.locator("#change-review")).to_be_visible()
    expect(sheet).to_contain_text("22 local charities")
    expect(sheet).to_contain_text("Four years of experience")
    expect(sheet).to_contain_text("Riley Chen")
    expect(page.locator("#resume-headline")).to_have_value("Data Engineer")
    before = page.locator("#build-match-score").inner_text()
    expect(page.locator("#review-built-resume")).to_be_in_viewport(ratio=0.95)
    expect(page.locator("#build-next #prep-from-resume")).to_be_visible()
    page.locator("#review-built-resume").click()
    expect(page.locator("#job")).to_be_hidden()
    expect(page.locator("#job")).to_have_value(JOB)
    score = page.locator("#ats-score .ats-number")
    expect(score).to_have_text(before)
    page.locator("#ats-exact").fill("92")
    expect(page.locator("#ats-optimize")).to_have_text("Optimize to 92%")
    page.locator("#ats-select-all").click()
    expect(page.locator("#ats-placement-options summary")).to_contain_text("Automatic")
    page.locator("#ats-placement-options summary").click()
    page.get_by_label("Section for Tableau",exact=True).select_option(label="Skills · Core Competencies")
    page.get_by_label("Section for Looker",exact=True).select_option(label="Summary")
    page.get_by_label("Section for Terraform",exact=True).select_option(label="Skills · Core Competencies")
    page.locator("#ats-draft").click()
    editor = page.locator("#ats-keyword-editor")
    expect(page.locator(".ats-verdict")).to_have_text("Draft match")
    expect(editor.locator(".ats-revision").filter(has_text="Core Competencies")).to_contain_text("Tableau")
    expect(editor.locator(".ats-revision").filter(has_text="Summary")).to_contain_text("Worked with Looker.")
    for word in ["Tableau", "Looker", "Terraform", "3 environments", "22 local charities"]:
        expect(sheet).to_contain_text(word,ignore_case=True)
    after = score.inner_text()
    assert int(after[:-1]) > int(before[:-1]), (before,after)
    expect(page.locator("#build-match-score")).to_have_text(after)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    expect(editor).to_contain_text("Confirm these skills")
    expect(editor).to_contain_text("reporting dashboards",ignore_case=True)
    expect(sheet).to_contain_text("reporting dashboards",ignore_case=True)
    editor.get_by_role("button",name="Confirm and apply all").click()
    expect(page.locator(".ats-verdict")).to_have_text("Current match")
    expect(score).to_have_text(after)
    expect(page.locator("#ats-status")).to_contain_text(f"Before {before} → After {after}")
    expect(page.locator("#ats-undo")).to_be_visible()
    project=page.locator("#project-name").input_value()
    expect(page.locator("#notice")).to_contain_text("Changes saved")
    page.reload()
    expect(page.locator("#project-name")).to_have_value(project)
    expect(sheet).to_contain_text("Tableau")
    expect(sheet).to_contain_text("22 local charities")
    page.locator("#editor-tab-review").click()
    expect(score).to_have_text(after)
    expect(page.locator("#ats-exact")).to_have_value("92")
    page.locator("#show-projects").click()
    page.once("dialog", lambda dialog: dialog.accept())
    page.locator("#new-project").click()
    expect(page.locator("#guide-title")).to_have_text("Choose a template")
    page.locator("#guide-full").click()
    expect(page.get_by_label("Full name",exact=True)).to_be_visible()
    expect(page.get_by_label("Full name",exact=True)).to_have_value("")
    expect(page.locator("#build-source")).to_have_value("current")
    page.locator("#editor-tab-review").click()
    expect(page.locator("#job")).to_be_visible()
    expect(page.locator("#job")).to_have_value("")
    expect(page.locator("#ats-undo")).to_be_hidden()
    assert not errors, errors
    print(f"{width}px, typed from scratch, tailored, previewed, applied and reopened {before} -> {after}", flush=True)


with worker() as (base,db), sync_playwright() as pw:
    with pw.chromium.launch(channel="msedge") as browser:
        for width in [1366,390]:
            context=browser.new_context(viewport={"width":width,"height":844})
            user=f"scratch-{width}"
            sign_in(context,base,db,user)
            subscribe(db,user)
            check(context.new_page(),base,width)
            context.close()
