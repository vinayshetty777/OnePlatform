import {test} from "node:test";
import assert from "node:assert/strict";
import {headlineFromPosting,parseCv,buildResume,senderHeadline,renderResumeHtml,importLines,resumeText} from "../studio-core.mjs";
import {enhanceDocument} from "../section-agent.mjs";
import {generateCoverDraft} from "../cover-contract.mjs";

test("a stale first break never isolates the header after sections are hidden or emptied",()=>{
  const doc=buildResume({cvText:"Taylor Example\nEngineer\nExperience\nEngineer, Example Inc\n2021 - 2023\n- Designed a reporting platform.",jobText:"Engineer"}).doc;
  doc.summary="";
  doc.settings.pages=2;
  doc.sections=[
    {id:"hidden",type:"custom",visible:false,title:"Optional",text:"Hidden"},
    {id:"empty",type:"skills",visible:true,title:"Skills",text:"  "},
    {id:"work",type:"custom",visible:true,title:"Experience",text:"Designed a reporting platform."}
  ];
  doc.pageBreakBefore="work";
  for(const template of ["centred","modern","sidebar"]){
    const markup=renderResumeHtml({...doc,template});
    assert.doesNotMatch(markup,/resume-continuation/);
    assert.match(markup,/Designed a reporting platform/);
  }
});

test("document titles keep specialisations and discard search tags, remote mode and pay",()=>{
  for(const [input,expected] of [
    ["Platform Developer - SQL, Cloud, DevOps - Remote (UK) - £75,000","Platform Developer"],
    ["Systems Analyst | Hybrid | USD 92,000","Systems Analyst"],
    ["Design Lead – Mobile Apps – 90.000 €","Design Lead – Mobile Apps"],
    ["Engineer (Remote) ($150k)","Engineer"],
    ["Senior Developer – Java & Spring","Senior Developer – Java & Spring"],
    ["Product Manager, Payments (EMEA)","Product Manager, Payments (EMEA)"]
  ])assert.equal(headlineFromPosting(input),expected);
  const title="Data Scientist";
  const doc={personal:{headline:title},sourceCv:"Casey Chen\nData Analyst | SQL | Analytics\ncasey@example.org\nSkills\nSQL"};
  assert.equal(senderHeadline(doc,title),"Data Analyst");
  doc.personal.headline="Analytics Specialist";
  assert.equal(senderHeadline(doc,title),"Analytics Specialist");
});

test("stack-first projects stay separate through conflicting AI section guesses and page rendering",()=>{
  const text=`Riley Chen
Software Developer
riley@example.org
Education
MSc Computing – Coastal University   Sep 2021 – May 2023
GPA 3.8, Algorithms
Experience
Developer, Services – Northern Institute of Technology   May 2024 – Oct 2025
West (NITW)
- Built services with integration tests for the regional
offices across the country.
Analyst – Example Labs   Apr 2023 – Jan 2024
- Automated data checks.
Projects
Visitor Portal
Vue, Flask, SQLite
- Built a portal for
schools and local councils.
Transit Planner, Web Edition
Python, Django, PostGIS
- Mapped routes.
Release Automation
Git, Docker, Bash
- Improved release times.
Technical Skills
Web Development and   Vue, Flask, Django,
Design   accessibility, HTML
Data   SQL, SQLite, PostGIS`;
  const parsed=parseCv(text,{blocks:[{line:16,type:"custom",heading:true}]});
  const section=key=>parsed.sections.find(s=>s.type===key);
  assert.equal(section("education").items[0].school,"Coastal University");
  assert.match(section("education").items[0].details,/GPA/);
  const first=section("experience").items[0];
  assert.equal(first.company,"Northern Institute of Technology West (NITW)");
  assert.match(first.bullets,/regional offices/);
  const projects=section("projects").items;
  assert.deepEqual(projects.map(p=>p.name),["Visitor Portal","Transit Planner, Web Edition","Release Automation"]);
  assert.equal(projects[0].bullets,"Built a portal for schools and local councils.");
  assert.equal(projects[1].link,"Python, Django, PostGIS");
  assert.match(section("skills").text,/Web Development and Design: Vue, Flask, Django, accessibility/);
  const result=buildResume({reviewedCv:parsed,cvText:text,jobText:"Developer",preserveAll:true,pages:2});
  const markup=renderResumeHtml(result.doc);
  for(const project of projects)assert.ok(markup.toLowerCase().includes(project.name.toLowerCase()));
});

test("the mapper cannot duplicate a language row or rewrite publication titles",async()=>{
  const text="Casey Lee\nSkills\nTools   Git, Docker, Flask\nLanguages   English (C1), French (B1)\nPublications\nTesting data pipelines in practice (2024)";
  const lines=importLines(text);
  const line=lines.findIndex(row=>row.startsWith("Languages"));
  assert.ok(line>0);
  const parsed=parseCv(text,{blocks:[{line:line+1,type:"achievements",heading:true}],
    additional:[{type:"languages",evidence:{line,text:lines[line]}}]});
  assert.equal(resumeText(parsed).split("French").length,2);
  assert.equal(parsed.sections.at(-1).title,"Publications");
  const sent=[];
  await enhanceDocument(parsed,"Data engineering",async data=>{sent.push(data.heading);return {edits:[]};});
  assert.ok(!sent.includes("Publications"));
});

test("the reviewer sees a repeated achievement only once, including across paragraphs",async()=>{
  const profile="I tested release scripts with the data team.";
  const job="Maintain deployment tooling and automated tests.";
  const result=await generateCoverDraft({profile,job,language:"en"},{resume:{personal:{},sections:[]},role:"Developer",
    company:"Example",skills:[],reference:{words:140,blocks:2},
    complete:async(name,schema,_message,data)=>{
      if(name==="cover_draft")return {language:"en",paragraphs:[
        {text:profile+" "+profile,resumeQuote:profile,jobQuote:job},
        {text:profile+" I would welcome a conversation about the role.",resumeQuote:profile,jobQuote:job}]};
      assert.deepEqual(data.paragraphs.map(p=>p.sentences.length),[1,1]);
      return Object.fromEntries(schema.required.map(key=>[key,key==="paragraphs"?[]:true]));
    }});
  assert.equal(result.validated,true);
  assert.equal(result.cover_letter.split(profile).length,2);
});
