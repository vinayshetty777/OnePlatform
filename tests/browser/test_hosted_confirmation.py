from ats_fixture import worker
from playwright.sync_api import expect, sync_playwright

with worker(hosted_confirmation=True) as (base, _), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    context = browser.new_context()
    link = base + "/confirm-email#browser-confirmation-fixture"
    original, second = context.new_page(), context.new_page()
    original.goto(link)
    second.goto(link)
    expect(original.get_by_role("button", name="Confirm my email")).to_be_enabled()
    assert "#" not in original.url
    with original.expect_response(lambda r: r.request.method == "POST") as submitted:
        original.get_by_role("button", name="Confirm my email").click()
    assert submitted.value.request.all_headers()["origin"] == base
    expect(original.get_by_role("heading", name="Email confirmed")).to_be_visible()
    second.get_by_role("button", name="Confirm my email").click()
    second.get_by_role("link", name="request a fresh confirmation email").click()
    second.get_by_label("Email", exact=True).fill("qa@example.invalid")
    second.get_by_role("button", name="Send confirmation email").click()
    expect(second.get_by_role("heading", name="Check your inbox")).to_be_visible()
    browser.close()
print("PASSED native confirmation, concurrent tabs, used link and resend.")
