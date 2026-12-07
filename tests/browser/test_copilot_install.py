"""Installing Copilot from the app: the download, the guided steps, the store button once published, and connecting
automatically after installing."""
from common import BASE, OUT, HERE  # sets up the Playwright path first
import json, zipfile, tempfile, time
from playwright.sync_api import sync_playwright
from authctx import fresh_context

EXT = str((HERE.parents[1] / "extension").resolve())
fails, errors = [], []
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (" | " + detail if detail else "")); fails.append(name) if not ok else None
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge")
    # Signed out: no download.
    anon = b.new_page(); r = anon.request.get(BASE + "/downloads/one-platform-copilot.zip", max_redirects=0)
    check("download needs an account", r.status in (302, 303), str(r.status))
    pp = anon.request.get(BASE + "/copilot/privacy")
    check("privacy policy is public", pp.status == 200 and "Copilot privacy policy" in pp.text(), str(pp.status)); anon.close()
    # Without the extension: download and guided steps.
    ctx = fresh_context(b, viewport={"width": 1400, "height": 1600}, accept_downloads=True); page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(BASE + "/auto-apply"); page.wait_for_selector("#aa-role"); page.evaluate("document.querySelectorAll('details.aa-group').forEach(d => d.open = true)"); page.wait_for_timeout(2500)
    check("install area offers Download Copilot", page.locator("#copilot-download").is_visible() and page.locator("#copilot-store").is_hidden())
    check("version shown", page.locator("#copilot-version").inner_text().startswith("Version "), page.locator("#copilot-version").inner_text())
    check("status explains what to do", "Install Copilot in this browser" in page.locator("#copilot-status").inner_text())
    with page.expect_download() as info: page.locator("#copilot-download").click()
    path = info.value.path(); names = zipfile.ZipFile(path).namelist()
    manifest = json.loads(zipfile.ZipFile(path).read("one-platform-copilot/manifest.json"))
    check("download is the extension as a zip", info.value.suggested_filename.startswith("one-platform-copilot-") and
          {"one-platform-copilot/manifest.json", "one-platform-copilot/content.js", "one-platform-copilot/background.js", "one-platform-copilot/bridge.js"} <= set(names), str(names))
    check("zip has a valid extension manifest", manifest["manifest_version"] == 3 and manifest["name"] == "One Platform Copilot")
    page.wait_for_timeout(300)
    check("guided steps shown after downloading", page.locator("#copilot-steps").is_visible() and page.locator("#copilot-ext-url").inner_text() == "edge://extensions")
    ctx.close()
    # Once published: the store button.
    ctx = fresh_context(b, viewport={"width": 1400, "height": 1600}); page = ctx.new_page()
    def status(route):
        resp = route.fetch(); data = resp.json()
        data["copilot"] = {**data.get("copilot", {}), "edge": "https://microsoftedge.microsoft.com/addons/detail/one-platform-copilot/abc"}
        route.fulfill(response=resp, body=json.dumps(data))
    ctx.route("**/api/auto-apply/status", status)
    page.goto(BASE + "/auto-apply"); page.wait_for_selector("#aa-role"); page.evaluate("document.querySelectorAll('details.aa-group').forEach(d => d.open = true)"); page.wait_for_timeout(2500)
    check("published: Add to Edge opens the store", page.locator("#copilot-store").is_visible() and page.locator("#copilot-store").inner_text() == "Add to Edge"
          and page.locator("#copilot-store").get_attribute("href").startswith("https://microsoftedge.microsoft.com/") and page.locator("#copilot-download").is_hidden())
    ctx.close(); b.close()
    # After installing: the page detects Copilot and connects without another click.
    ctx = p.chromium.launch_persistent_context(tempfile.mkdtemp(), channel="msedge", headless=False, viewport={"width": 1400, "height": 1600},
        args=["--headless=new", f"--disable-extensions-except={EXT}", f"--load-extension={EXT}"])
    page = ctx.new_page(); page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(BASE + "/register"); page.fill('input[name="display_name"]', "Installer")
    page.fill('input[name="email"]', f"installer-{int(time.time()*1000)}@example.com"); page.fill('input[name="password"]', "a-long-test-password-123")
    page.locator('form button[type="submit"], form input[type="submit"]').first.click(); page.wait_for_load_state()
    page.goto(BASE + "/auto-apply"); page.wait_for_selector("#aa-role"); page.evaluate("document.querySelectorAll('details.aa-group').forEach(d => d.open = true)")
    page.evaluate("sessionStorage.setItem('copilot-installing', '1')")  # as after clicking Download Copilot
    page.reload(); page.wait_for_selector("#aa-role"); page.evaluate("document.querySelectorAll('details.aa-group').forEach(d => d.open = true)"); page.wait_for_timeout(3000)
    check("after installing, the user is asked to confirm", page.locator("#copilot-confirm").is_visible() and "Copilot was added to your browser" in page.locator("#copilot-confirm").inner_text())
    check("nothing connects before confirming", "Copilot is connected" not in page.locator("#copilot-status").inner_text())
    page.locator("#copilot-confirm-no").click(); page.wait_for_timeout(500)
    check("Not now keeps it unconnected", page.locator("#copilot-confirm").is_hidden() and "not connected" in page.locator("#copilot-status").inner_text())
    page.reload(); page.wait_for_selector("#aa-role"); page.evaluate("document.querySelectorAll('details.aa-group').forEach(d => d.open = true)"); page.wait_for_timeout(2500)
    check("Not now is remembered", page.locator("#copilot-confirm").is_hidden())
    # The page the extension opens right after installing.
    page.goto(BASE + "/auto-apply?copilot=installed"); page.wait_for_selector("#aa-role"); page.evaluate("document.querySelectorAll('details.aa-group').forEach(d => d.open = true)"); page.wait_for_timeout(3000)
    check("page opened by the extension asks to confirm", page.locator("#copilot-confirm").is_visible())
    page.locator("#copilot-confirm-yes").click(); page.wait_for_timeout(1500)
    check("Yes, connect connects", "Copilot is connected" in page.locator("#copilot-status").inner_text() and "copilot=" not in page.url, page.locator("#copilot-status").inner_text())
    check("install area hidden once installed", page.locator("#copilot-install").is_hidden())
    check("no page errors", not errors, "; ".join(errors[:2]))
    ctx.close()
print("COPILOT INSTALL TEST PASSED" if not fails else "FAILURES: " + ", ".join(fails))
