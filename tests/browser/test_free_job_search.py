"""Exercise the real Worker and UI with synthetic external listings and disposable accounts."""
import os
from common import CV
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright,expect

os.environ["TEST_ONE_FREE_SEARCH"]="1"
with worker() as (base,db), sync_playwright() as pw, pw.chromium.launch(channel="msedge") as browser:
    for width in (1366,390):
        user="five-"+str(width)
        ctx=browser.new_context(viewport={"width":width,"height":870},is_mobile=width<600,has_touch=width<600)
        sign_in(ctx,base,db,user,"gb")
        p=ctx.new_page()
        calls=[]; errors=[]
        p.on("pageerror",lambda e: errors.append(str(e)))
        p.on("request",lambda r:calls.append(r.post_data) if r.method=="POST" and r.url.endswith("/api/jobs/free") else None)
        p.goto(base+"/jobs")
        expect(p.locator("#free-note")).to_be_visible(timeout=15000)
        if width==1366:
            p.locator("#search-cv").set_input_files({"name":"Example.txt","mimeType":"text/plain","buffer":CV.encode()})
            expect(p.locator("#cv-skills")).to_contain_text("Python")
            p.wait_for_timeout(650)
            assert not calls
        p.locator("#country-pick").select_option("gb")
        p.locator("#role").fill("Data Engineer")
        p.locator("#location").fill("London")
        p.locator("#location").press("Escape")
        p.locator("#days").select_option("")
        p.locator("#entry-scope").select_option("")
        p.locator("#search").click()
        cards=p.locator("#results article")
        expect(cards).to_have_count(5,timeout=16000)
        expect(p.locator("#free-upgrade a")).to_have_attribute("href","/plans")
        expect(p.locator("#load-more")).to_be_hidden()
        assert len(calls)==1 and "Jane" not in calls[0] and "example.com" not in calls[0]
        if width==1366:
            expect(cards.first.locator(".fit")).to_contain_text("ATS match",timeout=12000)
        expect(p.get_by_text("Open job posting",exact=True)).to_have_count(5)
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
        titles=cards.all_text_contents()
        urls=cards.locator("a[target=_blank]").evaluate_all("links=>links.map(a=>a.href).sort()")
        p.reload()
        expect(cards).to_have_count(5)
        assert urls==cards.locator("a[target=_blank]").evaluate_all("links=>links.map(a=>a.href).sort()")
        assert len(calls)==1
        p.locator("#free-upgrade a").click()
        p.wait_for_url("**/plans")
        subscribe(db,user)
        p.goto(base+"/jobs")
        expect(p.locator("#search")).to_be_enabled()
        expect(p.locator("#free-note")).to_be_hidden()
        p.locator("#role").fill("Data Engineer")
        p.locator("#days").select_option("")
        p.locator("#search").click()
        expect(cards.nth(5)).to_be_visible(timeout=15000)
        assert not errors,errors
        print(width,"PASS free five, reload, Pro unlock",cards.count())
        ctx.close()
