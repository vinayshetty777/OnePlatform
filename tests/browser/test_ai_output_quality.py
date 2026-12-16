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

    paragraph="I supported weekly SQL reporting for the finance team and documented discrepancies when testing 12 reporting queries."
    revised=page.evaluate(request,dict(kind="cover_block",profile=profile,job=posting,language="en",block=paragraph))
    assert revised["text"].strip() and revised["text"] != paragraph and "12" in revised["text"]
    print("Verified single-paragraph cover letter revision with its source number.")
    translated=page.evaluate(request,dict(kind="translate",language="de",lines=["I tested 12 reporting queries.","Experience"]))
    assert len(translated["lines"])==2 and "12" in translated["lines"][0] and translated["lines"][1]!="Experience"
    print("Verified German translation and numeric preservation.")
    experience=profile+"""
Built SQL checks for duplicate transactions and presented exceptions at a monthly review.
Compared raw ledger totals with the reporting dashboard and traced discrepancies to duplicate rows.
Documented the reconciliation process and helped colleagues test new dashboard filters.
Created a Python script that checked missing values before monthly reports were published.
Used Tableau to explain discrepancies to finance colleagues. Worked with analysts to define measures and train new team members."""
    vacancy=posting+"""
Review duplicate transactions and missing fields with SQL and Python. Explain financial discrepancies to analysts.
Maintain reporting dashboards, define finance metrics, support monthly reconciliation and document data quality checks."""
    guide=page.evaluate(request,dict(kind="interview",profile=experience,job=vacancy,role="Product Analyst",company="Northbridge",level="Mid-level"))
    assert 9 <= len(guide["questions"]) <= 10
    for q in guide["questions"]:
        assert q["jobEvidence"] and " ".join(q["jobEvidence"].split()) in " ".join(vacancy.split())
        assert " ".join(q["resumeEvidence"].split()) in " ".join(experience.split())
        assert len(q["answer"])>=30
    print("Verified",len(guide["questions"]),"interview questions with evidence.")
    browser.close()
