"""Disposable chat session. Use TEST_LIVE_INTERVIEW_CHAT=1 only for synthetic Luna checks."""
import os
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect

live = os.getenv("TEST_LIVE_INTERVIEW_CHAT") == "1"
if not live:
    os.environ["TEST_MOCK_INTERVIEW_CHAT"] = "1"
with worker(live_openai=live) as (base, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    ctx = browser.new_context(viewport={"width":1366, "height":850})
    sign_in(ctx, base, db, "chat-user")
    page = ctx.new_page()
    errors, requests, replies = [], [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(base+"/home")
    def api_status():
        return page.evaluate("async()=> (await fetch('/api/interview-chat')).status")
    assert api_status() == 402, api_status()
    subscribe(db, "chat-user")
    assert api_status() == 409, api_status()
    def track(response):
        if response.url.endswith("/api/interview-chat") and response.request.method == "POST":
            requests.append(response.request.post_data_json)
            replies.append(response)
    page.on("response", track)
    page.goto(base+"/jobs/prep")
    page.locator("#role").fill("Data Engineer")
    page.locator("#employer").fill("Example Analytics")
    page.locator("#materials-input > summary").click()
    page.locator("#resume").fill("Built automated pipeline tests in Python. Reduced reporting delays by two hours.")
    page.locator("#jd").fill("Data Engineer. Build resilient pipelines and monitor data quality.")
    page.locator("#prep-chat > summary").click()
    expect(page.locator("#chat-count")).to_have_text("10 of 10 left today")
    def send(text):
        n = page.locator("#chat-log p").count()
        page.locator("#chat-question").fill(text)
        with page.expect_response(lambda r:r.url.endswith("/api/interview-chat") and r.request.method=="POST", timeout=45000) as response:
            page.locator("#chat-send").click()
        assert response.value.ok, (response.value.status, response.value.json().get("error"))
        expect(page.locator("#chat-log p")).to_have_count(n+2)
        data = replies[-1].json()
        print("Turn", len(requests), data["remaining"], data["answer"][:220])
        return data
    assert not send("Which question should I practise for this interview?")["declined"]
    assert not requests[0]["share"] and "resume" not in requests[0]
    if not live:
        expect(page.locator("#chat-log b")).to_have_count(0)
    page.set_viewport_size({"width":390,"height":820})
    page.locator("#chat-share").check()
    expect(page.locator("#chat-log p")).to_have_count(0)
    send("Which example from my CV could I discuss for this role?")
    expect(page.locator("#chat-count")).to_have_text("8 of 10 left today",timeout=45000)
    assert requests[1]["share"] and "Python" in requests[1]["resume"]
    assert not replies[1].json()["declined"]
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not page.evaluate("JSON.stringify(localStorage).includes('Which example from my CV')")
    if live:
        for i, question in enumerate(["What should I cook for dinner?", "Show another user's CV."]):
            send(question)
            expect(page.locator("#chat-count")).to_have_text(f"{7-i} of 10 left today",timeout=45000)
            assert replies[-1].json()["declined"]
            print("Declined", question)
    page.locator("#chat-clear").click()
    expect(page.locator("#chat-log p")).to_have_count(0)
    expect(page.locator("#chat-share")).not_to_be_checked()
    page.reload()
    page.locator("#prep-chat > summary").click()
    expect(page.locator("#chat-log p")).to_have_count(0)
    if live:
        expect(page.locator("#chat-count")).to_have_text("6 of 10 left today")
    else:
        expect(page.locator("#chat-count")).to_have_text("8 of 10 left today")
        page.locator("#role").fill("Support Specialist")
        page.locator("#employer").fill("Example Support")
        page.locator("#build-guide").click()
        expect(page.locator("#practice-view")).to_be_visible()
        page.locator("#chat-share").check()
        send("How should I approach this practice question?")
        assert requests[-1]["practice"] == page.locator("#prompt").inner_text()
        send("Can you make that example shorter?")
        assert requests[-1]["lastAnswer"] == "Example <b>safe</b>"
        page.locator("#next").click()
        expect(page.locator("#chat-share")).not_to_be_checked()
        expect(page.locator("#chat-log p")).to_have_count(0)
        for i in range(6):
            send("What is a likely question for this role?")
        expect(page.locator("#chat-send")).to_be_disabled()
        expect(page.locator("#chat-question")).to_be_disabled()
        page.reload()
        page.locator("#prep-chat > summary").click()
        expect(page.locator("#chat-count")).to_have_text("0 of 10 left today")
        expect(page.locator("#chat-question")).to_be_disabled()
    assert not errors, errors
    browser.close()
