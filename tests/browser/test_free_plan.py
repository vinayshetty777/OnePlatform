"""A free account can preview one résumé. Project storage and downloads require Pro."""
from common import BASE, CV, JOB
from playwright.sync_api import sync_playwright, expect
from authctx import fresh_context


def request(page, path, body=None):
    # Chromium sends the local secure session on loopback. Keep the same browser
    # cookie and origin behavior for the plan, preview and entitlement requests.
    return page.evaluate("""async ([path, body]) => {
        const response = await fetch(path, body === null ? {} : {
            method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body)
        });
        return {status: response.status, data: await response.json()};
    }""", [path, body])


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    ctx = fresh_context(browser, viewport={"width": 1366, "height": 900})
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(BASE + "/enhance-cv")
    plan = request(page, "/api/plan")["data"]
    assert plan["plan"] == "free" and plan["projectsUsed"] == 0
    assert request(page, "/api/resume-preview")["data"] == {"preview": None}
    form = page.locator("#preview-build")
    expect(form).to_be_visible()
    form.locator("input[type=file]").set_input_files({
        "name": "sample.txt", "mimeType": "text/plain", "buffer": CV.encode()
    })
    form.locator("#preview-job").fill(JOB)
    form.locator("#preview-template").select_option("modern")
    with page.expect_response(lambda r: r.url.endswith("/api/resume-preview") and r.request.method == "POST") as built:
        form.locator("button[type=submit]").click()
    assert built.value.ok, built.value.status
    saved = built.value.json()
    assert set(saved) == {"preview"} and set(saved["preview"]) == {"markup", "settings"}
    assert "Jane Doe" in saved["preview"]["markup"]
    assert "tpl-modern" in saved["preview"]["markup"]
    canvas = page.locator("#free-result canvas")
    expect(canvas).to_be_visible(timeout=45000)
    expect(form).to_be_hidden()
    expect(page.locator("#preview-message")).to_contain_text("Saved to your account")
    expect(page.locator("#download-pdf, #download-docx, #free-result a[download]")).to_have_count(0)
    print("Free account built a single view-only preview.")

    # Another submission cannot overwrite the first build or create a paid project.
    second = request(page, "/api/resume-preview", {"cvText": CV.replace("Jane Doe", "Another Candidate"), "jobText": JOB})
    assert second["status"] == 409 and second["data"]["code"] == "free_preview_used"
    assert second["data"]["preview"] == saved["preview"]
    with page.expect_response(lambda r: "/api/resume-preview?layout=1" in r.url) as switched:
        page.locator("#preview-change-template").select_option("classic")
    assert "tpl-classic" in switched.value.json()["preview"]["markup"]
    expect(canvas).to_be_visible(timeout=45000)
    assert request(page,"/api/resume-preview?layout=1",{"template":"invalid"})["status"]==400
    page.reload()
    expect(page.locator("#preview-limit")).to_contain_text("used your one free")
    expect(page.locator("#preview-limit a")).to_have_attribute("href", "/plans")
    expect(canvas).to_be_visible(timeout=45000)
    expect(page.locator("#preview-change-template")).to_have_value("classic")
    expect(form).to_be_hidden()
    assert "jane doe" in canvas.get_attribute("aria-label").lower()
    assert request(page, "/api/plan")["data"]["projectsUsed"] == 0
    for path in ["/api/studio/resume-preview", "/api/studio/resume", "/api/resume-projects"]:
        denied = request(page, path)
        assert denied["status"] == 402 and denied["data"]["url"] == "/plans", (path, denied["status"])

    other = fresh_context(browser)
    second_page = other.new_page()
    second_page.goto(BASE + "/enhance-cv")
    expect(second_page.locator("#preview-build")).to_be_visible()
    assert request(second_page, "/api/resume-preview") == {"status": 200, "data": {"preview": None}}
    other.close()
    print("Repeated build preserved the original. Paid APIs remained locked and account data stayed isolated.")

    upgrade = page.locator("#preview-upgrade")
    expect(upgrade).to_have_attribute("href", "/plans")
    upgrade.click()
    page.wait_for_url(BASE + "/plans")
    expect(page.locator("#pricing h1")).to_be_visible(timeout=15000)
    expect(page.locator("#pricing h1")).to_have_text("One Platform Pro")
    expect(page.locator("#offers")).not_to_be_empty()
    expect(page.locator("#welcome")).to_be_hidden()
    assert not errors, errors
    browser.close()
    print("PLAN TEST PASSED")
