"""The buttons on each auto-apply application: Edit résumé, Mark as applied, Skip (with Undo), Open employer page,
the cover letter editor and Improve letter with AI. Needs the preview started with --mail-sink (run_all.py does this)."""
from common import BASE, CV, JOB, OUT  # sets up the Playwright path first
import json, datetime
from playwright.sync_api import sync_playwright
from authctx import fresh_context

now = datetime.datetime.now(datetime.timezone.utc).isoformat()
DESC = "We build streaming pipelines with Python, SQL, Kafka, Spark and Delta Lake, model data in dbt, orchestrate with Airflow and ship with Docker. Apply on our site."
def job(i, company):
    return {"title": "Data Engineer", "company": company, "location": "Berlin, Germany", "posted": now, "url": f"https://cards.example.com/{i}", "source": "Greenhouse",
            "match": "Title match", "score": 2, "alternates": [], "workMode": "Hybrid", "employmentType": "Full-time", "seniority": "Mid-level", "language": "English",
            "visa": "Unspecified", "salaryMin": 0, "salaryCurrency": "", "applyEmail": "", "description": DESC}
JOBS = [job(1, "Alpha"), job(2, "Bravo"), job(3, "Charlie"), job(4, "Echo")]
fails, errors = [], []
AI_BODY = ("I would like to join [Company Name] as a [Job Title]. At Acme I built Kafka and Spark pipelines into Delta Lake that process two million events a day, "
           "and I modelled the warehouse in dbt with tests and documentation. I moved nightly jobs to Azure Data Factory, which cut the runtime noticeably, "
           "and containerised batch jobs with Docker so deployments became repeatable for the whole team.")
draft_mode = {"status": 200, "delay": 1.5, "text": "Dear Hiring Manager,\n\n**" + AI_BODY + "**\n\nKind regards,\nJane Doe"}
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (" | " + detail if detail else "")); fails.append(name) if not ok else None
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge"); ctx = fresh_context(b, viewport={"width": 1400, "height": 2400}, accept_downloads=True); page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e))); page.on("dialog", lambda d: d.accept())
    ctx.route("**/api/jobs?*", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"jobs": JOBS, "failed": 0, "partial": 0, "checked": 4, "providers": [], "broaderSearch": False})))
    # The AI is faked inside the page (a delayed fetch), so the test keeps running while the "AI" is writing.
    STUB = """() => { if (window.__draftStub) return; window.__draftStub = true; const real = window.fetch;
      window.fetch = (url, init) => { if (!String(url).includes('/api/draft')) return real(url, init);
        const d = window.__draft; return new Promise((resolve, reject) => {
          const t = setTimeout(() => resolve(new Response(JSON.stringify(d.status === 200 ? {cover_letter: d.text, warnings: []} : {error: 'Hosted drafting is not connected yet.'}),
            {status: d.status, headers: {'Content-Type': 'application/json'}})), d.delay);
          init?.signal?.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('Aborted', 'AbortError')); }); }); }; }"""
    def set_draft(): page.evaluate(STUB); page.evaluate("(d) => { window.__draft = d; }", {"status": draft_mode["status"], "delay": int(draft_mode["delay"] * 1000), "text": draft_mode["text"]})
    project = lambda n: page.evaluate("async (n) => (await (await fetch('/api/resume-projects?name=' + encodeURIComponent(n))).json())", n)
    page.goto(BASE + "/enhance-cv"); page.wait_for_selector("#sheet .doc")
    page.evaluate("document.querySelectorAll('details.pane-section').forEach(d => d.open = true)"); page.locator("#build-source").select_option("cv"); page.locator("#cv-text").fill(CV); page.locator("#build-job").fill(JOB); page.locator("#build").click(); page.wait_for_timeout(2500)
    page.goto(BASE + "/auto-apply"); page.wait_for_selector("#aa-role"); page.evaluate("document.querySelectorAll('details.aa-group').forEach(d => d.open = true)")
    page.locator("#aa-ai-letters").uncheck(); page.locator("#aa-similar").uncheck()
    page.locator("#aa-role").fill("Data Engineer"); page.locator("#aa-fit").select_option("30"); page.locator("#aa-max").fill("10"); page.locator("#aa-per-company").fill("5")
    page.locator("#aa-run").click(); page.wait_for_function("() => /prepared/.test(document.getElementById('aa-status').textContent)", timeout=90000)
    card = lambda company: page.locator("#queue .app", has_text=company)
    set_draft()
    check("four applications ready", page.locator("#queue .app").count() == 4)

    # Edit résumé: new tab, an edit there keeps the application and its record.
    with ctx.expect_page() as info: card("Alpha").get_by_role("link", name="Edit résumé").click()
    editor = info.value; editor.on("dialog", lambda d: d.accept())
    editor.wait_for_selector("#sheet .doc"); editor.wait_for_timeout(1500)
    editor.get_by_label("Location").first.fill("Hamburg, Germany"); editor.wait_for_timeout(2600)
    alpha = project("Data Engineer – Alpha")
    check("editing the résumé keeps the application record", alpha.get("autoApply", {}).get("url") == "https://cards.example.com/1", str(alpha.get("autoApply", {}).get("status")))
    check("and saves the edit", alpha["document"]["personal"]["location"] == "Hamburg, Germany")
    editor.close(); page.bring_to_front()
    page.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); page.wait_for_timeout(1200)
    check("application still in the queue after editing", card("Alpha").count() == 1)

    # Mark as applied is instant and can be undone.
    card("Bravo").get_by_role("button", name="Mark as applied").click(); page.wait_for_timeout(150)
    check("mark as applied moves the card at once", card("Bravo").count() == 0 and "Undo" in page.locator("#queue-status").inner_text())
    page.wait_for_timeout(1500)
    check("and is saved", project("Data Engineer – Bravo")["autoApply"]["status"] == "applied")
    page.locator("#queue-status").get_by_role("button", name="Undo").click(); page.wait_for_timeout(1800)
    check("undo brings it back", card("Bravo").count() == 1 and project("Data Engineer – Bravo")["autoApply"]["status"] == "review" and project("Data Engineer – Bravo")["status"] == "")
    card("Echo").get_by_role("button", name="Skip").click(); page.wait_for_timeout(1500)
    check("skip with undo offered", card("Echo").count() == 0 and "Skipped" in page.locator("#queue-status").inner_text())

    # Open employer page: letter copied, then "did you apply?" on return.
    page.evaluate("() => { window.__opened = []; window.open = url => { window.__opened.push(url); return {opener: window}; }; }")
    card("Charlie").get_by_role("button", name="Open employer page").click(); page.wait_for_timeout(300)
    check("employer page opened and the letter copied", page.evaluate("window.__opened")[0] == "https://cards.example.com/3" and "Cover letter copied" in card("Charlie").inner_text())
    page.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); page.wait_for_timeout(300)
    check("asks whether you applied", "Did you submit the application" in card("Charlie").inner_text())
    card("Charlie").get_by_role("button", name="Yes, I applied").click(); page.wait_for_timeout(1500)
    check("yes moves it to applied", card("Charlie").count() == 0 and project("Data Engineer – Charlie")["autoApply"]["status"] == "applied")

    # Cover letter editor.
    card("Alpha").get_by_role("button", name="Cover letter").click()
    area = card("Alpha").locator("textarea")
    area.fill("My own letter for Alpha, written by hand."); page.wait_for_timeout(1500)
    check("letter autosaves", "Saved ✓" in card("Alpha").inner_text() and project("Data Engineer – Alpha")["autoApply"]["coverLetter"] == "My own letter for Alpha, written by hand.")
    check("word count shown", "8 words" in card("Alpha").inner_text(), card("Alpha").inner_text()[-120:])
    with page.expect_download() as dl: card("Alpha").get_by_role("button", name="Download").click()
    check("letter downloads as text", dl.value.suggested_filename.endswith(".txt") and "My own letter" in open(dl.value.path(), encoding="utf8").read())
    check("editor stays open after other changes", card("Alpha").locator("textarea").count() == 1)

    # Improve with AI: what was just typed is kept, the editor locks, the reply is cleaned and shown.
    card("Alpha").locator("textarea").fill("My own letter for Alpha, written by hand.")  # typed, autosave still pending
    card("Alpha").get_by_role("button", name="Improve letter with AI").click(); page.wait_for_timeout(400)
    check("shows progress while writing", "Writing" in card("Alpha").inner_text() and card("Alpha").get_by_role("button", name="Writing…").is_disabled(), card("Alpha").inner_text()[-160:])
    try:
        page.wait_for_function("() => [...document.querySelectorAll('#queue .app')].some(c => c.textContent.includes('Alpha') && c.querySelector('textarea')?.readOnly)", timeout=2000); locked = True
    except Exception:
        locked = False
        print("   LOCK DEBUG:", page.evaluate("() => [...document.querySelectorAll('#queue .app')].filter(c => c.textContent.includes('Alpha')).map(c => ({ro: [...c.querySelectorAll('textarea')].map(t => t.readOnly), note: c.querySelector('p.status')?.textContent.slice(0, 70), btn: [...c.querySelectorAll('button')].map(b => b.textContent + (b.disabled ? '(off)' : '')).join('|')}))"))
    check("editor locked while the AI writes", locked)
    page.wait_for_timeout(2500)
    letter = card("Alpha").locator("textarea").input_value()
    check("AI letter cleaned: one greeting, company and title filled, no Markdown", letter.count("Dear Hiring Manager") == 1 and letter.count("Kind regards") == 1
          and "join Alpha as a Data Engineer" in letter and "**" not in letter, letter[:120])
    alpha = project("Data Engineer – Alpha")["autoApply"]
    check("text typed just before is kept as the previous version", alpha.get("previousLetter") == "My own letter for Alpha, written by hand.", str(alpha.get("previousLetter"))[:60])
    card("Alpha").locator("textarea").fill(card("Alpha").locator("textarea").input_value() + "\nP.S. Available from March."); page.wait_for_timeout(1500)
    editor_status = card("Alpha").locator(".letter-editor .toolbar").inner_text()
    check("edited AI letter is labelled", "edited" in editor_status.lower() and "ai" in editor_status.lower(), editor_status.replace(chr(10), " | "))
    card("Alpha").get_by_role("button", name="Restore previous version").click(); page.wait_for_timeout(1200)
    check("previous letter restored", card("Alpha").locator("textarea").input_value() == "My own letter for Alpha, written by hand." and
          project("Data Engineer – Alpha")["autoApply"]["coverLetter"] == "My own letter for Alpha, written by hand.")
    # Replies that cannot be used leave the letter as it is, with the reason.
    before = project("Data Engineer – Bravo")["autoApply"]["coverLetter"]
    draft_mode["text"] = AI_BODY.replace("[Company Name]", "Bravo").replace("[Job Title]", "data engineer") + " In my last role I [insert achievement]."
    set_draft()
    card("Bravo").get_by_role("button", name="Improve letter with AI").click(); page.wait_for_timeout(2500)
    check("placeholder reply rejected, letter unchanged", "placeholders" in card("Bravo").inner_text() and "Your letter is unchanged" in card("Bravo").inner_text()
          and project("Data Engineer – Bravo")["autoApply"]["coverLetter"] == before, card("Bravo").inner_text()[-160:])
    draft_mode["text"] = "I am interested in this role."
    set_draft()
    card("Bravo").get_by_role("button", name="Improve letter with AI").click(); page.wait_for_timeout(2500)
    check("too-short reply rejected", "too short" in card("Bravo").inner_text())
    page.evaluate("window.__aiTimeoutMs = 500"); draft_mode["delay"] = 2; set_draft()
    card("Bravo").get_by_role("button", name="Improve letter with AI").click(); page.wait_for_timeout(1500)
    check("slow AI times out with a clear message", "took too long" in card("Bravo").inner_text() and card("Bravo").get_by_role("button", name="Improve letter with AI").is_enabled())
    page.evaluate("window.__aiTimeoutMs = 90000"); draft_mode["delay"] = 1.5; set_draft(); page.wait_for_timeout(1000)
    draft_mode["status"] = 503
    set_draft()
    card("Bravo").get_by_role("button", name="Improve letter with AI").click(); page.wait_for_timeout(2500)
    check("AI not connected explained", "AI isn't connected yet" in card("Bravo").inner_text(), card("Bravo").inner_text()[-140:])
    check("no page errors", not errors, "; ".join(errors[:2]))
    page.screenshot(path=str(OUT / "card_actions.png"), full_page=True)
    b.close()
print("CARD ACTIONS TEST PASSED" if not fails else "FAILURES: " + ", ".join(fails))
