"""Check the shared UI and capture the review pages at the requested sizes."""
from itertools import combinations
from ats_fixture import worker, sign_in, subscribe
from common import CV, JOB, OUT
from playwright.sync_api import sync_playwright, expect

SIZES = [(1366, 900), (1280, 800), (390, 844)]
DISPLAY_NAME = "Avery Morgan Taylor-Green Example Analyst"
UPLOAD = {"name": "sample-cv.txt", "mimeType": "text/plain", "buffer": CV.encode()}
OUTPUT = OUT / "ui-polish"
OUTPUT.mkdir(exist_ok=True)


def fit(page):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), page.url


def no_intersections(*items):
    boxes = []
    for item in items:
        expect(item).to_be_visible()
        boxes.append(item.bounding_box())
    for a, b in combinations(boxes, 2):
        overlap = min(a["x"] + a["width"], b["x"] + b["width"]) - max(a["x"], b["x"])
        vertical = min(a["y"] + a["height"], b["y"] + b["height"]) - max(a["y"], b["y"])
        assert overlap <= 1 or vertical <= 1, (a, b)


def inside_viewport(locator):
    expect(locator).to_be_visible()
    box = locator.bounding_box()
    viewport = locator.page.viewport_size
    assert box["x"] >= -1 and box["x"] + box["width"] <= viewport["width"] + 1, (locator, box, viewport)
    assert box["y"] >= -1 and box["y"] + box["height"] <= viewport["height"] + 1, (locator, box, viewport)


def touch(locator, width):
    if width == 390:
        box = locator.bounding_box()
        assert box and min(box["width"], box["height"]) >= 43.5, (locator, box)


def check_preview_jump(page, width):
    jump = page.locator(".mobile-jump")
    if width > 900:
        expect(jump).to_be_hidden()
        return
    cv = page.locator("#cv-text")
    cv.focus()
    no_intersections(cv, page.locator("#fetch-job"), jump)
    assert jump.bounding_box()["y"] >= cv.bounding_box()["y"] + cv.bounding_box()["height"]
    assert jump.evaluate("el => getComputedStyle(el).position") == "static"
    touch(jump, width)
    jump.click()
    expect(page.locator(".preview-pane")).to_be_focused()
    expect(page.locator(".preview-pane")).to_be_in_viewport()


def capture(page, name, width):
    if width != 1280:
        page.screenshot(path=str(OUTPUT / f"{name}-{width}.png"), animations="disabled")


def upload(page, id, *, drop=False):
    field = page.locator("#" + id)
    zone = field.locator("..")
    expect(zone.locator(".cv-upload-target")).to_be_visible()
    expect(zone).to_contain_text("Up to 5 MB")
    if drop:
        transfer = page.evaluate_handle("""text => {
          const dt = new DataTransfer();
          dt.items.add(new File([text], 'sample-cv.txt', {type:'text/plain'}));
          return dt;
        }""", CV)
        zone.dispatch_event("drop", {"dataTransfer": transfer})
    else:
        field.set_input_files(UPLOAD)
    expect(zone.locator("[data-cv-name]")).to_have_text("sample-cv.txt")
    expect(zone.locator("[data-cv-replace]")).to_be_visible()
    expect(zone.locator(".cv-upload-status")).to_contain_text("Read")


with worker() as (base, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    for width, height in SIZES:
        settings = {"viewport": {"width": width, "height": height}, "locale": "de-DE", "reduced_motion": "reduce"}
        public = browser.new_context(**settings)
        free = browser.new_context(**settings)
        pro = browser.new_context(**settings)
        sign_in(free, base, db, f"free-{width}")
        sign_in(pro, base, db, DISPLAY_NAME)
        subscribe(db, DISPLAY_NAME)
        errors = []
        page = pro.new_page()
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(base + "/home")
        header = page.locator(".op-header")
        menu = header.get_by_role("button", name="Menu")
        account = header.locator(".op-account-toggle")
        expect(header.locator(".op-initials")).to_have_text("AM")
        logo = header.locator(".op-brand")
        expect(logo).to_have_attribute("aria-current", "page")
        expect(logo).to_have_css("background-color", "rgba(0, 0, 0, 0)")
        expect(logo).to_have_css("color", "rgb(255, 255, 255)")
        links = header.locator(".op-tools a").all()
        assert len(links) == 6
        if width >= 1100:
            expect(menu).to_be_hidden()
            no_intersections(header.locator(".op-brand"), account, *links)
            assert len({round(link.bounding_box()["y"]) for link in links}) == 1
        else:
            no_intersections(header.locator(".op-brand"), menu, account)
            expect(links[0]).to_be_hidden()
            menu.click()
            no_intersections(header.locator(".op-brand"), menu, account, *links)
        if width == 1366:
            for boundary in (1100, 1099, width):
                page.set_viewport_size({"width": boundary, "height": height})
                if boundary >= 1100:
                    expect(menu).to_be_hidden()
                    no_intersections(header.locator(".op-brand"), account, *links)
                    assert len({round(link.bounding_box()["y"]) for link in links}) == 1
                else:
                    expect(menu).to_be_visible()
                    expect(links[0]).to_be_hidden()
                fit(page)
        expect(header.get_by_role("link", name="Interview prep")).to_be_visible()
        expect(header.get_by_role("link", name="Write a résumé from scratch")).to_be_visible()
        touch(links[-1], width)
        account.click()
        expect(header.locator("#account")).to_have_text(DISPLAY_NAME)
        assert header.locator("#account").evaluate("el => el.scrollWidth > el.clientWidth")
        no_intersections(header.locator("#account"), header.get_by_role("link", name="Profile"), header.get_by_role("button", name="Sign out"))
        page.keyboard.press("Escape")
        expect(account).to_be_focused()
        fit(page)
        capture(page, "home", width)
        if width == 390:
            for phone_width, phone_height in ((320, 568), (390, 844), (568, 260)):
                page.set_viewport_size({"width": phone_width, "height": phone_height})
                menu.click()
                inside_viewport(header.locator(".op-tools"))
                inside_viewport(links[0])
                no_intersections(logo, menu, account)
                menu.click()
                account.click()
                inside_viewport(header.locator("#op-account-menu"))
                account.click()
                fit(page)
            page.set_viewport_size({"width": width, "height": height})

        landing = public.new_page()
        landing.on("pageerror", lambda error: errors.append(str(error)))
        landing.goto(base + "/")
        if width == 390:
            for phone_width in (320, 390):
                landing.set_viewport_size({"width": phone_width, "height": height})
                tools = landing.locator(".visitor-tools > summary")
                tools.click()
                inside_viewport(landing.locator(".visitor-tools > div"))
                tools.click()
                fit(landing)
        cta = landing.get_by_role("link", name="Check my résumé free")
        example = landing.get_by_role("link", name="See a tailored example")
        expect(cta).to_have_attribute("href", "/register?next=%2Fats-checker")
        expect(example).to_have_attribute("href", "#tailored-example")
        expect(landing.locator(".hero .facts")).to_contain_text("3 free ATS checks")
        landing.locator("#pricing-country").select_option("germany")
        landing.wait_for_url("**/#guide-pricing")
        price = landing.locator(".guide-rate strong").first.inner_text()
        assert "17,99" in price, price
        assert landing.locator(".reveal").first.evaluate("el => getComputedStyle(el).transitionDuration") == "0s"
        landing.evaluate("scrollTo(0,0)")
        fit(landing)
        touch(cta, width)
        capture(landing, "landing", width)

        preview = free.new_page()
        preview.on("pageerror", lambda error: errors.append(str(error)))
        preview.goto(base + "/enhance-cv")
        form = preview.locator(".free-preview-form")
        sample = preview.locator(".guide-hero")
        no_intersections(form, sample)
        if width > 640:
            assert sample.bounding_box()["x"] > form.bounding_box()["x"]
        else:
            assert sample.bounding_box()["y"] > form.bounding_box()["y"]
        expect(preview.locator("#preview-job")).to_be_visible()
        expect(form.locator("legend")).to_have_text(["1. Upload CV", "2. Job link or description", "3. Build preview"])
        assert price == preview.locator(".guide-rate strong").first.inner_text()
        build_preview = preview.get_by_role("button", name="Build preview")
        touch(build_preview, width)
        fit(preview)
        capture(preview, "enhance-free", width)
        upload(preview, "preview-file", drop=True)

        page.goto(base + "/ats-checker")
        expect(page.locator("#run")).to_be_visible()
        fit(page)
        touch(page.locator("#run"), width)
        capture(page, "ats-checker", width)
        upload(page, "file")
        expect(page.locator("#run")).to_be_enabled()
        if width == 1366:
            pdf_page = browser.new_page()
            pdf_page.set_content("<p>Synthetic résumé with SQL and Python experience.</p><p style='break-before:page'>Education and skills</p>")
            cv_pdf = pdf_page.pdf()
            pdf_page.close()
            with page.expect_file_chooser() as picker:
                page.get_by_role("button", name="Replace").click()
            picker.value.set_files({"name": "two-page-cv.pdf", "mimeType": "application/pdf", "buffer": cv_pdf})
            expect(page.locator(".cv-upload-status")).to_have_text("Read 2 pages")

        page.goto(base + "/enhance-cv")
        toolbar = page.locator(".resume-toolbar")
        buttons = [toolbar.get_by_role("button", name=name, exact=True) for name in ("Download", "Preview pages", "Adjust", "Projects")]
        no_intersections(*buttons)
        for button in buttons:
            touch(button, width)
        buttons[0].click()
        expect(page.get_by_role("button", name="Download PDF", exact=True)).to_be_visible()
        touch(page.locator("#print"), width)
        page.keyboard.press("Escape")
        buttons[2].click()
        expect(page.get_by_role("button", name="Arrange or remove blocks")).to_be_visible()
        page.keyboard.press("Escape")
        buttons[3].click()
        expect(page.get_by_role("dialog", name="Résumé projects")).to_be_visible()
        page.locator("#close-projects").click()
        expect(page.locator("#build")).to_be_visible()
        fit(page)
        page.evaluate("scrollTo(0,0)")
        capture(page, "enhance-pro", width)
        upload(page, "cv-file")
        check_preview_jump(page, width)

        page.locator("#cv-text").fill(CV)
        page.locator("#build-job").fill(JOB)
        page.get_by_text("Build options", exact=True).click()
        page.locator("#build-ai").uncheck()
        page.locator("#build").click()
        expect(page.locator("#build-next")).to_be_visible(timeout=30000)
        expect(page.locator("#resume-example")).to_be_hidden()
        expect(page.locator("#build-next").get_by_role("button", name="Interview prep")).to_be_visible()

        page.goto(base + "/cover-letter")
        expect(page.locator("#generate")).to_be_visible()
        touch(page.locator("#generate"), width)
        fit(page)
        capture(page, "cover-letter", width)
        upload(page, "cv-file")
        check_preview_jump(page, width)

        page.goto(base + "/resume-builder")
        page.locator("#editor-tab-setup").click()
        page.locator("#build-panel > summary").click()
        page.locator("#build-source").select_option("cv")
        upload(page, "cv-file")
        fit(page)

        page.goto(base + "/india")
        search = page.locator("#search")
        expect(search).to_be_visible()
        filters = [page.locator(selector) for selector in ("#area", "#days", "#entry-scope", ".search-remote")]
        no_intersections(*filters)
        assert "Georgia" in page.locator(".hero h1").evaluate("el=>getComputedStyle(el).fontFamily")
        for field in filters[:3]:
            assert field.evaluate("el=>getComputedStyle(el).fontSize") == page.locator("#country-pick").evaluate("el=>getComputedStyle(el).fontSize")
            label = page.locator("label[for='" + field.get_attribute("id") + "']")
            assert label.bounding_box()["y"] + label.bounding_box()["height"] <= field.bounding_box()["y"]
        touch(search, width)
        fit(page)
        capture(page, "india", width)
        assert not errors, errors
        for context in public, free, pro:
            context.close()
        print(f"UI reviewed at {width}×{height}.")
    browser.close()
print("UI polish at all three viewport sizes PASSED.")
