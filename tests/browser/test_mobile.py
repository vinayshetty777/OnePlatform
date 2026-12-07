from common import BASE, CV, JOB, OUT  # sets up the Playwright path first
from playwright.sync_api import sync_playwright
from authctx import fresh_context

fails = []
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (" | " + detail if detail else "")); fails.append(name) if not ok else None
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge")
    page = fresh_context(b, viewport={"width": 390, "height": 844}).new_page()
    page.on("dialog", lambda d: d.accept())
    page.goto(BASE + "/home")
    page.locator(".op-menu-toggle").click()
    check("phone menu shows every tool", page.locator(".op-tools a:visible").count() == 6)
    page.keyboard.press("Escape")
    check("Escape returns focus to the phone menu", page.locator(".op-menu-toggle").evaluate("e => e === document.activeElement"))
    page.locator(".phone-tools-link").click()
    check("workspace shortcut reaches tools", page.url.endswith("#tools-title"))
    page.goto(BASE + "/enhance-cv"); page.wait_for_selector("#sheet .doc")
    page.evaluate("document.querySelectorAll('details.pane-section').forEach(d => d.open = true)"); page.locator("#build-source").select_option("cv"); page.locator("#cv-text").fill(CV); page.locator("#build-job").fill(JOB); page.locator("#build").click(); page.wait_for_timeout(1800)
    m = page.evaluate("() => ({doc: document.documentElement.scrollWidth, win: innerWidth, sheet: document.getElementById('sheet').getBoundingClientRect().width})")
    check("no sideways scrolling", m["doc"] <= m["win"], str(m))
    check("the résumé page is scaled to fit the screen", m["sheet"] <= m["win"], str(m))
    check("page fitting still measures the real size", "Fits 1 page" in page.locator("#page-meta").inner_text(), page.locator("#page-meta").inner_text()[:60])
    check("jump button shown", page.locator(".mobile-jump").is_visible())
    page.locator(".mobile-jump").click(); page.wait_for_timeout(900)
    check("jump button scrolls to the preview", page.locator(".preview-pane").evaluate("e => e.getBoundingClientRect().top") < 200)
    page.screenshot(path=str(OUT / "mobile.png"))
    b.close()
print("MOBILE TEST PASSED" if not fails else "FAILURES: " + ", ".join(fails))
if fails: raise SystemExit(1)
