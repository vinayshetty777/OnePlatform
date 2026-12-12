"""Run three independent Optimize +10 requests on the German résumé with live AI."""
import json
import os
import time

from ats_fixture import GERMAN_ANALYST, sign_in, subscribe, worker
from playwright.sync_api import expect, sync_playwright


if os.getenv("TEST_LIVE_ATS_OPTIMIZE") != "1":
    print("Set TEST_LIVE_ATS_OPTIMIZE=1 to run the German ATS optimizer against live AI.")
    raise SystemExit(0)

CV = """Alex Example
Datenanalyst
alex@example.invalid | +49 30 555 0100
Kurzprofil
""" + GERMAN_ANALYST[0] + """
Berufserfahrung
Datenanalyst, Beispiel GmbH, Berlin
Juni 2021 – Dez. 2024
""" + "\n".join("• " + bullet for bullet in GERMAN_ANALYST[1:]) + """
Kenntnisse
SQL, Tableau, Excel
Ausbildung
B.Sc. Informatik, Hochschule Beispiel, 2017 – 2021
"""
JOB = """Datenanalyst
Dein Profil
Erfahrung mit Kubernetes, Kafka und CI/CD.
Kenntnisse in SQL und Tableau.
"""


with worker(live_openai=True) as (url, db), sync_playwright() as pw:
    with pw.chromium.launch(channel="msedge") as browser:
        failures = []
        for run in range(1, 4):
            with browser.new_context() as context:
                user = f"ats-optimize-germany-{run}"
                sign_in(context, url, db, user)
                subscribe(db, user)
                page = context.new_page()
                page.goto(url + "/home")
                page.evaluate("""async ([cv,job])=>{
                  const {parseCv}=await import('/cv-assets/studio-core.js');
                  const doc=parseCv(cv);doc.language='de';doc.settings.pages=2;doc.sourceCv=cv;doc.atsJob=job;
                  const response=await fetch('/api/resume-projects?name=German',{method:'PUT',headers:{'Content-Type':'application/json'},
                    body:JSON.stringify({document:doc,cv,job,matchJob:job})});
                  if(!response.ok)throw Error('Could not save fixture');
                }""", [CV, JOB])
                page.goto(url + "/enhance-cv?project=German")
                page.get_by_role("tab", name="Review").click()
                if not page.locator("#ats-panel").evaluate("panel=>panel.open"):
                    page.locator("#ats-panel > summary").click()
                score = page.locator("#ats-score .ats-number")
                optimize = page.locator("#ats-optimize")
                status = page.locator("#ats-status")
                expect(optimize).to_be_enabled()
                before = int(score.inner_text().strip("%"))
                target = before + 10
                assert target <= 100, before
                page.get_by_role("textbox", name="Exact ATS target").fill(str(target))
                responses = []
                page.on("response", lambda response: responses.append(response.status) if response.url.endswith("/api/draft") else None)
                start = time.monotonic()
                optimize.click()
                expect(optimize).to_be_enabled(timeout=120000)
                message = status.inner_text()
                after = int(score.inner_text().strip("%"))
                print(json.dumps({"run": run, "before": before, "after": after, "target": target,
                    "statuses": responses, "seconds": round(time.monotonic()-start,1), "status": message}, ensure_ascii=True), flush=True)
                try:
                    assert responses and all(code == 200 for code in responses), responses
                    assert after < target, message
                    if before!=after:
                        assert f"Before {before}% → After {after}%" in message, message
                    else:
                        assert "Before" not in message, message
                    assert "tuned for your" not in message and "Use Automatic" in message, message
                    assert "local CV checks" not in message, message
                    for term in ("Kubernetes", "Kafka", "CI/CD"):
                        assert term in message, (term, message)
                    expect(page.locator("#ats-score .ats-meter")).to_have_attribute("aria-label",f"ATS score {after} percent, target {target} percent")
                    expect(page.locator("#ats-score .ats-fill")).to_have_attribute("style",f"width:{after}%")
                    page.wait_for_function("""async ([cv,job,after])=>{
                      const {atsReport}=await import('/cv-assets/studio-core.js');
                      const {document:doc}=await (await fetch('/api/resume-projects?name=German')).json();
                      return atsReport(doc,job,{sourceCv:cv,measuredPages:1}).score===after;
                    }""", arg=[CV, JOB, after])
                except AssertionError as error:
                    failures.append((run, str(error)))
        assert not failures, failures
