"""Run the anonymous check, email confirmation, second tab, free preview and quotas locally."""
from ats_fixture import worker, sign_in
from common import CV, JOB
from playwright.sync_api import sync_playwright, expect
import re, sqlite3
from contextlib import closing

def layout(page):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")

def preview_action(page, selector):
    action=page.locator(selector)
    expect(action).to_have_count(1)
    expect(action).to_be_in_viewport(ratio=1)
    assert action.evaluate("""link=>{
        const rect=link.getBoundingClientRect();
        const score=document.querySelector('#overall').getBoundingClientRect();
        const report=document.querySelector('#report').getBoundingClientRect();
        return rect.top >= score.bottom && rect.bottom <= report.top && rect.height >= 44;
    }""")

def check_signup(browser, width):
    with worker(hosted_confirmation=True, capture_mail=True) as (base, db):
        ctx = browser.new_context(viewport={"width":width,"height":844},is_mobile=width<600,has_touch=width<600)
        errors, posts = [], []
        ctx.on("page", lambda pg: pg.on("pageerror", lambda exc: errors.append(str(exc))))
        ctx.on("request", lambda r: posts.append(r.url) if r.method=="POST" else None)
        page = ctx.new_page()
        page.goto(base+"/")
        page.locator("a.check.cta").first.click(timeout=15000)
        page.wait_for_url(base+"/ats-checker")
        expect(page.locator("#run")).to_be_enabled()
        expect(page.locator("#link-mode")).to_be_visible()
        expect(page.locator("#balance")).to_contain_text("Unlimited")
        layout(page)
        assert ctx.request.get(base+"/api/ats-score").status==401
        assert ctx.request.get(base+"/api/resume-preview").status==401
        page.locator("#file").set_input_files({"name":"bad.txt","mimeType":"text/plain","buffer":b"tiny"})
        page.locator("#run").click()
        expect(page.locator("#message")).not_to_have_text("")
        expect(page.locator("#run")).to_be_enabled()
        expect(page.locator("#score-card")).to_be_hidden()
        page.locator("#file").set_input_files({"name":"Example.txt","mimeType":"text/plain","buffer":CV.encode()})
        page.locator("#link-mode").click()
        link="https://careers.example.org/jobs/analytics"
        page.locator("#url").fill(link)
        def handle(route):
            assert route.request.post_data_json=={"url":link}
            assert "x-workspace-account" not in route.request.headers
            route.fulfill(json={"text":JOB+" Added by import."})
        page.route("**/api/ats-job-text",handle)
        page.locator("#read").click()
        expect(page.locator("#jd")).to_have_value(JOB+" Added by import.")
        layout(page)
        page.locator("#run").click()
        expect(page.locator("#results")).to_be_visible()
        page.locator("#again").click()
        link+="-two"
        page.locator("#url").fill(link)
        expect(page.locator("#jd")).to_be_hidden()
        page.locator("#run").click()
        expect(page.locator("#results")).to_be_visible()
        assert len(posts)==2 and all(u.endswith("/api/ats-job-text") for u in posts),posts
        posts.clear()
        page.locator("#paste").click()
        for i in range(4):
            page.locator("#jd").fill(JOB+" Reporting and SQL "* (i+1))
            page.locator("#run").click()
            expect(page.locator("#results")).to_be_visible()
            expect(page.locator("#run")).to_be_enabled()
        page.locator("#jd").fill(JOB)
        page.locator("#run").click()
        expect(page.locator("#results")).to_be_visible(timeout=16000)
        score=page.locator("#overall").inner_text()
        details=page.locator("#report").inner_text()
        assert "Missing job keywords" in details and "What to review" in details
        preview_action(page,"#guest-signup")
        expect(page.locator("#member-next")).to_be_hidden()
        expect(page.locator("#guest-retention")).to_contain_text("same browser within an hour")
        expect(page.locator("#guest-note")).to_contain_text("this job")
        assert not posts, posts
        assert "Jane Doe" not in page.evaluate("JSON.stringify(localStorage)")
        layout(page)
        page.reload()
        expect(page.locator("#run")).to_be_enabled()
        expect(page.locator("#jd")).to_have_value(JOB)
        expect(page.locator("#overall")).to_have_text(score)
        other=ctx.new_page()
        other.goto(base+"/ats-checker")
        expect(other.locator("#guest-next")).to_be_hidden()
        expect(other.locator("#run")).to_be_enabled()
        expect(other.locator("#results")).to_be_hidden()
        other.evaluate("Object.defineProperty(window,'localStorage',{get(){throw new Error('Storage disabled')}})")
        other.locator("#file").set_input_files({"name":"Example.txt","mimeType":"text/plain","buffer":CV.encode()})
        other.locator("#jd").fill(JOB)
        other.locator("#link-mode").click()
        other.locator("#url").fill("https://127.0.0.1/private")
        other.locator("#read").click()
        expect(other.locator("#message")).to_contain_text("public https")
        other.locator("#paste").click()
        expect(other.locator("#jd")).to_have_value(JOB)
        other.locator("#run").click()
        expect(other.locator("#overall")).to_have_text(score)
        expect(other.locator("#guest-retention")).to_contain_text("unavailable")
        other.locator("#run").click()
        expect(other.locator("#run")).to_be_enabled()
        other.close()
        page.locator("#guest-signup").click()
        page.locator("#email").fill("qa@example.invalid")
        page.locator("#display-name").fill("Test Applicant")
        page.locator("#country").select_option("germany")
        page.locator("#password").fill("Browser test password!")
        page.get_by_role("button",name="Register",exact=True).click()
        expect(page.get_by_role("heading",name="Check your email")).to_be_visible()
        expect(page.locator("body")).to_contain_text("return to this browser")
        assert any(c["name"].endswith("-ats-return") and c["httpOnly"] for c in ctx.cookies())
        check=ctx.new_page()
        check.goto((db.parents[2]/"hosted-confirmation.txt").read_text(encoding="utf-8"))
        check.get_by_role("button",name="Confirm my email").click()
        check.get_by_role("link",name="Log in",exact=True).click()
        check.locator("#email").fill("qa@example.invalid")
        check.locator("#password").fill("Browser test password!")
        check.get_by_role("button",name="Log in",exact=True).click()
        check.wait_for_url(base+"/ats-checker")
        expect(check.locator("#balance")).to_have_text("Unlimited free ATS checks")
        expect(check.locator("#overall")).to_have_text(score)
        assert check.locator("#report").inner_text()==details
        expect(check.locator("#jd")).to_have_value(JOB)
        preview_action(check,"#open-preview")
        expect(check.locator("#guest-next")).to_be_hidden()
        assert not check.evaluate("Object.keys(localStorage).some(k=>k.startsWith('ats:transfer:'))")
        assert not any(c["name"].endswith("-ats-return") for c in ctx.cookies())
        layout(check)
        assert not [u for u in posts if "/api/ats-score" in u or "/api/resume-preview" in u]
        check.locator("#open-preview").click()
        expect(check.locator("#preview-job")).to_have_value(JOB)
        expect(check.locator("#preview-build [data-cv-name]")).to_contain_text("Example.txt")
        with check.expect_response(lambda r:r.url.endswith("/api/resume-preview") and r.request.method=="POST") as pending:
            check.get_by_role("button",name="Build preview").click()
        response=pending.value
        assert response.ok and response.request.post_data_json["cvText"].strip()==CV.strip()
        expect(check.locator("#free-result canvas").first).to_be_visible(timeout=45000)
        assert not check.locator("#free-result a[download]").count()
        layout(check)
        assert check.evaluate("async()=> (await fetch('/api/resume-preview',{method:'POST',body:'{}'})).status")==409
        check.goto(base+"/ats-checker")
        expect(check.locator("#balance")).to_have_text("Unlimited free ATS checks")
        expect(check.locator("#overall")).to_have_text(score)
        expect(check.locator("#open-preview")).to_contain_text("View saved preview")
        for i in range(6):
            check.locator("#jd").fill(JOB+" Data quality and reporting."*i)
            check.locator("#run").click()
            expect(check.locator("#results")).to_be_visible()
            expect(check.locator("#run")).to_be_enabled()
            if i==0:
                expect(check.locator("#overall")).to_have_text(score)
        assert not [u for u in posts if "/api/ats-score" in u]
        check.reload()
        expect(check.locator("#balance")).to_have_text("Unlimited free ATS checks")
        expect(check.locator("#run")).to_be_enabled()
        expect(check.locator("#open-preview")).to_contain_text("View saved preview")
        check.locator("#open-preview").click()
        expect(check.locator("#free-result canvas").first).to_be_visible(timeout=45000)
        expect(check.locator("#free-result a[download]")).to_have_count(0)
        with closing(sqlite3.connect(db)) as conn:
            assert conn.execute("select count(*) from ats_free_checks").fetchone()[0]==0
            assert conn.execute("select count(*) from resume_previews").fetchone()[0]==1
        sign_in(ctx,base,db,"second-account")
        check.goto(base+"/ats-checker")
        expect(check.locator("#balance")).to_have_text("Unlimited free ATS checks")
        expect(check.locator("#results")).to_be_hidden()
        expect(check.locator("#jd")).to_have_value("")
        check.route("**/api/ats-score",lambda route:route.abort())
        check.reload()
        expect(check.locator("#run")).to_be_enabled()
        check.locator("#file").set_input_files({"name":"Example.txt","mimeType":"text/plain","buffer":CV.encode()})
        check.locator("#jd").fill(JOB)
        check.locator("#run").click()
        expect(check.locator("#overall")).to_have_text(score)
        assert not errors,errors
        print(width,"PASS, score",score,"retained across tabs, 6 signed-in checks, 1 preview, account isolation")
        ctx.close()

def check_local_code(browser):
    with worker(capture_mail=True) as (base,db):
        ctx=browser.new_context(viewport={"width":390,"height":844},is_mobile=True,has_touch=True)
        page=ctx.new_page()
        page.set_content("<pre style='white-space:pre-wrap'></pre>")
        page.locator("pre").evaluate("(el,text)=>el.textContent=text",CV)
        pdf=page.pdf(format="A4")
        page.goto(base+"/ats-checker")
        page.locator("#file").set_input_files({"name":"Example.pdf","mimeType":"application/pdf","buffer":pdf})
        page.locator("#run").click()
        expect(page.locator("#results")).to_be_visible(timeout=20000)
        score=page.locator("#overall").inner_text()
        expect(page.locator("#report")).to_contain_text("Add a job description")
        expect(page.locator("#guest-note")).to_contain_text("Add a job posting")
        page.locator("#guest-signup").click()
        page.locator("#email").fill("ats-local@example.invalid")
        page.locator("#display-name").fill("ATS Guest")
        page.locator("#country").select_option("germany")
        page.locator("#password").fill("Browser test password!")
        page.get_by_role("button",name="Register",exact=True).click()
        page.wait_for_url("**/verify-email*")
        code=re.search(r"\b\d{8}\b",(db.parents[2]/"signup-email.txt").read_text(encoding="utf-8")).group()
        page.get_by_label("Verification code").fill(code)
        page.get_by_role("button",name="Verify email").click()
        page.wait_for_url(base+"/ats-checker")
        expect(page.locator("#overall")).to_have_text(score)
        expect(page.locator("#balance")).to_have_text("Unlimited free ATS checks")
        preview_action(page,"#open-preview")
        expect(page.locator("#open-preview")).to_contain_text("Add job posting")
        page.locator("#open-preview").click()
        expect(page.locator("#preview-build [data-cv-name]")).to_contain_text("Example.pdf")
        expect(page.locator("#preview-job")).to_have_value("")
        ctx.close()
        print("PDF without posting, local signup code and retained score passed")

with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="msedge")
    for width in (1366,390):
        check_signup(browser,width)
    check_local_code(browser)
    browser.close()
