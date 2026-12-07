import {test} from "node:test";
import assert from "node:assert/strict";
import {answerFor,sources,starAnswer} from "../interview-answers.mjs";

const cv="Experience\nData Engineer, Example Co\n2022–2024\n- Built Kafka pipelines processing 2 million events daily.\n- Reconciled SQL joins against the ledger and corrected duplicate orders.";
const jd="Debug SQL joins that inflate order totals.\nMaintain Kafka ingestion pipelines.";
const evidence=sources(cv,jd);
test("STAR uses an action and outcome from the same incident, never a parsed skill as background",()=>{
 const parts=starAnswer(["Evidence"],{line:"Reconciled SQL joins against the ledger and corrected duplicate orders.",context:"PYTHON"});
 assert.deepEqual(parts,[{label:"Action",text:"Reconciled SQL joins against the ledger"},{label:"Result",text:"corrected duplicate orders."}]);
});
test("model excerpts from unrelated incidents are dropped",()=>{
 const parts=starAnswer(["Ownership","","","","",{Situation:"PYTHON",Result:"Increased retention by 20%."}],{line:"Built Kafka pipelines processing two million events daily.",context:"Another project"});
 assert.deepEqual(parts.map(p=>p.label),["Action"]);
});
test("revenue discrepancy supplies its own situation, action and checked result",()=>{
 const line="Found a join that overstated revenue tenfold: traced it to the grain, fixed it upstream, reconciled every total against raw SQL and added a grain test.";
 const question=["Reflection","How did you investigate overstated revenue?","Explain the incorrect join."];
 const answer=answerFor(question,sources("PYTHON\n"+line,"Investigate revenue discrepancies using SQL."),"Analyst");
 const parts=starAnswer(question,answer.fact);
 assert.deepEqual(parts.map(p=>p.label),["Situation","Action","Result"]);
 assert.match(parts[0].text,/tenfold/);assert.match(parts[1].text,/fixed it upstream/);assert.match(parts[2].text,/reconciled every total/);
});
test("a skills list produces no behavioral answer",()=>{
 const q=["Evidence","Tell me about a result.","Describe what you did."];
 assert.deepEqual(starAnswer(q,answerFor(q,sources("Skills\nPYTHON | SQL | KAFKA | DATABRICKS","Build Python pipelines for reporting."),"Engineer").fact),[]);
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
