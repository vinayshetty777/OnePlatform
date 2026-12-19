"""Exercise the built Worker in an isolated browser. No network or real GA hits."""
import base64
import os
import json
import subprocess
from common import PROJECT, CV
from playwright.sync_api import sync_playwright

# Use real HTTPS origins for same-site cookies and origin checks. Every request
# is fulfilled locally by the Worker in this subprocess or explicitly aborted.
fixture = """
const {default:app}=await import(process.env.AUDIENCE_WORKER || './dist/server/index.js');
import {createInterface} from 'node:readline';
const env={GA4_ID:'G-TEST123456'};
for await (const line of createInterface({input:process.stdin})){
  const [url,cookie]=JSON.parse(line);
  const r=await app.fetch(new Request(url,{headers:{cookie}}),env);
  console.log(JSON.stringify({status:r.status,headers:Object.fromEntries(r.headers),
    body:Buffer.from(await r.arrayBuffer()).toString('base64')}));
}
"""
site = 'https://oneplatformcareers.com'
app = 'https://app.oneplatformcareers.com'
frame = 'https://www.oneplatformcareers.com/audience/frame'
tags = []
errors = []


def local(route):
    req = route.request
    if req.url == "https://www.googletagmanager.com/gtag/js?id=G-TEST123456":
        tags.append(req.url)
        return route.fulfill(content_type="text/javascript", body="/* local stub */")
    if not req.url.startswith((site+"/", app+"/", frame)):
        return route.abort()
    proc.stdin.write(json.dumps([req.url, req.all_headers().get("cookie", "")])+"\n")
    proc.stdin.flush()
    result = json.loads(proc.stdout.readline())
    result["body"] = base64.b64decode(result["body"])
    return route.fulfill(**result)


def layer():
    child = page.frame(url=frame)
    assert child, errors
    child.wait_for_function("window.dataLayer?.length >= 5")
    return child.evaluate("dataLayer.map(item=>Array.from(item))")


with subprocess.Popen(["node", "--input-type=module", "-e", fixture], cwd=PROJECT,
                      text=True, stdin=subprocess.PIPE, stdout=subprocess.PIPE) as proc, sync_playwright() as pw:
    chrome = os.environ.get("CHROME_PATH")
    browser = pw.chromium.launch(executable_path=chrome or None, headless=True)
    context = browser.new_context(locale="en-US", service_workers="block")
    context.route("**/*", local)
    page = context.new_page()
    page.set_default_timeout(10000)
    page.on("pageerror", lambda e: errors.append(str(e)))
    url = site+"/tools/ats-checker?utm_source=instagram&utm_medium=organic_social&utm_campaign=first100&email=private@example.org#secret"
    page.goto(url)
    assert not tags and not page.frame(url=frame)
    panel = page.get_by_role("complementary", name="Cookie preferences")
    assert panel.get_by_role("link", name="Privacy settings").get_attribute("href") == app+"/privacy?lang=en#analytics"
    assert "optional cookies" in panel.inner_text() and "Google Analytics" not in panel.inner_text()
    panel.get_by_role("button", name="Essential only", exact=True).click()
    page.goto(app+"/ats-checker")
    assert not tags and not page.frame(url=frame) and not panel.count()
    page.goto(app+"/privacy?lang=en")
    page.locator("#op-analytics-settings").click()
    panel.get_by_role("button", name="Accept all", exact=True).click()
    page.wait_for_selector('iframe[title="One Platform Analytics"]', state='attached')
    page.wait_for_load_state()
    page.goto(url, referer="https://l.instagram.com/private/name?user=private")
    data = layer()
    assert tags and data[-1] == ["event", "page_view"], data
    assert "private" not in str(data) and "secret" not in str(data)
    assert [row[0] for row in data] == ["consent","set","js","config","event"]
    assert data[1][1] == data[3][2]
    assert data[1][1]["page_location"] == url.split("&email")[0], data
    assert data[1][1]["page_referrer"] == "https://instagram.com/", data
    assert data[1][1]["send_page_view"] is False
    context.add_cookies([{"name":"__Host-op_new_signup","value":"1","url":app+"/","secure":True}])
    page.goto(app+"/ats-checker?utm_source=private&job=secret")
    data = layer()
    assert "private" not in str(data) and "secret" not in str(data)
    assert data[-1] == ["event", "sign_up", {"method":"email"}], data
    page.locator("#file").set_input_files({"name":"private.txt","mimeType":"text/plain","buffer":CV.encode()})
    page.locator("#run").click()
    page.locator("#results").wait_for(state="visible")
    page.frame(url=frame).wait_for_function("dataLayer.length===7")
    data = layer()
    assert data[-1] == ["event", "free_ats_check"] and "Jane" not in str(data), data
    page.reload()
    page.locator("#results").wait_for(state="visible")
    assert len(layer()) == 5, layer()
    context.add_cookies([{"name":"_ga","value":"fake","domain":".oneplatformcareers.com","path":"/","secure":True}])
    page.goto(app+"/privacy?lang=en")
    page.locator("#op-analytics-settings").click()
    assert not page.frame(url=frame) and not any(c["name"]=="_ga" for c in context.cookies())
    count = len(tags)
    page.goto(site+"/")
    assert len(tags)==count and not page.frame(url=frame)
    german = browser.new_context(locale="de-DE", viewport={"width":320,"height":640}, service_workers="block")
    german.route("**/*", local)
    mobile = german.new_page()
    mobile.goto(site+"/tools/ats-checker")
    choice = mobile.get_by_role("complementary", name="Cookie-Einstellungen")
    assert choice.get_by_role("link", name="Datenschutzeinstellungen").get_attribute("href") == app+"/privacy?lang=de#analytics"
    assert choice.evaluate("el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth")
    assert choice.get_by_role("button", name="Alle akzeptieren").is_visible()
    mobile.goto(app+"/ats-checker")
    mobile.locator("#file").set_input_files({"name":"private.txt","mimeType":"text/plain","buffer":CV.encode()})
    mobile.locator("#run").click(timeout=15000)
    mobile.locator("#guest-signup").click(trial=True,timeout=15000)
    assert choice.is_visible() and len(tags)==count and not mobile.frame(url=frame)
    choice.get_by_role("button", name="Nur notwendige").click()
    assert len(tags)==count and not mobile.frame(url=frame)
    german.close()
    assert not errors, errors
    browser.close()
    print("PASS consent, cross-domain attribution, signup, ATS completion, reload and withdrawal")
