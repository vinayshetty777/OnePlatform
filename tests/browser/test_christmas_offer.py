"""Check the December pricing surfaces and a local checkout without contacting Stripe."""
from ats_fixture import worker, sign_in
from common import OUT
from playwright.sync_api import sync_playwright, expect


with worker(india_upi=True, christmas=True) as (base, db), sync_playwright() as pw:
    with pw.chromium.launch(channel="msedge") as browser:
        ctx = browser.new_context(viewport={"width": 1366, "height": 900},locale="en-IE")
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.goto(base+"/?utm_source=instagram&utm_medium=paid_social#plans")
        cta = page.locator("#plans a.cta")
        expect(cta).to_have_attribute("href", "/ats-checker?via=instagram_paid")
        expect(cta).to_be_in_viewport()
        def verify():
            cards = page.locator(".guide-plan")
            expect(cards).to_have_count(4)
            expect(page.locator(".guide-christmas")).to_have_count(3)
            expect(cards.first.locator("s,.guide-christmas")).to_have_count(0)
            expect(cards.first.locator(".guide-total")).to_contain_text("€3.99")
            expect(page.locator("body")).to_contain_text("26 December 2026, Berlin time")
            expect(page.locator("body")).not_to_contain_text("Savings are compared with buying")
            for n,(reference,rate,total) in enumerate([("24.99","14.99","14.99"),("21.99","11.99","35.97"),("19.00","9.99","59.94")],1):
                card = cards.nth(n)
                expect(card.locator(".guide-reference")).to_contain_text("From 27 Dec")
                expect(card.locator("s")).to_have_text("€"+reference)
                expect(card.locator(".guide-rate strong")).to_have_text("€"+rate)
                expect(card.locator(".guide-total b")).to_have_text("€"+total)
            assert cards.evaluate_all("cards=>cards.every(c=>c.scrollWidth<=c.clientWidth+1 && c.getBoundingClientRect().right<=innerWidth+1)")
        verify()
        page.locator("#guide-pricing").screenshot(path=OUT / "christmas-eur.png", animations="disabled")
        for width in [320,390,768,1280]:
            page.set_viewport_size({"width":width,"height":920})
            verify()
        page.goto(base+"/enhance-cv")
        verify()
        sign_in(ctx,base,db,"christmas-user","fr")
        page.set_viewport_size({"width":390,"height":844})
        page.goto(base+"/plans")
        verify()
        expect(page.locator("#promo-info")).to_be_visible()
        for i,amount in enumerate([399,1499,3597,5994]):
            with page.expect_request("**/api/checkout") as req, page.expect_navigation(url="**/plans?cancelled=1&fixture=default"):
                page.locator("#offers article").nth(i).get_by_role("button").click()
            assert req.value.post_data_json["expectedAmount"] == amount
            verify()
        assert not errors, errors
        print("Christmas offer: landing, tool overview, mobile plans and all four checkout totals passed.")
