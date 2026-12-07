import {test} from "node:test";
import assert from "node:assert/strict";
import {validGuide} from "../interview-contract.mjs";

const resume = "I reconciled ledger balances against raw SQL totals.";
const job = "Investigate duplicate orders in daily reporting.";
function fixture(count=9) {
  return {questions:Array.from({length:count},(_,i)=>({
    question:`How did you investigate ledger exception ${i}?`,
    answer:`I reconciled ledger exception ${i} against the raw SQL totals.`,
    resumeEvidence:"reconciled ledger balances",jobEvidence:"Investigate duplicate orders"
  }))};
}
test("accepts exactly nine or ten pairs",()=>{
  for(const n of [8,9,10,11]) assert.equal(validGuide(fixture(n),resume,job),[9,10].includes(n));
});
test("rejects unexpected fields, incomplete pairs, repeated questions and unsupported quotes",()=>{
  for(const change of [
    q=>q.cue="extra", q=>delete q.answer, q=>q.question=fixture().questions[1].question,
    q=>q.answer=fixture().questions[1].answer, q=>q.resumeEvidence="invented incident",
    q=>q.jobEvidence="invented requirement", q=>q.answer="Explain what the candidate did for this role."
  ]) {
    const doc=fixture();change(doc.questions[0]);assert.equal(validGuide(doc,resume,job),false);
  }
});
test("accepts a hypothetical answer for a skill absent from the resume",()=>{
  const doc=fixture();doc.questions[0].resumeEvidence="";
  assert.equal(validGuide(doc,resume,job),false);
  doc.questions[0].answer="I would check for duplicates by comparing row counts before and after each join.";
  assert.equal(validGuide(doc,resume,job),true);
});
