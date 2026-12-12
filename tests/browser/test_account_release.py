"""Verify live or staging sign-in pages and public links using a fresh, anonymous browser."""
import os
from common import BASE, OUT
from playwright.sync_api import sync_playwright, expect

origin = os.environ.get("APP_CHECK_URL", BASE).rstrip("/")
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    ctx = browser.new_context(reduced_motion="reduce")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)[:120]))
    for path in ["login", "register", "forgot-password", "resend-confirmation", "confirm-email"]:
        r = page.goto(origin+"/"+path, wait_until="domcontentloaded")
        assert r.status == 200 and "noindex" in r.headers.get("x-robots-tag",""),path
        expect(page.locator(".intro .op-symbol")).to_be_visible()
        expect(page.locator(".intro")).to_have_css("background-color","rgb(19, 19, 19)")
        for width in [1366,390,320]:
            page.set_viewport_size({"width":width,"height":850})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"),(path,width)
            if path in ("login","register") and width!=320:
                page.screenshot(path=str(OUT / f"account-{path}-{width}.png"))
        assert "__BRAND_MARK__" not in page.content()
        print(path,"OK")
    for path in ["/home","/applications","/profile","/plans"]:
        r=ctx.request.get(origin+path,max_redirects=0)
        assert r.status==302 and "/login" in r.headers.get("location",""),(path,r.status)
    for path in ["/api/profile/privacy-settings","/api/applications","/api/studio/resume-preview","/api/studio/search-resume"]:
        assert ctx.request.get(origin+path).status==401,path
    page.goto(origin+"/support")
    expect(page.locator("link[href='/cv-assets/platform-theme.css']")).to_have_count(1)
    expect(page.locator("header.op-header .op-wordmark")).to_be_visible()
    page.goto(origin+"/enhance-cv")
    links=page.locator("#op-main-menu a").evaluate_all("links=>links.map(a=>a.pathname)")
    assert links==["/tools/ats-checker","/jobs","/enhance-cv","/cover-letter","/resume-builder","/tools/interview-prep","/applications"],links
    for name in ("job-ranking.js","job-search.css","platform-motion.js","platform-theme.css","resume-builder.js","cv-pages.js"):
        assert ctx.request.get(origin+"/cv-assets/"+name).status==200,name
    assert not errors, errors
    print("New menu, application assets and account access checks passed.")
    browser.close()
