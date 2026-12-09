import {test} from "node:test";
import assert from "node:assert/strict";
import {enhanceDocument,validSection,reviewSectionEdits,editorInstruction,sectionBudget,rules} from "../section-agent.mjs";

const source="Built SQL reports for billing and reconciled monthly ledger totals.";
const input={type:"experience",heading:"Work experience",alignment:"Left · main column",job:"Maintain finance reports.",units:[{id:0,field:"bullets",context:"Analyst",source}]};
const edit={id:0,text:"Reconciled monthly ledger totals and built SQL billing reports.",quote:"reconciled monthly ledger totals"};
test("only registered block fields and compact grounded edits are accepted",()=>{
 assert.ok(validSection(input));assert.deepEqual(reviewSectionEdits(input,{edits:[edit]}),{edits:[edit],keptOriginal:false});
 for(const bad of [{id:1},{text:source+" Increased sales by 40%."},{quote:"Supported Oracle migrations."},{text:"Built SQL reports with SAP."},{text:"monthly ".repeat(27)},{text:"one\ntwo"}]){
   assert.deepEqual(reviewSectionEdits(input,{edits:[{...edit,...bad}]}),{edits:[],keptOriginal:true});
 }
 assert.deepEqual(reviewSectionEdits(input,{edits:[{...edit,text:edit.text.replace("SQL ","")}]}),{edits:[],keptOriginal:true});
 assert.deepEqual(reviewSectionEdits(input,{edits:[edit,edit]}),{edits:[],keptOriginal:true});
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
 assert.deepEqual(reviewSectionEdits(language,{edits:[{id:0,text:"B2 fluent",quote:"B1 intermediate"}]}),{edits:[],keptOriginal:true});
 assert.deepEqual(reviewSectionEdits(language,{edits:[]}),{edits:[],keptOriginal:false});
});

test("whole-document generation keeps untouched blocks and commits only validated line edits",async()=>{
 const original={personal:{name:"Alex Morgan",email:"alex@example.test",links:"https://example.test/work"},summary:source,
   sections:[{type:"projects",title:"Projects",items:Array.from({length:14},(_,i)=>({name:"Project "+i,role:"Engineer",bullets:source}))},
   {type:"education",title:"Education",items:[{degree:"MSc",school:"Example College",details:"Studied statistics."}]},
   {type:"custom",title:"Community",text:"Volunteered with students."}]};
 const before=structuredClone(original),received=[];
 const send=async input=>{
   received.push(structuredClone(input));
   return {edits:input.type==="projects"?[{...edit}]:[]};
 };
 const {document,changed,checked}=await enhanceDocument(original,input.job,send);
 assert.ok(received.every(block=>block.documentContext.includes("Community")));
 assert.equal(checked,17);assert.equal(changed,2);
 assert.deepEqual(original,before);assert.deepEqual(document.personal,before.personal);
 assert.equal(document.sections[0].items.length,14);
 assert.equal(document.sections[0].items[12].bullets,edit.text);
 assert.equal(document.sections[0].items[13].bullets,source);
 assert.deepEqual(document.sections.slice(1),before.sections.slice(1));
 assert.equal(received.flatMap(x=>x.units).filter(x=>x.context.includes("Project 13")).length,1);
 await assert.rejects(enhanceDocument(original,input.job,async block=>{
   if(block.type==="custom")throw Error("provider unavailable");
   return send(block);
 }),/provider unavailable/);
 assert.deepEqual(original,before);
});

test("an unsupported or ambiguous line cannot discard verified edits from other lines",()=>{
  const units=Array.from({length:3},(_,id)=>({...input.units[0],id}));
  const block={...input,units}, valid={...edit,id:2};
  for(const candidate of [null,{id:5,text:"unsafe",quote:"unsafe"},{...edit,text:"Used SAP to grow sales by 40%."}]){
    assert.deepEqual(reviewSectionEdits(block,{edits:[edit,edit,candidate,valid]}),{edits:[valid],keptOriginal:true});
  }
  assert.deepEqual(reviewSectionEdits(block,{edits:[edit,valid]},edit.text.split(/\s+/).length),{edits:[edit],keptOriginal:true});
  assert.deepEqual(reviewSectionEdits(block,null),{edits:[],keptOriginal:true});
});

test("technical terms survive moving to or from the end of a sentence",()=>{
  const src="Created monthly billing reports using SQL. Wrote reconciliation checks in C++.";
  const unit={...input.units[0],source:src};
  const proposed={id:0,quote:"monthly billing reports",text:"Created monthly billing reports using SQL and wrote reconciliation checks in C++."};
  assert.deepEqual(reviewSectionEdits({...input,units:[unit]},{edits:[proposed]}).edits,[proposed]);
  assert.deepEqual(reviewSectionEdits({...input,units:[unit]},{edits:[{...proposed,text:proposed.text.replace("C++","C")}]}).edits,[]);
});
