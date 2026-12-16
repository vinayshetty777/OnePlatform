"""Exercise guided creation with a disposable local account and a stubbed AI response."""
from pathlib import Path
from zipfile import ZipFile
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect

out = Path(__file__).parent / "output" / "guide"
out.mkdir(parents=True, exist_ok=True)
summary = "Analyst with experience building SQL reports for client teams."


def run(ctx, base, db, width):
    name = f"guided-{width}"
    sign_in(ctx, base, db, name)
    subscribe(db, name)
    page = ctx.new_page()
    page.set_default_timeout(6500)
    errors, requests = [], []
    page.on("pageerror", lambda exc: errors.append(str(exc)))

    def draft(route):
        data = route.request.post_data_json
        requests.append(data)
        route.fulfill(json={"summary": summary, "warnings": []})

    page.route("**/api/draft", draft)
    page.goto(base + "/resume-builder")

    def check(key, shot=False):
        expect(page.locator("main.studio")).to_have_attribute("data-guide", key)
        expect(page.locator("#guide-title")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), key
        if shot:
            page.screenshot(path=str(out / f"{key}-{width}.png"))
        assert not errors, errors

    # The menu overlaps the thumbnail grid. Its buttons must receive real
    # pointer clicks even where a template or sticky footer lies underneath.
    check("template")
    selected = page.locator('.guide-templates [aria-pressed=true]').get_attribute("data-layout")
    for height in (768, 480) if width > 800 else (844, 568):
        page.set_viewport_size({"width":width, "height":height})
        for step in ("summary","template"):
            page.locator(".guide-menu summary").click()
            item = page.locator(f'.guide-menu [data-step="{step}"]')
            item.scroll_into_view_if_needed()
            item.click(timeout=3500)
            check(step)
            expect(page.locator(".guide-menu")).not_to_have_attribute("open", "")
        expect(page.locator('.guide-templates [aria-pressed=true]')).to_have_attribute("data-layout",selected)
    page.set_viewport_size({"width":width, "height":844})

    def advance(key, shot=False):
        page.locator("#guide-next").click()
        check(key,shot)

    sheet = page.locator("#sheet")
    check("template",True)
    if width==390:
        expect(page.locator("#guide-next")).to_be_in_viewport(ratio=0.98)
        page.locator(".guide-mobile").click()
        expect(page.locator(".guide-to-editor")).to_be_in_viewport()
        page.locator(".guide-to-editor").click()
        expect(page.locator("#guide-title")).to_be_in_viewport()
    expect(page.locator("#build-job")).to_be_hidden()
    page.locator('[data-layout="modern"]').click()
    expect(sheet.locator(".tpl-modern")).to_be_visible()
    page.locator("#guide-compare").click()
    page.locator('#gallery button[value="classic"]').click()
    page.locator("#use-layout").click()
    expect(page.locator(".guide-choice")).to_contain_text("Classic")
    advance("contact",True)
    page.get_by_label("Full name",exact=True).fill("Riley Chen")
    page.get_by_label("Email",exact=True).fill("riley@example.invalid")
    page.locator("#resume-headline").fill("Data Analyst")
    expect(sheet).to_contain_text("Riley Chen")
    expect(sheet).not_to_contain_text("Alex Morgan")
    advance("experience",True)
    page.get_by_role("button",name="Add a position",exact=True).click()
    entry = page.locator(".entry-form:visible").first
    entry.locator('[data-field="title"] input').fill("Analyst")
    entry.locator('[data-field="company"] input').fill("Example Co")
    entry.locator("textarea").fill("Built SQL reports for client teams.")
    expect(sheet).to_contain_text("Example Co")
    advance("education")
    page.get_by_role("button",name="Add a qualification",exact=True).click()
    entry.locator('[data-field="school"] input').fill("Example College")
    advance("skills")
    page.locator("#sections textarea:visible").fill("Python, SQL")
    advance("extras",True)
    page.locator('.guide-extras [data-type="languages"]').click()
    page.get_by_role("button",name="Add entry",exact=True).click()
    entry.locator('[data-field="name"] input').fill("French")
    expect(sheet).to_contain_text("French")
    advance("summary")
    assert not requests
    page.get_by_role("button",name="Write with AI").click()
    expect(sheet).to_contain_text(summary)
    assert requests[0]["kind"]=="summary" and "Example Co" in requests[0]["profile"]
    advance("finish",True)
    expect(page.locator(".guide-list [data-ready=true]")).to_have_count(5)
    expect(sheet.locator(".tpl-classic")).to_be_visible()
    with page.expect_download() as downloaded:
        page.locator(".guide-finish").get_by_role("button", name="Word (.docx)",exact=True).click()
    with ZipFile(downloaded.value.path()) as doc:
        word=doc.read("word/document.xml").decode()
        for value in ["Riley Chen","Example Co","Example College","Python","French",summary]:
            assert value in word, value
        assert "Alex Morgan" not in word
    if width == 1366:
        with page.expect_download(timeout=45000) as downloaded:
            page.locator(".guide-finish").get_by_role("button", name="Download PDF",exact=True).click()
        assert downloaded.value.path().read_bytes().startswith(b"%PDF-")
    page.locator(".guide-list button").filter(has_text="Education").click()
    check("education")
    expect(page.locator("#guide-next")).to_contain_text("Return to review")
    advance("finish")
    page.reload()
    check("finish")
    expect(sheet).to_contain_text("Riley Chen")
    page.locator(".guide-menu summary").click()
    page.locator('.guide-menu [data-step="skills"]').click()
    check("skills")
    expect(page.locator("#sections textarea:visible")).to_have_value("Python, SQL")
    page.locator("#guide-full").click()
    expect(page.locator("#editor-tab-edit")).to_be_visible()
    page.locator("#guide-return").click()
    check("skills")
    page.locator(".guide-menu summary").click()
    page.locator('.guide-menu [data-step="finish"]').click()
    page.locator(".guide-job").get_by_role("button",name="Check ATS match").click()
    expect(page.locator("#job")).to_be_visible()
    page.locator("#guide-return").click()
    check("finish")
    page.locator("#guide-tailor").click()
    expect(page.locator("#build-job")).to_be_visible()
    expect(page.locator("#build-source")).to_have_value("current")
    expect(page.locator("#cv-inputs")).to_be_hidden()
    page.goto(base+"/enhance-cv")
    expect(page.locator("#build-source")).to_have_value("cv")
    expect(page.locator("#cv-inputs")).to_be_visible()
    expect(page.locator(".guide-top")).to_have_count(0)
    assert not errors, errors
    print("Guided creation, AI, exports, resume and job handoff passed at",width)


with worker() as (base,db), sync_playwright() as pw:
    with pw.chromium.launch(channel="msedge") as browser:
        for width in (1366,390):
            context = browser.new_context(viewport={"width":width,"height":844},reduced_motion="reduce")
            run(context,base,db,width)
            context.close()
