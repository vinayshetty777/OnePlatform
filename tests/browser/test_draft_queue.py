import os
import sqlite3
from contextlib import closing
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright

os.environ["TEST_LOCAL_DRAFT_QUEUE"] = "1"
with worker() as (base, db), sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge")
    ctx = browser.new_context()
    sign_in(ctx, base, db, "test-queue-user")
    subscribe(db, "test-queue-user")
    page = ctx.new_page()
    reads = []
    def disconnect_once(route):
        reads.append(route.request.method)
        if len(reads) == 1:
            route.abort("connectionreset")
        else:
            route.continue_()
    page.route("**/api/account", disconnect_once)
    statuses = []
    page.on("response", lambda r: statuses.append(r.status) if "/api/draft" in r.url else None)
    page.goto(base + "/enhance-cv")
    page.wait_for_selector("#sheet .doc")
    assert page.evaluate("async () => !!(await document.querySelector('.op-header').accountReady)?.storageKey")
    assert reads == ["GET", "GET"], reads
    result = page.evaluate("""async () => {
      const {draftFetch}=await import('/cv-assets/draft-client.mjs');
      const response=await draftFetch('/api/draft',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({kind:'summary',job:'Reporting analyst',profile:'Reporting analyst with SQL experience.'})});
      return response.json();
    }""")
    assert result.get("summary") == "Reporting analyst with SQL experience.", result
    page.wait_for_timeout(500)
    assert statuses[:2] == [202, 202] and statuses[-1] == 200, statuses
    with closing(sqlite3.connect(db)) as conn:
        assert conn.execute("SELECT COUNT(*) FROM draft_jobs").fetchone()[0] == 0
        assert conn.execute("SELECT micros FROM spend_windows WHERE length(period)=10").fetchone()[0] in (130,131)
    browser.close()
    print("PASS queued draft, polling, spend settlement and erasure")
