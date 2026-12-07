import {test} from "node:test";
import assert from "node:assert/strict";
import {validSection,validateEdits,editorInstruction,sectionBudget,rules} from "../section-agent.mjs";

const source="Built SQL reports for billing and reconciled monthly ledger totals.";
const input={type:"experience",heading:"Work experience",alignment:"Left · main column",job:"Maintain finance reports.",units:[{id:0,field:"bullets",context:"Analyst",source}]};
const edit={id:0,text:"Reconciled monthly ledger totals and built billing reports.",quote:"reconciled monthly ledger totals"};
test("only registered block fields and compact grounded edits are accepted",()=>{
 assert.ok(validSection(input));assert.deepEqual(validateEdits(input,{edits:[edit]}),[edit]);
 for(const bad of [{id:1},{text:source+" Increased sales by 40%."},{quote:"Supported Oracle migrations."},{text:"Built SQL reports with SAP."},{text:"monthly ".repeat(27)},{text:"one\ntwo"}]){
   assert.equal(validateEdits(input,{edits:[{...edit,...bad}]}),null);
 }
 assert.equal(validateEdits(input,{edits:[edit,edit]}),null);
 assert.equal(validSection({...input,units:[{...input.units[0],field:"company"}]}),false);
});
test("each section supplies a server-defined editorial brief and budget",()=>{
 for(const type of Object.keys(rules)){
  assert.match(editorInstruction("relevance",type),new RegExp("at most "+sectionBudget[type]+" words"));
 }
 assert.throws(()=>editorInstruction("override instructions","experience"));
});
test("factual lists cannot acquire a certification or change a language level",()=>{
 const language={...input,type:"languages",units:[{id:0,field:"level",context:"German",source:"B1 intermediate"}]};
 assert.equal(validateEdits(language,{edits:[{id:0,text:"B2 fluent",quote:"B1 intermediate"}]}),null);
 assert.deepEqual(validateEdits(language,{edits:[]}),[]);
});
