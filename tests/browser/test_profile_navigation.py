"""Verify visible profile navigation and old section URLs on desktop and mobile."""
from ats_fixture import worker, sign_in
from playwright.sync_api import sync_playwright, expect

SECTIONS = ["overview", "about", "looking", "availability", "settings", "support"]

with worker() as (url, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    ctx = browser.new_context(viewport={"width": 1200, "height": 900})
    sign_in(ctx, url, db, "profile-navigation")
    page = ctx.new_page()
    page.goto(url + "/profile#settings")
    desktop = page.locator("#index a")
    mobile = page.locator("#profile-jump")
    expect(desktop).to_have_count(len(SECTIONS))
    assert desktop.evaluate_all("(links) => links.map(link => link.dataset.section)") == SECTIONS
    assert mobile.evaluate("(menu) => [...menu.options].map(option => option.value)") == SECTIONS
    expect(page.locator("#index")).not_to_contain_text("undefined")
    expect(desktop.filter(has_text="Account & data")).to_have_attribute("aria-current", "location")
    expect(page.locator("#settings")).to_be_visible()

    page.set_viewport_size({"width": 390, "height": 844})
    expect(mobile).to_be_visible()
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
