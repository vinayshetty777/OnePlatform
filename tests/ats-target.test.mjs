import test from "node:test";
import assert from "node:assert/strict";
import {parseCv,markAgentTuned,isAgentTuned,displayedAtsReport,planAtsTarget,resumeText,renderResumeHtml,migrateResume} from "../studio-core.mjs";
import {atsTargetRewrites,validAtsReview} from "../section-agent.mjs";
import {atsFixes} from "../studio-core.mjs";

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
  assert.equal(reduced.score,86);
  const between=planAtsTarget(saved,job,{...options,target:87});
  assert.ok(between.score>=87 && between.score<90);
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
    return {edits:[{id:unit.id,text:"Owned SQL reports.",quote:"SQL reports"},
      {id:other.id,text:"Built pipelines for 230 teams.",quote:"Built pipelines"}]};
  });
  assert.equal(fixes.length,1);
  assert.match(resumeText(fixes[0].apply(doc)),/Owned SQL reports/);
  assert.equal(fixes[0].apply(fixes[0].apply(doc)),null);
  const untuned=structuredClone(doc);
  delete untuned.agentTunedKey;
  const reviewed=fixes[0].apply(untuned);
  markAgentTuned(reviewed,job);
  const target=displayedAtsReport(reviewed,job,{sourceCv:"",measuredPages:1}).score;
  const planned=planAtsTarget(untuned,job,{...options,sourceCv:"",target,agentFixes:fixes});
  assert.equal(planned.score,target);
  assert.ok(isAgentTuned(planned.doc,job));
  assert.match(resumeText(planned.doc),/Owned SQL reports/);
  assert.deepEqual(await atsTargetRewrites(doc,job,90,report,async req=>({edits:[
    {id:0,text:req.units[0].source,quote:req.units[0].source}]})),[]);
});
