import {test} from "node:test";
import assert from "node:assert/strict";
import {enhanceDocument,validSection,reviewSectionEdits,editorInstruction,sectionBudget,rules,reviseSection,sectionBatches} from "../section-agent.mjs";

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

test("unchanged model output still yields grounded alternatives for common experience bullets",async()=>{
  const examples=[
    ["Responsible for maintaining SQL billing reports.","Tasked with maintaining SQL billing reports."],
    ["Used Python to automate weekly reports.","Automated weekly reports using Python."],
    ["Used Power BI to build monthly dashboards.","Built monthly dashboards using Power BI."]
  ];
  for(const [source,expected] of examples){
    const block={...input,units:[{...input.units[0],source}]};
    const result=await reviseSection(block,async()=>({edits:[{id:0,quote:source,text:source}]}));
    assert.equal(result.edits[0]?.text,expected);assert.deepEqual(result.localIds,[0]);
    assert.equal(reviewSectionEdits(block,{edits:result.edits}).edits.length,1);
  }
  const conditional="Used Python to test reports before releasing them.";
  assert.equal((await reviseSection({...input,units:[{...input.units[0],source:conditional}]},null)).edits.length,0);
});

test("copy edits stay within each block and disclose their source during a provider outage",async()=>{
  const examples={
    headline:["Senior   Data Engineer","Senior Data Engineer"],summary:["I build reports in order to inform decisions.","I build reports to inform decisions."],
    experience:["I helped to test SQL reports on a weekly basis.","Helped test SQL reports weekly."],
    projects:["Berichte unter Verwendung von SQL erstellt.","Berichte mit SQL erstellt."],education:["Studied   statistical inference.","Studied statistical inference."],
    skills:["C++ ; C#|.NET, Power BI","C++, C#, .NET, Power BI"],languages:["B1   intermediate","B1 intermediate"],
    certifications:["AWS   Certified Developer","AWS Certified Developer"],achievements:["I tested SQL reports.","Tested SQL reports."],
    custom:["I worked on the newsletter.","Worked on the newsletter."]};
  for(const [type,[source,expected]] of Object.entries(examples)){
    const unit={id:0,field:Object.keys(rules[type])[0],context:"",source};
    const result=await reviseSection({...input,type,units:[unit]},null);
    assert.equal(result.edits[0]?.text,expected,type);assert.deepEqual(result.localIds,[0]);assert.ok(result.unavailable);
  }
});

test("long experience bullets retain facts, factual lists protect symbols, unsafe rewrites stay rejected",async()=>{
  const long="I tested SQL reports for 12 teams in order to reconcile the monthly ledger before closing, and worked with the finance team to review each discrepancy against the source before release.";
  const single=(type,source)=>({...input,type,units:[{id:0,field:Object.keys(rules[type])[0],context:"",source}]});
  const result=await reviseSection(single("experience",long),async()=>({edits:[]}));
  assert.ok(result.edits[0].text.split(" ").length>26);
  assert.equal(result.edits[0].text,long.slice(2).replace(/^tested/,"Tested").replace("in order to","to"));
  for(const [type,source,bad] of [["skills","C++ and C#","C and C#"],["experience","Assisted with testing Python reports.","Led testing Python reports."],
    ["experience","Built 12 weekly finance reports.","Built 12 weekly finance reports in Kubernetes."],["custom","Processed €50 without assistance.","Processed $50 with assistance."]]){
    const {edits,outcome}=await reviseSection(single(type,source),async()=>({edits:[{id:0,quote:source,text:bad}]}));
    assert.equal(edits.length,0);assert.equal(outcome,"unverified");
  }
  const exact=await reviseSection(single("languages","B1"),async()=>({edits:[]}));
  assert.equal(exact.outcome,"formatted");
  const ja="毎週SQLで売上データを集計しました。";
  const translatedOrder={id:0,quote:ja,text:"SQLで売上データを毎週集計しました。"};
  assert.deepEqual(reviewSectionEdits(single("experience",ja),{edits:[translatedOrder]}).edits,[translatedOrder]);
  const rows=Array.from({length:87},(_,id)=>({id,context:"",source:id===44?"a".repeat(15000):"test"}));
  const batches=[...sectionBatches(rows)];assert.deepEqual(batches.flat(),rows);assert.ok(batches.every(b=>b.length<=12));
});
