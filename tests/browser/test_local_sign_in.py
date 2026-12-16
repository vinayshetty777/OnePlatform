"""Use the local identity provider and a fresh account database for the full login journey."""
from ats_fixture import worker
from playwright.sync_api import expect, sync_playwright
from contextlib import closing
import re
import sqlite3


def check_password_minimum(page, password, hint="Add 1 more character."):
    field = page.locator("#password")
    field.fill(password[:-1])
    assert not field.evaluate("el => el.checkValidity()")
    expect(page.locator("#password-hint")).to_have_text(hint)
    with page.expect_response(lambda response: response.request.method == "POST") as submitted:
        page.locator("form").evaluate("form => form.submit()")
    assert submitted.value.status == 400
    expect(page.get_by_role("alert")).to_have_text("Use at least 11 characters for your password.")
    field.fill(password)
    assert field.evaluate("el => el.checkValidity()")


with worker(capture_mail=True) as (base, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    page = browser.new_page(viewport={"width": 1440, "height": 920})
    page.goto(base + "/")
    page.locator('a[href^="/register"]:visible').first.click()
    email = "career-tester@example.invalid"
    password = "Local🔐Pass!"
    assert len(password) == 11
    page.locator("#email").fill(email)
    page.locator("#display-name").fill("Career Tester")
    page.locator("#country").select_option("germany")
    check_password_minimum(page, password)
    page.locator("form button[type=submit]").click()
    page.wait_for_url("**/verify-email*")
    expect(page.get_by_text("Enter the 8-digit code",exact=False)).to_contain_text("30 minutes")
    inbox = db.parents[2] / "signup-email.txt"
    def received_code():
        return re.search(r"\b\d{8}\b", inbox.read_text(encoding="utf-8")).group()

    expired_code = received_code()
    assert page.request.get(base + "/api/account").status == 401
    with browser.new_context() as guest:
        login = guest.new_page()
        login.goto(base + "/login")
        login.locator("#email").fill(email)
        login.locator("#password").fill(password)
        login.get_by_role("button", name="Log in", exact=True).click()
        expect(login.get_by_role("alert")).to_contain_text("Login failed")
    with closing(sqlite3.connect(db)) as conn, conn:
        ttl = conn.execute("SELECT expires-strftime('%s','now') FROM local_pending_signups WHERE email=?", (email,)).fetchone()[0]
        assert 1770 <= ttl <= 1800
        conn.execute("UPDATE local_pending_signups SET expires=strftime('%s','now') WHERE email=?", (email,))
    page.get_by_label("Verification code").fill(expired_code)
    page.get_by_role("button", name="Verify email").click()
    expect(page.get_by_role("alert")).to_contain_text("expired")
    assert page.request.get(base + "/api/account").status == 401
    page.get_by_role("link", name="Register again for a new code").click()
    page.locator("#email").fill(email)
    page.locator("#password").fill(password)
    page.locator("#display-name").fill("Career Tester")
    page.locator("#country").select_option("gh")
    page.get_by_role("button", name="Register", exact=True).click()
    page.wait_for_url("**/verify-email*")
    first_code = received_code()
    with closing(sqlite3.connect(db)) as conn:
        old_hash, = conn.execute("SELECT code_hash FROM local_pending_signups WHERE email=?", (email,)).fetchone()
    (inbox.parent / "signup-reject-once").touch()
    page.get_by_role("button", name="Send a fresh code").click()
    expect(page.get_by_role("alert")).to_contain_text("We couldn’t send a fresh code")
    assert received_code() == first_code
    with closing(sqlite3.connect(db)) as conn:
        assert conn.execute("SELECT code_hash FROM local_pending_signups WHERE email=?", (email,)).fetchone() == (old_hash,)
    page.get_by_role("button", name="Send a fresh code").click()
    expect(page.get_by_role("status")).to_contain_text("A fresh code is on its way.")
    code = received_code()
    assert code != first_code
    page.get_by_role("button", name="Send a fresh code").click()
    expect(page.get_by_role("alert")).to_contain_text("Please wait two minutes")
    assert received_code() == code
    page.get_by_label("Verification code").fill(first_code)
    page.get_by_role("button", name="Verify email").click()
    expect(page.get_by_role("alert")).to_contain_text("didn’t match")
    page.get_by_label("Verification code").fill(code)
    page.get_by_role("button", name="Verify email").click()
    page.wait_for_url("**/home")
    expect(page.locator("#search-country")).to_have_value("/gh")
    assert page.locator("#search-country option").count() == 249
    prices = page.evaluate("async () => (await fetch('/api/offers')).json()")
    assert prices["market"] == "INTL" and prices["countryName"] == "Ghana"
    account = page.evaluate("async () => (await fetch('/api/account')).json()")
    assert account["storageKey"]
    page.locator(".op-account-toggle").click()
    page.locator("#op-account-menu").get_by_role("link", name="Profile").click()
    page.wait_for_url("**/profile")
    assert page.evaluate("async () => (await fetch('/api/profile/details')).ok")

    page.locator(".op-account-toggle").click()
    page.locator("#signout").click()
    page.wait_for_url("**/login")
    assert all(c["name"] != "__Host-role-desk-session" for c in page.context.cookies())
    assert page.request.get(base + "/api/profile/details").status in (401, 403)
    page.locator("#email").fill(email)
    page.locator("#password").fill("Incorrect-example!")
    page.locator("form button[type=submit]").click()
    expect(page.get_by_role("alert")).to_contain_text("Login failed")
    check_password_minimum(page, password, hint="Enter your account password.")
    page.locator("form button[type=submit]").click()
    page.wait_for_url("**/home")
    signed_in = page.evaluate("async () => (await fetch('/api/account')).json()")
    assert signed_in["storageKey"] == account["storageKey"]
    page.goto(base + "/support")
    page.get_by_label("Your email").fill(email)
    page.get_by_label("Your question").fill("Can you help me find my account settings?")
    page.get_by_role("button", name="Send to support").click()
    expect(page.locator("#status")).to_contain_text(re.compile(r"Your reference is [a-f0-9]{20}"))
    with closing(sqlite3.connect(db)) as conn:
        rows = conn.execute("SELECT event,state,recipient FROM privacy_mail ORDER BY rowid").fetchall()
        assert conn.execute("SELECT COUNT(*) FROM local_pending_signups").fetchone()[0] == 0
    assert rows == [(event, "accepted", None) for event in ("welcome","signin","support")], rows
    with browser.new_context() as guest:
        reset = guest.new_page()
        reset.goto(base + "/login?next=%2Fresume-builder%3Ftemplate%3Dstudio%26project%3Dprivate")
        reset.get_by_role("link", name="Forgot your password?").click()
        expect(reset.locator('input[name=next]')).to_have_value("/resume-builder?template=studio")
        reset.get_by_role("link", name="Log in", exact=True).click()
        reset.get_by_role("link", name="Create an account").click()
        reset.locator("#country").select_option("gh")
        reset.locator("#email").fill(email.upper())
        reset.locator("#display-name").fill("Duplicate")
        reset.locator("#password").fill("Unrelated password")
        reset.get_by_role("button", name="Register", exact=True).click()
        expect(reset.get_by_role("heading", name="An account with this email already exists.")).to_be_visible()
        expect(reset.get_by_label("Email", exact=True)).to_have_value(email)
        reset_mail = db.parents[2] / "reset-email.txt"
        assert not reset_mail.exists()
        reset.get_by_role("button", name="Email me a password reset link").click()
        expect(reset.get_by_role("heading", name="Check your email")).to_be_visible()
        link = re.search(r"https?://[^\s]+/reset-password\?code=[a-f0-9]+", reset_mail.read_text(encoding="utf-8")).group()
        reset.goto(link)
        assert reset.url == base + "/reset-password"
        reset.get_by_label("New password").fill("Another Local Pass!")
        reset.get_by_role("button", name="Save new password").click()
        expect(reset.get_by_role("heading", name="Your password has been reset")).to_be_visible()
        expect(reset.get_by_role("link", name="Log in with your new password")).to_have_attribute("href", "/login?next=%2Fresume-builder%3Ftemplate%3Dstudio")
        assert "template" not in reset_mail.read_text(encoding="utf-8")
        assert not any(c["name"].endswith("reset-destination") for c in guest.cookies())
        assert page.request.get(base + "/api/account").status == 401
        reset.goto(link)
        reset.get_by_label("New password").fill("Another password again")
        reset.get_by_role("button", name="Save new password").click()
        expect(reset.get_by_role("alert")).to_contain_text("expired")
        reset.goto(base + "/login")
        reset.locator("#email").fill(email)
        reset.locator("#password").fill(password)
        reset.get_by_role("button", name="Log in", exact=True).click()
        expect(reset.get_by_role("alert")).to_contain_text("Login failed")
        reset.locator("#password").fill("Another Local Pass!")
        reset.get_by_role("button", name="Log in", exact=True).click()
        reset.wait_for_url("**/home")
        assert reset.evaluate("async () => (await (await fetch('/api/account')).json()).storageKey") == account["storageKey"]
    browser.close()
    print("Registration, failed and successful resend, code verification, emailed reset, session revocation, sign-in and support passed.")
