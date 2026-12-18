"""Smoke-test server-rendered public content without executing scripts or signing in."""
from urllib.parse import parse_qs, urlparse
import xml.etree.ElementTree as ET
from ats_fixture import worker
from playwright.sync_api import sync_playwright

with worker() as (base, _), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    context = browser.new_context(java_script_enabled=False)
    page = context.new_page()
    sitemap = context.request.get(base + "/sitemap.xml")
    assert sitemap.status == 200 and "noindex" in sitemap.headers["x-robots-tag"]
    paths = [urlparse(loc.text).path for loc in ET.fromstring(sitemap.body()).iterfind(".//{*}loc")]
    assert len(paths) >= 14
    failures = []
    for path in paths:
        page.set_viewport_size({"width": 390, "height": 844})
        response = page.goto(base + path)
        assert response.status == 200 and "noindex" in response.headers["x-robots-tag"], path
        assert page.locator("head link[rel=canonical]").count() == 1, path
        assert page.locator("head meta[name=description]").count() == 1, path
        assert page.locator("main").count() == 1, path
        if path.startswith("/tools/"):
            target = "/jobs/prep" if "interview" in path else "/ats-checker"
            assert page.locator("header.top .pill").get_attribute("href") != path
            if target == "/ats-checker":
                assert page.locator("main .next .pill").get_attribute("href") == target
            for link in (("register","login") if "interview" in path else ("login",)):
                url = page.locator(f'main a[href^="/{link}"]').get_attribute("href")
                assert parse_qs(urlparse(url).query)["next"] == [target]
        for width in (320, 390, 1366):
            page.set_viewport_size({"width": width, "height": 880})
            if not (page.locator("h1").count()==1 and page.locator("h1").is_visible()):
                failures.append((path, width, "title"))
            overflow = page.evaluate("document.documentElement.scrollWidth - innerWidth")
            if overflow > 1:
                failures.append((path, width, "overflow", overflow))
        if path == "/":
            links = page.locator("nav[aria-label='Regional application guides'] a")
            assert links.all_text_contents() == ["Europe", "UK", "USA", "Australia", "India"]
            assert all(link.get_attribute("href") in paths for link in links.all())
            assert page.locator("#faq details").count() >= 3
            assert page.locator("#templates a").first.is_visible()
            assert page.locator(".first-cover img").is_visible()
            assert page.locator(".first-cover img, .static-templates img").evaluate_all(
                "images=>images.length===4 && images.every(img=>img.alt.includes('résumé template'))")
        checklists = {
            "/guides/ats-resume": 5,
            "/guides/nhs-supporting-information": 4,
            "/guides/usajobs-federal-resume": 5,
        }
        if path in checklists:
            checks = page.locator("#worksheet input[type=checkbox]")
            assert checks.count() == checklists[path]
            checks.first.check()
            assert checks.first.is_checked()
            page.locator("#worksheet button[type=reset]").click()
            assert not checks.first.is_checked()
            page.emulate_media(media="print")
            assert page.locator("#worksheet").is_visible()
            assert not page.locator(".top").is_visible()
            page.emulate_media(media="screen")
        if page.locator(".check-invite").count():
            page.locator(".check-invite .pill").click()
            assert urlparse(page.url).fragment == page.locator("article section").first.get_attribute("id")
            for summary in page.locator(".phrases summary").all():
                if not summary.evaluate("el => el.parentElement.open"):
                    summary.click()
                assert summary.locator("xpath=../p").is_visible()
            page.set_viewport_size({"width": 320, "height": 844})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1"), path
            page.locator(".check-invite a").last.click()
            assert urlparse(page.url).path == "/ats-checker"
    browser.close()
    assert not failures, failures
    print(f"{len(paths)} anonymous pages checked at 320, 390 and 1366 pixels without JavaScript.")
