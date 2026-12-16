"""Exercise the application picker, local uploads and offline shortcuts with disposable data."""
import json, os, sqlite3, time
from contextlib import closing
from hashlib import sha256
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect
from common import OUT

os.environ["TEST_MOCK_INTERVIEW_CHAT"] = "1"
with worker() as (base, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    ctx = browser.new_context(viewport={"width":1366,"height":920})
    sign_in(ctx,base,db,"picker-user")
    subscribe(db,"picker-user")
    with closing(sqlite3.connect(db)) as conn, conn:
        if sqlite3.sqlite_version_info < (3,38,0):
            conn.create_function("unixepoch",0,lambda:int(time.time()))
        for user,company in [("picker-user","First Analytics"),("other-user","Other company")]:
            project = {"cv":"Automated SQL checks for monthly reports.", "status":"interview",
                       "title":"Data Analyst","job":"Maintain reports and dashboards.","company":company}
            conn.execute("INSERT INTO resume_projects VALUES(?,?,?,?)",
                         (sha256(user.encode()).hexdigest(),"Analyst",json.dumps(project),123456))
    p = ctx.new_page()
    errors, requests = [], []
    p.on("pageerror",lambda e: errors.append(str(e)))
    p.on("request",lambda r: requests.append(r.post_data_json) if r.url.endswith("/api/interview-chat") and r.method=="POST" else None)
    p.goto(base+"/jobs/prep")
    p.locator("#prep-chat > summary").click()
    expect(p.locator("#chat-count")).to_have_text("10 of 10 left today")
    p.locator("#chat-practice").click()
    expect(p.locator("#chat-status")).to_contain_text("role and company")
    assert not requests
    p.locator("[data-mode=saved]").click()
    expect(p.locator("#chat-project option")).to_have_count(2)
    expect(p.locator("#chat-project")).not_to_contain_text("Other company")
    p.locator("#chat-project").select_option("0")
    expect(p.locator("#chat-company")).to_have_value("First Analytics")
    expect(p.locator("#chat-role")).to_have_value("Data Analyst")
    p.locator("#chat-share").check()
    p.locator("#chat-example").click()
    expect(p.locator("#chat-log p")).to_have_count(2)
    assert requests[0]["project"]=="Analyst" and "SQL" in requests[0]["resume"]
    assert "dashboards" in requests[0]["job"]
    expect(p.locator("#role")).to_have_value("")
    p.set_viewport_size({"width":390,"height":844})
    p.locator("[data-mode=upload]").click()
    expect(p.locator("#chat-log p")).to_have_count(0)
    expect(p.locator("#chat-share")).not_to_be_checked()
    expect(p.locator("#chat-company")).to_have_value("")
    p.locator("#chat-cv-file").set_input_files({"name":"cv.txt","mimeType":"text/plain",
        "buffer":b"Built automated pipeline tests in Python. Reduced reporting delays by two hours."})
    expect(p.locator("#chat-resume")).to_have_value("Built automated pipeline tests in Python. Reduced reporting delays by two hours.")
    expect(p.locator("#chat-upload input[type=file]")).to_have_count(1)
    links=[]
    def posting(route):
        body=route.request.post_data_json
        links.append(body)
        if body["url"].endswith("/expired"):
            route.fulfill(status=422,json={"error":"Posting unavailable"})
        else:
            route.fulfill(json={"title":"Data Engineer","company":"Second Analytics","text":"Build data pipelines with Python."})
    p.route("**/api/job-text",posting)
    p.locator("#chat-job-link").fill("https://example.com/data")
    p.locator("#chat-read").click()
    expect(p.locator("#chat-job")).to_have_value("Build data pipelines with Python.")
    assert links==[{"url":"https://example.com/data"}]
    expect(p.locator("#chat-role")).to_have_value("Data Engineer")
    expect(p.locator("#chat-company")).to_have_value("Second Analytics")
    p.locator("#chat-example").click()
    expect(p.locator("#chat-status")).to_contain_text("Tick the box")
    assert len(requests)==1
    p.locator("#chat-share").check()
    p.locator("#chat-example").click()
    expect(p.locator("#chat-count")).to_have_text("8 of 10 left today")
    assert "Python" in requests[-1]["resume"] and not requests[-1]["project"]
    assert requests[-1]["job"]=="Build data pipelines with Python." and "https://example.com" not in json.dumps(requests[-1])
    assert "lastAnswer" not in requests[-1] and "First Analytics" not in json.dumps(requests[-1])
    assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not p.evaluate("JSON.stringify(localStorage).includes('Second Analytics')")
    expect(p.locator("#chat-fields")).to_be_hidden()
    expect(p.locator("#chat-selection")).to_contain_text("Second Analytics")
    p.locator("#chat-adjust").click()
    p.locator("#chat-job-link").fill("https://example.com/expired")
    p.locator("#chat-job-link").press("Enter")
    expect(p.locator("#chat-source-status")).to_contain_text("paste the job description")
    expect(p.locator("#chat-job")).to_have_value("Build data pipelines with Python.")
    p.locator("#chat-practice").click()
    expect(p.locator("#chat-status")).to_contain_text("Select Read link")
    assert len(requests)==2
    p.locator("#chat-job").fill("Job title: Test Engineer\nCompany: New Employer\nWrite test cases.")
    expect(p.locator("#chat-job-link")).to_have_value("")
    expect(p.locator("#chat-read")).to_be_disabled()
    assert len(links)==2
    expect(p.locator("#chat-company")).to_have_value("New Employer")
    expect(p.locator("#chat-role")).to_have_value("Test Engineer")
    expect(p.locator("#chat-share")).not_to_be_checked()
    def offline(route):
        if route.request.method=="POST":
            route.fulfill(status=503,json={"error":"Luna is unavailable.","remaining":8,"limit":10})
        else:
            route.continue_()
    p.route("**/api/interview-chat",offline)
    p.locator("#chat-practice").click()
    expect(p.locator("#chat-local")).to_be_visible()
    expect(p.locator("#chat-status")).to_contain_text("Interview chat is unavailable.")
    expect(p.locator("#chat-status")).not_to_contain_text("Luna")
    assert "?" in p.locator("#chat-tip").inner_text()
    p.locator("#chat-share").check()
    p.locator("#chat-example").click()
    expect(p.locator("#chat-tip")).to_contain_text("Python")
    assert "Write test cases." in requests[-1]["job"] and "Second Analytics" not in json.dumps(requests[-1])
    expect(p.locator("#chat-question")).not_to_have_value("")
    expect(p.locator("#chat-count")).to_have_text("8 of 10 left today")
    p.locator("#chat-question").fill("Could we review my application?")
    p.locator("#chat-send").click()
    expect(p.locator("#chat-local")).to_be_hidden()
    expect(p.locator("#chat-status")).to_contain_text("Interview chat is unavailable.")
    expect(p.locator("#chat-question")).to_have_value("Could we review my application?")
    if os.getenv("INTERVIEW_CHAT_SCREENSHOT"):
        p.locator("#prep-chat").screenshot(path=OUT/"chat-materials.png")
    p.locator("#chat-clear").click()
    expect(p.locator("#chat-job")).to_have_value("")
    expect(p.locator("#chat-resume")).to_have_value("")
    expect(p.locator("#chat-company")).to_have_value("")
    assert not errors, errors
    browser.close()
    print("INTERVIEW CHAT SOURCES PASSED")
