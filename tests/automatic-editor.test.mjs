import test from "node:test";
import assert from "node:assert/strict";
import {parseCv,importLines} from "../studio-core.mjs";
import {teamProjectVoice,projectNameFromDescription,enhanceDocument,summaryEvidence,validBuildSummary,verifiedBuildBenefit,reviewSectionEdits,reviseSection} from "../section-agent.mjs";

const work="Prepared weekly progress reports for the operations team, including details of all unresolved service issues.";
const candidate={language:"en",personal:{name:"Test Candidate",headline:"Senior Architect",email:"private@example.invalid"},
  summary:"Reporting analyst with experience in SQL.",sections:[
    {type:"skills",text:"Databases: SQL\nTools: Excel"},
    {type:"experience",id:"role",title:"Experience",items:[{title:"Reporting analyst",end:"2023",bullets:work}]},
    {type:"custom",title:"Notes",text:"Private notes"},{type:"projects",visible:false,items:[{description:"Hidden project"}]}]};
const summary="Reporting analyst with SQL and Excel experience. Prepared reports on unresolved service issues for operations staff.";

test("summary evidence excludes header, job-derived headline, hidden content and previous contact details",()=>{
  const profile=summaryEvidence(candidate,"");
  assert.doesNotMatch(profile,/Architect|Private|Hidden|@|Candidate/);
  assert.match(profile,/Reporting analyst/);
  assert.equal(validBuildSummary(profile,summary,"en"),true);
  for(const unsafe of [work,summary+" Saved 70%.",summary+" Used SAP.",summary+" I manage the team."]){
    assert.equal(validBuildSummary(profile,unsafe,"en"),false,unsafe);
  }
});

test("automatic profile synthesis requires verification, keeps sections intact and tolerates provider failure",async()=>{
  for(const result of [{verified:true,summary},{verified:false,summary},null]){
    const {document,aiChanged}=await enhanceDocument(candidate,"Report service issues",async input=>{
      assert.notEqual(input.type,"summary");
      return {edits:[]};
    },undefined,"auto",null,async()=>{if(!result)throw Error("offline");return result;});
    assert.equal(document.summary,result?.verified?summary:candidate.summary);
    assert.deepEqual(document.sections,candidate.sections);
    assert.equal(aiChanged,result?.verified?1:0);
  }
});

test("automatic paragraph editing accepts verified concision, rejects cosmetic change or invented scope",()=>{
  const text="Prepared weekly progress reports covering all unresolved service issues for the operations team.";
  const verdict={quote:"weekly progress reports",actionPreserved:true,claimsSupported:true,noNewSpecifics:true,benefit:"concision"};
  const benefit=verifiedBuildBenefit(work,text,verdict);
  assert.equal(benefit.meaningVerified,true);
  assert.equal(verifiedBuildBenefit(work,work,verdict),null);
  for(const key of ["noNewSpecifics","claimsSupported","actionPreserved"])
    assert.equal(verifiedBuildBenefit(work,text,{...verdict,[key]:false}),null);
  const input={type:"experience",language:"en",job:"Report service issues",units:[{id:0,field:"bullets",source:work,context:""}]};
  const check=value=>reviewSectionEdits(input,{edits:[{id:0,text:value,quote:verdict.quote}]},undefined,[{id:0,...benefit}]).edits.length;
  assert.equal(check(text),1);
  assert.equal(check(text+" Managed 12 people."),0);
});

test("automatic repair only revisits unresolved paragraphs and preserves the successful edit",async()=>{
  const units=[work,work.replace("weekly","monthly")].map((source,id)=>({source,field:"bullets",context:"",id}));
  const calls=[];
  const result=await reviseSection({type:"experience",language:"en",fast:true,job:"Compile progress reports",units},async(repair,ids)=>{
    calls.push(ids);
    const id=repair?1:0,source=units[id].source;
    return {edits:[{id,quote:source,text:source.replace("including details of","covering")}]};
  });
  assert.deepEqual(calls,[undefined,[0]]);
  assert.deepEqual(result.edits.map(e=>e.id),[0,1]);
});

test("one AI range spanning a categorized skills list preserves the physical rows",()=>{
  const lines=["Tools: Excel | Access","Platforms: Windows","Databases: SQL"];
  const cv=["Sam Example","sam@example.invalid","Skills",...lines].join("\n");
  const first=importLines(cv).indexOf(lines[0]);
  const result=parseCv(cv,{entries:[{type:"skills",fields:[{first,last:first+2,key:"text",quote:""}]}]});
  assert.equal(result.sections.find(s=>s.type==="skills").text,lines.join("\n"));
});

test("summary sources preserve past employment and never imply a current degree is complete",()=>{
  const education={type:"education",items:[{degree:"MSc Economics",start:"2025",end:"Present"}]};
  const employee=summaryEvidence({...candidate,sections:[...candidate.sections,education]},"");
  assert.doesNotMatch(employee,/MSc/);
  assert.match(employee,/2023/);
  const student=summaryEvidence({sections:[education]},"");
  assert.match(student,/MSc Economics\n2025 - Present\nin progress, not completed/);
});

test("project spelling needs a unique one-letter correction in the repeated title",()=>{
  const name="Cloud Inventary Tracker";
  assert.equal(projectNameFromDescription(name,"Cloud inventory tracker supports exports."),"Cloud Inventory Tracker");
  assert.equal(projectNameFromDescription(name,"An inventory tool for delivery."),name);
  assert.equal(projectNameFromDescription(name,"Cloud inventory manager for delivery."),name);
});

test("speculative capabilities cannot become project outcomes",()=>{
  const source="The app could cut travel delays by detecting traffic at junctions. Designed a prototype with an interactive map.";
  const input={type:"projects",language:"en",units:[{id:0,source,field:"description",context:""}]};
  const edit={id:0,text:"Designed a prototype with an interactive map that cut travel delays by detecting traffic at junctions.",quote:source};
  assert.equal(reviewSectionEdits(input,{edits:[edit]},undefined,[{id:0,meaningVerified:true,evidence:source}]).edits.length,0);
});

test("a rejected project claim does not block shortening a different sentence, even across batches",async()=>{
  const sentences=["A shared calendar could help people plan visits and avoid timetable conflicts.",
    "The team studied scheduling patterns in a sample of public timetables.",
    "We have used a shared calendar in order to track workshop times.",
    "We have used a checklist to record planned maintenance windows for each room."];
  const doc={language:"en",personal:{},sections:[{type:"projects",title:"Projects",items:[{name:"Room Planning",description:sentences.join(" ")}]}]};
  const result=await enhanceDocument(doc,"Workshop coordination",async({units})=>{
    if(units.length>1)await new Promise(r=>setTimeout(r,20));
    return {edits:units.filter(u=>u.source.startsWith("We")).map(u=>({id:u.id,quote:u.source,text:u.source.replace("We have used","The team used").replace(" in order to "," to ")}))};
  });
  assert.equal(result.document.sections[0].items[0].description,sentences.join(" ").replaceAll("We have used","The team used").replace(" in order to "," to "));
  assert.equal(doc.sections[0].items[0].description,sentences.join(" "));
});

test("a project helper feature is distinct from an assisted action, and cannot invent user steps",()=>{
  const source="The mobile app checks inventory levels and helps warehouse staff by notifying them of shortages before dispatch.";
  const check=(text,original=source)=>{
    const input={type:"projects",language:"en",units:[{id:0,source:original,field:"description",context:""}]};
    return reviewSectionEdits(input,{edits:[{id:0,quote:original,text}]},undefined,[{id:0,meaningVerified:true,evidence:original}]).edits.length;
  };
  assert.equal(check("The app checks inventory and alerts warehouse staff to shortages before dispatch."),1);
  assert.equal(check("The app checks inventory and lets warehouse staff report shortages before dispatch."),0);
  assert.equal(check("Uses inventory levels to alert staff before dispatch."),0);
  assert.equal(check("Built a mobile app for tracking inventory levels.","Helped the team build a mobile app for tracking inventory levels."),0);
});

test("project description review has a configurable standard model and keeps normal evidence checks fast",async()=>{
  const {routeModel}=await import("../ai-models.mjs");
  const env={AI_MODEL_STANDARD:"editor",AI_REVIEW_MODEL:"review",MODEL_API_MODEL:"writer"};
  assert.equal(routeModel("project_description_review",{env}).model,"editor");
  assert.equal(routeModel("project_description_review",{env,units:[{field:"description",source:"a".repeat(301)}]}).tier,"PREMIUM");
  assert.equal(routeModel("resume_edit_evidence",{env}).model,"review");
  assert.equal(routeModel("project_description_review",{env:{...env,AI_MODEL_PROJECT_DESCRIPTION_REVIEW:"custom"}}).model,"custom");
});

test("repeated project context is available together without mixing neighboring entries",async()=>{
  const text="The scheduling tool sends volunteers shift reminders before a scheduled shift starts. These shift reminders help volunteers arrive on time for each scheduled shift, with calendar alerts for late changes.";
  const doc={language:"en",personal:{},sections:[{type:"projects",title:"Projects",items:[{name:"Volunteer Scheduler",description:text},{name:"Charts",description:"Displays historical graphs."}]}]};
  const seen=[];
  await enhanceDocument(doc,"Scheduling",async({units})=>{
    seen.push(...units.map(u=>u.source));return {edits:[]};
  });
  assert.deepEqual(seen,[text,"Displays historical graphs."]);
});

test("a declined team project edit never claims sole ownership",async()=>{
  const text="We have developed a scheduler with three community groups.";
  const doc={language:"en",personal:{},sections:[{type:"projects",title:"Projects",items:[{name:"Planning",description:text}]}]};
  const result=await enhanceDocument(doc,"Planning",async()=>({edits:[]}));
  assert.equal(result.document.sections[0].items[0].description,"The team has developed a scheduler with three community groups.");
  assert.equal(result.aiChanged,0);
  assert.equal(result.changed,0);
  for(const source of ["I developed a scheduler.","We have our own office.","We work together.","We have a scheduler."])
    assert.equal(teamProjectVoice(source,"en"),source);
  assert.equal(teamProjectVoice(text,"nl"),text);
});
