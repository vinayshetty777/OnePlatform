"""Follow the visitor's design through verification, cancellation, payment and sign-out."""
from contextlib import closing
import re
import sqlite3
import time
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright
from ats_fixture import worker


def query(url):
    return parse_qs(urlsplit(url).query)


with worker(capture_mail=True, india_upi=True) as (base, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    page = browser.new_page(viewport={"width": 390, "height": 844}, reduced_motion="reduce")
    page.set_default_timeout(12000)
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.goto(base + "/")
    page.locator(".navbar summary").click()
    page.locator('.navbar details a[href="#templates"]').click()
    page.locator(".gallery-actions a").click()
    use = page.locator(".sample-dialog[open] a")
    design = query(use.get_attribute("href"))["template"][0]
    use.click()
    expect(page.locator(".guide-selection")).to_be_visible()
    page.locator("#pricing-country").select_option("germany")
    expect(page.locator(".guide-prices")).to_have_attribute("data-market", "DE")
    page.locator(".guide-plan:visible .guide-action").first.click()
    page.wait_for_url("**/login?*")
    assert query(query(page.url)["next"][0])["template"] == [design]
    page.locator('a[href^="/register"]').first.click()
    page.locator("#email").fill("design-path@example.invalid")
    page.locator("#display-name").fill("Test Visitor")
    page.locator("#country").select_option("germany")
    page.locator("#password").fill("Local-check-1234")
    page.locator("form button[type=submit]").click()
    page.wait_for_url("**/verify-email*")
    files = db.parents[2]
    code = re.search(r"\b\d{8}\b", (files / "signup-email.txt").read_text(encoding="utf-8")).group()
    page.get_by_label("Verification code").fill(code)
    page.get_by_role("button", name="Verify email").click()
    expect(page.locator("#offers .selected")).to_be_visible()
    assert query(page.url)["template"] == [design]
    page.locator("#offers .selected button").first.click()
    expect(page.locator("#status")).to_contain_text("cancelled")
    assert query(page.url)["template"] == [design]
    with page.expect_navigation(url="**/plans?cancelled*"):
        page.locator("#offers button").first.click()
    success = (files / "checkout-return.txt").read_text(encoding="utf-8")
    assert success.startswith(base + "/plans?") and query(success)["template"] == [design]
    order = query(success)["order"][0]
    page.route("**/api/offers?order=*", lambda route: route.fulfill(status=503, json={}), times=1)
    page.goto(success)
    expect(page.locator("#status")).to_contain_text("before starting another checkout")
    expect(page.locator("#offers")).to_be_hidden()
    page.locator("#check-again").click()
    expect(page.locator("#status")).to_contain_text("pending")
    expect(page.locator("#welcome")).to_be_hidden()
    with closing(sqlite3.connect(db)) as conn, conn:
        # Older Windows Python SQLite builds lack the function used by the order trigger.
        conn.create_function("unixepoch", 0, lambda: int(time.time()))
        assert conn.execute("UPDATE prepaid_orders SET paid=unixepoch()*1000 WHERE id=?", (order,)).rowcount == 1
    page.locator("#check-again").click()
    page.get_by_role("link", name="Continue with my selected template").click()
    expect(page.locator("#layout-dialog")).to_be_visible()
    expect(page.locator("#gallery button[aria-pressed=true]")).to_have_attribute("value", design)
    page.locator("#use-layout").click()
    expect(page.locator("#sheet .tpl-" + design)).to_be_visible()
    page.set_viewport_size({"width": 1366, "height": 850})
    page.goto(base + "/plans?template=unknown")
    page.wait_for_url("**/home")
    page.locator(".op-account-toggle").click()
    page.locator("#signout").click()
    page.wait_for_url("**/login")
    assert page.request.get(base + "/api/account").status == 401
    page.goto(success)
    page.wait_for_url("**/login?*")
    expect(page.locator("#receipt")).to_have_count(0)
    assert not errors, errors
    browser.close()
