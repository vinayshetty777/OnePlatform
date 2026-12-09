import test from "node:test";
import assert from "node:assert/strict";
import {importLines,parseCv,buildResume,resumeText,renderResumeHtml} from "../studio-core.mjs";

const source=[
  "LinkedIn","Emai: alex@example.invalid","Alex Example","Address: Example Street 12, Berlin, Germany",
  "P R O F E S S I O N A L EXP ERIENCE","Consultant,   Feb 2022 - Sept 2025","Example Systems, Munich, Germany.",
  "\uf0b7   Coordinated purchasing changes with six teams.","CORE COMPETENCIES","Purchasing | Reporting | SQL",
  "EDUCATION","Example University   Sept 2025 - Dec 2026","M.Sc. Management","Berlin, Germany",
  "CERTIF ICATIONS","Certified Associate in Sourcing and   Six Sigma white belt certification","Procurement   (CSSC)",
  "Languages: English C1 (fluent) | German B2, continuously improving."
].join("\n");

test("contact links before the name, broken headings, wrapped credentials and inline languages survive a build",()=>{
  const parsed=parseCv(source,{name:{line:0,text:"LinkedIn"}});
  assert.equal(parsed.personal.name,"Alex Example");
  assert.equal(parsed.personal.headline,"");
  assert.deepEqual(parsed.sections.map(s=>s.type),["experience","skills","education","certifications","languages"]);
  const [work,skills,education,credentials,languages]=parsed.sections;
  assert.equal(work.items[0].company,"Example Systems");
  assert.equal(work.items[0].bullets,"Coordinated purchasing changes with six teams.");
  assert.equal(education.items[0].location,"Berlin, Germany");
  assert.match(skills.text,/Purchasing/);
  assert.equal(credentials.items.length,2);
  assert.equal(credentials.items[0].name,"Certified Associate in Sourcing and Procurement");
  assert.deepEqual(languages.items.map(i=>[i.name,i.level]),[["English","C1 (fluent)"],["German","B2, continuously improving."]]);
  const {doc}=buildResume({cvText:source,reviewedCv:parsed,preserveAll:true,jobText:"Senior Consultant\nCoordinate reporting and purchasing.",pages:1});
  assert.doesNotMatch(doc.summary,/I am LinkedIn|I am.*Senior Consultant/);
  assert.doesNotMatch(renderResumeHtml(doc),/\uf0b7|CERTIF ICATIONS|P R O F/);
});

test("unlabelled records use the selected template fields and retain prose, even when the map for another block is bad",()=>{
  const raw=["Alex Example","alex@example.invalid","Custom unit Alpha / Acme Ltd","Handled reporting across",
    "regional offices.","Custom unit Beta / Beta Co","Validated billing totals.","Customer retention dashboard",
    "Tracked quarterly retention.","Local outreach:","Ran two library workshops."].join("\n");
  const lines=importLines(raw);
  const field=(key,first,last=first,quote="")=>({key,first,last,quote});
  const plan={blocks:[{line:2,type:"experience",heading:false},{line:7,type:"projects",heading:false},{line:9,type:"custom",heading:true}],
    entries:[{type:"experience",fields:[field("title",2,2,"Custom unit Alpha"),field("company",2,2,"Acme Ltd"),field("bullets",3,4)]},
      {type:"experience",fields:[field("title",5,5,"Custom unit Beta"),field("company",5,5,"Beta Co"),field("bullets",6)]},
      {type:"projects",fields:[field("name",7),field("description",8,8,"Invented industry award")]},
      {type:"custom",fields:[field("text",10)]}]};
  const cv=parseCv(raw,plan);
  const work=cv.sections.find(s=>s.type==="experience");
  assert.deepEqual(work.items.map(i=>[i.title,i.company,i.bullets]),[["Custom unit Alpha","Acme Ltd","Handled reporting across regional offices."],["Custom unit Beta","Beta Co",lines[6]]]);
  assert.match(resumeText(cv),/Tracked quarterly retention/);
  assert.doesNotMatch(resumeText(cv),/Invented/);
  assert.equal(cv.sections.find(s=>s.type==="custom").title,"Local outreach");
  assert.ok(!cv.sections.some(s=>s.type==="education"));
  // A partial map may never silently drop an unmapped duty or borrow a project line.
  for(const last of [3,7]){
    plan.entries[0].fields[2]=field("bullets",3,last);
    const text=resumeText(parseCv(raw,plan));
    assert.match(text,/regional offices/);assert.match(text,/Validated billing totals/);
  }
});
