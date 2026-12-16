"""Motion, keyboard navigation, export isolation and phone layout."""
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect

with worker() as (base, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    context = browser.new_context(viewport={"width":1366,"height":838}, reduced_motion="no-preference")
    sign_in(context,base,db,"motion-preview")
    subscribe(db,"motion-preview")
    page = context.new_page()
    errors = []
    page.on("pageerror",lambda e: errors.append(str(e)))
    page.set_default_timeout(6000)
    page.goto(base+"/home",wait_until="domcontentloaded")
    expect(page.locator(".op-ribbon")).to_have_count(1)
    assert page.locator(".op-ribbon g").first.evaluate("el=>el.getAnimations().length")
    # The workspace must follow the same tool names, destinations and order as the header.
    cards=page.locator(".workspace .tool-grid .tool")
    names=page.locator(".op-tools a").all_text_contents()
    assert names == ["ATS Check", "AI Job Search", "Enhance CV", "Cover Letter", "Résumé builder", "Interview prep", "Applications"]
    expect(cards.locator("h3")).to_have_text(names)
    assert cards.evaluate_all("links=>links.map(el=>el.pathname)")==page.locator(".op-tools a").evaluate_all("links=>links.map(el=>el.pathname)")
    expect(page.locator("#feature-link")).to_have_text("Open ATS Check→")
    page.locator(".op-tools a").first.focus()
    expect(page.locator(".op-tools")).to_have_class("op-tools op-tracking")
    page.keyboard.press("Tab")
    expect(page.locator('.op-tools a[href="/jobs"]')).to_be_focused()
    page.locator('.workspace [data-view="write"]').click()
    expect(page.locator("#paper-write")).to_be_visible()
    for width in [360,768,1024,1366]:
        page.set_viewport_size({"width":width,"height":838})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert cards.evaluate_all("links=>links.every(el=>el.scrollWidth<=el.clientWidth+1)")
        assert cards.locator(".icon").evaluate_all("icons=>icons.every(el=>el.offsetWidth===el.offsetHeight)")
    page.emulate_media(reduced_motion="reduce")
    assert not page.locator(".op-ribbon g").first.evaluate("el=>el.getAnimations().length")
    page.emulate_media(media="print")
    expect(page.locator(".op-ribbon")).to_be_hidden()
    page.emulate_media(media="screen", reduced_motion="no-preference")
    page.set_viewport_size({"width":390,"height":844})
    for path in ["home","germany","ats-checker","jobs/prep","profile","enhance-cv","resume-builder","cover-letter"]:
        page.goto(base+"/"+path,wait_until="domcontentloaded")
        page.locator(".op-menu-toggle").click()
        expect(page.locator("#op-main-menu")).to_be_visible()
        page.keyboard.press("Escape")
        expect(page.locator("#op-main-menu")).to_be_hidden()
        if path in ("enhance-cv","cover-letter"):
            page.locator(".editor-tabs button").nth(1).click()
            expect(page.locator(".editor-tabs button").nth(1)).to_have_attribute("aria-selected","true")
            expect(page.locator("#sheet .op-ribbon")).to_have_count(0)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"),path
        print("Checked",path,flush=True)
    assert not errors,errors
    browser.close()
