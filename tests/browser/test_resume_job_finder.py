"""CV-driven search, ranked listings and application handoff. --live uses public feeds only."""
from datetime import datetime, timezone
from pathlib import Path
from io import BytesIO
from html import escape
from zipfile import ZipFile
import sys
from urllib.parse import parse_qs, urlsplit

from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect

CV="""Alex Jordan
Data Engineer
alex@example.invalid | Berlin, Germany
Summary
Data engineer building cloud data pipelines and reports for finance teams.
Experience
Data Engineer, Example Co, Berlin
Jan 2021 - Jan 2025
- Developed ETL pipelines in Python for 12 regional teams.
- Used Airflow to orchestrate nightly database loads.
Skills
SQL, Python, Tableau, Docker, Airflow, Kafka
Education
BSc Computer Science, Example University 2017 - 2020"""
GOOD="Build data pipelines for clients with Python, SQL, Docker, Tableau, Airflow and Kafka. Maintain ETL jobs."
WEAK="Maintain accounting software and audit processes with Oracle, Java, SAP, Salesforce and Excel."
sap="--sap" in sys.argv
live=sap or "--live" in sys.argv
if sap:
    CV=CV.replace("Data Engineer","SAP S/4HANA Consultant").replace("Data engineer building cloud data pipelines and reports for finance teams.","Consultant supporting implementation and testing projects for supply chain teams.").replace("SQL, Python, Tableau, Docker, Airflow, Kafka","SAP S/4HANA, SAP MM, End-to-end testing, Process harmonization, Documentation, Six Sigma")
    CV=CV.replace("Developed ETL pipelines in Python for 12 regional teams.","Documented SAP MM requirements for 12 regional teams.").replace("Used Airflow to orchestrate nightly database loads.","Supported S/4HANA implementation and rollout.")
output=Path(__file__).parent/"output"
output.mkdir(exist_ok=True)
with worker(free_job_sources=live) as (base,db), sync_playwright() as pw:
    with pw.chromium.launch(channel="msedge") as browser:
        ctx=browser.new_context(viewport={"width":1366,"height":920},reduced_motion="reduce")
        sign_in(ctx,base,db,"cvfinder")
        subscribe(db,"cvfinder")
        page=ctx.new_page()
        errors,queries,agents=[],[],[]
        page.on("pageerror",lambda e: errors.append(str(e)))
        page.on("request", lambda r:agents.append(r.url) if "/api/draft" in r.url else None)
        def row(title,name,desc):
            return dict(title=title,company=name,location="Berlin",url="https://example.org/"+name,
                        description=desc,posted=datetime.now(timezone.utc).isoformat(),source="Example Jobs",
                        match="Title match",workMode="Hybrid")
        def respond(route):
            queries.append(parse_qs(urlsplit(route.request.url).query))
            east=row("Data Engineer","East",GOOD)
            west=row("Senior Data Engineer","West",WEAK)
            if "auto" in queries[-1]:
                west.update(provider="fantasticBoards",publisher="LinkedIn",source="Fantastic.jobs")
                east.update(provider="jsearch",publisher="Local Jobs",source="JSearch")
            route.fulfill(json={"jobs":[west,
                east,dict(row("Data Engineer","North","Brief listing"),skills=["Tableau","Cypress"])],
                "providers":["Example Jobs"],"checked":1})
        if not live:
            page.route("**/api/jobs?*",respond)
        page.goto(base+"/germany")
        page.screenshot(path=output/"finder-start.png")
        def upload():
            page.locator("#search-cv").set_input_files({"name":"Alex-resume.txt","mimeType":"text/plain","buffer":CV.encode()})
            expect(page.locator("#role")).to_have_value("SAP S/4HANA Consultant" if sap else "Data Engineer",timeout=12000)
            expect(page.locator("#cv-skills")).to_contain_text("SAP MM" if sap else "Python")
            expect(page.locator("#cv-note")).to_contain_text("Mid-level")
            expect(page.locator("#sort")).to_have_value("fit")
        upload()
        if live:
            locations=[("germany","")] if sap else [("germany","Berlin"),("india","Bengaluru"),("us","New York")]
            for country,city in locations:
                if country!="germany":
                    page.locator("#country-pick").select_option(country)
                page.locator("#location").fill(city)
                page.locator("#location").press("Escape")
                page.evaluate("""()=>{
                  const start=performance.now();window.timing={};
                  const observer=new MutationObserver(()=>{
                    if(!window.timing.first && document.querySelector('#results .job'))window.timing.first=performance.now()-start;
                    if(document.querySelector('#results .fit')){window.timing.ranked=performance.now()-start;observer.disconnect();}
                  });
                  observer.observe(document.querySelector('#results'),{childList:true,subtree:true});
                }""")
                page.locator("#search").click()
                expect(page.locator("#search")).to_be_enabled(timeout=47000)
                expect(page.locator("#rank-status")).not_to_contain_text("Checking",timeout=60000)
                print(country,city,page.evaluate("window.timing"),page.locator("#count").inner_text(),page.locator("#results .fit").count(),"scored on screen",page.locator("#coverage").inner_text(),page.locator("#status").inner_text(),flush=True)
                page.screenshot(path=output/("finder-sap.png" if sap else f"finder-live-{country}.png"))
                if sap:
                    assert page.locator("#results .job").count()>0
                    expect(page.locator("#results .fit").first).to_be_visible(timeout=5000)
                    assert "SAP" in page.locator("#results .job").first.inner_text().upper()
                    continue
                if page.locator("#rank-more").is_visible():
                    page.locator("#rank-more").click()
                    expect(page.locator("#rank-status")).not_to_contain_text("Checking",timeout=60000)
                    print(city,page.locator("#rank-status").inner_text(),flush=True)
        else:
            # Upload alone must display ranked jobs. Search jobs is still a separate full search.
            expect(page.locator("#view-matches")).to_be_visible(timeout=7000)
            expect(page.locator("#results .fit")).to_have_count(2)
            assert queries[-1]["auto"]==["1"]
            assert "location" not in queries[-1] and "region" not in queries[-1]
            expect(page.locator("#location")).to_have_attribute("placeholder","All cities")
            expect(page.locator("#source-detail,#source,#board-links")).to_have_count(0)
            for name in ("JSearch","Fantastic.jobs","Local Jobs","LinkedIn"):
                expect(page.locator("body")).not_to_contain_text(name)
            assert "signals" not in page.url and "relatedTitles" not in page.url
            page.locator("#view-matches").click()
            expect(page.locator("#heading")).to_be_in_viewport()
            # Exercise the real PDF and Word extractors in the browser without uploading personal data.
            printed=ctx.new_page()
            printed.set_content('<pre>'+escape(CV)+'</pre>')
            pdf=printed.pdf()
            printed.close()
            docx=BytesIO()
            with ZipFile(docx,"w") as archive:
                paragraphs="".join("<w:p><w:r><w:t>"+escape(line)+"</w:t></w:r></w:p>" for line in CV.splitlines())
                archive.writestr("word/document.xml",'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+paragraphs+"</w:body></w:document>")
            for ext,media,content in [("pdf","application/pdf",pdf),
                    ("docx","application/vnd.openxmlformats-officedocument.wordprocessingml.document",docx.getvalue())]:
                page.locator("#remove-cv").click()
                expect(page.locator("#cv-profile")).to_be_hidden()
                page.locator("#role").fill("")
                page.locator("#search-cv").set_input_files({"name":"Alex."+ext,"mimeType":media,"buffer":content})
                expect(page.locator("#cv-name")).to_have_text("Alex."+ext,timeout=14000)
                expect(page.locator("#role")).to_have_value("Data Engineer")
                expect(page.locator("#cv-skills")).to_contain_text("Python")
            upload()
            expect(page.locator("#cv-name")).to_have_text("Alex-resume.txt")
            page.locator("#country-pick").select_option("gb")
            page.locator("#region").fill("England")
            expect(page.locator("#cv-skills")).to_contain_text("Python")
            page.locator("#country-pick").select_option("germany")
            page.locator("#location").fill("Berlin")
            page.locator("#days").select_option("7")
            page.locator("#search").click()
            expect(page.locator("#results .fit")).to_have_count(2,timeout=5000)
            expect(page.locator("#results .job").first).to_contain_text("East")
            expect(page.locator("#results .job").last).to_contain_text("North")
            assert "auto" not in queries[-1]
            assert queries[-1]["days"]==["7"] and queries[-1]["location"]==["Berlin"]
            assert "alex@example" not in str(queries) and "Example Co" not in str(queries)
            scores=[int(text.strip("%")) for text in page.locator(".fit strong").all_inner_texts()]
            assert scores[0]>scores[1]
            print("Ranked ATS matches", scores,flush=True)
            north=page.locator("#results .job").filter(has_text="North")
            expect(north.locator(".matched")).to_contain_text("Tableau")
            expect(north.locator(".matched")).not_to_contain_text("Cypress")
            north.locator(".score-description summary").click()
            north.locator(".score-description textarea").fill(WEAK)
            north.get_by_role("button",name="Check ATS match").click()
            expect(north.locator(".fit")).to_be_visible()
            page.screenshot(path=output/"finder-results.png",full_page=True)
            page.locator("#entry-scope").select_option("Senior")
            expect(page.locator("#results .job")).to_have_count(1)
            expect(page.locator("#results .job")).to_contain_text("West")
            page.locator("#entry-scope").select_option("")
            for width in [390,320,1366]:
                page.set_viewport_size({"width":width,"height":844})
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"),width
                page.screenshot(path=output/f"finder-{width}.png",full_page=True)
            page.locator("#results .job").first.get_by_role("button",name="Edit résumé").click()
            expect(page.locator("#build-job")).to_have_value(GOOD,timeout=30000)
            expect(page.locator("#cv-text")).to_have_value(CV)
            project=page.locator("#project-name").input_value()
            count=len(queries)
            page.locator('.op-header a[href="/jobs"]').first.click()
            expect(page.locator("#results .job")).to_have_count(3)
            expect(page.locator("#results .fit")).to_have_count(3)
            expect(page.locator("#location")).to_have_value("Berlin")
            expect(page.locator("#days")).to_have_value("7")
            expect(page.locator("#cv-skills")).to_contain_text("Python")
            expect(page.locator("#results .job").first.locator(".matched")).to_contain_text("Python")
            assert len(queries)==count,queries
            print("Enhance CV → AI Job Search retained three matches with zero new searches",flush=True)
            expect(page.locator("#role")).to_have_value("Data Engineer")
            page.locator("#results .job").first.get_by_role("button",name="Edit cover letter").click()
            expect(page.locator("#job")).to_have_value(GOOD,timeout=30000)
            expect(page.locator("#cv-text")).to_have_value(CV)
            assert parse_qs(urlsplit(page.url).query)["project"]==[project]
            count=len(queries)
            page.go_back()
            expect(page.locator("#results .job")).to_have_count(3)
            expect(page.locator("#cv-skills")).to_contain_text("Python")
            expect(page.locator("#location")).to_have_value("Berlin")
            assert len(queries)==count
            print("PDF, DOCX, TXT, paste, level, narrow layouts, Back and both project handoffs passed.",flush=True)
            page.goto(base+"/germany")
            page.locator("#paste-cv").click()
            page.locator("#cv-text").fill(CV)
            page.locator("#use-text").click()
            expect(page.locator("#role")).to_have_value("Data Engineer")
            expect(page.locator("#location")).to_have_value("")
            details=[]
            def detail(route):
                details.append(route.request.url)
                route.fulfill(json={"description":GOOD})
            def stubs(route):
                rows=[dict(row("Data Engineer","Board"+str(i),""),provider="smartrecruiters",
                      url=f"https://jobs.smartrecruiters.com/Example/{1234500+i}") for i in range(12)]
                rows.append(dict(row("Data Engineer","Extra",""),url="https://job-boards.greenhouse.io/example/jobs/1234567"))
                route.fulfill(json={"jobs":rows,"providers":["Example Jobs"],"checked":1})
            page.unroute("**/api/jobs?*")
            page.route("**/api/jobs?*",stubs)
            page.route("**/api/job-detail?*",detail)
            page.locator("#search").click()
            expect(page.locator("#results .fit")).to_have_count(12,timeout=14000)
            expect(page.locator("#rank-more")).to_be_visible()
            assert len(details)==12
            page.locator("#rank-more").click()
            expect(page.locator("#results .fit")).to_have_count(13,timeout=5000)
            assert len(details)==13 and "source=employer" in details[-1]
            expect(page.locator("#rank-more")).to_be_hidden()
            page.locator("#results .job").nth(9).scroll_into_view_if_needed()
            top=page.evaluate("window.scrollY")
            page.reload()
            expect(page.locator("#results .fit")).to_have_count(13)
            page.wait_for_function("topY=>Math.abs(window.scrollY-topY)<80",arg=top,timeout=5000)
            assert len(details)==13
            page.locator("#remove-cv").click()
            expect(page.locator("#results .fit")).to_have_count(0)
            page.reload()
            expect(page.locator("#account")).to_have_text("cvfinder")
            expect(page.locator("#results .fit")).to_have_count(0)
            expect(page.locator("#cv-profile")).to_be_hidden()
            print("Lazy posting details, scroll position, score updates and résumé removal passed.",flush=True)
        assert not agents and not errors,(agents,errors)
