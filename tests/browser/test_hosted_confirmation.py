"""Exercise the hosted confirmation links with a disposable authentication provider."""
from ats_fixture import worker, sign_in
from playwright.sync_api import expect, sync_playwright
from contextlib import closing
import sqlite3

with worker(hosted_confirmation=True, capture_mail=True) as (base, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    # Six previously verified friends. Only a fresh, verified account may
    # unlock the seventh slot, including after a resend in another browser.
    inviter = browser.new_context()
    sign_in(inviter, base, db, "hosted-inviter")
    owner = inviter.new_page()
    owner.goto(base + "/profile#referrals")
    expect(owner.locator("#referral-code")).to_be_visible()
    def owner_data(endpoint):
        return owner.evaluate("""async path=>{
            const response=await fetch(path,{cache:'no-store'});
            if(!response.ok)throw Error(path+' returned '+response.status);
            return response.json();
        }""", endpoint)
    def progress():
        return owner_data("/api/referrals")
    referral = progress()
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO account_contacts(user_id,email) VALUES('hosted-inviter','owner@example.invalid')")
        conn.executemany(
            "INSERT INTO referral_signups(account_key,referrer_key,mailbox_key,created_at,verified_at) "
            "SELECT ?,account_key,?,1,2 FROM referral_codes WHERE code=?",
            [(f"fixture-{i}", f"mailbox-{i}", referral["code"]) for i in range(6)],
        )
    context = browser.new_context()
    registration = context.new_page()
    registration.goto(referral["link"])
    expect(registration.locator("#referral-code")).to_have_value(referral["code"])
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

    assert progress()["verified"] == 6 and not progress()["rewarded"]
    assert owner_data("/api/plan")["plan"] == "free"
    first, second = browser.new_page(), context.new_page()
    first.goto(fresh_link)
    second.goto(fresh_link)
    expect(first.get_by_role("button", name="Confirm my email")).to_be_enabled()
    assert "#" not in first.url
    with first.expect_response(lambda r: r.request.method == "POST") as submitted:
        first.get_by_role("button", name="Confirm my email").click()
    assert submitted.value.request.all_headers()["origin"] == base
    expect(first.get_by_role("heading", name="Email confirmed")).to_be_visible()
    earned = progress()
    assert earned["verified"] == 7 and earned["rewarded"] and earned["accessUntil"]
    assert owner_data("/api/plan")["plan"] == "pro"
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
    assert progress() == earned
    with closing(sqlite3.connect(db)) as conn:
        assert conn.execute("SELECT event,state,recipient FROM privacy_mail ORDER BY rowid").fetchall() == [
            ("welcome", "accepted", None), ("signin", "accepted", None),
        ]
    browser.close()
print("Hosted registration, resend after a provider failure, one-time confirmation, welcome and sign-in passed.")
