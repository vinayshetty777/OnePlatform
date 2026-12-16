"""Walk real menus as a first-time customer. Only visit local, read-only destinations."""
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect
from ats_fixture import worker, sign_in, subscribe

tools = ["/ats-checker", "/jobs", "/enhance-cv", "/cover-letter", "/resume-builder", "/jobs/prep", "/applications"]


def fits(page):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), page.url
    bad = page.evaluate("""() => [...document.querySelectorAll('a[href^="#"]')]
        .filter(a=>a.getClientRects().length && a.hash && !document.getElementById(a.hash.slice(1)))
        .map(a=>a.hash)""")
    assert not bad, (page.url, bad)


def links_from(page):
    return page.evaluate("""() => [...document.links]
        .filter(a=>a.origin===location.origin && a.getClientRects().length)
        .map(a=>a.pathname+a.search)""")


with worker() as (base, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    for kind in ("guest", "free", "pro"):
        ctx = browser.new_context(viewport={"width":320, "height":700}, reduced_motion="reduce")
        if kind != "guest":
            sign_in(ctx, base, db, "walk-" + kind)
        if kind == "pro":
            subscribe(db, "walk-pro")
        page = ctx.new_page()
        page.set_default_timeout(12000)
        issues, links = [], set()
        page.on("pageerror", lambda exc: issues.append(str(exc)))
        if kind == "guest":
            for path in ["/", "/login", "/register", "/forgot-password", "/tools/ats-checker",
                         "/tools/interview-prep", "/jobs", "/resume-builder", "/enhance-cv", "/cover-letter"]:
                assert page.goto(base+path).ok
                fits(page)
                links.update(links_from(page))
        else:
            for width in (320, 1366):
                page.set_viewport_size({"width":width, "height":820})
                page.goto(base + "/home")
                for path in tools:
                    if width < 1100:
                        page.locator(".op-menu-toggle").click()
                        if path == "/jobs":
                            page.evaluate("window.dispatchEvent(new PageTransitionEvent('pageshow', {persisted:false}))")
                            expect(page.locator(".op-menu-toggle")).to_have_attribute("aria-expanded", "true")
                    page.locator('.op-tools a[href="'+path+'"]').click()
                    expected = "/germany" if path == "/jobs" and kind == "pro" else path
                    if path == "/jobs/prep" and kind == "free":
                        expected = "/plans"
                    assert urlsplit(page.url).path == expected, (kind, path, page.url)
                    expect(page.locator(".op-header")).to_be_visible()
                    fits(page)
                    links.update(links_from(page))
                page.locator(".op-account-toggle").click()
                page.locator("#op-account-menu a[href='/profile']").click()
                expect(page.locator("#settings")).to_be_attached()
                fits(page)
                links.update(links_from(page))
        for path in sorted(links):
            if path.startswith(("/api/", "/auth/", "/logout", "/checkout", "/delete", "/signout")):
                continue
            response = ctx.request.get(base+path, max_redirects=0)
            assert response.status < 400, (kind, path, response.status)
            if response.status >= 300:
                assert urlsplit(response.headers["location"]).netloc in ("",urlsplit(base).netloc)
        assert not issues, (kind, issues)
        print(kind, len(links), "distinct internal links")
        ctx.close()
    browser.close()
