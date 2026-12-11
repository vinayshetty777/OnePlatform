import {test} from "node:test";
import assert from "node:assert/strict";
import {generatedText} from "../generated-text.mjs";
import {buildResume,resumeText,resumeDocxXml} from "../studio-core.mjs";
import {reviewSectionEdits} from "../section-agent.mjs";

test("generated prose keeps words, line breaks, numeric ranges and link destinations",()=>{
  const url="https://example.org/a—b";
  const source="— SQL — daily.\n2021—2024: Analyse—Prüfung—. Docs — "+url+" — also available.\nCI/CD, end-to-end checks.";
  assert.equal(generatedText(source),"SQL, daily.\n2021-2024: Analyse, Prüfung. Docs, "+url+", also available.\nCI/CD, end-to-end checks.");
  assert.equal(generatedText("Results &mdash; reviewed. Score &#8212; confirmed."),"Results, reviewed. Score, confirmed.");
});

test("résumé generation and DOCX omit em dashes, including headings and retained bullets",()=>{
  const cv="Ada Example\nData Analyst\nExperience\nData Analyst | Example Co\n2021 - 2024\nBuilt SQL reports — with daily ledger checks.\nEducation\nMSc Statistics | Example University";
  const {doc}=buildResume({cvText:cv,jobText:"Data Analyst\nMaintain reliable SQL reports for the finance team.",preserveAll:true});
  assert.match(resumeText(doc),/SQL reports, with daily/);
  assert.doesNotMatch(resumeDocxXml(doc),/\u2014/);
});

test("evidence remains verbatim while the accepted replacement is normalized",()=>{
  const source="Used SQL reports for the reconciliation of ledger totals — including records from two teams.";
  const input={type:"experience",units:[{id:0,source,field:"bullets"}]};
  const {edits}=reviewSectionEdits(input,{edits:[{id:0,text:"Reconciled ledger totals using SQL reports — including records from two teams.",quote:source}]});
  assert.deepEqual(edits,[{id:0,text:"Reconciled ledger totals using SQL reports, including records from two teams.",quote:source}]);
});
