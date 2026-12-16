"""Exercise the actual guided builder against the provider using only synthetic text."""
import os
from zipfile import ZipFile
from xml.etree import ElementTree
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect

live = os.environ.get("CHECK_LIVE_SECTION_MODEL") == "1"
source = "I was responsible for doing the testing of web applications with Selenium and writing down the results in Jira."
sample = "Tested web applications with Selenium and documented the results in Jira."

with worker(live_openai=live) as (base, db), sync_playwright() as pw:
    with pw.chromium.launch(channel="msedge") as browser:
        ctx = browser.new_context(viewport={"width":390, "height":844}, reduced_motion="reduce")
        sign_in(ctx, base, db, "guided-wording")
        subscribe(db, "guided-wording")
        page = ctx.new_page()
        page.set_default_timeout(12000)
        errors, calls = [], []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.on("request", lambda r: calls.append(r.post_data_json) if r.url.endswith("/api/draft") else None)
        if not live:
            page.route("**/api/draft", lambda route: route.fulfill(json={
                "edits":[{"id":0, "text":sample, "quote":source}], "benefits":[{"id":0,"kind":"clarity","evidence":source}],
                "outcome":"edited", "localIds":[], "unavailable":False}))
        page.goto(base+"/resume-builder")
        page.locator("#guide-next").click()
        page.get_by_label("Full name",exact=True).fill("Alex Example")
        page.get_by_label("Email",exact=True).fill("alex@example.invalid")
        page.locator("#resume-headline").fill("Quality Assurance Analyst")
        page.locator("#guide-next").click()
        assistant = page.locator(".editor-assistant:visible").first
        assistant.locator("summary").first.click()
        generate = assistant.get_by_role("button", name="Enhance section", exact=True)
        generate.click()
        expect(assistant).to_contain_text("Achievements")
        assert not calls
        page.get_by_role("button", name="Add a position", exact=True).click()
        entry=page.locator(".entry-form:visible").first
        entry.locator('[data-field="title"] input').fill("QA Engineer")
        entry.locator('[data-field="end"] input').fill("2024")
        entry.locator("textarea").fill(source)
        assistant.locator("summary").first.click()
        goal=assistant.get_by_label("Editing goal")
        posting="QA Engineer. Test web applications with Selenium and document test results in Jira."
        sheet=page.locator("#sheet")
        for index,focus in enumerate(("concision","relevance","clarity"),1):
            goal.select_option(focus)
            if focus=="relevance":
                field=assistant.get_by_label("Job description for this résumé")
                expect(field).to_be_visible()
                field.fill(posting)
            with page.expect_response(lambda r:r.url.endswith("/api/draft") and
                    r.request.post_data_json.get("purpose")=="wording",timeout=90000) as response:
                generate.click()
            requests=[call for call in calls if call.get("purpose")=="wording"]
            assert len(requests)==index
            data=requests[-1]
            assert data["kind"]=="section" and data["type"]=="experience"
            assert data["focus"]==focus and data["job"]==(posting if focus=="relevance" else "")
            assert [unit["source"] for unit in data["units"]]==[source]
            assert "Alex Example" not in str(data) and "alex@example.invalid" not in str(data)
            assert "Quality Assurance Analyst" not in str(data)
            result=response.value.json()
            assert result["outcome"]=="edited" and not result["unavailable"] and not result["localIds"],result
            revised=result["edits"][0]["text"]
            assert revised!=source and "Selenium" in revised and "Jira" in revised
            if focus=="concision":
                assert len(revised)<len(source)
            expect(sheet).to_contain_text(source)
            expect(assistant.locator(".section-proposals")).to_contain_text(revised)
            print(focus, revised, flush=True)
            if focus!="clarity":
                assistant.get_by_role("button", name="Discard").click()
                expect(sheet).to_contain_text(source)
        apply=assistant.get_by_role("button",name="Apply 1 change to résumé")
        if not live:
            entry.locator("textarea").fill("Newer wording.")
            apply.click()
            expect(assistant).to_contain_text("Your inputs changed")
            expect(sheet).to_contain_text("Newer wording.")
            entry.locator("textarea").fill(source)
            generate.click()
        apply.click()
        expect(sheet).to_contain_text(revised)
        expect(entry.locator("textarea")).to_have_value(revised)
        page.reload()
        expect(sheet).to_contain_text(revised)
        page.locator(".guide-menu summary").click()
        page.locator('[data-step="finish"]').click()
        finish = page.locator(".guide-finish")
        with page.expect_download() as downloaded:
            finish.get_by_role("button",name="Word (.docx)",exact=True).click()
        with ZipFile(downloaded.value.path()) as archive:
            xml=ElementTree.fromstring(archive.read("word/document.xml"))
            assert revised in "".join(xml.itertext())
        finish.get_by_role("button",name="Preview pages").click()
        expect(page.frame_locator("#preview-frame").locator(".pagedjs_page_content").first).to_contain_text(revised,timeout=30000)
        assert not errors,errors
        print("Verified", "live" if live else "simulated", "section edit, Apply, reload, DOCX and PDF layout")
