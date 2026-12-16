"""India checkout with a disposable Worker, mocked providers and an intercepted redirect."""
from ats_fixture import worker, sign_in
from playwright.sync_api import sync_playwright, expect

with worker(india_upi=True, razorpay=True) as (base, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    for width in (320, 1366):
        context = browser.new_context(viewport={"width": width, "height": 844})
        sign_in(context, base, db, f"rzp-{width}", "india")
        page = context.new_page()
        page.set_default_timeout(10000)
        page.route("https://rzp.io/**", lambda route: route.fulfill(content_type="text/html", body="<p>Simulated checkout</p>"))
        page.goto(base + "/plans")
        expect(page.locator("#upi-info")).to_contain_text("where eligible")
        expect(page.get_by_role("button", name="via Razorpay")).to_have_count(4)
        expect(page.get_by_role("button", name="by card")).to_have_count(4)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        button = page.get_by_role("button", name="Pay ₹169 via Razorpay")
        page.route("**/api/checkout", lambda route: route.fulfill(status=503, json={}), times=1)
        button.click()
        expect(page.locator(".checkout-message").first).to_contain_text("pay by card")
        with page.expect_navigation(url="**/plans?cancelled=1&fixture=card"):
            page.get_by_role("button", name="Pay ₹169 by card").click()
        with page.expect_navigation(url="https://rzp.io/i/*"):
            button.click()
        order = page.url.rsplit("/", 1)[1]
        page.goto(base + "/plans?order=" + order)
        expect(page.locator("#welcome")).to_be_visible()
        expect(page.locator("#receipt-total")).to_contain_text("₹169")
        expect(page.locator("#receipt-expiry")).to_contain_text("No automatic renewal")
        print(width, "India card fallback, Razorpay handoff and confirmed receipt OK")
        context.close()
    browser.close()
