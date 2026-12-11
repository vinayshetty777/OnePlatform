"""Opt-in live provider matrix using the synthetic 13-language regression fixtures."""
import json
import os
import re
from ats_fixture import worker, sign_in, subscribe
from common import PROJECT
from playwright.sync_api import sync_playwright

if os.getenv("TEST_LIVE_MULTILINGUAL") != "1":
    print("Set TEST_LIVE_MULTILINGUAL=1 to run the real cover and section review matrix.")
    raise SystemExit(0)

fixture = (PROJECT / "tests/global-language.test.mjs").read_text(encoding="utf-8-sig")
samples = [json.loads(row) for row in re.findall(r'^  (\["[\w-]+".*\]),?$', fixture, re.M)]
assert len(samples) == 13

if os.getenv("TEST_LIVE_MARKETS") == "1":
    all_languages={row[0]:row[1:] for row in samples}
    samples=[
      ["en-US",*all_languages["en"],"us"],["en-GB",*all_languages["en"],"gb"],["en-AU",*all_languages["en"],"au"],
      ["de",*all_languages["de"],"germany"],["fr",*all_languages["fr"],"fr"],["es",*all_languages["es"],"es"],
      ["it","Preparare relazioni settimanali e verificare i risultati prima di condividerli con il gruppo finanziario.","(m/f)","it"],
      ["nl","Wekelijkse rapporten voorbereiden en de resultaten controleren voordat ze met het financiële team worden gedeeld.","(m/v/x)","nl"],
      ["pl","Przygotowywanie cotygodniowych raportów i sprawdzanie wyników przed przekazaniem ich zespołowi finansowemu.","(k/m)","pl"],
      ["pt-PT",*all_languages["pt-BR"],"pt"],
    ]

selected=os.getenv('TEST_LIVE_LOCALE')
if selected:
    samples=[row for row in samples if row[0]==selected]
    assert samples, selected

with worker(live_openai=True) as (base, db), sync_playwright() as pw:
    with pw.chromium.launch(channel="msedge") as browser:
        context = browser.new_context(viewport={"width":390,"height":844})
        sign_in(context,base,db,"live-multilingual")
        subscribe(db,"live-multilingual")
        page = context.new_page()
        page.goto(base+"/enhance-cv")
        failures = []
        for start in range(0,len(samples),3):
            batch = samples[start:start+3]
            rows = page.evaluate(r"""async samples=>{
              const request=async body=>{
                const r=await fetch('/api/draft',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
                return r.json();
              };
              return Promise.all(samples.map(async ([language,line,tag,country])=>{
                const core=await import('/cv-assets/studio-core.js');
                const locale=await import('/cv-assets/global-language.mjs');
                const rules=locale.languageRule(language);
                const [summary,experience]=rules.headings;
                const profile=['Alex Morgan',summary,line,experience,'Data Analyst Mar 2022 – 2024','• '+line].join('\n');
                const job='Job title: Data Analyst '+tag+'\nCompany: Northbridge\n'+line+' PostgreSQL PostgreSQL';
                const {doc}=core.buildResume({cvText:profile,jobText:job,preserveAll:true,country});
                const build=core.renderResumeHtml(doc);
                const cover=await request({kind:'cover_letter',profile,job,language,country,lengthMode:'half'});
                const section={kind:'section',fast:true,type:'experience',focus:'clarity',language,heading:experience,alignment:'Main column',job,
                  units:[{id:0,source:line,field:'bullets',context:'Data Analyst · 2022–2024'}]};
                let outcome=await request(section);
                if(outcome.unavailable)outcome=await request({...section,...(outcome.reviewDraft && {reviewDraft:outcome.reviewDraft})});
                const words=core.jobKeywords(job,doc,profile).map(row=>row.term);
                const marketOkay=!country || (doc.settings.paper===(country==="us"?"letter":"a4") &&
                  !doc.settings.portrait && !words.includes("northbridge") &&
                  (country!=="us" || build.includes("Mar 2022")));
                return {language,pages:doc.settings.pages,marketOkay,heading:build.includes(experience) || build.includes("EXPERIENCE"),cleanRole:!String(cover.role).includes(tag),source:cover.source,warnings:cover.warnings,edits:outcome.edits?.length,unavailable:outcome.unavailable};
              }));
            }""",batch)
            for row in rows:
                print(row,flush=True)
                if row["source"]!="model" or not row["heading"] or not row["cleanRole"] or row["pages"]!=1 or row["unavailable"] or not row["marketOkay"]:
                    failures.append(row)
        assert not failures, failures
