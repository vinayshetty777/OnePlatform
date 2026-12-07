import {test} from "node:test";
import assert from "node:assert/strict";
import {answerFor,sources,starAnswer} from "../interview-answers.mjs";

const cv="Experience\nData Engineer, Example Co\n2022–2024\n- Built Kafka pipelines processing 2 million events daily.\n- Reconciled SQL joins against the ledger and corrected duplicate orders.";
const jd="Debug SQL joins that inflate order totals.\nMaintain Kafka ingestion pipelines.";
const evidence=sources(cv,jd);
test("STAR keeps the observed outcome with its incident and prompts for missing responsibility",()=>{
 const parts=starAnswer(["Evidence"],{line:"Reconciled SQL joins against the ledger and corrected duplicate orders.",context:"Example Co"});
 assert.deepEqual(parts.map(p=>p.text),["Example Co","","Reconciled SQL joins against the ledger","corrected duplicate orders."]);
 assert.match(parts[1].prompt,/responsible/);
});
test("missing STAR details from a model story never borrow facts from another story",()=>{
 const parts=starAnswer(["Collaboration","","","","",{Action:"I paired with Finance."}],{line:"Increased retention by 20%.",context:"Another project"});
 assert.deepEqual(parts.map(p=>p.text),["","","I paired with Finance.",""]);
});
test("SQL practice cites the relevant accomplishment and posting",()=>{
 const a=answerFor(["SQL","How would you debug SQL joins?","Trace duplicate orders."],evidence,"Data Engineer");
 assert.match(a.fact.line,/ledger/);assert.match(a.requirement,/inflate/);
 assert.match(a.spoken,/I reconciled SQL joins/);assert.doesNotMatch(a.spoken,/2 million/);
});
test("unsupported behavioural stories do not become candidate answers",()=>{
 const a=answerFor(["Collaboration","Describe a disagreement.","Explain your decision."],evidence,"Data Engineer");
 assert.equal(a.spoken,"");assert.equal(a.fact,undefined);
});
test("posting alone supports a hypothetical exercise without invented history",()=>{
 const a=answerFor(["SQL","How would you debug SQL joins?","Trace duplicate orders."],sources("",jd),"Data Engineer");
 assert.match(a.spoken,/I would/);assert.doesNotMatch(a.spoken,/I built|my background/);
});
