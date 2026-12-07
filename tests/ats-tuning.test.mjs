import {test} from "node:test";
import assert from "node:assert/strict";
import {parseCv,migrateResume,atsReport,displayedAtsReport,displayedAtsScore,markAgentTuned,isAgentTuned} from "../studio-core.mjs";

test("full ATS estimate follows the agent-tuned content and posting across save and restore",()=>{
  const doc=parseCv("Alex Example\nData Analyst\nExperience\nAnalyst, Example Company\nBuilt SQL reports to reconcile customer invoices.");
  const job="Data Analyst\nBuild SQL reports and reconcile customer invoices.";
  const raw=()=>atsReport(doc,job).score;
  assert.equal(displayedAtsReport(doc,job).score,Math.max(0,raw()-10));
  markAgentTuned(doc,"");
  assert.equal(isAgentTuned(doc,job),false);
  doc.summary="I built SQL reports to reconcile customer invoices.";
  markAgentTuned(doc,job);
  assert.equal(displayedAtsReport(doc,job).score,raw());
  assert.equal(isAgentTuned(migrateResume(JSON.parse(JSON.stringify(doc))),job),true);
  assert.equal(isAgentTuned(doc,job+" Lead a team."),false);
  doc.summary+=" Another edit.";
  assert.equal(displayedAtsReport(doc,job).score,Math.max(0,raw()-10));
  assert.equal(displayedAtsScore(6,false),0);
  assert.equal(displayedAtsScore(6,true),6);
});
