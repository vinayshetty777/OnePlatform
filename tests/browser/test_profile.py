"""Profile page: autosave and reload, strength meter, privacy settings, form prefill, export, validation, mobile, delete."""
from common import BASE, OUT  # sets up the Playwright path first
import json
from playwright.sync_api import sync_playwright, expect
from authctx import fresh_context

fails, errors = [], []
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (" | " + detail if detail else "")); fails.append(name) if not ok else None
def section(page, name):
    item = page.locator(f"#index a[href='#{name}']")
    item.click()
    expect(item).to_have_attribute("aria-current", "location")
    expect(page.locator("#" + name)).to_be_visible()
def wait_saved(page):
    page.wait_for_function("() => /^Saved /.test(document.getElementById('saved').textContent)", timeout=15000)

with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge")
    ctx = fresh_context(b, viewport={"width": 1360, "height": 1000}); page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(BASE + "/profile")
    page.wait_for_selector("#index a")
    expected = ["overview", "about", "looking", "availability", "referrals", "settings", "support"]
    assert page.locator("#index a").evaluate_all("aa => aa.map(a=>a.hash.slice(1))") == expected
    assert "undefined" not in page.locator("#index").inner_text().lower()
    before = page.locator("#pct").inner_text()
    section(page, "about")
    # Hold the first save response while another account edit is pending.
    page.evaluate("""() => {
      const original = window.fetch;
      window.fetch = async (...args) => {
        if (args[0] === "/api/profile/details" && args[1]?.method === "PUT") {
          window.fetch = original;
          const response = await original(...args);
          await new Promise(resolve => window.finishProfileSave = resolve);
          return response;
        }
        return original(...args);
      };
    }""")
    page.locator("#displayName").fill("First profile edit")
    page.wait_for_function("() => typeof window.finishProfileSave === 'function'")
    page.locator("#displayName").fill("Second profile edit")
    page.evaluate("window.finishProfileSave()")
    wait_saved(page)
    page.reload()
    page.locator("#displayName").wait_for()
    check("later edit survives an in-flight save", page.locator("#displayName").input_value() == "Second profile edit")
    # ---- About you, links, preferences ----
    page.locator("#headline").fill("Data engineer · Python, Spark, dbt")
    page.locator("#location").fill("Berlin, Germany")
    page.locator("#linkedin").fill("linkedin.com/in/test-person"); page.locator("#github").click()  # blur adds https://
    page.locator("#summary").fill("I build reliable data platforms with Python, Spark and dbt, and I want to grow into a lead role at a product company in Berlin or remotely.")
    check("linkedin gets https://", page.locator("#linkedin").input_value() == "https://linkedin.com/in/test-person")
    section(page, "looking")
    titles = page.locator("[data-tokens='prefs.titles'] input")
    titles.fill("Data Engineer"); titles.press("Enter"); titles.fill("Analytics Engineer, Softwareentwickler"); titles.press("Enter")
    page.locator("#countries label", has_text="Germany").click()
    page.locator("[data-many='prefs.workModes'] label", has_text="Hybrid").click()
    page.locator("#salary").fill("70000")
    expect(page.locator("#salary-hint")).to_contain_text("€70,000 a year")
    section(page, "availability")
    page.locator("#notice").fill("3 months")
    page.locator("#auth input[name='auth-germany'][value='permit']").check()
    page.locator("#add-language").click(); page.locator("#languages .lang input").last.fill("German"); page.locator("#languages .lang select").last.select_option("B2")
    page.locator("[name=openTo][value=active]").check(force=True)
    wait_saved(page)
    section(page, "overview")
    check("strength goes up", int(page.locator("#pct").inner_text().rstrip("%")) > int(before.rstrip("%")), before + " → " + page.locator("#pct").inner_text())
    check("masthead shows headline and titles", "Data engineer" in page.locator("#m-sub").inner_text() and "Looking for Data Engineer" in page.locator("#m-sub").inner_text())

    # ---- Privacy choices and profile values persist across a reload ----
    section(page, "settings")
    page.locator("#remember-postings").uncheck()
    page.locator("#auto-search").uncheck()
    page.locator("#save-privacy").click()
    expect(page.locator("#privacy-result")).to_contain_text("Privacy choices saved")
    page.reload()
    expect(page.locator("#settings")).to_be_visible()
    expect(page.locator("#remember-postings")).not_to_be_checked()
    expect(page.locator("#auto-search")).not_to_be_checked()
    section(page, "about")
    expect(page.locator("#headline")).to_have_value("Data engineer · Python, Spark, dbt")
    section(page, "looking")
    tokens = page.locator("[data-tokens='prefs.titles'] .token").all_inner_texts()
    check("titles kept", [t.replace("×", "").strip() for t in tokens] == ["Data Engineer", "Analytics Engineer", "Softwareentwickler"], str(tokens))
    check("fields kept", page.locator("#notice").input_value() == "3 months" and page.locator("#salary").input_value() == "70000")
    section(page, "availability")
    check("right to work kept", page.locator("#auth input[name='auth-germany'][value='permit']").is_checked())
    check("language kept", page.locator("#languages .lang input").first.input_value() == "German")
    check("status kept", page.locator("[name=openTo][value=active]").is_checked())
    section(page, "overview")

    # ---- Answers for auto-apply and Copilot ----
    data = page.evaluate("async () => (await fetch('/api/profile/details')).json()")
    a = data["answers"]
    check("answers built for forms", a.get("aa-ans-notice") == "3 months" and a.get("aa-ans-salary") == "€70,000 a year" and "Germany" in a.get("aa-ans-permit", "") and a.get("aa-ans-languages") == "German (B2)", json.dumps(a))
    page.locator('#uses a[href="/jobs/prep"]').click()
    page.wait_for_url("**/jobs/prep")
    check("interview prep opens from profile", page.locator("#build-guide").is_visible())

    # ---- Validation ----
    page.goto(BASE + "/profile#about"); page.wait_for_selector("#phone")
    page.locator("#phone").fill("0151 123"); page.wait_for_function("() => /Not saved/.test(document.getElementById('saved').textContent)", timeout=10000)
    check("bad phone flagged", page.locator("#phone").get_attribute("aria-invalid") == "true" and "international format" in page.locator("#phone").locator("xpath=..").inner_text())
    page.locator("#phone").fill("+49 151 23456789"); wait_saved(page)
    check("good phone accepted", page.locator("#phone").get_attribute("aria-invalid") is None)

    # The public profile hides the retired answer editors. New accounts
    # should never have voluntary data or a withdrawal action by default.
    expect(page.locator("#answers")).to_be_hidden()
    expect(page.locator("#voluntary")).to_be_hidden()
    section(page, "settings")
    expect(page.locator("#withdraw-voluntary")).to_be_hidden()

    # ---- Export ----
    with page.expect_download() as dl:
        page.locator("#export").click()
    exported = json.loads(open(dl.value.path(), encoding="utf8").read())
    check("export has profile and account", exported["profile"]["availability"]["notice"] == "3 months" and "account" in exported and "applications" in exported)

    page.screenshot(path=str(OUT / "profile_desktop.png"), full_page=True)
    page.set_viewport_size({"width": 390, "height": 860}); page.wait_for_timeout(400)
    overflow = page.evaluate("() => document.documentElement.scrollWidth - innerWidth")
    check("mobile has no sideways scroll", overflow <= 1, str(overflow))
    for name in expected:
        page.locator("#profile-jump").select_option(name)
        expect(page.locator("#" + name)).to_be_visible()
        check("mobile fits " + name, page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
    page.screenshot(path=str(OUT / "profile_mobile.png"), full_page=False)

    # ---- Delete (its own fresh account) ----
    ctx2 = fresh_context(b); page2 = ctx2.new_page()
    page2.goto(BASE + "/profile#about"); page2.wait_for_selector("#headline")
    page2.locator("#headline").fill("Delete me"); wait_saved(page2)
    section(page2, "settings")
    page2.locator("#delete-open").click()
    check("delete needs the word", page2.locator("#delete-go").is_disabled())
    page2.locator("#delete-confirm").fill("DELETE"); page2.locator("#delete-go").click()
    page2.wait_for_url("**/?deleted=1", timeout=15000)
    status = page2.evaluate("async () => (await fetch('/api/profile/details')).status")
    check("account gone after delete", status in (401, 403), str(status))
    check("no page errors", not errors, "; ".join(errors[:3]))
    b.close()
print("PROFILE TEST " + ("PASSED" if not fails else "FAILED")); print("FAILURES: " + ", ".join(fails)) if fails else None
assert not fails, fails
