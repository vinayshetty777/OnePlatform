import test from "node:test";
import assert from "node:assert/strict";
import {parseCv,markAgentTuned,isAgentTuned,displayedAtsReport,planAtsTarget,resumeText,renderResumeHtml,migrateResume,atsMissingEvidence,postingTitle} from "../studio-core.mjs";
import {createAtsReviewer,atsKeywordRewrite,atsKeywordRewrites,atsTargetRewrites,validAtsReview} from "../section-agent.mjs";
import {atsFixes,placeAutomaticKeywords,assignedKeywordLines,restoreSelectedAtsTerms,expandAtsTerm,jobKeywords} from "../studio-core.mjs";

test("matches abbreviations inside the evidenced block and restores declared domain skills",()=>{
  const cv="Casey Example\nData Analyst\nSummary\nBuilt SAP Global Trade Services reports.\nSkills\nDistribution, SQL";
  const doc=parseCv(cv);
  doc.sections.find(s=>s.type==="skills").text="SQL";
  const posting="Data Analyst\nRequirements\nGTS, Distribution and Python. Prepare reports for shipping.";
  const fixes=atsFixes(doc,posting,{sourceCv:cv,individualSkills:true});
  const renamed=fixes.find(f=>f.id==="abbreviation-GTS").apply(doc);
  assert.match(renamed.summary,/SAP Global Trade Services \(GTS\)/);
  assert.ok(fixes.find(f=>f.id==="skill-distribution"));
  assert.equal(fixes.some(f=>f.id==="skill-python"),false);
});

const sourceCv="Casey Example\nData Engineer\ncasey@example.org   +49 123 456 7890\nSummary\nBuilt and tested data pipelines for daily reporting.\nExperience\nData Engineer, Example Co, Berlin\n2022 - 2024\n• Maintained SQL reports for operations.\n• Built pipelines for 20 teams.\n• Measured ingestion delays for hourly reporting.\nSkills\nPython, SQL, Kafka, dbt, Docker, Airflow, Terraform, Kubernetes, Spark, Power BI\nEducation\nM.Sc Computing, North University 2019 - 2021";
const job="Data Engineer\nBuild pipelines with Python, SQL, Kafka, dbt, Docker, Airflow, Terraform, Kubernetes, Spark and Power BI. Python.";
const options={sourceCv,target:90,measuredPages:1,measure:()=>({fits:true,pages:1})};
function fixture(){
  const doc=parseCv(sourceCv);
  doc.settings.pages=1;
  doc.personal.phone="";
  doc.sections.find(s=>s.type==="skills").text="Python";
  const role=doc.sections.find(s=>s.type==="experience").items[0];
  role.bullets="Responsible for SQL reports.\n"+role.bullets;
  markAgentTuned(doc,job);
  return doc;
}
test("a tuned 64% draft reaches a calculated 90% and retains the original for undo",()=>{
  const doc=fixture(), before=structuredClone(doc);
  assert.equal(displayedAtsReport(doc,job,options).score,64);
  const result=planAtsTarget(doc,job,options);
  assert.equal(result.score,90);
  assert.equal(displayedAtsReport(result.doc,job,options).score,90);
  assert.equal(isAgentTuned(result.doc,job),true);
  assert.notEqual(resumeText(result.doc),resumeText(doc));
  assert.deepEqual(doc,before);
  const saved=migrateResume(JSON.parse(JSON.stringify(result.doc)));
  const reduced=planAtsTarget(saved,job,{...options,target:86});
  assert.equal(reduced.score,displayedAtsReport(reduced.doc,job,options).score);
  assert.ok(Math.abs(86-reduced.score)<Math.abs(86-result.score));
  const between=planAtsTarget(saved,job,{...options,target:87});
  assert.equal(between.score,displayedAtsReport(between.doc,job,options).score);
  assert.ok(Math.abs(87-between.score)<=Math.abs(87-result.score));
  assert.notEqual(renderResumeHtml(reduced.doc),renderResumeHtml(saved));
  assert.match(resumeText(reduced.doc),/\+49 123 456 7890/);
  const raised=planAtsTarget(reduced.doc,job,options);
  assert.equal(raised.score,90);
  assert.notEqual(renderResumeHtml(raised.doc),renderResumeHtml(reduced.doc));
});

test("every slider value, in both directions, reports the score of the rendered revision",()=>{
  const targets=Array.from({length:51},(_,i)=>50+i);
  let doc=fixture();
  for (const target of [...targets,...targets.reverse()]) {
    const before=displayedAtsReport(doc,job,options).score;
    const result=planAtsTarget(doc,job,{...options,target});
    assert.equal(result.score,displayedAtsReport(result.doc,job,options).score);
    if (result.score!==before) {
      assert.notEqual(renderResumeHtml(doc),renderResumeHtml(result.doc));
      assert.ok(result.applied.length);
      if (before>target) assert.ok(result.score>=target && result.score<before);
      else assert.ok(result.score>before);
    } else assert.equal(result.doc,doc);
    assert.match(resumeText(result.doc),/Data Engineer.*Example Co/);
    doc=result.doc;
  }
});

test("lowering a target preserves manual edits and keeps projects and postings isolated",()=>{
  const tuned=planAtsTarget(fixture(),job,options).doc;
  const handEdited=structuredClone(tuned);
  handEdited.sections.find(s=>s.type==="skills").text+="; hand-edited skills";
  for (const [doc,posting,cv] of [[handEdited,job,sourceCv],[tuned,job+" A different posting.",sourceCv],
      [tuned,job,sourceCv+" An amended source."]]) {
    assert.equal(planAtsTarget(doc,posting,{...options,sourceCv:cv,target:50}).doc,doc);
  }
  const noFit=planAtsTarget(tuned,job,{...options,target:87,measure:()=>({fits:false,pages:2})});
  assert.equal(noFit.doc,tuned);
});
test("enforces page fit, headline permission and tuning provenance, and can report a shortfall",()=>{
  const doc=fixture();
  delete doc.agentTunedKey;
  const different="Senior Analytics Specialist\nKubernetes, Julia, Fortran and Solidity are required to develop and maintain trading systems.";
  const result=planAtsTarget(doc,different,{...options,target:100,allowHeadline:false});
  assert.ok(result.score<100);
  assert.equal(result.doc.personal.headline,doc.personal.headline);
  assert.doesNotMatch(resumeText(result.doc),/Fortran|Julia|Solidity/i);
  assert.equal(isAgentTuned(result.doc,different),false);
  assert.equal(result.score,displayedAtsReport(result.doc,different,options).score);
  const rejected=planAtsTarget(doc,job,{...options,measure:()=>({fits:false,pages:2})});
  assert.equal(rejected.doc,doc);
  assert.deepEqual(rejected.applied,[]);
});
test("when a source-backed contact fix is worth two points, the display reports the genuine overshoot",()=>{
  const doc=parseCv(sourceCv);
  doc.personal.phone="";
  markAgentTuned(doc,job);
  const start=displayedAtsReport(doc,job,options).score;
  const result=planAtsTarget(doc,job,{...options,target:start+1});
  assert.equal(result.score,start+2);
  assert.equal(result.doc.personal.phone,parseCv(sourceCv).personal.phone);
});
test("requests a target-aware edit and accepts only genuine changes supported by the source line",async()=>{
  const doc=fixture();
  const report=displayedAtsReport(doc,job,options);
  const fixes=await atsTargetRewrites(doc,job,90,report,async request=>{
    assert.ok(validAtsReview(request));
    assert.equal(request.score,64); assert.equal(request.target,90); assert.equal(request.kind,"ats_review");
    assert.deepEqual(new Set(request.units.map(u=>u.type)),new Set(["summary","skills","experience","education","headline"]));
    const unit=request.units.find(u=>u.source==="Responsible for SQL reports.");
    const other=request.units.find(u=>u.source.includes("20 teams"));
    return {edits:[{id:unit.id,text:"SQL reports were my responsibility.",quote:"SQL reports"},
      {id:other.id,text:"Built pipelines for 230 teams.",quote:"Built pipelines"}]};
  });
  for(const verb of ["Lead","Led","Owned"]){
    const unsupported=await atsTargetRewrites(doc,job,90,report,async request=>{
      const unit=request.units.find(u=>u.source==="Responsible for SQL reports.");
      return {edits:[{id:unit.id,text:verb+" SQL reports.",quote:"SQL reports"}]};
    });
    assert.deepEqual(unsupported,[]);
  }
  assert.equal(fixes.length,1);
  assert.match(resumeText(fixes[0].apply(doc)),/SQL reports were my responsibility/);
  assert.equal(fixes[0].apply(fixes[0].apply(doc)),null);
  const untuned=structuredClone(doc);
  delete untuned.agentTunedKey;
  const reviewed=fixes[0].apply(untuned);
  markAgentTuned(reviewed,job);
  const target=displayedAtsReport(reviewed,job,{sourceCv:"",measuredPages:1}).score;
  const planned=planAtsTarget(untuned,job,{...options,sourceCv:"",target,agentFixes:fixes});
  assert.equal(planned.score,target);
  assert.match(resumeText(planned.doc),/SQL reports were my responsibility/);
  assert.deepEqual(await atsTargetRewrites(doc,job,90,report,async req=>({edits:[
    {id:0,text:req.units[0].source,quote:req.units[0].source}]})),[]);
});

test("Optimize matches supported posting abbreviations and ignores a pasted employer heading",()=>{
  const cv="Casey Example\nTest Engineer\nSummary\nPrepared regression coverage for user acceptance testing.\nSkills\nSQL, Python";
  const job="Test Engineer\nEY Consulting GmbH\nRequirements\nSQL, UAT, Kubernetes";
  const doc=parseCv(cv);
  const options={sourceCv:cv,target:90,measuredPages:1,measure:()=>({fits:true,pages:1})};
  const before=displayedAtsReport(doc,job,options);
  assert.deepEqual(atsMissingEvidence(before,job),["Kubernetes"]);
  assert.ok(before.keywords.some(row=>row.term==="uat" && row.inSource && !row.inResume));
  assert.ok(!before.keywords.some(row=>/ey|consulting|gmbh/.test(row.term)));
  const result=planAtsTarget(doc,job,options);
  assert.ok(result.score>before.score);
  assert.equal(result.score,displayedAtsReport(result.doc,job,options).score);
  assert.match(result.doc.summary,/user acceptance testing \(UAT\)/);
  assert.doesNotMatch(resumeText(result.doc),/Kubernetes/);
  const noEvidence=parseCv(cv.replace("Prepared regression coverage for","No experience with"));
  const fix=atsFixes(noEvidence,job).find(fix=>fix.id==="abbreviation-UAT");
  assert.equal(fix.apply(noEvidence),null);
});

test("an independently verified posting synonym can improve ATS without adding a credential",async()=>{
  const source="Prüfung von Webseiten auf barrierefreie Bedienung und Dokumentation der Ergebnisse.";
  const cv=["Sam Example","Softwaretester","Zusammenfassung","Test von Webseiten und digitalen Anwendungen.",
    "Berufserfahrung","Softwaretester, Beispiel, Berlin","2020 - 2024","• "+source,"Kenntnisse","SQL"].join("\n");
  const posting="Softwaretester\nAnforderungen\nErfahrung mit Barrierefreiheit, BITV und ISTQB.\nKenntnisse in SQL.";
  const doc=parseCv(cv);
  doc.language="de";
  const report=displayedAtsReport(doc,posting,{sourceCv:cv,measuredPages:1});
  assert.ok(report.missing.some(row=>row.term==="barrierefreiheit"));
  const request=(reviewed,replacement)=>async data=>{
    const unit=data.units.find(row=>row.source===source);
    return {evidenceReviewed:reviewed,edits:unit?[{id:unit.id,text:replacement,quote:"barrierefreie Bedienung"}]:[]};
  };
  const equivalent="Prüfung von Webseiten auf Barrierefreiheit bei der Bedienung und Dokumentation der Ergebnisse.";
  assert.deepEqual(await atsTargetRewrites(doc,posting,100,report,request(false,equivalent)),[]);
  assert.deepEqual(await atsTargetRewrites(doc,posting,100,report,request(true,
    "Prüfung von Webseiten nach BITV und Dokumentation der Ergebnisse.")),[]);
  const fixes=await atsTargetRewrites(doc,posting,100,report,request(true,equivalent));
  assert.equal(fixes.length,1);
  const updated=fixes[0].apply(doc);
  assert.match(resumeText(updated),/Barrierefreiheit/);
  assert.ok(displayedAtsReport(updated,posting,{sourceCv:cv,measuredPages:1}).score>report.score);
});

test("permitting the posting headline improves the title score without changing the historical job title",()=>{
  const doc=parseCv(sourceCv.replaceAll("Data Engineer","Data Analyst"));
  const targetJob="QA Automation Engineer\nRequirements\nSQL, Python and Jenkins.";
  const historical=doc.sections.find(section=>section.type==="experience").items[0].title;
  const before=displayedAtsReport(doc,targetJob,options).score;
  const fix=atsFixes(doc,targetJob,{allowHeadline:true}).find(fix=>fix.id==="headline");
  const revised=fix.apply(doc);
  assert.equal(revised.personal.headline,"QA Automation Engineer");
  assert.equal(revised.sections.find(section=>section.type==="experience").items[0].title,historical);
  assert.ok(displayedAtsReport(revised,targetJob,options).score>before);
  assert.ok(!atsFixes(doc,targetJob,{allowHeadline:false}).some(fix=>fix.id==="headline"));
});

test("a German testing posting scores duties in the prose alongside its formal skill list",()=>{
  const cv=["Sam Example","Software QA Engineer","sam@example.org | +49 123 456 7890",
    "Summary","Performed software testing on mobile and web applications.",
    "Experience","QA Engineer, Example Co, Berlin","2020 - 2024",
    "• Developed 200 test cases, including functional and integration test cases.",
    "• Reported defects and maintained regression tests.",
    "• Maintained automated test scripts.",
    "Skills","QA, SQL","Education","B.Sc. Computing, North University"].join("\n");
  const posting=["Software Tester - Schwerpunkt Barrierefreiheit (all genders)",
    "Du prüfst die Qualität komplexer Webanwendungen und führst fachliche Testanalyse durch. Du testest funktional.",
    "Skills: QA, ISTQB, Barrierefreiheit, BITV, WCAG"].join("\n");
  const opts={sourceCv:cv,target:86,measuredPages:1,measure:()=>({fits:true,pages:1})};
  const doc=parseCv(cv);
  const baseline=displayedAtsReport(doc,posting,opts);
  assert.match(postingTitle(posting),/^Software Tester/);
  const covered=baseline.keywords.filter(keyword=>keyword.inResume).map(keyword=>keyword.term);
  for(const name of ["qa","functional testing","web application testing"])assert.ok(covered.includes(name),name);
  assert.ok(baseline.missing.some(keyword=>keyword.term==="test analysis"));
  for(const term of ["istqb","barrierefreiheit","bitv","wcag"]){
    assert.ok(baseline.missing.some(keyword=>keyword.term===term && !keyword.inSource),term);
  }
  const keywordsWithoutDuties=displayedAtsReport(doc,posting.replace(/^Du .*?\n/m,""),opts);
  assert.ok(baseline.score>keywordsWithoutDuties.score);
  const result=planAtsTarget(doc,posting,opts);
  assert.ok(result.score>baseline.score);
  assert.equal(result.doc.personal.headline,"Software Tester");
  assert.doesNotMatch(resumeText(result.doc),/ISTQB|Barrierefreiheit|BITV|WCAG/);
});

test("a higher target carries all supported terms beyond the requested score and lists every evidence gap",()=>{
  const doc=fixture();
  const posting=job+"\nRequirements: OpenShift, Fortran, Solidity, Julia";
  const request={...options,target:70,includeAll:true};
  const result=planAtsTarget(doc,posting,request);
  const measured=displayedAtsReport(result.doc,posting,options);
  assert.ok(result.score>request.target);
  assert.equal(result.score,measured.score);
  assert.deepEqual(measured.missing.filter(term=>term.inSource),[]);
  assert.deepEqual(new Set(atsMissingEvidence(measured,posting)),new Set(["OpenShift","Fortran","Solidity","Julia"]));
  assert.doesNotMatch(resumeText(result.doc),/OpenShift|Fortran|Solidity|Julia/i);

  const fit=planAtsTarget(doc,posting,{...request,measure:doc=>({
    pages:1,fits:!resumeText(doc).includes("Kubernetes")
  })});
  const fitReport=displayedAtsReport(fit.doc,posting,options);
  assert.deepEqual(fitReport.missing.filter(term=>term.inSource).map(term=>term.term),["kubernetes"]);
  assert.ok(fit.score>displayedAtsReport(doc,posting,options).score);
});

test("a clicked keyword yields a reviewed rewrite of the selected evidence, never a keyword alone",async()=>{
  const source="Used Python to inspect the dashboard output.";
  const units=[{type:"projects",heading:"Projects",field:"description",source,context:"Reporting monitor"}];
  const job="Data Analyst\nRequirements: Python and Terraform.";
  const text="Inspected dashboard output with Python.";
  const proposed=(replacement,evidenceReviewed=true)=>async input=>{
    assert.equal(input.focusKeyword,"python");
    assert.equal(input.units[0].source,source);
    return {evidenceReviewed,edits:[{id:0,quote:source,text:replacement}]};
  };
  assert.deepEqual(await atsKeywordRewrite(units,job,"python","en",proposed(text)),{id:0,text,quote:source});
  assert.equal(await atsKeywordRewrite(units,job,"python","en",proposed(text,false)),null);
  assert.equal(await atsKeywordRewrite(units,job,"python","en",proposed("Inspected dashboard output.")),null);
  assert.equal(await atsKeywordRewrite(units,job,"python","en",proposed("Python")),null);
  assert.equal(await atsKeywordRewrite(units,job,"python","en",proposed("Inspected dashboard output with Python and Terraform."),["terraform"]),null);
});

test("selected ATS keywords can be verified together without dropping a covered term or adding an unselected one",async()=>{
  const units=[{type:"projects",heading:"Projects",field:"description",source:"Built dashboards to track sales in Python and used regular data checks to find errors.",context:"Reporting monitor"}];
  const job="Data Analyst\nRequirements: Python, sales dashboards, data validation, Terraform.";
  const selected=["sales dashboards","data validation"];
  const text="Built sales dashboards in Python and used regular data validation checks to find errors.";
  const draft=async input=>{
    assert.deepEqual(input.focusKeywords,selected);
    return {evidenceReviewed:true,edits:[{id:0,quote:units[0].source,text}]};
  };
  assert.deepEqual(await atsKeywordRewrites(units,job,selected,"en",draft,["python","terraform"]),[{id:0,text,quote:units[0].source}]);
  for(const candidate of [text.replace(" in Python",""),text.replace("to find errors","using Terraform to find errors")]){
    assert.deepEqual(await atsKeywordRewrites(units,job,selected,"en",async()=>({
      evidenceReviewed:true,edits:[{id:0,quote:units[0].source,text:candidate}]
    }),["python","terraform"]),[]);
  }
});

test("one requirement per chip, including parentheses and slash variants",()=>{
  const text="Platform Engineer\nDein Profil\nErfahrung mit Kubernetes, Kafka und CI/CD.\nKenntnisse in Terraform (Infrastructure as Code).";
  const terms=jobKeywords(text).map(row=>row.term);
  assert.ok(terms.includes("terraform") && terms.includes("infrastructure as code"));
  assert.deepEqual(terms.filter(k=>/ci[ /]cd/.test(k)),["ci/cd"]);
  assert.ok(!terms.includes("terraform infrastructure as code"));
});

test("selected terms can be recovered in their own blocks without copying unrelated requirements",()=>{
  const cv=sourceCv.replace("Built pipelines for 20 teams.","Built pipelines on GCP for 20 teams.");
  const posting="Data Engineer\nRequirements: Google Cloud, SQL, Kafka, Terraform and Ansible.";
  const doc=parseCv(cv);
  doc.sections.find(s=>s.type==="skills").text="SQL";
  const next=restoreSelectedAtsTerms(doc,posting,cv,["google cloud","kafka","ansible"]);
  assert.match(next.sections.find(s=>s.type==="experience").items[0].bullets,/Google Cloud Platform \(GCP\) for 20 teams/);
  assert.equal(next.sections.find(s=>s.type==="skills").text,"SQL, Kafka");
  assert.doesNotMatch(resumeText(next),/Ansible|Terraform/);
  assert.doesNotMatch(resumeText(doc),/Google Cloud|Kafka/);
  for(const line of ["No experience with GCP data pipelines.","GCP documentation for clinical trials.","Interested in learning GCP.","Read https://example.invalid/GCP/cloud"]){
    assert.equal(expandAtsTerm(line,"google cloud"),line);
  }
});

test("a failed batch cannot discard earlier or later independently verified ATS rewrites",async()=>{
  const doc=fixture();
  const role=doc.sections.find(s=>s.type==="experience").items[0];
  role.bullets=Array.from({length:28},(_,index)=>"Built dashboards to track sales across "+(index+1)+" regions.").join("\n");
  const posting="Data Engineer\nRequirements: sales dashboards, SQL and Python.";
  const report=displayedAtsReport(doc,posting,options);
  let count=0;
  const reviewer=createAtsReviewer(async input=>{
    if(++count===2)throw Object.assign(Error("busy"),{status:503});
    const unit=input.units.find(u=>u.source.startsWith("Built dashboards"));
    return {evidenceReviewed:true,edits:[{id:unit.id,text:unit.source.replace("dashboards to track sales","sales dashboards"),quote:unit.source}]};
  });
  const fixes=await atsTargetRewrites(doc,posting,92,report,reviewer.request,{includeAll:true});
  assert.equal(count,3);
  assert.equal(fixes.length,2);
  assert.deepEqual(reviewer.stats,{local:1,reviewed:2});
  const result=fixes.reduce((current,fix)=>fix.apply(current),doc);
  assert.equal(resumeText(result).match(/sales dashboards/g).length,2);
  assert.equal(resumeText(result).match(/dashboards to track sales/g).length,26);
});

test("timeouts, malformed results and limits use CV checks without weakening access control",async()=>{
  for(const send of [async()=>({}),async()=>({edits:[null]}),async()=>({edits:[{id:0,text:42}]}),
      async()=>{throw new DOMException("timeout","TimeoutError");},
      async()=>({unavailable:true,edits:[{id:0,text:"Added a certification"}]})]){
    const agent=createAtsReviewer(send);
    assert.deepEqual((await agent.request({kind:"ats_review"})).edits,[]);
    assert.equal(agent.stats.local,1);
  }
  let calls=0;
  const busy=createAtsReviewer(async()=>{calls++;throw Object.assign(Error(),{status:429});});
  await busy.request({kind:"ats_review"});
  await busy.request({kind:"ats_review"});
  assert.equal(calls,1);
  for(const status of [401,402,403,409]){
    const denied=createAtsReviewer(async()=>{throw Object.assign(Error(),{status});});
    await assert.rejects(denied.request({kind:"ats_review"}),{status});
  }
});

test("a section choice authorizes only the selected keyword, preserving the original actions and results",async()=>{
  const source="Maintained infrastructure modules across 3 environments.";
  const units=[{type:"experience",field:"bullets",heading:"Experience",source,context:"Infrastructure Engineer"}];
  const job="Infrastructure Engineer\nRequirements: Terraform, Jenkins.";
  const rewrite="Maintained infrastructure modules with Terraform across 3 environments.";
  const draft=(text,assigned,quote=source)=>atsKeywordRewrites(units,job,["terraform"],"en",async request=>{
    assert.equal(Boolean(request.assigned),assigned);
    assert.ok(validAtsReview(request));
    assert.equal(request.units[0].source,source);
    assert.equal(Boolean(validAtsReview({...request,assigned:true,focusKeyword:undefined})),false);
    assert.equal(validAtsReview({...request,assigned:true,units:[...request.units,{...request.units[0],id:1,type:"projects"}]}),false);
    return {evidenceReviewed:true,edits:[{id:0,text,quote}]};
  },["jenkins"],{assigned});
  assert.deepEqual(await draft(rewrite,true),[{id:0,text:rewrite,quote:source}]);
  assert.deepEqual(await draft(rewrite,false),[]);
  assert.deepEqual(await draft(rewrite,true,"Terraform"),[]);
  for(const text of [rewrite.replace("3","8"),rewrite.replace("Maintained","Led"),
    rewrite.replace("Terraform","Terraform and Jenkins"),rewrite.replace("Terraform","Terraform and Python")]){
    assert.deepEqual(await draft(text,true),[]);
  }
});

test("local keyword placement works inside existing lines, respects scope, and keeps list formatting",()=>{
  const job="Cloud Engineer\nReporting on GCP. Terraform (Infrastructure as Code) and Python.";
  const rows=["Built pipelines on GCP for daily reports.","Maintained Infrastructure as Code modules across 3 environments."].map(source=>({source,type:"experience"}));
  const result=assignedKeywordLines(rows,["terraform"],job,"en");
  assert.deepEqual(result,[{row:rows[1],text:"Maintained Infrastructure as Code modules with Terraform across 3 environments."}]);
  assert.equal(assignedKeywordLines([{type:"projects",source:"Built a dashboard to track weekly reporting errors."}],["python"],job,"en")[0].text,
    "Built a dashboard with Python to track weekly reporting errors.");
  assert.equal(assignedKeywordLines([{type:"skills",source:"SQL | R"}],["terraform","python"],job,"en")[0].text,"SQL | R | Terraform | Python");
  assert.equal(assignedKeywordLines([{type:"experience",source:"Erstellung von Berichten"}],["python"],job,"de")[0].text,"Erstellung von Berichten mit Python");
  assert.equal(assignedKeywordLines([{type:"experience",source:"Berichte erstellt",experienceStyle:"participle"}],["python"],job,"de")[0].text,"Mit Python Berichte erstellt");
  assert.deepEqual(assignedKeywordLines([],["terraform"],job,"en"),[]);
});

test("a posting alone cannot add an audience, even with an affirmative model verdict",async()=>{
  const source="Checked data quality and documented errors.";
  const units=[{type:"experience",field:"bullets",heading:"Experience",source,context:"Analyst"}];
  const job="Data Analyst\nRequirements: Sales and Marketing.";
  const edit={id:0,text:"Checked data quality and documented errors for Sales.",quote:source};
  const propose=async()=>({evidenceReviewed:true,edits:[edit]});
  assert.deepEqual(await atsKeywordRewrites(units,job,["sales"],"en",propose),[]);
  assert.deepEqual(await atsKeywordRewrites(units,job,["sales"],"en",propose,[],{assigned:true}),[edit]);
});

test("Automatic places only selected terms, keeping tools out of job history and avoiding compound duplicates",()=>{
  const job="Cloud Engineer\nRequirements: Terraform (Infrastructure as Code), Python, Looker, Marketing, AWS, ISTQB.";
  const doc=parseCv("Taylor Example\nCloud Engineer\nSummary\nBuilt pipelines.\nExperience\nEngineer, Employer\n2021 - 2024\n• Built release tooling.\nSkills\nSQL, Python");
  const original=structuredClone(doc);
  const selected=["terraform","infrastructure as code","looker","marketing","istqb"];
  const {doc:draft,skills,interests}=placeAutomaticKeywords(doc,job,selected);
  assert.deepEqual(doc,original);
  assert.deepEqual(skills,["Terraform","Infrastructure as Code","Looker"]);
  assert.deepEqual(interests,["Marketing"]);
  assert.doesNotMatch(resumeText(draft),/ISTQB/);
  assert.equal(draft.summary,original.summary);
  assert.deepEqual(draft.sections.filter(s=>s.type==="experience"),doc.sections.filter(s=>s.type==="experience"));
  assert.match(draft.sections.find(s=>s.type==="skills").text,/Terraform \(Infrastructure as Code\)/);
  assert.doesNotMatch(resumeText(draft),/AWS/);
  const report=displayedAtsReport(draft,job);
  assert.ok(!report.keywords.some(k=>k.term==="terraform infrastructure as code"));
  assert.ok(selected.slice(0,-1).every(term=>report.keywords.some(k=>k.term===term && k.inResume)));
  assert.ok(report.missing.some(k=>k.term==="istqb"));
  assert.equal(resumeText(placeAutomaticKeywords(draft,job,selected).doc),resumeText(draft));
});

test("German posting clauses yield skills, never broken hyphenations or verb fragments",()=>{
  const job="Data Engineer\nDeine Aufgaben\nDu implementierst ETL, verstehst verteilte Systeme, idealerweise Azure, Deutsch- und Englischkenntnisse, Datenqualität, BI, Datenmodellierung, Informatik, Tests sicher, Wirtschafts-, Legal voran.";
  const terms=jobKeywords(job).map(k=>k.term);
  for(const name of ["etl","verteilte systeme","azure","datenqualität","bi","datenmodellierung","informatik"])assert.ok(terms.includes(name),name);
  assert.ok(!terms.some(s=>/[-–]$|implementierst|verstehst|idealerweise|tests sicher|legal voran/i.test(s)));
});

test("selected translations attach once to equivalent evidence, never to a generic summary or unrelated credentials",()=>{
  const doc=fixture();
  doc.summary="Data engineer with business intelligence experience.";
  const role=doc.sections.find(s=>s.type==="experience").items[0];
  role.bullets="Checked data quality for 10,000 rows.\nPrepared business intelligence reports.";
  doc.sections.push({type:"projects",visible:true,id:"p",title:"Projects",items:[{name:"Warehouse",bullets:"",description:"Used data modelling to support daily reporting."}]});
  const posting="Data Engineer\nDein Profil\nDatenqualität, BI, Datenmodellierung, Informatik, Deutsch-, ISTQB.";
  const original=structuredClone(doc);
  const selected=["datenqualität","datenmodellierung","bi","informatik","istqb"];
  const restored=restoreSelectedAtsTerms(doc,posting,"",selected);
  const next=placeAutomaticKeywords(restored,posting,selected).doc;
  assert.deepEqual(doc,original);
  assert.equal(next.summary,doc.summary);
  assert.match(next.sections.find(s=>s.type==="experience").items[0].bullets,/data quality \(Datenqualität\) for 10,000 rows.\nPrepared business intelligence \(BI\) reports/);
  assert.match(next.sections.find(s=>s.id==="p").items[0].description,/data modelling \(Datenmodellierung\)/);
  assert.doesNotMatch(resumeText(next),/Informatik|ISTQB|Deutsch-/);
  assert.ok(displayedAtsReport(next,posting).score>displayedAtsReport(doc,posting).score);
  assert.deepEqual(placeAutomaticKeywords(next,posting,selected).doc,next);
  role.bullets="No experience in data quality.";
  assert.deepEqual(placeAutomaticKeywords(doc,posting,["datenqualität"]).doc,doc);
});
