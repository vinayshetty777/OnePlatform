"""Verify visible profile navigation and old section URLs on desktop and mobile."""
from ats_fixture import worker, sign_in
from playwright.sync_api import sync_playwright, expect

SECTIONS = ["overview", "about", "looking", "availability", "referrals", "settings", "support"]

with worker() as (url, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    ctx = browser.new_context(viewport={"width": 1200, "height": 900})
    sign_in(ctx, url, db, "profile-navigation")
    page = ctx.new_page()
    # Keep copy/share tests local. Do not write to the host clipboard or send an invitation.
    page.add_init_script("""
      Object.defineProperty(navigator, "clipboard", {value: {writeText: async text => {window.copied=text}}});
      Object.defineProperty(navigator, "share", {value: async data => {window.shared=data.url}});
    """)
    link = url + "/register?ref=ABCD234567"
    visits = []
    def referral_status(route):
        assert route.request.headers.get("x-workspace-account")
        visits.append(True)
        if len(visits) == 2:
            route.fulfill(status=503, json={"error":"Temporarily unavailable"})
            return
        rewarded = len(visits) >= 3
        route.fulfill(json={"code":"ABCD234567", "link":link, "required":7,
                            "verified":7 if rewarded else 2, "rewarded":rewarded,
                            "earnedAt":1735689600000 if rewarded else None, "accessUntil":None})
    page.route("**/api/referrals", referral_status)
    page.goto(url + "/profile#settings")
    desktop = page.locator("#index a")
    mobile = page.locator("#profile-jump")
    expect(desktop).to_have_count(len(SECTIONS))
    assert desktop.evaluate_all("(links) => links.map(link => link.dataset.section)") == SECTIONS
    assert mobile.evaluate("(menu) => [...menu.options].map(option => option.value)") == SECTIONS
    expect(page.locator("#index")).not_to_contain_text("undefined")
    expect(desktop.filter(has_text="Account & data")).to_have_attribute("aria-current", "location")
    expect(page.locator("#settings")).to_be_visible()
    assert not visits
    page.locator(".op-account-toggle").click()
    page.locator('#op-account-menu a[href="/profile#referrals"]').click()
    expect(page.locator("#referral-code")).to_have_value("ABCD234567")
    expect(page.locator("#referral-link")).to_have_value(link)
    expect(page.locator("#referral-progress")).to_have_attribute("aria-valuenow", "2")
    page.locator("#copy-referral-code").click()
    assert page.evaluate("window.copied") == "ABCD234567"
    page.locator("#copy-referral-link").click()
    assert page.evaluate("window.copied") == link
    page.locator("#share-referral").click()
    assert page.evaluate("window.shared") == link

    page.set_viewport_size({"width": 390, "height": 844})
    expect(mobile).to_be_visible()
    expect(mobile).to_have_value("referrals")
    page.locator("#refresh-referrals").click()
    expect(page.locator("#referral-feedback")).to_contain_text("try again")
    page.locator("#refresh-referrals").click()
    expect(page.locator("#referral-progress")).to_have_attribute("aria-valuenow", "7")
    expect(page.locator("#referral-status")).to_contain_text("earned a free month")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
    mobile.select_option("support")
    expect(page.locator("#support")).to_be_visible()
    for hidden in ["answers", "voluntary"]:
        page.goto(url + "/profile#" + hidden)
        expect(page.locator("#overview")).to_be_visible()
        expect(page.locator("#" + hidden)).to_be_hidden()
        expect(mobile).to_have_value("overview")
    expect(page.locator("#overview")).not_to_contain_text("Three saved answers")
    browser.close()

print("Profile navigation, mobile menu and retired links PASSED.")
