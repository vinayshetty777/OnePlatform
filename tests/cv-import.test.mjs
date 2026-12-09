import assert from "node:assert/strict";
import {test} from "node:test";
import {buildResume, centredBlocks, cleanCvText, compactResume, migrateResume, parseCv, renderResumeHtml, resumeDocxXml} from "../studio-core.mjs";
import {enhanceDocument, validSection} from "../section-agent.mjs";

const cv = [
  ":", "·", "Alex Sample", "Associate Engineer", "+49 111 22222222   alex@example.org   Berlin , Germany",
  "Summary","I build pipelines..I test data.",
  "Experience","Riverside Ltd   London, UK","Data Engineer   2021",
  "Project 1: Archive migration","• Moved SQL records and improved run time by 22%.",
  "Project 2: Quality monitoring","• Reconciled daily reports with Python.",
  "Skills","Programming, frameworks and UI: Python, C++, .NET, SQL",
  "Projects","Stream monitor","• Delivered a dashboard.","www.enhancv.com   Powered by","•",
  "Projects","Warehouse","• Checked SQL joins.",
  "Education","B.E in Engineering   London, UK","South College   2014 - 2018",
  "M.Sc in Computing   Berlin, Germany","North Institute   2019 - 2021",
  "Certifications","Data credential   Training Institute","","Cloud Skills Path","","Coding Certification",
  "Languages","German   English","www.enhancv.com   Powered by","Link target: https://enhancv.com/resume",
  "Link target: https://github.com/example-profile/"
].join("\n");
const job="•\nData Platform Engineer (a*) Stellendetails | Example AG\nProfil anzeigen\nWas du bewegst\nPython and SQL for production data.\nDein Kontakt\nrecruiter@example.org";

test("company-first roles, orphan projects and school-first records survive enhancement and export",async()=>{
  const url="https://www.linkedin.com/in/example-123456789/";
  const raw=[
    "Alex Example","alex@example.org • Example Street 75, Berlin, Germany • https://www.linkedin.com/in/example-","123456789/","",
    "EXPERIENCE","Example Co, Software Engineer-1","Apr 2024 - Present","",
    ", Road Detector","Mar 2022 - Apr 2023","Studied data structures using C and Python.","",
    ", Appraisal System","Apr 2024 - Present","Built a token-based system for employee recognition.",
    "Tech used: Solidity,SQL","",", Road detector","Apr 2024 - Present",
    "Used smartphone sensors to identify potholes and","notify drivers about the road ahead.","Tech used: React, Firebase","",
    "EDUCATION","First University","Computer Science • Jun 2018 - Aug 2022","","Second College of Engineering","Computer Science",
    "SKILLS","Python • SQL •","AWS • Jira","","Community Outreach:","Mentored first-year students.",
    "Alex Example - page 1 of 1","Link target: "+url
  ].join("\n");
  const source=parseCv(raw);
  assert.deepEqual(source.personal,{name:"Alex Example",headline:"",email:"alex@example.org",phone:"",location:"Example Street 75, Berlin, Germany",links:url});
  const [exp,projects,edu,skills,extra]=source.sections;
  assert.equal(exp.items.length,1);
  assert.deepEqual([exp.items[0].company,exp.items[0].title,exp.items[0].start,exp.items[0].end],["Example Co","Software Engineer-1","Apr 2024","Present"]);
  assert.deepEqual(projects.items.map(p=>[p.name,p.date,p.link]),[
    ["Road Detector","Mar 2022 - Apr 2023",""],["Appraisal System","Apr 2024 - Present","Solidity, SQL"],["Road detector","Apr 2024 - Present","React, Firebase"]]);
  assert.match(projects.items[0].description,/using C and Python/);
  assert.match(projects.items[2].description,/potholes and notify drivers/);
  assert.deepEqual(edu.items.map(s=>[s.school,s.degree,s.start,s.end]),[
    ["First University","Computer Science","Jun 2018","Aug 2022"],["Second College of Engineering","Computer Science","",""]]);
  assert.equal(skills.text,"Python\nSQL\nAWS\nJira");
  assert.deepEqual([extra.title,extra.text],["Community Outreach","Mentored first-year students."]);
  const withoutHeadings=parseCv(raw.replace("EXPERIENCE\n","").replace("EDUCATION\n",""));
  assert.deepEqual(withoutHeadings.sections.map(s=>s.type),source.sections.map(s=>s.type));
  assert.deepEqual(withoutHeadings.sections[2].items,edu.items);
  for(const pages of [1,2]){
    const {doc}=buildResume({cvText:raw,jobText:job,preserveAll:true,pages});
    const contexts=[];
    await enhanceDocument(doc,job,async payload=>{contexts.push(...payload.units.map(u=>u.context));return {edits:[]};});
    assert.ok(contexts.some(c=>c.includes("Appraisal System") && c.includes("Solidity") && c.includes("Apr 2024")));
    for(const text of [JSON.stringify(centredBlocks(doc)),resumeDocxXml(doc),renderResumeHtml(doc)]){
      for(const value of ["First University","Second College","Appraisal System","Mar 2022","Jira","Community Outreach"])assert.ok(text.toLowerCase().includes(value.toLowerCase()),value);
      assert.doesNotMatch(text,/page 1 of 1|Tech used:|Link target:/i);
    }
  }
});

test("missing sections and contact fields stay empty, and later employment resumes after orphan projects",()=>{
  const raw="Software Engineer\nEmail: N/A\nPhone:\n\nExample Co, Software Engineer\n2021 - 2022\n\n, Sensor Dashboard\n2022 - 2023\nBuilt a dashboard.\n\nNext Co, Software Developer\n2023 - Present\n• Used Python.\n\nReferences\nDr. Jane Example\nref@example.org\nPhone: +49 123456789";
  const doc=parseCv(raw);
  assert.deepEqual(doc.personal,{name:"",headline:"Software Engineer",phone:"",email:"",location:"",links:""});
  assert.deepEqual(doc.sections.map(s=>s.type),["experience","projects","custom"]);
  assert.deepEqual(doc.sections[0].items.map(item=>item.company),["Example Co","Next Co"]);
  assert.match(doc.sections[2].text,/ref@example.org/);
  for(const template of ["centred","classic"])assert.doesNotMatch(renderResumeHtml({...doc,template}),/Your name/);
});

test("repeated page headings merge through import, build, reopen and export",()=>{
  const raw=["Casey Brown","casey@example.org","Skills","SQL, Python","Projects","PERSONAL PROJECT","STREAM MONITOR",
    "Built the monitoring dashboard.","Core Competencies","Python, Git","Projects (continued)","PERSONAL PROJECT","FILE CHECKER",
    "Validated nightly files.","Volunteering","Organised events.","Interests","Cycling.","Volunteering","Mentored graduates."].join("\n");
  const original=parseCv(raw);
  const duplicated=structuredClone(original);
  duplicated.sections.push(...structuredClone(original.sections));
  for (const doc of [original,migrateResume(duplicated),buildResume({cvText:raw,jobText:job,reviewedCv:duplicated,preserveAll:true}).doc]) {
    assert.deepEqual(doc.sections.map(s=>s.title),["Core Competencies","Projects","Volunteering","Interests"]);
    assert.deepEqual(doc.sections[1].items.map(i=>i.name),["STREAM MONITOR","FILE CHECKER"]);
    assert.match(doc.sections[2].text,/Organised events\.\nMentored graduates\./);
    for (const label of ["Core Competencies","Projects","Volunteering"]) {
      assert.equal(renderResumeHtml(doc).split("<h2>"+label+"</h2>").length,2,label);
      assert.equal(resumeDocxXml(doc).split(">"+label+"</w:t>").length,2,label);
    }
  }
  const hidden={...structuredClone(original.sections[0]),id:"old-hidden",text:"Private toolkit",visible:false};
  const saved=migrateResume({...original,sections:[hidden,...original.sections]});
  assert.equal(saved.sections[0].hiddenCopies[0].text,"Private toolkit");
  assert.doesNotMatch(renderResumeHtml(saved)+resumeDocxXml(saved),/Private toolkit/);
  assert.deepEqual(migrateResume(saved),saved);
});

test("rebuilds visually ordered PDF rows and keeps a genuine contact footer with the candidate",async()=>{
  globalThis.location={search:""};
  const {pdfPageText}=await import("../studio-ui.mjs");
  const word=(str,x,y,width)=>({str,transform:[10,0,0,10,x,y],width,height:10,hasEOL:true});
  const contacts=new Set();
  const page=pdfPageText([word(":",60,310,2),word("•",20,390,3),word("Alex Sample",20,700,82),
    word("Experience",20,430,50),word("Built a dashboard.",29,390,120),word("Skills",20,335,28),
    word("Tools",20,310,40),word("C++, .NET",67,310,50),word("alex@example.org",20,25,100)],
    [0,0,600,800],contacts);
  const source=cleanCvText([...contacts,page].join("\n"));
  const doc=parseCv(source);
  assert.equal(doc.personal.name,"Alex Sample");
  assert.equal(doc.personal.email,"alex@example.org");
  assert.equal(doc.personal.phone,"");
  assert.match(page,/•\s*Built a dashboard/);
  assert.match(page,/Tools:\s*C\+\+, \.NET/);
  assert.doesNotMatch(page,/alex@example/);
});

test("retains contact, named entries and source ownership through tailoring, fitting and export",async()=>{
  const source=parseCv(cv);
  assert.deepEqual(source.personal,{name:"Alex Sample",headline:"Associate Engineer",email:"alex@example.org",phone:"+49 111 22222222",location:"Berlin, Germany",links:"https://github.com/example-profile/"});
  assert.equal(source.summary,"I build pipelines. I test data.");
  assert.deepEqual(source.sections.map(s=>s.type),["experience","skills","projects","education","certifications","languages"]);
  const [exp,,projects,edu,cert,lang]=source.sections;
  assert.deepEqual([exp.items[0].company,exp.items[0].title,exp.items[0].start],["Riverside Ltd","Data Engineer","2021"]);
  assert.deepEqual(projects.items.map(i=>i.name),["Stream monitor","Warehouse"]);
  assert.deepEqual(edu.items.map(i=>[i.school,i.degree,i.end]),[["South College","B.E in Engineering","2018"],["North Institute","M.Sc in Computing","2021"]]);
  assert.deepEqual(cert.items.map(i=>i.name),["Data credential","Cloud Skills Path","Coding Certification"]);
  assert.deepEqual(lang.items.map(i=>i.name),["German","English"]);
  for (const pages of [1,2]) {
    const {doc}=buildResume({cvText:cv,jobText:job,preserveAll:true,pages});
    assert.equal(doc.personal.headline,"Data Platform Engineer (a*)");
    const received=[];
    await enhanceDocument(doc,job,async payload=>{
      assert.ok(validSection(payload));
      received.push(structuredClone(payload));
      return {edits:[]};
    },()=>{},String(pages));
    const lines=received.find(r=>r.type==="experience").units;
    assert.equal(lines.length,2);
    assert.match(lines[0].context,/Project 1: Archive migration.*Riverside Ltd/);
    assert.match(lines[1].context,/Project 2: Quality monitoring.*Riverside Ltd/);
    assert.ok(received.every(r=>r.job.includes("production data") && !/recruiter@|Profil anzeigen/.test(r.job)));
    const fit=compactResume(doc,job,2);
    const html=renderResumeHtml(fit);
    for (const value of ["Alex Sample","Programming, frameworks and UI","Project 1: Archive migration","Project 2: Quality monitoring","Warehouse","North Institute"]) assert.ok(html.toLowerCase().includes(value.toLowerCase()),value);
    assert.doesNotMatch(html,/enhancv\.com|recruiter@example|Stellendetails/);
    const blocks=JSON.stringify(centredBlocks(fit));
    assert.match(blocks,/Programming, frameworks and UI/);
    assert.match(blocks,/Quality monitoring/);
  }
});

test("language dot scales require exactly five evenly spaced, consistently shaded marks",async()=>{
  globalThis.location={search:""};
  const {printedRating}=await import("../studio-ui.mjs");
  function read(shades) {
    const width=140,pixels=new Uint8ClampedArray(width*20*4).fill(255);
    for (const [i,shade] of shades.entries()) for(let y=7;y<=13;y++) for(let x=0;x<8;x++) {
      const offset=4*(width*y+10+i*13+x);
      pixels.fill(shade,offset,offset+3);
    }
    return printedRating(pixels,width,0,10,width-1);
  }
  assert.equal(read([0,0,0,225,225]),"3/5");
  assert.equal(read([0,0,0,0,0]),"5/5");
  for (const marks of [[0,0,225,225],[0,0,225,0,225],[0,0,0,170,170],[0,0,0,0,0,225]]) assert.equal(read(marks),"");
});
