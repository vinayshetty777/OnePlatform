import test from "node:test";
import assert from "node:assert/strict";
import {cleanCoverTitle,coverTitleContext,emptyCover,renderCoverHtml,coverDocx,COVER_TEMPLATES,migrateCover,postingTitle} from "../studio-core.mjs";
import {strFromU8,unzipSync} from "fflate";
import {coverFrame} from "../cover-contract.mjs";
import {buildResume,retargetResume,migrateResume,renderResumeHtml,resumeDocxXml,documentJobTitle} from "../studio-core.mjs";

test("noisy listing metadata cannot become the résumé headline or the application subject",()=>{
  const cvText="Taylor Example\nReporting Analyst\ntaylor@example.org\nExperience\nReporting Analyst, Example\n2020 - 2024\n- Prepared SQL reports.\nSkills\nSQL, Python";
  const jd="Für unseren Geschäftsbereich \\*\\*[Steuerberatung]\\([https://jobs.pwc.de/de/de/tax-solutions)\\*\\*](https://jobs.pwc.de/de/de/tax-solutions%29%5C*%5C*) suchen wir dich \\*\\*zum nächstmöglichen Zeitpunkt\\*\\* als \\*\\*Data Engineer.\\*\\*";
  const noisy="**Application for "+jd+"** &#x20;";
  const {doc}=buildResume({cvText,jobText:jd,jobTitle:noisy});
  const old=structuredClone(doc);
  old.personal.headline=noisy;
  old.builtFor=jd;
  for(const resume of [doc,migrateResume(old),retargetResume(old,jd,{targetTitle:noisy}),buildResume({cvText,jobText:jd,targetTitle:jd}).doc]){
    assert.equal(resume.personal.headline,"Data Engineer");
    assert.doesNotMatch(renderResumeHtml(resume),/Steuerberatung|tax-solutions|suchen wir|\*\*/);
    assert.doesNotMatch(resumeDocxXml(resume),/Steuerberatung|tax-solutions|suchen wir|\*\*/);
  }
  for(const role of ["",jd,noisy]){
    const cover=migrateCover({...emptyCover(),language:"en",job:{role},sourceJob:jd,subject:noisy,subjectManual:true});
    assert.equal(cover.subject,"Application for Data Engineer");
    assert.equal(cover.job.role,"Data Engineer");
    assert.equal(cover.sourceJob,jd);
  }
});

test("both editors drop listing metadata while preserving seniority and specialisations",()=>{
  for(const [text,expected] of [
    ["Wir suchen dich als:\n**Data Engineer (w/m/d).**","Data Engineer"],
    ["Join our team as a Data Engineer in Berlin.","Data Engineer"],
    ["Senior Data Engineer II – Cloud Platform (m/f/d) | Example | Berlin","Senior Data Engineer II – Cloud Platform"],
    ["Data Engineer - Berlin - Full-time","Data Engineer"],
    ["Role: Senior Data Engineer – R&amp;D (gn)\nLocation: Berlin","Senior Data Engineer – R&D"],
    ["Responsibilities\nCollaborate with the Engineering Manager",""]
  ])assert.equal(documentJobTitle(text),expected,text);
});
test("a German recruiting sentence with linked department text yields only the advertised role",()=>{
  const jd="Für unseren Geschäftsbereich **[Steuerberatung](https://jobs.pwc.de/de/de/tax-solutions)** suchen wir dich **zum nächstmöglichen Zeitpunkt** als **Data Engineer.**";
  for(const text of [jd,jd.replaceAll("*","\\*"),jd.replace(" als "," als\n"),jd.replace("Engineer.","Engineer"),jd.replace(/\*\*/g,"")]){
    assert.equal(postingTitle(text),"Data Engineer");
    const target=coverTitleContext(text,jd);
    assert.equal(target.role,"Data Engineer");
    assert.equal(target.quote,"Data Engineer");
  }
  const saved=migrateCover({...emptyCover(),language:"en",sourceJob:jd,job:{role:jd},subject:"Application for "+jd});
  assert.equal(saved.job.role,"Data Engineer");
  assert.equal(saved.subject,"Application for Data Engineer");
  assert.doesNotMatch(renderCoverHtml(saved),/Steuerberatung|tax-solutions|suchen wir|\*\*/);
  const xml=strFromU8(unzipSync(new Uint8Array(coverDocx(saved)))["word/document.xml"]);
  assert.ok(xml.includes("Application for Data Engineer"));
  assert.doesNotMatch(xml,/Steuerberatung|tax-solutions|suchen wir|\*\*/);
  assert.equal(saved.sourceJob,jd);
});
test("German hiring clauses retain grade and specialization, never department prose or experience requirements",()=>{
  for(const [text,role] of [
    ["Wir suchen dich als Senior Data Engineer II – Cloud Platform (m/w/d) für unser Team.","Senior Data Engineer II – Cloud Platform"],
    ["Zur Verstärkung suchen wir Sie als **Senior .NET Developer** in München.","Senior .NET Developer"],
    ["Als Data Engineer (m/w/d) entwickelst du Datenpipelines.","Data Engineer"],
    ["Wir suchen eine Datenanalystin für unser Team in Berlin.","Datenanalystin"],
    ["Wir suchen dich mit Erfahrung als Software Engineer.",""],
    ["Für unseren Bereich suchen wir dich. Du arbeitest mit einem Data Engineer.",""],
    ["Wir suchen dich als Data Engineer.\nJob title: Principal Data Engineer – Growth","Principal Data Engineer – Growth"]
  ])assert.equal(coverTitleContext(text).role,role,text);
});
test("the advertised title appears once in the application subject across templates, saved letters and Word",()=>{
  const role=coverTitleContext("Job title: Senior Data Engineer II — Digital Health Excellence Center (m/w/d)\nCompany: Northbridge").role;
  const subject="Application for Senior Data Engineer II — Digital Health Excellence Center";
  assert.equal(coverFrame("en-US",role,"us").subject,subject);
  assert.equal(coverFrame("de",role,"de").subject,"Bewerbung als "+role);
  for(const {id} of COVER_TEMPLATES){
    const saved=migrateCover({...emptyCover(),language:"en-GB",template:id,job:{role},subject:"Application: Data Engineer"});
    assert.equal(saved.subject,subject);
    const markup=renderCoverHtml(saved);
    assert.ok(markup.includes('<p class="subject"><strong>'+subject+'</strong></p>'));
    assert.equal(markup.split(subject).length,2);
    const xml=strFromU8(unzipSync(new Uint8Array(coverDocx(saved)))["word/document.xml"]);
    assert.ok(xml.includes(subject),id);
  }
});
test("a custom subject is preserved and an empty title never creates a dangling prefix",()=>{
  const custom={...emptyCover(),job:{role:"Security Specialist"},subjectManual:true,subject:"Application for vacancy 614, referral from Maya"};
  assert.equal(migrateCover(custom).subject,custom.subject);
  assert.ok(renderCoverHtml(custom).includes(custom.subject));
  assert.ok(!renderCoverHtml(emptyCover()).includes("Application for"));
});
test("the full advertised role wins over a shorter listing, a prior application and the sender headline",()=>{
  const jd="Northbridge GmbH\nJob title: Senior Data Engineer II —\nDigital Health Excellence Center (m/w/d)\nLocation: Berlin";
  const title="Senior Data Engineer II — Digital Health Excellence Center";
  assert.deepEqual(coverTitleContext(jd,"Data Engineer"),{role:title,source:"posting_field",quote:title+" (m/w/d)"});
  assert.equal(coverTitleContext(jd,"Software Engineer","Data Engineer, Clinical Systems").role,"Data Engineer, Clinical Systems");
  assert.equal(coverTitleContext("Senior Data Engineer – Growth (m/f/d)\nResponsibilities","Data Engineer").role,"Senior Data Engineer – Growth");
  assert.equal(coverTitleContext("Poste : Chargé de clientèle (H/F)\nEntreprise : Exemple").role,"Chargé de clientèle");
  assert.equal(coverTitleContext("職種：法人営業\n勤務地：東京").role,"法人営業");
});
test("ambiguous roles require an exact source quote and never use a collaborator or generated translation",()=>{
  const jd="Help us grow. Nous recrutons une Chargée de clientèle pour notre équipe.";
  assert.equal(coverTitleContext(jd,"","","Chargée de clientèle").role,"Chargée de clientèle");
  assert.equal(coverTitleContext(jd,"","","Senior Account Executive").role,"");
  assert.equal(coverTitleContext("Responsibilities\nCollaborate with the Engineering Manager and the Data Analyst").role,"");
  assert.equal(coverTitleContext("Responsibilities\nBuild pipelines.","Cloud Architect III (gn)").role,"Cloud Architect III");
});
test("the cover header uses the applicant headline while the subject uses the vacancy",()=>{
  for(const tag of ["(m/w/d)","(m/f/d)","(m/w/div)","(gn)"]){
    const cover=emptyCover();
    cover.sender.name="Alex Morgan";
    cover.sender.headline="Product Analyst";
    cover.job.role="Senior Product Analyst "+tag;
    cover.subject="Application: "+cover.job.role;
    const markup=renderCoverHtml(cover);
    const header=markup.match(/<header[^>]*>([\s\S]*?)<\/header>/)[1];
    assert.match(header,/Product Analyst/);
    assert.doesNotMatch(header,/Senior/);
    assert.ok(!markup.includes(tag));
    assert.equal(cleanCoverTitle(cover.job.role),"Senior Product Analyst");
  }
});
