"""Makes the store screenshots (1280 x 800) and promo tiles for One Platform Copilot from the real extension.
Run while the preview is running (node preview.mjs --cv):  python extension/store/make-screenshots.py"""
import sys, pathlib, tempfile, threading, functools, http.server, socketserver, time
ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tests" / "browser"))
from common import BASE, CV, JOB  # sets up the Playwright path
from playwright.sync_api import sync_playwright

EXT = str(ROOT / "extension")
OUT = pathlib.Path(__file__).resolve().parent / "screenshots"
OUT.mkdir(exist_ok=True)
FIXTURES = ROOT / "tests" / "browser" / "fixtures"
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args): pass
server = socketserver.TCPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(FIXTURES)))
threading.Thread(target=server.serve_forever, daemon=True).start()
FORM = f"http://127.0.0.1:{server.server_address[1]}/copilot-test/greenhouse.html"
panel = lambda page, js: page.evaluate("() => [...document.documentElement.children].find(e => e.shadowRoot)?.shadowRoot." + js)

with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(tempfile.mkdtemp(), channel="msedge", headless=False, viewport={"width": 1280, "height": 800},
        device_scale_factor=1, args=["--headless=new", f"--disable-extensions-except={EXT}", f"--load-extension={EXT}"])
    page = ctx.new_page(); page.on("dialog", lambda d: d.accept())
    page.goto(BASE + "/register"); page.fill('input[name="display_name"]', "Jane Doe")
    page.fill('input[name="email"]', f"store-{int(time.time()*1000)}@example.com"); page.fill('input[name="password"]', "a-long-test-password-123")
    page.locator('form button[type="submit"], form input[type="submit"]').first.click(); page.wait_for_load_state()
    page.goto(BASE + "/enhance-cv"); page.wait_for_selector("#sheet .doc")
    page.locator("#cv-text").fill(CV); page.locator("#build-job").fill(JOB); page.locator("#build").click(); page.wait_for_timeout(2500)
    page.get_by_label("Phone").first.fill("+1 512 555 0100")
    page.get_by_label("Links, for example LinkedIn or portfolio").fill("https://linkedin.com/in/janedoe | https://github.com/janedoe"); page.wait_for_timeout(2500)
    page.goto(BASE + "/auto-apply"); page.wait_for_selector("#aa-role"); page.wait_for_timeout(1500)
    page.locator(".answers summary").click(); page.locator("#aa-ans-salary").fill("$140,000 a year"); page.locator("#aa-ans-start").fill("1 March 2027"); page.locator("#aa-ans-start").press("Tab")
    page.locator("#copilot-connect").click(); page.wait_for_timeout(1500)
    page.evaluate("""async (url) => { const doc = (await (await fetch('/api/studio/resume')).json()).document;
      await fetch('/api/resume-projects?name=' + encodeURIComponent('Data Engineer – Northwind'), {method: 'PUT', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({document: doc, cv: '', job: 'Data Engineer', autoApply: {url, title: 'Data Engineer', company: 'Northwind', location: 'Austin, TX', status: 'review', channel: 'employer', fit: 88,
          coverLetter: 'Dear Hiring Manager,\\n\\nI would like to join Northwind as a Data Engineer. At Acme I built Kafka pipelines into Delta Lake and modelled the warehouse in dbt.\\n\\nKind regards,\\nJane Doe', queuedAt: new Date().toISOString()}})}); }""", FORM)
    # 1. Autofill on an application form.
    form = ctx.new_page(); form.set_viewport_size({"width": 1280, "height": 800})
    form.goto(FORM); form.wait_for_timeout(1500)
    form.add_style_tag(content="body{font:16px/1.5 system-ui;max-width:720px;margin:24px 40px}.field{margin:10px 0}label{display:block;font-weight:600}input,select,textarea{width:100%;padding:8px;border:1px solid #bbb;border-radius:6px;font:inherit}textarea{height:110px}")
    panel(form, "getElementById('fill').click()"); form.wait_for_timeout(2500)
    form.screenshot(path=str(OUT / "1-autofill.png"))
    # 2. Connecting on Auto-apply.
    page.bring_to_front(); page.set_viewport_size({"width": 1280, "height": 800})
    page.evaluate("document.querySelector('.copilot').scrollIntoView({block: 'start'})"); page.wait_for_timeout(500)
    page.screenshot(path=str(OUT / "2-connect.png"))
    # 3. Recorded in the tracker after submitting.
    form.bring_to_front(); form.locator("button[type=submit]").click(); form.wait_for_timeout(500)
    panel(form, "getElementById('applied').click()"); form.wait_for_timeout(1500)
    form.evaluate("window.scrollTo(0, document.body.scrollHeight)"); form.wait_for_timeout(300)
    form.screenshot(path=str(OUT / "3-tracker.png"))
    # Promo tiles.
    tile = ctx.new_page()
    for name, w, h, big in [("promo-small.png", 440, 280, False), ("promo-marquee.png", 1400, 560, True)]:
        tile.set_viewport_size({"width": w, "height": h})
        tile.set_content(f"""<body style="margin:0;width:{w}px;height:{h}px;display:flex;align-items:center;gap:{40 if big else 20}px;padding:0 {70 if big else 32}px;box-sizing:border-box;
          background:linear-gradient(135deg,#0c2f27,#174f3b);color:#fff;font-family:Georgia,serif">
          <div style="flex:none;width:{150 if big else 84}px;height:{150 if big else 84}px;border-radius:24%;background:#174f3b;border:2px solid #d6fa94;display:grid;place-items:center;
            color:#d6fa94;font-size:{110 if big else 62}px;font-weight:bold">1</div>
          <div><div style="font-size:{66 if big else 32}px;line-height:1.05;letter-spacing:-.03em">One Platform <span style="color:#d6fa94">Copilot</span></div>
          <div style="font:{28 if big else 15}px/1.4 system-ui;color:#dcebdc;margin-top:{14 if big else 8}px">Fill job applications with your résumé, cover letter and answers.{' You review and submit.' if big else ''}</div></div></body>""")
        tile.screenshot(path=str(OUT / name))
    ctx.close()
server.shutdown()
print("Screenshots in", OUT, ":", ", ".join(sorted(f.name for f in OUT.iterdir())))
