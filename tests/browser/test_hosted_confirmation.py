"""Exercise the hosted confirmation links with a disposable authentication provider."""
from ats_fixture import worker
from playwright.sync_api import expect, sync_playwright
from contextlib import closing
import sqlite3

with worker(hosted_confirmation=True, capture_mail=True) as (base, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    context = browser.new_context()
    registration = context.new_page()
    registration.goto(base + "/register")
    registration.locator("#email").fill("qa@example.invalid")
    registration.locator("#display-name").fill("Mail QA")
    registration.locator("#country").select_option("germany")
    registration.locator("#password").fill("Browser test password!")
    registration.get_by_role("button", name="Register", exact=True).click()
    expect(registration.get_by_role("heading", name="Check your email")).to_be_visible()
    inbox = db.parents[2] / "hosted-confirmation.txt"
    original_link = inbox.read_text(encoding="utf-8")
    assert registration.request.get(base + "/api/account").status == 401

    registration.get_by_role("link", name="request a fresh confirmation email").click()
    for attempt in range(2):
        registration.get_by_label("Email", exact=True).fill("qa@example.invalid")
        registration.get_by_role("button", name="Send confirmation email").click()
        if attempt == 0:
            expect(registration.get_by_role("alert")).to_contain_text("Email delivery is temporarily unavailable")
        else:
            expect(registration.get_by_role("heading", name="Check your inbox")).to_be_visible()
    fresh_link = inbox.read_text(encoding="utf-8")
    assert fresh_link != original_link

    original = context.new_page()
    original.goto(original_link)
    original.get_by_role("button", name="Confirm my email").click()
    expect(original.get_by_role("heading", name="This confirmation link has expired or was already used")).to_be_visible()

    first, second = context.new_page(), context.new_page()
    first.goto(fresh_link)
    second.goto(fresh_link)
    expect(first.get_by_role("button", name="Confirm my email")).to_be_enabled()
    assert "#" not in first.url
    with first.expect_response(lambda r: r.request.method == "POST") as submitted:
        first.get_by_role("button", name="Confirm my email").click()
    assert submitted.value.request.all_headers()["origin"] == base
    expect(first.get_by_role("heading", name="Email confirmed")).to_be_visible()
    assert first.request.get(base + "/api/account").status == 401
    with closing(sqlite3.connect(db)) as conn:
        assert conn.execute("SELECT event,state,recipient FROM privacy_mail").fetchall() == [("welcome", "accepted", None)]

    second.get_by_role("button", name="Confirm my email").click()
    expect(second.get_by_role("heading", name="This confirmation link has expired or was already used")).to_be_visible()
    first.get_by_role("link", name="Log in", exact=True).click()
    first.locator("#email").fill("qa@example.invalid")
    first.locator("#password").fill("Browser test password!")
    first.get_by_role("button", name="Log in", exact=True).click()
    first.wait_for_url("**/home")
    with closing(sqlite3.connect(db)) as conn:
        assert conn.execute("SELECT event,state,recipient FROM privacy_mail ORDER BY rowid").fetchall() == [
            ("welcome", "accepted", None), ("signin", "accepted", None),
        ]
    browser.close()
print("Hosted registration, resend after a provider failure, one-time confirmation, welcome and sign-in passed.")
