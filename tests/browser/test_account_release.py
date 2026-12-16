"""Verify live or staging sign-in pages and public links using a fresh, anonymous browser."""
import os
from urllib.parse import urlparse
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
        # The local code-based provider redirects to verification. A fresh browser
        # has no registration cookie. Hosted link-based auth must show the resend form.
        local_code_flow = (urlparse(origin).hostname in ("127.0.0.1", "localhost") and
                           path == "resend-confirmation" and r.url == origin + "/verify-email")
        expected = 410 if local_code_flow else 200
        assert r.status == expected and "noindex" in r.headers.get("x-robots-tag",""), (path,r.status,r.url)
        if local_code_flow:
            assert r.request.redirected_from.url == origin + "/resend-confirmation"
            expect(page.locator("body")).to_contain_text("This registration has expired or was already verified")
            expect(page.locator("a[href='/register']").first).to_be_visible()
        elif path == "resend-confirmation":
            expect(page.locator("form[action='/resend-confirmation'] input[type=email]")).to_be_visible()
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
