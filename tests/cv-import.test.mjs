import assert from "node:assert/strict";
import {test} from "node:test";
import {buildResume, centredBlocks, cleanCvText, compactResume, migrateResume, parseCv, renderResumeHtml, resumeDocxXml, resumeText, emptyCover, renderCoverHtml, coverLetterFor} from "../studio-core.mjs";
import {enhanceDocument, validSection} from "../section-agent.mjs";

test("a model import cannot move explicit work evidence into the summary",()=>{
  const source=["Alex Morgan","Data Analyst","alex@example.com","Summary","Reporting analyst in finance.",
    "Experience","Data Analyst | Jun 2021 – Dec 2024","Northbridge Finance","• Built weekly SQL reports for the finance team.",
    "• Reconciled monthly payments against ledger entries."].join("\n");
  const parsed=parseCv(source,{blocks:[{line:8,type:"summary",heading:false},{line:9,type:"summary",heading:false}]});
  const evidence=parsed.sections.find(section=>section.type==="experience").items.map(item=>item.bullets).join("\n");
  assert.match(evidence,/Built weekly SQL reports/);
  assert.match(evidence,/Reconciled monthly payments/);
  assert.doesNotMatch(parsed.summary,/weekly SQL reports|Reconciled monthly payments/);
});

const cv = [
  ":", "·", "Alex Sample", "Associate Engineer", "+49 111 22222222   alex@example.org   Berlin , Germany", "https://github.com/example-profile/",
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
test("decodes HTML CV text and preserves consecutive roles against a merged model map",()=>{
  const cv=["Riley Example","QA Engineer","riley@example.invalid","Experience","Senior QA Engineer",
    "Example &amp; Labs, Seattle | Mar 2023 - Present","• Tested the application&#39;s &quot;smoke test&quot;.",
    "QA Tester","Earlier Systems, Portland | Jan 2021 - Feb 2023","• Tested &lt;beta&gt;&nbsp;builds &#x26; staging &#241;."].join("\n");
  const plan={blocks:[{line:7,type:"experience",heading:false}],entries:[{type:"experience",fields:[
    {key:"title",first:4,last:4,quote:""},{key:"bullets",first:5,last:9,quote:""}
  ]}]};
  for(const doc of [parseCv(cv),parseCv(cv,plan)]){
    const roles=doc.sections.find(section=>section.type==="experience").items;
    assert.deepEqual(roles.map(({title,company,location,start,end,bullets})=>({title,company,location,start,end,bullets})),[
      {title:"Senior QA Engineer",company:"Example & Labs",location:"Seattle",start:"Mar 2023",end:"Present",bullets:"Tested the application's \"smoke test\"."},
      {title:"QA Tester",company:"Earlier Systems",location:"Portland",start:"Jan 2021",end:"Feb 2023",bullets:"Tested <beta> builds & staging ñ."}
    ]);
  }
});

test("positioned links honor the header and private destinations never reach mapped lines",async()=>{
  const {pdfPageText}=await import("../studio-ui.mjs");
  const {importLines,resumeHeaderLinks}=await import("../studio-core.mjs");
  const item=(str,x,y,width=30,height=10)=>({str,transform:[height,0,0,height,x,y],width,height});
  const rect=(url,x,y)=>({subtype:"Link",url,rect:[x,y-2,x+18,y+11]});
  const input=pdfPageText([
    item("Mohan Kumar Rajanna",30,780,180,21),item("Software QA - Engineer",225,780,110,11),
    item("alex@example.org",30,755,100),item("in",150,755,8),item("Benglore",185,755,44),
    item("Experience",30,715),item("QA Engineer",30,697,90),
    item("Example, Bangalore | Mar 2020 - Apr 2021",30,685,195),
    item("• Tested release changes.",30,670,150),item("X",205,670,7),
    item("Languages",370,715,48),item("English",370,698,38),item("C",450,698,5),item("1",455,698,4),item("(IELTS)",465,698,28),
    item("German",370,681,41),item("A2",450,681,10),
    item("Kannada, Tamil",370,664,65),item("Native",450,664,32),
  ],[0,0,610,820],new Set(),[
    rect("https://www.linkedin.com/in/example",150,755),
    rect("https://employer.example/report",205,670),
    {subtype:"Link",url:"https://drive.google.com/private",rect:[40,700,44,703]},
  ]);
  const source=parseCv(input);
  assert.equal(source.personal.name,"Mohan Kumar Rajanna");
  assert.equal(source.personal.headline,"Software QA Engineer");
  assert.deepEqual(resumeHeaderLinks(source.personal).map(link=>link.label),["linkedin.com/in/example"]);
  assert.ok(source.importWarnings.includes("A private document link was found and left out"));
  assert.doesNotMatch(importLines(input).join("\n"),/private|employer\.example/i);
  assert.doesNotMatch(renderResumeHtml(source),/drive\.google\.com|employer\.example/);
  const languages=source.sections.find(section=>section.type==="languages");
  assert.deepEqual(languages?.items.map(({name,level})=>[name,level]),[["English","C1 (IELTS)"],["German","A2"],["Kannada","Native"],["Tamil","Native"]],input);
});

test("profile links are bounded, ordered and editable labels survive both export routes",async()=>{
  const {resumeHeaderLinks,setResumeHeaderLinks}=await import("../studio-core.mjs");
  const doc=parseCv(["Mohan Kumar Rajanna Software QA - Engineer","alex@example.org","Portfolio: https://portfolio.example/",
    "https://github.com/alex","https://linkedin.com/in/alex","https://gitlab.com/alex","https://employer.example/",
    "Experience","QA Engineer | Jan 2020 - Feb 2022","• Reviewed deployments.",
    "Projects","Test dashboard   https://repo.example/dashboard","• Built a dashboard.",
    "Languages","English | German","Native","Tamil – Basic"].join("\n"));
  assert.equal(doc.personal.headline,"Software QA Engineer");
  assert.deepEqual(resumeHeaderLinks(doc.personal).map(link=>link.label),["linkedin.com/in/alex","portfolio.example","github.com/alex"]);
  assert.ok(doc.importWarnings.includes("Check language levels"));
  const projects=doc.sections.find(section=>section.type==="projects");
  assert.equal(projects.items[0].link,"https://repo.example/dashboard");
  const ordered=[{url:"https://my-site.example/",label:"My portfolio"},...resumeHeaderLinks(doc.personal).reverse()];
  setResumeHeaderLinks(doc.personal,[...ordered,{url:"https://extra.example",label:"Too many"}]);
  assert.equal(resumeHeaderLinks(doc.personal).length,4);
  for(const body of [renderResumeHtml(doc),resumeDocxXml(doc),JSON.stringify(centredBlocks(doc))]){
    assert.match(body,/My portfolio/);
    assert.ok(body.indexOf("My portfolio")<body.indexOf("linkedin.com/in/alex"));
    assert.doesNotMatch(body,/Too many|Native\s*[–-]\s*Native/);
  }
  assert.equal(migrateResume(doc).personal.linkLabels["https://my-site.example/"],"My portfolio");
});
test("private pasted URLs are removed before mapping and pipe-like list artifacts become separators",async()=>{
  const {importLines}=await import("../studio-core.mjs");
  const source="Alex Sample\nQA Engineer\nalex@example.org\nSummary\nQA engineer.\nSkills\nSoftware optimization l Machine learning I Test design\n"+
    ["docs.google.com/a","https://drive.google.com/b","https://www.dropbox.com/c","https://1drv.ms/d","https://firm.sharepoint.com/e","box.com/f"].join("\n");
  const doc=parseCv(source);
  assert.deepEqual(doc.importWarnings,["A private document link was found and left out"]);
  assert.doesNotMatch(importLines(source).join("\n"),/google|dropbox|1drv|sharepoint|box\.com/);
  const skills=doc.sections.find(section=>section.type==="skills").text;
  assert.ok(skills.includes("Software optimization\nMachine learning\nTest design"),skills);
});

const previousApplication="Siemens Graduate Program Germany, Digital Industries Automation - Services";
const oldCv=["Vinay Shetty",previousApplication,"vinay@example.com | +49 151 2345678 | Munich, Germany",
  "Summary","Data engineer building pipelines.","Experience","Data Engineer, Acme, Munich","2021 - 2024",
  "- Built SQL pipelines","Skills","SQL, Python"].join("\n");
const newPosting="Data Engineer - Digital Health Excellence Center\nCompany: EY Consulting GmbH\nBuild SQL and Python data pipelines for digital health services.";

test("CV contact locations take priority and previous application headings are set aside",()=>{
  const parsed=parseCv(oldCv);
  assert.equal(parsed.personal.location,"Munich, Germany");
  assert.equal(parsed.personal.headline,"");
  assert.deepEqual(parsed.previousApplicationLines,[previousApplication]);
  assert.doesNotMatch(resumeText(parsed),/Siemens Graduate Program/);
  const noPlace=oldCv.replace(" | Munich, Germany","");
  assert.equal(parseCv(noPlace).personal.location,"");
  assert.equal(parseCv(noPlace,{headline:{line:1,text:previousApplication}}).personal.headline,"");
  for(const place of ["80331 München","Berlin","Bengaluru, India","Location: Pune"]){
    const cv=noPlace.replace(previousApplication,place+"\n"+previousApplication);
    assert.equal(parseCv(cv).personal.location,place.replace("Location: ",""));
  }
  assert.equal(parseCv(oldCv.replace("Munich, Germany","Acme, Munich")).personal.location,"");
  assert.equal(parseCv(oldCv.replace("Munich, Germany","Riverside, Berlin, North District")).personal.location,"");
  assert.equal(parseCv(oldCv.replace("Munich, Germany","Winnipeg")).personal.location,"Winnipeg");
});

test("a tailored résumé and starter cover letter carry the current job and a verified sender location",()=>{
  for(const cvText of [oldCv,oldCv.replace(" | Munich, Germany","")]){
    const {doc}=buildResume({cvText,jobText:newPosting,preserveAll:true});
    assert.equal(doc.personal.headline,"Data Engineer - Digital Health Excellence Center");
    assert.doesNotMatch(resumeText(doc),/Siemens Graduate Program/);
    const cover=emptyCover();
    cover.sender={...doc.personal};
    cover.language="en-GB";
    cover.date="2026-12-11";
    assert.doesNotMatch(renderCoverHtml(cover),/Siemens/);
    assert.ok(renderCoverHtml(cover).includes(doc.personal.location?"Munich, Germany, 11 December 2026":"11 December 2026"));
    const starter=coverLetterFor(doc,{title:doc.personal.headline,company:"EY Consulting GmbH",description:newPosting});
    assert.match(starter,/EY Consulting GmbH/);
    assert.doesNotMatch(starter,/Siemens/);
  }
  const input=parseCv(oldCv);
  delete input.previousApplicationLines;
  input.personal.location=previousApplication;
  input.personal.headline=previousApplication;
  const reopened=migrateResume(input);
  assert.equal(reopened.personal.location,"");
  assert.equal(reopened.personal.headline,"");
});

test("experience summaries use a neutral duration on build and when reopening a saved résumé",()=>{
  const text="Has overall Four years of diverse experience in ensuring the excellence of digital products. Skills cover software testing across several platforms.";
  const cv=["Sam Example","QA Engineer","Summary",text,"Experience","QA Engineer, Example Co, Berlin","2020 - 2024","• Tested web applications."].join("\n");
  const {doc}=buildResume({cvText:cv,jobText:"QA Engineer\nTest web applications and check software quality across platforms.",preserveAll:true});
  assert.match(doc.summary,/^Four years of diverse experience/);
  const reopened=migrateResume({...doc,summary:text});
  assert.equal(reopened.summary,"Four years of diverse experience in ensuring the excellence of digital products. Skills cover software testing across several platforms.");
});
