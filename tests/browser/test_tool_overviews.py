"""Exercise the tool previews, market selection and paid workspace with disposable accounts."""
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect
from urllib.parse import urlparse, parse_qs
import os
import sqlite3
from contextlib import closing


with worker(india_upi=True) as (base, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    context = browser.new_context(viewport={"width": 390, "height": 844})
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.goto(base)
    def assert_savings(market, cards):
        weekly = cards.first
        expect(weekly).to_contain_text("1 week")
        expect(weekly.locator(".guide-total")).to_contain_text({"IN":"₹169","INTL":"€3.99","DE":"3,99 €"}[market])
        expect(weekly.locator(".guide-saving")).to_have_count(0)
        baseline = cards.nth(1)
        expect(baseline.locator("s, .guide-saving")).to_have_count(0)
        expect(baseline.locator(".guide-reference")).to_have_text("Standard monthly rate")
        pct = ["17.4%", "24%"] if market == "IN" else ["15%", "25%"]
        monthly = {"IN": "₹459", "INTL": "€19.99", "DE": "19,99 €"}[market]
        expect(baseline.locator(".guide-total")).to_have_text(monthly + " paid upfront")
        for i, discount in enumerate(pct, start=2):
            card = cards.nth(i)
            expect(card.locator(".guide-saving")).to_have_text("Save " + (discount.replace(".",",").replace("%"," %") if market=="DE" else discount))
            expect(card.locator("s")).to_have_text(baseline.locator(".guide-rate strong").inner_text())
        best = cards.last
        expect(best.locator(".guide-total")).to_contain_text({"IN":"₹2,094", "INTL":"€89.94", "DE":"89,94"}[market])
        expect(best.locator(".guide-difference")).to_contain_text({"IN":"₹660","INTL":"€30.00","DE":"30,00"}[market])

    def assert_prices(market):
        expect(page.locator(".guide-prices")).to_have_count(1)
        expect(page.locator(".guide-prices")).to_have_attribute("data-market", market)
        expect(page.locator(".guide-plan")).to_have_count(4)
        expect(page.locator(".guide-prices")).not_to_contain_text("€" if market == "IN" else "₹")
        assert_savings(market, page.locator(".guide-plan"))

    def assert_card_layout():
        for width in (320, 390, 768, 1280):
            page.set_viewport_size({"width":width, "height":900})
            assert page.locator(".guide-plan").evaluate_all("""cards => cards.every(c =>
                c.scrollWidth <= c.clientWidth + 1 && c.getBoundingClientRect().right <= innerWidth &&
                c.querySelector('.guide-action').getBoundingClientRect().height >= 44)"""), width
        page.set_viewport_size({"width":390, "height":844})

    assert_prices("INTL")
    assert_card_layout()
    picker = page.get_by_label("See prices for your country")
    expect(picker).to_have_value("")
    picker.select_option("fr")
    page.wait_for_url("**/#guide-pricing")
    expect(picker).to_have_value("fr")
    page.goto(base + "/register")
    expect(page.locator("#country")).to_have_value("fr")
    page.goto(base)
    page.set_extra_http_headers({"Accept-Language": "de-DE"})
    picker.select_option("germany")
    assert_prices("DE")
    page.set_extra_http_headers({"Accept-Language": "en-IN"})
    picker.select_option("india")
    assert_prices("IN")
    assert_card_layout()
    page.reload()
    assert_prices("IN")
    page.get_by_text("Tools", exact=True).first.click()
    page.locator(".navbar details").get_by_role("link", name="Enhance CV", exact=True).click()
    paths = [("/enhance-cv", "Enhance CV"), ("/cover-letter", "Cover Letter"),
             ("/resume-builder", "Write a résumé from scratch"), ("/jobs", "Job Search")]
    for path, name in paths:
        page.locator(".op-menu-toggle").click()
        page.locator("#op-main-menu").get_by_role("link", name={"/jobs":"AI Job Search", "/resume-builder":"Résumé builder"}.get(path,name), exact=True).click()
        assert urlparse(page.url).path == path
        expect(page.locator(".guide-name")).to_have_text(name)
        preview = page.locator(".guide-paper:visible")
        before = preview.inner_html()
        page.locator('.guide-example input:not(:checked)').check()
        assert preview.inner_html() != before
        assert_prices("IN")
        expect(page.locator(".guide-plan:visible")).to_have_count(4)
        expect(page.locator(".guide-plan:visible").nth(3)).to_contain_text("6 months")
        expect(page.locator(".guide-plan:visible").nth(3)).to_contain_text("2,094")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not page.locator("#cv-text,#job-search,#signout").count()
    page.get_by_role("link", name="Review 6-month plan in India").click()
    assert urlparse(page.url).path == "/login"
    assert parse_qs(urlparse(page.url).query)["next"] == ["/plans?market=IN&months=6"]
    page.goto(base + "/register")
    expect(page.locator("#country")).to_have_value("india")

    for country, market in [("india", "IN"), ("fr", "INTL")]:
        customer = browser.new_context(viewport={"width": 320, "height": 720})
        sign_in(customer, base, db, "pricing-" + country, country)
        checkout = customer.new_page()
        checkout.goto(base + "/plans")
        cards = checkout.locator("#offers article")
        expect(cards.first).to_be_visible()
        if market == "IN":
            expect(checkout.locator("#upi-info")).to_be_visible()
            expect(checkout.locator("#upi-info")).to_contain_text("PhonePe")
        else:
            expect(checkout.locator("#upi-info")).to_be_hidden()
        assert_savings(market, cards)
        assert checkout.evaluate("document.documentElement.scrollWidth <= innerWidth")
        customer.close()

    page.set_extra_http_headers({"Accept-Language": "de-DE"})
    sign_in(page.context, base, db, "new-customer")
    page.goto(base + "/cover-letter")
    assert_prices("DE")
    page.goto(base + "/plans?market=IN&months=6")
    expect(page.locator("#offers article")).to_have_count(4)
    assert_savings("DE", page.locator("#offers article"))
    expect(page.locator("#offers")).not_to_contain_text("₹")
    expect(page.locator("#offers .selected")).to_have_count(0)
    page.goto(base + "/profile#settings")
    expect(page.get_by_label("Billing country",exact=True)).to_have_value("Germany")
    expect(page.locator("#market")).to_have_attribute("readonly","")
    for path in ["/india", "/enhance-cv", "/cover-letter", "/resume-builder"]:
        page.goto(base + path)
        assert_prices("DE")
        expect(picker).to_have_count(0)
    page.get_by_role("link", name="Review 3-month plan in Germany").click()
    expect(page.locator("#market")).to_contain_text("Germany")
    expect(page.locator("#offers")).not_to_contain_text("₹")
    expect(page.locator("#offers .selected")).to_contain_text("3 months")
    expect(page.locator("#offers .selected")).to_contain_text("50,97")
    assert page.evaluate("async () => (await fetch('/api/jobs')).status") == 402
    score_tab = context.new_page()
    score_tab.goto(base + "/ats-checker")
    score_tab.locator("#jd").fill("My current job description")
    receipt_tab = context.new_page()
    order_id = subscribe(db, "new-customer")
    invoice = "https://pay.stripe.com/fixture"
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("UPDATE prepaid_orders SET invoice_expected=1,invoice_url=? WHERE id=?", (invoice,order_id))
    receipt_tab.goto(base + "/plans?order=" + order_id)
    expect(receipt_tab.locator("#welcome")).to_be_visible()
    expect(receipt_tab.get_by_role("link", name="Download invoice (PDF)")).to_have_attribute("href", invoice)
    expect(receipt_tab.locator("#pricing")).to_be_hidden()
    expect(receipt_tab.locator("#offers article")).to_have_count(0)
    expect(page).to_have_url(base + "/home")
    expect(score_tab.locator(".upgrade a")).to_have_attribute("href", "/enhance-cv")
    expect(score_tab.locator("#jd")).to_have_value("My current job description")
    score_tab.close()
    receipt_tab.get_by_role("link", name="Tailor my résumé").click()
    expect(receipt_tab.locator("main.studio")).to_be_visible()
    expect(receipt_tab.locator(".tool-guide")).to_have_count(0)
    receipt_tab.close()
    for path in ["/plans", "/plans?market=DE&months=4", "/"]:
        page.goto(base + path)
        expect(page).to_have_url(base + "/home")
    for path, _ in paths[:3]:
        page.goto(base + path)
        expect(page.locator("main.studio")).to_be_visible()
        expect(page.locator(".tool-guide, #upgrade, a[href^='/plans']")).to_have_count(0)
    for path in ["/jobs", "/germany", "/india", "/us"]:
        page.goto(base + path)
        expect(page.locator("#job-search")).to_be_visible()
        # Job search keeps its free-plan prompt in the DOM for client-side updates.
        expect(page.locator("#free-upgrade")).to_be_hidden()
        expect(page.locator(".tool-guide, .billing, a[href^='/plans']:not(#free-upgrade a)")).to_have_count(0)
    for path, selector in [("/ats-checker", "h1"), ("/jobs/prep", "main"), ("/profile#settings", "#settings")]:
        page.goto(base + path)
        expect(page.locator(selector)).to_be_visible()
        expect(page.locator("a[href^='/plans'], .guide-billing")).to_have_count(0)
    expect(page.locator("#billing-status")).to_contain_text("Pro paid upfront through")
    expect(page.locator("#billing-action")).to_have_text("Extend pass")
    page.locator("#billing-action").click()
    expect(page.locator("#status")).to_contain_text("Your current pass ends")
    expect(page.locator("#offers article")).to_have_count(4)
    page.goto(base+"/profile#settings")
    expect(page.get_by_role("link", name="Download invoice (PDF)")).to_have_attribute("href", invoice)
    page.goto(base + "/profile#support")
    page.get_by_role("link", name="Contact support").click()
    topic = page.get_by_label("What’s it about?")
    topic.select_option("withdrawal")
    expect(page.get_by_role("link", name="Open withdrawal form")).to_be_visible()
    expect(page.get_by_label("Your question")).to_be_hidden()
    topic.select_option("Billing")
    expect(page.get_by_label("Your question")).to_be_visible()
    topic.select_option("withdrawal")
    page.get_by_role("link", name="Open withdrawal form").click()
    expect(page.get_by_role("button", name="Confirm withdrawal")).to_be_visible()
    page.goto(base + "/plans?order=missing")
    expect(page.locator("#status")).to_contain_text("no matching order")
    expect(page.locator("#pricing")).to_be_hidden()
    if os.environ.get("TOOL_PREVIEW_SCREENSHOT"):
        page.context.clear_cookies()
        page.set_viewport_size({"width": 1280, "height": 900})
        page.goto(base + "/enhance-cv")
        page.screenshot(path=os.environ["TOOL_PREVIEW_SCREENSHOT"])
    assert not errors, errors
    browser.close()
print("Tool previews, mobile layout, regional prices, plan selection and subscriber access passed.")
