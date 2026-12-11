"""Opt-in real-provider regression for candidate identity, evidence and letter targeting."""
import os
import re
from ats_fixture import worker, sign_in, subscribe
from playwright.sync_api import sync_playwright

if os.getenv("TEST_LIVE_AI_QUALITY") != "1":
    print("Set TEST_LIVE_AI_QUALITY=1 to run the real-provider quality check.")
    raise SystemExit(0)

profile = """Alex Morgan
Product Analyst
Experience
Supported weekly SQL reporting for the finance team.
Tested 12 reporting queries and documented discrepancies with the finance team."""
posting = """Senior Product Analyst (gn)
Company: Northbridge
Prepare SQL reports for finance and investigate discrepancies with the reporting team."""
with worker(live_openai=True) as (base, db), sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    context = browser.new_context()
    sign_in(context,base,db,"live-quality")
    subscribe(db,"live-quality")
    page = context.new_page()
    page.goto(base+"/home")
    request = """async body=>{
      const r=await fetch('/api/draft',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      if(!r.ok)throw Error('Draft failed: '+r.status);
      return r.json();
    }"""
    letter=page.evaluate(request,dict(kind="cover_letter",profile=profile,job=posting,language="en",lengthMode="half"))
    assert letter["validated"] and letter["source"]=="model",letter.get("warnings")
    assert letter["role"]=="Senior Product Analyst" and letter["company"]=="Northbridge"
    assert set(re.findall(r"\d+",letter["cover_letter"])) <= {"12"}
    unit=dict(id=0,field="bullets",source="Supported weekly SQL reporting for the finance team.",context="Product Analyst · Completed role: past tense throughout")
    block=page.evaluate(request,dict(kind="section",type="experience",heading="Experience",alignment="Main column",focus="clarity",job=posting,units=[unit]))
    assert not block["unavailable"]
    for edit in block["edits"]:
        assert edit["quote"] in unit["source"]
        assert not re.search(r"\b(managed|led|owned|directed)\b",edit["text"],re.I)
    print("Real AI letter and experience review passed the evidence checks.")
