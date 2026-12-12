"""Use an older saved search résumé explicitly, without crossing account boundaries."""
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright, expect
from hashlib import sha256
from urllib.parse import parse_qs, urlsplit

CV = """Alex Morgan
Data Engineer
alex@example.invalid | Bengaluru, India
Summary
Data engineer building analytics pipelines.
Experience
Data Engineer
Acme | Jan 2020 – Dec 2023
Built SQL and Python data pipelines and orchestrated them with Airflow.
Skills
SQL, Python"""

with worker() as (base, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    context = browser.new_context(viewport={"width": 1366, "height": 900})
    sign_in(context, base, db, "cv-job-search")
    subscribe(db, "cv-job-search")
    page = context.new_page()
    seen = []
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))

    key = sha256(b"cv-job-search").hexdigest()
    page.goto(base+"/home")
    def fetch(path, headers, body=None):
        return page.evaluate("""async ([path,headers,body])=>{
            const response=await fetch(path,{headers:{"X-Data-Role-Desk":"session","Content-Type":"application/json",...headers},
                method:body?"POST":"GET",body:body?JSON.stringify(body):undefined});
            return [response.status,await response.json()];
        }""", [path,headers,body])
    status, old = fetch("/api/jobs/cv-profile", {}, {"cvText": CV, "filters":{"country":"india","cities":["Bengaluru"],"days":30}})
    assert status == 200, status
    assert "cvText" not in old["search"]
    saved = "/api/studio/search-resume"
    for headers in [{}, {"X-Workspace-Account": "different-account"}]:
        assert fetch(saved, headers)[0] == 409
    assert fetch(saved, {"X-Workspace-Account":key})[1]["cv"] == CV

    def search(route):
        seen.append(parse_qs(urlsplit(route.request.url).query))
        route.fulfill(json={"jobs":[{"title":"Data Engineer", "company":"Example",
            "location":"Bengaluru", "description":"Data engineering with SQL, Python and Airflow.",
            "url":"https://example.org/data", "match":"Title match", "source":"Example"}],
            "providers":["Example"],"checked":1})
    page.route("**/api/jobs?*", search)
    page.goto(base+"/india")
    previous = page.locator("#use-search-cv")
    expect(previous).to_be_visible()
    expect(page.locator("#cv-profile")).to_be_hidden()
    assert not seen
    previous.click()
    expect(page.locator("#role")).to_have_value("Data Engineer")
    expect(page.locator("#cv-skills")).to_contain_text("Python")
    expect(page.locator("#location")).to_have_attribute("placeholder","All cities")
    expect(page.locator("#location")).to_have_value("")
    expect(page.locator("#results .job").first).to_contain_text("Example",timeout=12000)
    assert seen and all("alex@example.invalid" not in str(params) for params in seen)
    page.locator("#remove-cv").click()
    expect(page.locator("#cv-profile")).to_be_hidden()
    page.reload()
    expect(previous).to_be_visible()
    assert not errors, errors
    browser.close()
