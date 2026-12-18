"""Verify the referral journey with an isolated Worker, disposable DB and local mail capture."""
from contextlib import closing
import re
import sqlite3
from urllib.parse import parse_qs, urlsplit

from ats_fixture import worker
from playwright.sync_api import expect, sync_playwright


def open_pricing_referral(page, section):
    callout = page.locator(f"{section} .pricing-referral")
    expect(callout).to_be_visible()
    copy = " ".join(callout.inner_text().lower().split())
    assert re.search(r"\b(?:seven|7) (?:\w+ ){0,3}friends\b", copy) and re.search(r"\bverif", copy), copy
    assert re.search(r"\b(?:one|1|a) (?:free )?month\b", copy), copy
    assert {"free", "pro"} <= set(re.findall(r"\w+", copy)), copy
    assert re.search(r"\bonce (?:per|for each) account\b", copy), copy
    assert callout.evaluate("""e => e.scrollWidth <= e.clientWidth + 1 &&
        e.getBoundingClientRect().left >= 0 && e.getBoundingClientRect().right <= innerWidth + 1""")
    callout.get_by_role("link").click()


def register(page, email, invitation=None, manual=False, invalid=False):
    if invitation:
        page.goto(base + "/register" if manual else invitation)
    field = page.locator('input[name="ref"]')
    expected = parse_qs(urlsplit(invitation).query)["ref"][0] if invitation else ""
    expect(field).to_have_value("" if manual else expected)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
    if invalid:
        field.fill("ZZZZZZZZZZ" if expected != "ZZZZZZZZZZ" else "AAAAAAAAAA")
        fill_identity(page, email)
        with page.expect_response(lambda r: r.request.method == "POST" and r.url == base + "/register") as rejected:
            page.locator("form button[type=submit]").click()
        assert rejected.value.status == 422
        expect(page.get_by_role("alert")).to_contain_text("referral code")
    if manual:
        field.fill(expected.lower())
    fill_identity(page, email)
    page.locator("form button[type=submit]").click()
    page.wait_for_url("**/verify-email*")
    assert page.evaluate("async () => (await fetch('/api/referrals')).status") == 401
    return re.search(r"\b\d{8}\b", inbox.read_text(encoding="utf-8")).group()


def fill_identity(page, email):
    page.locator("#email").fill(email)
    page.locator("#display-name").fill("Test Visitor")
    page.locator("#country").select_option("germany")
    page.locator("#password").fill("Local-check-1234")


def confirm(page, token, destination="/home"):
    page.get_by_label("Verification code").fill(token)
    page.get_by_role("button", name="Verify email").click()
    page.wait_for_url(base + destination)


def progress(page, count):
    with page.expect_response("**/api/referrals") as fetched:
        page.locator("#refresh-referrals").click()
    assert fetched.value.ok
    data = fetched.value.json()
    assert data["verified"] == count and data["required"] == 7
    assert data["rewarded"] == (count == 7)
    assert data["code"] == code and data["link"] == invitation
    assert "@example.invalid" not in fetched.value.text()
    expect(page.locator("#referral-progress")).to_have_attribute("aria-valuenow", str(count))
    expected_plan = "pro" if count == 7 else "free"
    assert page.evaluate("async () => (await (await fetch('/api/plan')).json()).plan") == expected_plan
    return data


with worker(capture_mail=True) as (base, db), sync_playwright() as pw, pw.chromium.launch(channel="msedge") as browser:
    inbox = db.parents[2] / "signup-email.txt"
    errors = []
    owner = browser.new_page(viewport={"width": 1366, "height": 900}, reduced_motion="reduce")
    owner.on("pageerror", lambda exc: errors.append(str(exc)))
    # Keep copy/share tests away from the real clipboard and OS share sheet.
    owner.add_init_script("""
        Object.defineProperty(navigator, "clipboard", {value: {writeText: async v=>{window.copied=v}}});
        Object.defineProperty(navigator, "share", {value: async data=>{window.shared=data.url}});
    """)
    owner.goto(base + "/#plans")
    open_pricing_referral(owner, "#plans")
    assert urlsplit(owner.url).path == "/register"
    expect(owner.locator('input[name="next"]')).to_have_value("/profile#referrals")
    confirm(owner, register(owner, "host@example.invalid"), "/profile#referrals")
    expect(owner.locator("#referral-code")).to_be_visible()
    owner.goto(base + "/home")
    expect(owner.locator(".invite-link")).to_have_attribute("href", "/profile#referrals")
    owner.locator(".op-account-toggle").click()
    owner.locator('#op-account-menu a[href="/profile#referrals"]').click()
    expect(owner.locator("#referral-code")).to_be_visible()
    owner.set_viewport_size({"width": 390, "height": 844})
    owner.goto(base + "/plans")
    open_pricing_referral(owner, "#pricing")
    expect(owner).to_have_url(base + "/profile#referrals")
    expect(owner.locator("#referral-code")).to_be_visible()
    owner.set_viewport_size({"width": 1366, "height": 900})
    code = owner.locator("#referral-code").input_value()
    invitation = owner.locator("#referral-link").input_value()
    assert re.fullmatch("[A-Z0-9]{10}", code)
    assert invitation == base + "/register?ref=" + code
    key = owner.evaluate("async () => (await (await fetch('/api/account')).json()).storageKey")
    progress(owner, 0)
    for kind, value in [("code", code), ("link", invitation)]:
        owner.locator("#copy-referral-" + kind).click()
        owner.wait_for_function("value=>window.copied===value", arg=value)
    owner.locator("#share-referral").click()
    owner.wait_for_function("link=>window.shared===link", arg=invitation)

    for index, name in enumerate(("alex", "beth", "casey", "david", "eva", "frank", "grace")):
        width = 390 if index % 2 == 0 else 1366
        with browser.new_context(viewport={"width": width, "height": 844}, is_mobile=width == 390,
                                 has_touch=width == 390, reduced_motion="reduce") as ctx:
            friend = ctx.new_page()
            friend.on("pageerror", lambda exc: errors.append(str(exc)))
            token = register(friend, name + "@example.invalid", invitation, manual=index % 2 == 1, invalid=index == 1)
            # A submitted signup alone must never earn credit.
            progress(owner, index)
            confirm(friend, token)
            assert friend.evaluate("async () => (await (await fetch('/api/plan')).json()).plan") == "free"
            if index == 0:
                friend.goto(base + "/profile#referrals")
                expect(friend.locator("#referral-progress")).to_have_attribute("aria-valuenow", "0")
                assert friend.locator("#referral-code").input_value() != code
                assert friend.evaluate("""async key => (await fetch('/api/referrals', {
                    headers: {'X-Workspace-Account':key}
                })).status""", key) == 409
            result = progress(owner, index + 1)
    assert 28 <= (result["accessUntil"] - result["earnedAt"]) / 86_400_000 <= 31
    with browser.new_context() as extra:
        page = extra.new_page()
        confirm(page, register(page, "eighth@example.invalid", invitation))
    assert progress(owner, 7)["accessUntil"] == result["accessUntil"]
    billing = owner.evaluate("async () => (await (await fetch('/api/profile/billing')).json()).message")
    assert "Pro access through" in billing and "paid upfront" not in billing
    owner.set_viewport_size({"width": 390, "height": 844})
    owner.reload()
    expect(owner.locator("#referral-status")).to_contain_text("earned a free month")
    assert owner.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
    assert progress(owner, 7)["accessUntil"] == result["accessUntil"]
    with closing(sqlite3.connect(db)) as conn:
        assert conn.execute("SELECT COUNT(*) FROM prepaid_orders").fetchone()[0] == 0
    assert not errors, errors
    print("Referral signup, seven verified friends, progress, isolation and one Pro month passed.")
