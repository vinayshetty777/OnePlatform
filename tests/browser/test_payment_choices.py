"""Check regional checkout through the Worker with disposable accounts and a local Stripe stub."""
from urllib.parse import parse_qs, urlparse
from ats_fixture import worker, sign_in
from playwright.sync_api import sync_playwright, expect


with worker(india_upi=True) as (base, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    for country, market, price, width in [
        ("india", "IN", "₹169", 320), ("india", "IN", "₹169", 1366),
        ("germany", "DE", "2,99", 390), ("fr", "INTL", "€2.99", 390),
        ("gb", "GB", "£16.99", 390), ("us", "US", "$19.99", 390),
        ("au", "AU", "A$29.99", 390),
    ]:
        context = browser.new_context(viewport={"width": width, "height": 844})
        sign_in(context, base, db, f"payments-{country}-{width}", country)
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.goto(base + "/plans")
        plans = page.locator("#offers article")
        expect(plans.first).to_be_visible()
        expect(plans.first.locator(".guide-total")).to_contain_text(price)
        if market in ("DE", "INTL"):
            expect(page.locator("#promo-info")).to_be_visible()
            expect(page.locator("#promo-info")).to_contain_text("Add promotion code")
            expect(plans.nth(2).locator(".guide-total")).to_contain_text("50,97" if market == "DE" else "€50.97")
        else:
            expect(page.locator("#promo-info")).to_be_hidden()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        attempts = []
        page.on("request", lambda r: attempts.append(r.post_data_json) if r.url.endswith("/api/checkout") else None)

        def pay(button, method):
            with page.expect_navigation(url="**/plans?cancelled=1&fixture=" + method):
                button.click()
            assert parse_qs(urlparse(page.url).query)["fixture"] == [method]
            expect(page.locator("#status")).to_contain_text("cancelled")
            assert attempts[-1]["market"] == market

        if market == "IN":
            expect(page.locator("#upi-info")).to_be_visible()
            expect(page.get_by_role("button", name="with UPI")).to_have_count(4)
            expect(page.get_by_role("button", name="by card")).to_have_count(4)
            upi = plans.first.get_by_role("button", name="Pay ₹169 with UPI")
            page.route("**/api/checkout", lambda route: route.fulfill(status=503, json={}), times=1)
            upi.click()
            expect(plans.first.get_by_role("alert")).to_contain_text("pay by card")
            expect(upi).to_be_enabled()
            pay(upi, "upi")
            assert attempts[0]["id"] == attempts[1]["id"]
            assert attempts[1]["paymentMethod"] == "upi"
            assert attempts[1]["days"] == 7 and attempts[1]["expectedAmount"] == 16900
            pay(plans.first.get_by_role("button", name="by card"), "card")
            assert attempts[-1]["paymentMethod"] == "card"
            assert attempts[-1]["id"] != attempts[1]["id"]
            pay(plans.last.get_by_role("button", name="with UPI"), "upi")
            assert attempts[-1]["months"] == 6
        else:
            expect(page.locator("#upi-info")).to_be_hidden()
            expect(page.get_by_role("button", name="with UPI")).to_have_count(0)
            if country == "us":
                expect(plans.first).to_contain_text("plus applicable sales tax")
            pay(plans.first.get_by_role("button"), "default")
            assert "paymentMethod" not in attempts[-1]
            if market in ("DE", "INTL"):
                assert attempts[-1]["days"] == 7 and attempts[-1]["expectedAmount"] == 299
        assert not errors, errors
        print(country, width, "checkout OK")
        context.close()
    browser.close()

# The release switch covers both India providers and existing bookmarked plan links.
with worker(india_upi=True, india_paused=True) as (base, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    for width in [360, 1366]:
        context = browser.new_context(viewport={"width": width, "height": 844})
        sign_in(context, base, db, f"india-hold-{width}", "india")
        page = context.new_page()
        page.goto(base + "/plans?extend=1&market=IN&months=1")
        expect(page.locator("#status")).to_contain_text("paused in India")
        expect(page.locator("#offers button")).to_have_count(0)
        expect(page.locator("#return-links")).to_be_visible()
        context.close()
    browser.close()
