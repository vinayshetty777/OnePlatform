"""Journey from filtered listings into role/company practice on a disposable Worker."""
from datetime import datetime, timedelta, timezone
from pathlib import Path
import os
from ats_fixture import worker,sign_in,subscribe
from playwright.sync_api import sync_playwright,expect


def row(title,company,days,slug):
    return {"title":title,"company":company,"location":"Berlin","url":"https://example.org/"+slug,
            "source":"Example careers","posted":(datetime.now(timezone.utc)-timedelta(days=days)).isoformat(),
            "seniority":"Entry / associate","description":"Review event quality and document a rollback plan for the team."}


with worker() as (base,db),sync_playwright() as pw:
    browser=pw.chromium.launch(channel="msedge")
    ctx=browser.new_context(viewport={"width":1280,"height":850})
    sign_in(ctx,base,db,"studio-search");subscribe(db,"studio-search")
    page=ctx.new_page()
    errors=[];requests=[]
    page.on("pageerror",lambda e: errors.append(str(e)))
    def search(route):
        requests.append(route.request.url)
        route.fulfill(json={"jobs":[row("Data Engineer","Microsoft",1,"a"),row("Junior Data Engineer","Acme",3,"b"),
                                    row("Data Engineer","Acme",9,"c")],"checked":1,"providers":["Example careers"]})
    page.route("**/api/jobs?*",search)
    page.goto(base+"/germany?role=data")
    expect(page.locator("#listing-trends")).to_be_visible()
    expect(page.locator("#activity-roles a")).to_have_text("Data Engineer · 2 recent (+1)")
    page.locator("#toggle-filters").click()
    page.locator("#company").select_option("Microsoft")
    expect(page.locator("#results .job")).to_have_count(1)
    expect(page.locator("#activity-title")).to_contain_text("Recently posted")
    page.locator("#results .prep-link").click()
    expect(page.locator("#role")).to_have_value("Data Engineer")
    expect(page.locator("#employer")).to_have_value("Microsoft")
    expect(page.locator("#level")).to_have_value("Entry")
    assert "rollback" in page.locator("#jd").input_value()
    assert "f_company=Microsoft" in page.locator("#back-jobs").get_attribute("href")
    expect(page.locator('#op-main-menu [aria-current="page"]')).to_have_text("Interview prep")
    page.locator("#build-guide").click()
    expect(page.locator("#prompt")).to_contain_text("schema migration")
    expect(page.locator("#context")).to_contain_text("Microsoft")
    page.locator("#clock-toggle").click()
    expect(page.locator("#clock")).to_have_text("1:59",timeout=6000)
    page.locator("#clock-toggle").click()
    expect(page.locator("#clock-toggle")).to_have_text("Continue")
    page.locator("#answer").fill("Compare source IDs and reconcile affected partitions.")
    page.locator("#next").click()
    expect(page.locator("#prompt")).to_contain_text("Microsoft")
    expect(page.locator("#clock")).to_have_text("2:00")
    page.get_by_role("link",name="Change session").click()
    page.locator("#featured-roles button").filter(has_text="Agentic AI Engineer").click()
    expect(page.locator("#peek-prompt")).to_contain_text("wrong ticket")
    page.locator("#employer").fill("North Harbour")
    page.locator("#build-guide").click()
    expect(page.locator("#prompt")).to_contain_text("wrong ticket")
    page.get_by_role("link",name="Change session").click()
    page.locator("#session-list button").filter(has_text="Microsoft").click()
    page.locator("#prev").click()
    expect(page.locator("#answer")).to_have_value("Compare source IDs and reconcile affected partitions.")
    page.get_by_role("link",name="Change session").click()
    page.locator("#find-track").fill("reconciliation")
    expect(page.locator("#track-grid button").first).to_be_visible()
    page.locator("#find-track").fill("")
    page.locator("#role").fill("Maritime Surveyor")
    page.locator("#employer").fill("Port Works")
    page.locator("#materials-input > summary").click()
    page.locator("#jd").fill("")
    page.locator("#link").fill("")
    page.locator("#build-guide").click()
    expect(page.locator("#prompt")).to_contain_text("Maritime Surveyor")
    expect(page.locator("#session-reading a").last).to_have_attribute("href","https://dataford.io/interview-guides")
    page.get_by_role("link",name="Change session").click()
    page.set_viewport_size({"width":390,"height":820})
    page.locator("#materials-input > summary").click()
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    if os.environ.get("CHECK_STUDIO_DIR"):
        page.screenshot(path=Path(os.environ["CHECK_STUDIO_DIR"],"mobile.png"))
        page.set_viewport_size({"width":1440,"height":960})
        page.locator("#featured-roles button").first.click()
        page.evaluate("window.scrollTo(0,0)")
        page.screenshot(path=Path(os.environ["CHECK_STUDIO_DIR"],"desktop.png"))
    sign_in(ctx,base,db,"studio-other");subscribe(db,"studio-other")
    page.goto(base+"/jobs/prep")
    expect(page.locator("#role")).to_have_value("")
    expect(page.locator("#session-list button")).to_have_count(0)
    expect(page.locator("#resume-practice")).to_be_hidden()
    assert len(requests)==1,requests
    assert not errors,errors
    browser.close()
print("Verified listing handoff, filtered trends, employer and level context, timer, saved sessions, custom roles, mobile and account isolation.")
