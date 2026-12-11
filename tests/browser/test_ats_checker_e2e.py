"""The free score, subscription gate and paid Enhance CV handoff use the same checked inputs."""
from common import CV, JOB
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect


def upload(page):
    page.locator("#file").set_input_files({"name":"Alex-CV.txt", "mimeType":"text/plain", "buffer":CV.encode()})


def score_only(page):
    expect(page.locator("#results")).to_be_visible()
    assert 0 <= int(page.locator("#overall").inner_text()) <= 100
    assert not page.locator("#results button,#results a,#build").count()
    assert not page.locator("#download,#download-pdf,#review-body,#results [download],#results input,#results textarea").count()


with worker() as (url, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    page = browser.new_page(viewport={"width":390, "height":844})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    sign_in(page.context, url, db, "trial")
    page.goto(url + "/ats-checker")
    upload(page)
    page.locator("#jd").fill(JOB)
    page.locator("#run").click()
    score_only(page)
    expect(page.locator("#scores .tile")).to_have_count(0)
    expect(page.locator("#au-ats-note")).to_be_hidden()
    expect(page.locator("#balance")).to_have_text("2 of 3 free checks remaining")
    page.locator(".op-menu-toggle").click()
    page.locator('#op-main-menu a[href="/enhance-cv"]').click()
    page.wait_for_url(url + "/enhance-cv")
    expect(page.get_by_role("heading",name="One pass for all Pro tools")).to_be_visible()
    assert not page.locator("#cv-text").count()
    assert page.evaluate("Object.keys(sessionStorage).filter(k=>k.startsWith('ats-enhance:')).length") == 1

    # A different signed-in user in this tab must never receive the first user's résumé.
    sign_in(page.context, url, db, "other")
    subscribe(db, "other")
    page.goto(url + "/enhance-cv")
    expect(page.locator("#cv-text")).to_have_value("")

    sign_in(page.context, url, db, "trial")
    subscribe(db, "trial")
    page.goto(url + "/enhance-cv")
    expect(page.locator("#cv-text")).to_have_value(CV)
    expect(page.locator("#build-job")).to_have_value(JOB)
    expect(page.locator("#build")).to_be_visible()
    assert not page.evaluate("Object.keys(sessionStorage).some(k=>k.startsWith('ats-enhance:'))")

    page.goto(url + "/ats-checker")
    upload(page)
    page.locator("#run").click()
    score_only(page)
    expect(page.locator("#board tr")).to_have_count(0)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
    page.locator("#job").fill(JOB)
    expect(page.locator("#results")).to_be_hidden()
    link = "https://example.com/data-engineer"
    page.route("**/api/job-text", lambda r: r.fulfill(json={"text":JOB, "title":"Data Engineer", "company":"Example"}))
    page.locator("#job-link").fill(link)
    page.locator("#job-fetch").click()
    expect(page.locator("#job-link-status")).to_contain_text("Example")
    scored_job = page.locator("#job").input_value()
    page.locator("#run").click()
    page.locator(".op-menu-toggle").click()
    page.locator('#op-main-menu a[href="/enhance-cv"]').click()
    expect(page.locator("#build-job")).to_have_value(scored_job)
    expect(page.locator("#cv-text")).to_have_value(CV)
    expect(page.locator("#job-url")).to_have_value(link)
    expect(page.locator("#build")).to_be_visible()
    assert page.url == url + "/enhance-cv"
    assert not errors, errors

    sign_in(page.context, url, db, "au-trial", "au")
    page.goto(url + "/ats-checker")
    upload(page)
    page.locator("#run").click()
    score_only(page)
    expect(page.locator("#au-ats-note")).to_contain_text("PageUp and JobAdder")
    expect(page.locator("#au-ats-note")).to_be_visible()
    browser.close()
print("ATS SCORE AND ENHANCE CV HANDOFF PASSED")
