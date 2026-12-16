import sys, json
from common import BASE, CV, JOB, LINKEDIN_JOB, OUT  # sets up the Playwright path first
from playwright.sync_api import sync_playwright
from authctx import fresh_context
fails, errors, calls = [], [], []
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (" | " + detail if detail else "")); fails.append(name) if not ok else None
LONG = " and coordinated delivery across many teams with detailed weekly reporting" * 120
def fake_ai(route):
    body = route.request.post_data_json
    if body.get("kind") != "section":
        return route.continue_()
    calls.append(body)
    edits = []
    for i, unit in enumerate(body["units"]):
        source = unit["source"]
        text = ("Tailored: " if i == 0 else "Reworded: ") + source
        if i == 1 and len(calls) == 1:
            text = "Tailored long: " + source + LONG
        edits.append({"id": unit["id"], "text": text})
    route.fulfill(json={"edits": edits, "evidenceReviewed": True})
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge"); page = fresh_context(b, viewport={"width":1400,"height":2200}).new_page()
    page.on("pageerror", lambda e: errors.append(str(e))); page.on("dialog", lambda d: d.accept())
    page.goto(BASE + "/enhance-cv"); page.wait_for_selector("#sheet .doc")
    if not page.locator("#build-source").is_visible():
        page.locator("#build-options > summary").click()
    page.locator("#build-source").select_option("cv")
    page.locator("#cv-text").fill(CV); page.locator("#build-job").fill(JOB); page.locator("#build-pages").select_option("1")
    page.locator("#build").click()
    page.wait_for_selector("#build:enabled", timeout=25000)
    page.locator("#editor-tab-review").click()
    if not page.locator("#ats-panel").evaluate("panel => panel.open"):
        page.locator("#ats-panel > summary").click()

    page.locator("details.review-fold > summary", has_text="Improve bullet wording").click()
    page.route("**/api/draft", fake_ai)
    before_text = page.locator("#sheet").inner_text()
    page.locator("#ai-rewrite").click()
    page.wait_for_function("() => !document.getElementById('ai-rewrite').disabled", timeout=30000); page.wait_for_timeout(300)
    status = page.locator("#ai-rewrite-status").inner_text(); print("   status:", status)
    cards = page.locator("#ai-review .ai-change")
    page.locator("#ai-rewrite").scroll_into_view_if_needed()
    n = cards.count()
    check("each submitted bullet had its posting, text and role context", calls and all("Senior Data Engineer" in body["job"] and body["heading"] and all(u["source"] and u["field"] == "bullets" for u in body["units"]) for body in calls), str(len(calls)))
    check("suggestions shown as before/after cards", n >= 3 and cards.nth(0).locator(".ai-before").count() == 1, str(n))
    check("nothing applied before accepting", page.locator("#sheet").inner_text() == before_text)
    check("status counts the suggestions", f"{n} rewrites to review below" in status)
    # accept first, reject second-card (long), etc.
    first = cards.nth(0); after1 = first.locator(".ai-after").inner_text().replace("After", "", 1).strip()
    first.get_by_role("button", name="Accept").click(); page.wait_for_timeout(500)
    check("accepted rewrite appears in the résumé", "Tailored:" in page.locator("#sheet").inner_text())
    check("card shows accepted", "Accepted" in cards.nth(0).inner_text())
    cards.nth(0).get_by_role("button", name="Undo").click(); page.wait_for_timeout(500)
    check("undo restores the original bullet", page.locator("#sheet").inner_text().count("Tailored:") == 0)
    cards.nth(0).get_by_role("button", name="Use the rewrite").click(); page.wait_for_timeout(500)
    # long rewrite exceeds the one-page target
    long_card = page.locator("#ai-review .ai-change", has_text="Tailored long")
    long_card.get_by_role("button", name="Accept").click(); page.wait_for_timeout(600)
    print("   LONG CARD:", long_card.get_attribute("class"), "| in sheet:", "Tailored long" in page.locator("#sheet").inner_text(), "| meta:", page.locator("#page-meta").inner_text()[:90]); print("   editor has it:", "Tailored long" in page.get_by_label("Achievements, one per line").first.input_value())
    check("rewrite that breaks the page target is not applied", "past 1 page" in long_card.inner_text() and "Tailored long" not in page.locator("#sheet").inner_text(), long_card.inner_text()[-80:])
    # keep original on another, then accept all
    pending = page.locator("#ai-review .ai-change.pending")
    pending.nth(0).get_by_role("button", name="Keep original").click(); page.wait_for_timeout(300)
    page.locator("#ai-accept-all").click(); page.wait_for_timeout(800)
    check("accept all leaves nothing pending", page.locator("#ai-review .ai-change.pending").count() == 0 and page.locator("#ai-accept-all").is_hidden())
    pages_meta = page.locator("#page-meta").inner_text()
    check("résumé still fits 1 page", "Fits 1 page" in pages_meta, pages_meta[:60])
    edited = page.get_by_label("Achievements, one per line").first.input_value()
    check("editor shows accepted text", "Tailored:" in edited)
    page.wait_for_timeout(2200)
    saved = page.evaluate("async () => { const l = await (await fetch('/api/resume-projects')).json(); const n = l.projects[0].name; return JSON.stringify((await (await fetch('/api/resume-projects?name=' + encodeURIComponent(n))).json()).document); }")
    check("accepted rewrites saved to the project", "Tailored:" in saved)
    check("no page errors", not errors, "; ".join(errors[:2]))
    page.locator("#ats-panel").screenshot(path=str(OUT / "ai_review.png"))
    b.close()
print("AI REVIEW TEST PASSED" if not fails else "FAILURES: " + ", ".join(fails))
