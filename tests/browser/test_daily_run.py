"""The daily auto-apply run on the server. Needs the preview started with --mail-sink and
--fake-jobs=tests/browser/fixtures/daily_jobs.json (run_all.py does this)."""
from common import BASE, CV, JOB, OUT  # sets up the Playwright path first
import os, pathlib
from playwright.sync_api import sync_playwright
from authctx import fresh_context

LOG = pathlib.Path(os.environ.get("PREVIEW_LOG", pathlib.Path(os.environ.get("TEMP", "/tmp")) / "preview.log"))
fails, errors = [], []
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (" | " + detail if detail else "")); fails.append(name) if not ok else None
def log():
    try: return LOG.read_text(encoding="utf8", errors="ignore")
    except FileNotFoundError: return ""
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge"); page = fresh_context(b, viewport={"width": 1400, "height": 2000}).new_page()
    page.on("pageerror", lambda e: errors.append(str(e))); page.on("dialog", lambda d: d.accept())
    page.goto(BASE + "/enhance-cv"); page.wait_for_selector("#sheet .doc")
    page.evaluate("document.querySelectorAll('details.pane-section').forEach(d => d.open = true)"); page.locator("#build-source").select_option("cv"); page.locator("#cv-text").fill(CV); page.locator("#build-job").fill(JOB); page.locator("#build").click(); page.wait_for_timeout(2500)
    page.goto(BASE + "/auto-apply"); page.wait_for_selector("#aa-role"); page.evaluate("document.querySelectorAll('details.aa-group').forEach(d => d.open = true)"); page.wait_for_timeout(1000)
    page.locator("#aa-role").fill("Data Engineer"); page.locator("#aa-fit").select_option("30")
    page.locator("input[name='aa-country'][value='germany']").uncheck(); page.locator("input[name='aa-country'][value='us']").check()
    page.locator("#aa-ai-letters").uncheck()
    page.locator("input[name='aa-mode'][value='auto']").check(); page.locator("#aa-consent").check()
    page.locator("#aa-daily").check(); page.wait_for_timeout(1500)
    saved = page.evaluate("async () => (await (await fetch('/api/auto-apply/settings')).json())")
    check("daily settings saved to the account", saved["daily"] is True and saved["settings"]["titles"] == "Data Engineer" and saved["settings"]["countries"] == ["us"], str(saved)[:200])
    check("answers to form questions are not sent to the server", "aa-ans-notice" not in str(saved))
    before = log()
    res = page.evaluate("async () => (await fetch('/__run-daily?force=1', {method: 'POST'})).json()")
    mine = [r for r in res["results"] if r.get("jobsFound") == 3]
    print("   results:", mine)
    check("daily run prepared the matching jobs and left out the poor fit", bool(mine) and mine[0]["prepared"] == 2, str(mine))
    check("email application sent by the daily run", bool(mine) and mine[0]["sent"] == 1)
    new = log()[len(before):]
    check("application email went to the posting's address", '"to":"jobs@northwind.example"' in new)
    check("summary email sent to the account", "[mail sink] summary" in new and "Your daily applications: 2 prepared, 1 sent" in new and '"to":"regression-' in new.split("[mail sink] summary")[-1])
    check("employer replies go to the applicant", '"reply_to":"regression-' in new)
    page.reload(); page.wait_for_selector("#aa-role"); page.evaluate("document.querySelectorAll('details.aa-group').forEach(d => d.open = true)"); page.wait_for_timeout(2000)
    check("last server run shown on the page", "Last daily run on the server" in page.locator("#aa-server-run").inner_text(), page.locator("#aa-server-run").inner_text())
    page.locator("[data-tab='ready']").click(); page.wait_for_timeout(300)
    check("employer-site job waits in Ready to submit", "Contoso" in page.locator("#queue").inner_text())
    page.locator("[data-tab='sent']").click(); page.wait_for_timeout(300)
    check("sent job listed as sent", "Northwind" in page.locator("#queue").inner_text())
    again = page.evaluate("async () => (await fetch('/__run-daily', {method: 'POST'})).json()")
    check("no second run within 20 hours", not [r for r in again["results"] if r.get("jobsFound") == 3], str(again)[:120])
    check("no page errors", not errors, "; ".join(errors[:2]))
    b.close()
print("DAILY RUN TEST PASSED" if not fails else "FAILURES: " + ", ".join(fails))
