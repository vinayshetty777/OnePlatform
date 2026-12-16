import re, sys
from common import BASE, CV, JOB, LINKEDIN_JOB, OUT  # sets up the Playwright path first
from playwright.sync_api import sync_playwright
from authctx import fresh_context


fails, errors = [], []
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (" | " + detail if detail else ""))
    if not ok: fails.append(name)
def score(page):
    page.wait_for_timeout(450)
    return int(page.locator(".ats-number").inner_text().rstrip("%"))

with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge")
    ctx = fresh_context(b, viewport={"width": 1400, "height": 2200})
    page = ctx.new_page()
    page.on("dialog", lambda d: d.accept())
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(BASE + "/home")
    check("signed in", "/home" in page.url, page.url)

    page.goto(BASE + "/enhance-cv"); page.wait_for_selector("#sheet .doc"); page.evaluate("document.querySelectorAll('details.pane-section').forEach(d => d.open = true)")
    check("ATS panel present on Enhance CV", page.locator("#ats-panel").count() == 1)
    if not page.locator("#build-source").is_visible():
        page.locator("#build-options > summary").click()
    page.locator("#build-source").select_option("cv")
    page.locator("#cv-text").fill(CV)
    page.locator("#build-job").fill(JOB)
    page.locator("#build-pages").select_option("1")
    page.locator("#build").click()
    page.wait_for_selector("#build:enabled", timeout=30000)
    # A fresh build already uses the posting headline. Exercise optimization
    # after the user replaces it with a general headline.
    page.locator("#editor-tab-edit").click()
    if not page.locator("#contact-panel").evaluate("panel => panel.open"):
        page.locator("#contact-panel > summary").click()
    page.locator("#resume-headline").fill("Analytics specialist")
    page.wait_for_function("() => document.querySelector('#sheet .fhl')?.textContent.includes('Analytics specialist')")
    page.locator("#editor-tab-review").click()
    if not page.locator("#ats-panel").evaluate("panel => panel.open"):
        page.locator("#ats-panel > summary").click()

    page.locator("details.review-fold > summary", has_text="Score breakdown").click()
    first = score(page)
    cats = page.locator(".ats-cats li").count()
    check("score and six categories shown after a build", 0 < first < 100 and cats == 6, f"score {first}%, categories {cats}")
    check("job description carried into the ATS box", "Kubernetes" in page.locator("#job").input_value())

    page.locator("#ats-options").click()
    page.locator("#ats-headline").check()
    page.locator("#ats-target").fill("95")
    page.wait_for_timeout(200)
    check("target slider updates the label", page.locator("#ats-target-value").inner_text() == "95%")
    verdict = page.locator(".ats-verdict").inner_text()
    check("the score is labelled as measured", "Current match" in verdict, verdict)
    missing = page.locator("#missing button", has_text="Kubernetes")
    check("unsupported keywords are left to the user", missing.is_visible() and missing.get_attribute("aria-pressed") == "false")
    page.locator("#ats-optimize").click()
    page.wait_for_selector("#ats-optimize:enabled")
    after = score(page)
    status = page.locator("#ats-status").inner_text()
    check("optimize raises the score", after > first, f"{first}% -> {after}%")
    print("   status:", status[:260])
    text = page.locator("#sheet").inner_text().lower()
    check("no invented keywords after optimizing", not any(t in text for t in ["kubernetes", "terraform", "airflow"]))
    headline = page.locator("#sheet .fhl").inner_text().strip()
    check("allowed headline matches posting title without a gender tag", headline == "Senior Data Engineer", headline)
    check("score meter shows the new score", page.locator(".ats-fill").evaluate("el=>el.style.width") == f"{after}%")
    page.emulate_media(media="print")
    pdf = page.pdf(format="A4", print_background=True, prefer_css_page_size=True)
    page.emulate_media(media="screen")
    pages = len(re.findall(rb"/Type\s*/Page[^s]", pdf))
    check("optimized resume still prints within 1 page", pages == 1, f"{pages} pages")

    page.locator("#ats-undo").click()
    page.wait_for_function("() => document.querySelector('#sheet .fhl')?.textContent.includes('Analytics specialist')")
    check("undo restores the earlier score", score(page) == first, f"{score(page)}%")

    page.reload(); page.wait_for_selector("#sheet .doc"); page.evaluate("document.querySelectorAll('details.pane-section').forEach(d => d.open = true)"); page.wait_for_timeout(600)
    check("job and target survive a reload", "Kubernetes" in page.locator("#job").input_value() and
          page.locator("#ats-target-value").inner_text() == "95%")

    page.goto(BASE + "/resume-builder"); page.wait_for_selector("#sheet .doc")
    if page.locator("#guide-full").is_visible():
        page.locator("#guide-full").click()
    page.locator("#editor-tab-review").click()
    if not page.locator("#ats-panel").evaluate("panel => panel.open"):
        page.locator("#ats-panel > summary").click()
    check("ATS panel present on Resume builder", page.locator("#ats-panel").is_visible() and page.locator(".ats-number").count() == 1)
    check("no page errors", not errors, "; ".join(errors[:2]))
    page.locator("#ats-panel").screenshot(path=str(OUT / "ats_panel.png"))
    b.close()
print("ATS UI TEST PASSED" if not fails else "FAILURES: " + ", ".join(fails))
