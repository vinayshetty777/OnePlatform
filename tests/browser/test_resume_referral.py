"""Referral prompts belong to successful résumé results, outside the document."""
from common import CV, JOB
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import expect, sync_playwright


def check_offer(page):
    offer = page.locator(".resume-referral")
    expect(offer).to_have_count(1)
    expect(offer).to_be_visible()
    for words in ("one free month of Pro", "7 new friends", "verify their email", "Once per account"):
        expect(offer).to_contain_text(words)
    assert offer.evaluate("""el => el.scrollWidth <= el.clientWidth + 1 &&
        el.getBoundingClientRect().right <= innerWidth + 1 &&
        !el.closest('.sheet, #preview-viewport, [role=status], dialog')""")
    link = offer.get_by_role("link")
    expect(link).to_have_attribute("href", "/profile#referrals")
    expect(link).to_have_attribute("target", "_blank")
    expect(link).to_have_attribute("rel", "noopener noreferrer")
    expect(offer.get_by_role("button", name="Dismiss referral offer")).to_be_enabled()
    return offer


def guide_step(page, step):
    page.locator(".guide-menu summary").click()
    page.locator(f'.guide-menu [data-step="{step}"]').click()
    expect(page.locator("main.studio")).to_have_attribute("data-guide", step)


with worker() as (base, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    ctx = browser.new_context(viewport={"width": 390, "height": 844})
    sign_in(ctx, base, db, "guide-referral")
    subscribe(db, "guide-referral")
    page = ctx.new_page()
    page.goto(base + "/resume-builder")
    guide_step(page, "finish")
    expect(page.locator(".resume-referral")).to_have_count(0)
    guide_step(page, "summary")
    page.get_by_placeholder("A two or three sentence summary").fill("Data engineer building SQL reports.")
    page.locator("#guide-next").click()
    offer = check_offer(page)
    with page.expect_popup() as opened:
        offer.get_by_role("link").click()
    expect(opened.value.locator("#referrals")).to_be_visible()
    opened.value.close()
    expect(page.locator("#sheet")).to_contain_text("Data engineer building SQL reports.")
    offer.get_by_role("button").press("Enter")
    expect(offer).to_be_hidden()
    page.reload()
    expect(page.locator(".guide-finish")).to_be_visible()
    expect(page.locator("#sheet")).to_contain_text("Data engineer building SQL reports.")
    expect(offer).to_be_hidden()

    # A dismissal must be scoped to the current account on a shared browser.
    sign_in(ctx, base, db, "paid-referral")
    subscribe(db, "paid-referral")
    page.set_viewport_size({"width": 1366, "height": 850})
    page.goto(base + "/enhance-cv")
    page.locator("#sheet .doc").wait_for()
    expect(offer).to_have_count(0)
    page.locator("#build-options > summary").click()
    page.locator("#build-ai").uncheck()
    page.locator("#cv-text").fill(CV)
    page.locator("#build-job").fill(JOB)
    page.locator("#build").click()
    expect(page.locator("#build-status")).to_contain_text("Saved as project", timeout=45000)
    check_offer(page)
    page.locator("#build-job").clear()
    page.locator("#build").click()
    expect(page.locator("#build-status")).to_contain_text("Paste the job description")
    expect(offer).to_be_hidden()

    for fail in (True, False):
        sign_in(ctx, base, db, "preview-referral-" + str(fail))
        page = ctx.new_page()
        if fail:
            page.route("**/cv-assets/pdf.js*", lambda route: route.abort())
        page.goto(base + "/enhance-cv")
        page.locator("#preview-file").set_input_files(
            {"name": "cv.txt", "mimeType": "text/plain", "buffer": CV.encode()})
        page.locator("#preview-job").fill(JOB)
        expect(page.locator(".resume-referral")).to_have_count(0)
        page.get_by_role("button", name="Build preview").click()
        if fail:
            expect(page.locator("#preview-retry")).to_be_visible(timeout=45000)
            expect(page.locator(".resume-referral")).to_have_count(0)
            continue
        expect(page.locator("#free-result canvas")).to_be_visible(timeout=45000)
        offer = check_offer(page)
        expect(page.locator(".pricing-referral")).to_be_hidden()
        offer.get_by_role("button").click()
        page.locator("#preview-change-template").select_option(index=1)
        expect(page.locator("#free-result canvas")).to_be_visible(timeout=45000)
        expect(offer).to_be_hidden()
        page.reload()
        expect(page.locator("#free-result canvas")).to_be_visible(timeout=45000)
        expect(offer).to_have_count(0)
    browser.close()
