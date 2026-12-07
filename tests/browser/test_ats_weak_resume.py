import json, re, sys, time
from common import BASE, CV, JOB, LINKEDIN_JOB, OUT  # sets up the Playwright path first
from playwright.sync_api import sync_playwright
weak = {
  "version": 1, "template": "sidebar",
  "settings": {"accent": "#1f5f5b", "size": 10.5, "leading": 1.35, "paper": "a4", "pages": 2, "atsTarget": 90},
  "personal": {"name": "Jane Doe", "headline": "", "email": "jane@example.com", "phone": "", "location": "", "links": ""},
  "summary": "",
  "sections": [
    {"id": "e", "type": "experience", "title": "Work history", "visible": True, "items": [
      {"title": "Data Engineer", "company": "Acme", "location": "Berlin", "start": "Jan 2022", "end": "Present",
       "bullets": "Responsible for dashboards in Power BI\nBuilt Kafka and Spark Structured Streaming pipelines into Delta Lake for 2M events per day"}]},
    {"id": "d", "type": "education", "title": "Studies", "visible": True, "items": [
      {"school": "TU Berlin", "degree": "M.Sc. Computer Science", "location": "", "start": "2019", "end": "2021", "details": ""}]},
    {"id": "s", "type": "skills", "title": "Skills", "visible": True, "text": "Python"}],
  "atsJob": JOB, "sourceCv": CV,
}
open(str(OUT / "weak_resume.json"), "w", encoding="utf8").write(json.dumps(weak, ensure_ascii=False, indent=1))
fails, errors = [], []
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (" | " + detail if detail else "")); fails.append(name) if not ok else None
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge"); ctx = b.new_context(viewport={"width": 1400, "height": 2200}); page = ctx.new_page()
    page.on("dialog", lambda d: d.accept()); page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(BASE + "/register")
    page.fill('input[name="display_name"]', "ATS Hard"); page.fill('input[name="email"]', f"ats-hard-{int(time.time())}@example.com")
    page.fill('input[name="password"]', "a-long-test-password-123")
    page.locator('form button[type="submit"], form input[type="submit"]').first.click(); page.wait_for_load_state()
    page.goto(BASE + "/resume-builder"); page.wait_for_selector("#sheet .doc"); page.evaluate("document.querySelectorAll('details.pane-section').forEach(d => d.open = true)")
    page.locator("#import-json").set_input_files(str(OUT / "weak_resume.json")); page.wait_for_timeout(900)
    start = int(page.locator(".ats-number").inner_text().rstrip("%"))
    fixes = page.locator(".ats-fix:not(.manual) span").all_inner_texts()
    print("   start score:", start, "| automatic fixes offered:", len(fixes))
    for f in fixes: print("     -", f[:110])
    check("weak resume scores low and offers several fixes", start < 75 and len(fixes) >= 5, f"{start}%, {len(fixes)} fixes")
    keywords_box = page.locator("#missing").inner_text().lower()
    check("keyword list no longer offers verbs or gender tags", not any(w in keywords_box for w in ["+ build", "+ m/f/d", "+ senior", "+ run"]), keywords_box[:120])
    page.locator("#ats-optimize").click(); page.wait_for_timeout(1500)
    end = int(page.locator(".ats-number").inner_text().rstrip("%"))
    status = page.locator("#ats-status").inner_text()
    print("   status:", status[:400])
    check("optimizer reaches the 90% target or explains the gap", end >= 90 or "To reach your target" in status, f"{start}% -> {end}%")
    check("large gain on a weak resume", end - start >= 15, f"+{end - start}")
    text = page.locator("#sheet").inner_text().lower()
    check("switched to a single-column layout", page.locator("#sheet .doc.fmt-centred").count() == 1)
    check("standard headings now", "experience" in text and "education" in text and "work history" not in text and "studies" not in text)
    check("summary added from the resume itself", "i am jane doe" in text)
    check("skills from the CV added, none invented", all(t in text for t in ["kafka", "dbt", "docker"]) and not any(t in text for t in ["kubernetes", "terraform", "airflow"]))
    page.emulate_media(media="print"); pdf = page.pdf(format="A4", print_background=True, prefer_css_page_size=True); page.emulate_media(media="screen")
    pages = len(re.findall(rb"/Type\s*/Page[^s]", pdf))
    check("still within the 2-page target", pages <= 2, f"{pages} pages")
    check("no page errors", not errors, "; ".join(errors[:2]))
    page.locator("#ats-panel").screenshot(path=str(OUT / "ats_panel_after.png"))
    b.close()
print("ATS HARD TEST PASSED" if not fails else "FAILURES: " + ", ".join(fails))
