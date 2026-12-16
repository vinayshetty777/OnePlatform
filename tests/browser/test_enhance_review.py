import re
from common import CV, JOB
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect

with worker() as (base,db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    ctx=browser.new_context()
    sign_in(ctx,base,db,"enhance-review")
    subscribe(db,"enhance-review")
    page=ctx.new_page()
    page.set_default_timeout(20000)
    errors=[]
    page.on("pageerror", lambda e: errors.append(e.stack))
    page.on("dialog", lambda d: d.accept())
    page.goto(base + "/enhance-cv")
    page.wait_for_selector("#sheet .doc")
    text = CV + "\nPROJECTS\nPERSONAL PROJECT     DATA ENGINEER     KAFKA | SPARK\nSTREAM ANALYSIS\nBuilt a pipeline to analyze event data from Kafka."
    for n in range(5):
        text += "\nPERSONAL PROJECT     DATA ENGINEER     SQL | PYTHON\nREPORTING PIPELINE " + str(n) + "\nBuilt scheduled reporting for regional sales and operations.\nKey Highlights:"
        for m in range(4):
            text += "\n• Reconciled daily transactions against the accounting ledger and validated regional revenue totals before publishing dashboards for team " + str(m) + "."
    page.locator("#build-options > summary").click()
    page.locator("#build-source").select_option("cv")
    page.locator("#cv-file").set_input_files({"name":"cv.txt", "mimeType":"text/plain", "buffer":text.encode()})
    page.wait_for_function("() => document.querySelectorAll('#import-fields h4').length > 0"); page.evaluate("document.getElementById('import-review').open = true")
    page.locator("#import-fields h4").first.wait_for()
    project = page.locator("#import-fields details").filter(has=page.get_by_label("Project name", exact=True)).last
    project.locator("summary").first.click()
    project.get_by_label("Project name", exact=True).fill("Reviewed streaming project")
    project.get_by_label("Always include this project").check()
    page.locator("#view-layout").click()
    page.locator('#gallery button[value="modern"]').click()
    page.locator("#use-layout").click()
    expect(page.locator("#sheet")).to_contain_text("Reviewed streaming project",ignore_case=True)
    page.locator("#build-job").fill(JOB)
    page.select_option("#build-pages","2")
    page.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close()); document.getElementById('build').closest('details').open = true"); page.locator("#build").click()
    expect(page.locator("#build-status")).to_contain_text("Saved as project",timeout=60000)
    assert "Reviewed streaming project" in page.locator("#sheet").inner_text()
    assert page.locator("#change-list section").count()
    assert page.locator("#match-evidence blockquote").count()
    page.locator("#preview-pages").click()
    page.locator("#preview-print").wait_for()
    expect(page.locator("#preview-count")).not_to_contain_text("Preparing",timeout=30000)
    assert page.locator("#preview-print").is_enabled(),page.locator("#preview-count").inner_text()
    frame=page.frame_locator("#preview-frame")
    assert frame.locator(".pagedjs_page").count() == 2
    assert "Reviewed streaming project" in frame.locator("body").inner_text()
    print("Page preview:",page.locator("#preview-count").inner_text(),flush=True)
    # Print the isolated page tree with the same stylesheet rules used by the preview.
    preview_doc=frame.locator("html").evaluate("""el => {
      const css = [...document.styleSheets].flatMap(s => [...s.cssRules].map(r=>r.cssText)).join(' ');
      return '<style>'+css+'</style>'+document.querySelector('.pagedjs_pages').outerHTML;
    }""")
    printed=page.context.new_page()
    printed.set_content(preview_doc)
    pdf=printed.pdf(prefer_css_page_size=True)
    assert len(re.findall(rb'/Type\s*/Page\b',pdf)) == frame.locator(".pagedjs_page").count()
    printed.close()
    page.locator("#preview-close").click()
    if not page.locator("#change-review").evaluate("el=>el.open"):
        page.locator("#change-review > summary").click()
    page.locator("#change-list button").first.click()
    page.wait_for_timeout(2400)
    page.locator("#show-projects").click()
    page.locator("#history-panel > summary").click()
    page.locator("#version-list button").first.click()
    expect(page.locator("#project-status")).to_contain_text("Restored")
    seen=[]
    def translate(route):
        data=route.request.post_data_json
        if data.get("kind")!="translate":
            route.continue_()
            return
        seen.append(data["language"])
        route.fulfill(json={"lines":[{"Experience":"Berufserfahrung", "Projects":"Projekte"}.get(line,line) for line in data["lines"]]})
    page.route("**/api/draft",translate)
    page.locator("#close-projects").click()
    page.locator("#editor-tab-setup").click()
    if not page.locator("#build-options").evaluate("el=>el.open"):
        page.locator("#build-options > summary").click()
    page.select_option("#build-source","current")
    page.select_option("#output-language","de")
    page.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close()); document.getElementById('build').closest('details').open = true"); page.locator("#build").click()
    expect(page.locator("#sheet")).to_contain_text("Kurzprofil",ignore_case=True,timeout=60000)
    assert seen and all(language=="de" for language in seen)
    assert not errors,errors
    browser.close()
    print("ENHANCE REVIEW TEST PASSED")

