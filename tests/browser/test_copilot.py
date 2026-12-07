"""The Copilot browser extension, loaded into Edge: connecting from Auto-apply, filling a Greenhouse-style and a
Workday-style form, attaching the résumé, using a prepared application, and recording it as applied."""
from common import BASE, CV, JOB, OUT, HERE  # sets up the Playwright path first
import json, datetime, tempfile, threading, functools, http.server, socketserver, pathlib, time
from playwright.sync_api import sync_playwright

EXT = str((HERE.parents[1] / "extension").resolve())
FIXTURES = HERE / "fixtures"
handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(FIXTURES))
class Quiet(handler.func):
    def log_message(self, *args): pass
server = socketserver.TCPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(FIXTURES)))
PORT = server.server_address[1]
threading.Thread(target=server.serve_forever, daemon=True).start()
FORM = f"http://127.0.0.1:{PORT}/copilot-test/greenhouse.html"

fails, errors = [], []
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (" | " + detail if detail else "")); fails.append(name) if not ok else None
with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(tempfile.mkdtemp(), channel="msedge", headless=False, viewport={"width": 1400, "height": 1800},
        args=["--headless=new", f"--disable-extensions-except={EXT}", f"--load-extension={EXT}"])
    page = ctx.new_page(); page.on("pageerror", lambda e: errors.append(str(e))); page.on("dialog", lambda d: d.accept())
    # A new account with a résumé that has a phone number and links.
    page.goto(BASE + "/register"); page.fill('input[name="display_name"]', "Copilot")
    page.fill('input[name="email"]', f"copilot-{int(time.time()*1000)}@example.com"); page.fill('input[name="password"]', "a-long-test-password-123")
    page.locator('form button[type="submit"], form input[type="submit"]').first.click(); page.wait_for_load_state()
    page.goto(BASE + "/enhance-cv"); page.wait_for_selector("#sheet .doc")
    page.evaluate("document.querySelectorAll('details.pane-section').forEach(d => d.open = true)"); page.locator("#build-source").select_option("cv"); page.locator("#cv-text").fill(CV); page.locator("#build-job").fill(JOB); page.locator("#build").click(); page.wait_for_timeout(2500)
    page.get_by_label("Phone").first.fill("+1 512 555 0100")
    page.get_by_label("Links, for example LinkedIn or portfolio").fill("https://linkedin.com/in/janedoe | https://github.com/janedoe"); page.wait_for_timeout(2500)
    # Connect from Auto-apply, with answers.
    page.goto(BASE + "/auto-apply"); page.wait_for_selector("#aa-role"); page.evaluate("document.querySelectorAll('details.aa-group').forEach(d => d.open = true)"); page.wait_for_timeout(1500)
    check("page sees the extension", "installed" in page.locator("#copilot-status").inner_text(), page.locator("#copilot-status").inner_text())
    page.locator(".answers summary").click(); page.locator("#aa-ans-salary").fill("$140,000 a year"); page.locator("#aa-ans-start").fill("1 March 2027")
    page.locator("#aa-ans-start").press("Tab")
    page.locator("#copilot-connect").click(); page.wait_for_timeout(1500)
    check("connected", "Copilot is connected" in page.locator("#copilot-status").inner_text(), page.locator("#copilot-status").inner_text())
    # A prepared application for this posting, so its letter and résumé are used.
    page.evaluate("""async (url) => { const doc = (await (await fetch('/api/studio/resume')).json()).document;
      await fetch('/api/resume-projects?name=' + encodeURIComponent('Data Engineer – Northwind'), {method: 'PUT', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({document: doc, cv: '', job: 'Data Engineer', autoApply: {url, title: 'Data Engineer', company: 'Northwind', status: 'review', channel: 'employer',
          coverLetter: 'Dear Hiring Manager,\\n\\nI would like to join Northwind as a Data Engineer.\\n\\nKind regards,\\nJane Doe', queuedAt: new Date().toISOString()}})}); }""", FORM)
    # Greenhouse-style form.
    form = ctx.new_page(); form.on("pageerror", lambda e: errors.append(str(e)))
    form.goto(FORM); form.wait_for_timeout(1500)
    panel = form.locator("div").filter(has=form.locator("xpath=self::*")).first  # the panel lives in a shadow root
    check("Copilot panel appears on the form", form.evaluate("() => [...document.documentElement.children].some(e => e.shadowRoot && e.shadowRoot.textContent.includes('One Platform Copilot'))"))
    form.evaluate("() => [...document.documentElement.children].find(e => e.shadowRoot)?.shadowRoot.getElementById('fill').click()"); form.wait_for_timeout(2500)
    v = lambda sel: form.locator(sel).input_value()
    msg = form.evaluate("() => [...document.documentElement.children].find(e => e.shadowRoot)?.shadowRoot.getElementById('msg').textContent")
    print("   panel:", msg.replace("\n", " | "))
    check("names, email and phone filled", v("#first_name") == "Jane" and v("#last_name") == "Doe" and v("#email") == "jane@example.com" and v("#phone") == "+1 512 555 0100",
          str([v("#first_name"), v("#last_name"), v("#email"), v("#phone")]))
    check("events fired for React-style forms", form.evaluate("window.inputEvents") >= 1)
    check("LinkedIn filled from the résumé links", v("#q_linkedin") == "https://linkedin.com/in/janedoe", v("#q_linkedin"))
    check("text already typed is not overwritten", v("#q_site") == "https://already-typed.example")
    check("answers filled", v("#q_salary") == "$140,000 a year" and v("#q_start") == "1 March 2027", str([v("#q_salary"), v("#q_start")]))
    check("prepared cover letter pasted", "join Northwind as a Data Engineer" in v("#cover"))
    files = form.evaluate("() => [...document.getElementById('resume').files].map(f => [f.name, f.size, f.type])")
    check("résumé attached as a Word file", len(files) == 1 and files[0][0].endswith(".docx") and files[0][1] > 2000, str(files))
    check("sensitive questions left alone", v("#q_gender") == "")
    check("required question left for the user is listed", "visa sponsorship" in msg.lower() and "Still needs you" in msg)
    check("uses the prepared application", "prepared application for Data Engineer at Northwind" in msg)
    form.locator("button[type=submit]").click(); form.wait_for_timeout(500)
    form.evaluate("() => [...document.documentElement.children].find(e => e.shadowRoot)?.shadowRoot.getElementById('applied').click()"); form.wait_for_timeout(1500)
    status = page.evaluate("async () => (await (await fetch('/api/resume-projects?name=' + encodeURIComponent('Data Engineer – Northwind'))).json())")
    check("mark as applied updates the tracker", status["autoApply"]["status"] == "applied" and status["status"] == "applied")
    # Workday-style form.
    wd = ctx.new_page(); wd.goto(f"http://127.0.0.1:{PORT}/copilot-test/workday.html"); wd.wait_for_timeout(1500)
    wd.evaluate("() => [...document.documentElement.children].find(e => e.shadowRoot)?.shadowRoot.getElementById('fill').click()"); wd.wait_for_timeout(2500)
    wv = lambda sel: wd.locator(sel).input_value()
    check("Workday-style labels understood", wv("[data-automation-id=legalNameSection_firstName]") == "Jane" and wv("[data-automation-id=legalNameSection_lastName]") == "Doe"
          and wv("[data-automation-id=email]") == "jane@example.com", str([wv("[data-automation-id=legalNameSection_firstName]"), wv("[data-automation-id=email]")]))
    check("'how did you hear' left for the user", wv("[data-automation-id=sourceDropdown]") == "")
    # Disconnect revokes the key.
    page.bring_to_front(); page.locator("#copilot-disconnect").click(); page.wait_for_timeout(1000)
    wd.reload(); wd.wait_for_timeout(1500)
    wd.evaluate("() => [...document.documentElement.children].find(e => e.shadowRoot)?.shadowRoot.getElementById('fill').click()"); wd.wait_for_timeout(1500)
    msg2 = wd.evaluate("() => [...document.documentElement.children].find(e => e.shadowRoot)?.shadowRoot.getElementById('msg').textContent")
    check("after disconnect it asks to connect again", "not connected" in msg2.lower(), msg2)
    check("no page errors", not errors, "; ".join(errors[:2]))
    form.screenshot(path=str(OUT / "copilot_form.png"), full_page=True)
    ctx.close()
server.shutdown()
print("COPILOT TEST PASSED" if not fails else "FAILURES: " + ", ".join(fails))
