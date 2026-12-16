"""Exercise ATS at a 92% target with an offline provider or --live on synthetic evidence."""
import re
import sys
from ats_fixture import worker, sign_in, subscribe
from common import OUT
from playwright.sync_api import sync_playwright, expect

CV = """Taylor Example
Data Engineer
taylor@example.invalid | +49 30 555 0100
Summary
Data engineer building cloud pipelines and reports.
Experience
Data Engineer, Example Co, Berlin
2020 - 2024
• Built pipelines on GCP to load monthly reports.
• Maintained IaC modules across 3 environments.
• Checked data quality and documented errors.
Education
M.Sc Computing, Example University 2017 - 2019
Skills
SQL, Python, Docker, Airflow, Spark, dbt, Tableau, Looker"""
JOB = """Data Engineer
Dein Profil
Kenntnisse in Marketing, Data Engineering, Google Cloud, Tableau, Looker, Terraform (Infrastructure as Code), Datenqualität und Vertrieb.
Erfahrung mit SQL, Python, Docker, Airflow, Spark und dbt."""
live = "--live" in sys.argv

with worker(live_openai=live) as (base, db), sync_playwright() as pw:
    with pw.chromium.launch(channel="msedge") as browser:
        context = browser.new_context(viewport={"width":390, "height":844})
        sign_in(context,base,db,"ats-resilience")
        subscribe(db,"ats-resilience")
        page = context.new_page()
        errors, responses = [], []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("response", lambda r: responses.append(r.status) if r.url.endswith("/api/draft") else None)
        page.goto(base+"/home")
        page.evaluate("""async ([cv,job])=>{
          const {parseCv}=await import('/cv-assets/studio-core.js');
          const {pushRemote}=await import('/cv-assets/studio-ui.js');
          const d=parseCv(cv);
          d.sourceCv=cv; d.atsJob=job; d.settings.pages=1; d.language='en';
          d.sections.find(s=>s.type==='skills').text='SQL, Python, Docker, Airflow, Spark, dbt';
          await pushRemote('resume',d);
        }""",[CV,JOB])
        if not live:
            page.route("**/api/draft",lambda route: route.fulfill(status=503,json={"error":"Drafting is busy."}))
        page.goto(base+"/enhance-cv")
        page.locator("#editor-tab-review").click()
        if not page.locator("#ats-panel").evaluate("panel=>panel.open"):
            page.locator("#ats-panel > summary").click()
        score=page.locator("#ats-score .ats-number")
        status=page.locator("#ats-status")
        sheet=page.locator("#sheet")
        optimize=page.locator("#ats-optimize")
        editor=page.locator("#ats-keyword-editor")
        terms=page.locator("#missing button")
        # The headline is measured separately. Only the 15 advertised skills
        # (7 present, 8 missing) belong in the keyword component.
        advertised = page.evaluate("""async job => {
            const {jobKeywords}=await import('/cv-assets/studio-core.js');
            return jobKeywords(job).map(row=>row.term);
        }""", JOB)
        assert len(advertised) == 15 and "data engineer" not in advertised, advertised
        before=score.inner_text()
        expect(terms).to_have_count(8)
        page.locator("#ats-exact").fill("92")
        expect(optimize).to_have_text("Optimize to 92%")
        page.locator("#ats-options").click()
        page.locator("#ats-headline").uncheck()
        page.locator("#ats-options").click()
        page.locator("#ats-panel").screenshot(path=OUT / "ats-resilience.jpg")
        optimize.click()
        expect(optimize).to_be_enabled(timeout=60000)
        if not live:
            expect(status).to_contain_text("local CV checks")
        expect(status).not_to_contain_text(re.compile("couldn't run|nothing was changed|try again",re.I))
        after=int(score.inner_text().strip("%"))
        assert after>=87, (after,status.inner_text())
        expect(status).to_contain_text(f"Before {before} → After {after}%")
        expect(page.locator("#ats-score .ats-fill")).to_have_attribute("style",f"width:{after}%")
        expect(sheet).to_contain_text("Google Cloud")
        expect(sheet).to_contain_text("Infrastructure as Code")
        expect(sheet).to_contain_text("Tableau")
        expect(sheet).to_contain_text("Looker")
        expect(sheet).not_to_contain_text("Terraform")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.locator("#ats-undo").click()
        expect(score).to_have_text(before)
        expect(status).to_contain_text("Last change undone")
        page.get_by_role("button",name="Select all",exact=True).click()
        expect(page.locator("#ats-keyword-actions")).to_contain_text("8 of 8 selected")
        page.locator("#ats-placement-options summary").click()
        target=page.get_by_label("Section for Terraform",exact=True)
        role=next(o.get_attribute("value") for o in target.locator("option").all() if "Example Co" in o.inner_text())
        target.select_option(role)
        page.get_by_label("Section for Tableau",exact=True).select_option(label="Skills · Core Competencies")
        expect(page.locator("#ats-keywords textarea")).to_have_count(0)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.locator("#ats-keywords").screenshot(path=OUT / "ats-placements.jpg")
        page.locator("#ats-draft").click()
        expect(page.locator("#ats-draft")).to_be_enabled(timeout=61000)
        expect(editor).to_contain_text("Google Cloud")
        revisions=editor.locator(".ats-revision")
        role_preview=revisions.filter(has_text="Example Co")
        expect(role_preview).to_contain_text("Terraform")
        expect(role_preview).to_contain_text("3 environments")
        expect(revisions.filter(has_text="Core Competencies")).to_contain_text("Tableau")
        expect(sheet).to_contain_text("Terraform")
        expect(editor).to_contain_text("8 of 8 selected keywords")
        expect(sheet).to_contain_text("Marketing")
        expect(editor).to_contain_text("Confirm these skills")
        editor.get_by_role("button",name="Use CV matches only").click()
        expect(editor).to_contain_text("5 of 8 selected keywords")
        bullet=next(line for line in role_preview.locator("p").last.inner_text().splitlines() if "Terraform" in line)
        assert "3 environments" in bullet and "Infrastructure as Code" in bullet, bullet
        print(bullet,flush=True)
        expect(role_preview).not_to_contain_text("Vertrieb")
        expect(role_preview).not_to_contain_text("Marketing")
        expect(sheet).not_to_contain_text("Sales")
        expect(sheet).not_to_contain_text(re.compile("Areas of interest|willing to learn",re.I))
        expect(sheet).not_to_contain_text("Interested in roles focused on")
        expect(revisions.filter(has_text="Core Competencies")).not_to_contain_text("Data Engineering")
        page.locator("#ats-exact").fill("91")
        editor.get_by_role("button",name="Apply rewrites",exact=True).click()
        expect(sheet).to_contain_text("Terraform")
        expect(sheet).not_to_contain_text("Marketing")
        expect(sheet).not_to_contain_text("Vertrieb")
        expect(page.locator("#ats-exact")).to_have_value("91")
        applied=int(score.inner_text().strip("%"))
        assert applied>after, (applied,status.inner_text())
        expect(status).to_contain_text(f"Before {before} → After {applied}%")
        page.locator("#ats-view-resume").click()
        expect(page.frame_locator("#preview-frame").locator(".pagedjs_page").first).to_contain_text("Terraform",timeout=20000)
        page.locator("#preview-close").click()
        page.locator("#ats-undo").click()
        expect(score).to_have_text(before)
        if not live:
            page.locator("#numbers-list").evaluate("el=>el.closest('details').open=true")
            item=page.locator("#numbers-list .ai-change").first
            item.locator("input").fill("for 12 teams")
            item.get_by_role("button",name="Add to bullet").click()
            expect(sheet).to_contain_text("for 12 teams")
            page.locator("#ats-undo").click()
            expect(sheet).not_to_contain_text("for 12 teams")
            page.locator("#ai-rewrite").evaluate("el=>el.closest('details').open=true")
            page.locator("#ai-rewrite").click()
            expect(page.locator("#ai-review")).to_contain_text("Google Cloud")
            page.locator("#ai-accept-all").click()
            expect(sheet).to_contain_text("Google Cloud")
            expect(page.locator("#ai-accept-all")).to_be_hidden()
            page.locator("#ai-review").get_by_role("button",name="Undo",exact=True).first.click()
            expect(sheet).not_to_contain_text("Google Cloud")
        print(f"ATS {before} to {after}% via Optimize, {applied}% after selected keywords + chosen sections. Responses {responses}")
        assert responses and all(s==(200 if live else 503) for s in responses)
        assert not errors, errors
