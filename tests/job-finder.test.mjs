import test from "node:test";
import assert from "node:assert/strict";
import {parseCv, searchProfileFromCv, jobMatchLevel, listingComparison, listingAtsMatch, displayedAtsReport} from "../studio-core.mjs";
import {jobSourceRun} from "../job-sources.mjs";

const cv=[
  "Alex Adams",
  "ORACLE HEALTHCARE SOFTWARE & DATA ENGINEER",
  "alex@example.invalid | Berlin, Germany",
  "Experience",
  "Data Engineer, Oracle Healthcare, Berlin",
  "Jan 2021 - Jan 2025",
  "- Designed ETL pipelines in Python for 10 teams.",
  "Skills",
  "SQL, Python, Tableau, Docker, Airflow, Kafka"
].join("\n");

test("job search extracts role and skills from the CV and excludes employer names",()=>{
  const result=searchProfileFromCv(cv);
  assert.equal(result.canonicalTitle,"Data Engineer");
  assert.equal(result.location,"Berlin, Germany");
  assert.equal(result.years,4);
  assert.equal(result.level,"Mid");
  assert.equal(result.titles[0],"Data Engineer");
  assert.ok(result.titles.length<=4);
  assert.doesNotMatch([...result.skills,...result.titles].join(" "),/oracle healthcare|alex@/i);
  for(const skill of ["SQL","Airflow","Kafka","Python","ETL"])assert.ok(result.skills.includes(skill),skill);
  const doc=parseCv(cv);
  const experience=doc.sections.find(s=>s.type==="experience");
  experience.items.push({...experience.items[0]});
  assert.equal(searchProfileFromCv(cv,doc).years,4,"concurrent roles count once");
  experience.items=[];
  assert.equal(searchProfileFromCv(cv,doc).level,"","insufficient date information stays unspecified");
});

test("level filters distinguish known seniority, stated years and missing information",()=>{
  for(const [title,level] of [["Sr. Data Analyst","Senior"],["Junior Engineer","Entry"],["Data Lead","Lead"],["Data Engineer",""]])
    assert.equal(jobMatchLevel({title}),level);
  assert.equal(jobMatchLevel({description:"3+ years of professional experience"}),"Mid");
  assert.equal(jobMatchLevel({title:"Analyst",seniority:"Senior / lead"}),"Senior");
});

test("ATS sorting uses the editor score and never estimates from a title or a board stub",()=>{
  const doc=parseCv(cv);
  const job={title:"Data Engineer",company:"Example",location:"Berlin",description:"Build ETL pipelines with Python, SQL, Docker, Airflow, Kafka and Tableau. Maintain deployment scripts."};
  const match=listingAtsMatch(job,doc);
  assert.equal(match.score,displayedAtsReport({...doc,postingCompany:job.company,postingLocation:job.location},
    job.description,{targetTitle:job.title,sourceCv:doc.sourceCv || ""}).score);
  assert.ok(match.matched.some(k=>k.toLowerCase()==="python"));
  assert.equal(listingAtsMatch({...job,description:"Short listing"},doc),null);
  assert.equal(listingAtsMatch({...job,detailId:"12345"},doc),null);
  assert.equal(listingAtsMatch({...job,detailId:"12345",fullText:true},doc).score,match.score);
  assert.equal(listingAtsMatch(job,null),null);
});

test("streaming search publishes a fast source while slower feeds are still pending",async()=>{
  const sources=[];
  const run=jobSourceRun({onJobMatch(){},GOOGLE_JOBS_PROVIDER:"off"},"DE",["data engineer"]);
  let release;
  const slow=new Promise(resolve=>{release=resolve;});
  const search=run.run([
    {name:"greenhouse",fetch:()=>slow},
    {name:"ashby",fetch:async()=>[{title:"Data Engineer"}]},
  ],(source,result)=>{if(result.status==="fulfilled")sources.push(source.name);},()=>sources.length);
  await new Promise(resolve=>setImmediate(resolve));
  try{assert.deepEqual(sources,["ashby"]);}finally{release([]);}
  await search;
  assert.deepEqual(sources,["ashby","greenhouse"]);
});

test("dated roles work beyond the parser's job list without leaking employers and locations",()=>{
  for(const [role,title] of [
    ["Chartered Accountant"],["Senior Director of Operations"],["Electrician"],["Warehouse Associate"],
    ["Physiotherapist"],["Registered Nurse"],["Head of Sales"],["Sales Executive"],["Consultant SAP MM"],
    ["SAP S/4HANA Consultant"],["HR Business Partner","Human Resources Business Partner"],
    ["Chef de projet","Chef de Projet"],["Développeur Java"],["Infirmière"],["Kaufmännische Mitarbeiterin"],
    ["Senior PHP Developer"],["Supply Chain Planner"],["Customer Success Associate"]
  ]){
    const text=["Alex Adams",role,"alex@example.invalid","Experience",role+", North Group, Berlin",
      "Jan 2021 - Jan 2025","- Managed customer requests and records.","Skills","Excel, Inventory management"].join("\n");
    const result=searchProfileFromCv(text);
    assert.equal(result.canonicalTitle,title || role,role);
    assert.doesNotMatch(result.titles.join(" "),/North Group|Berlin|alex@/);
    assert.ok(result.skills.includes("Inventory management"));
  }
  const doc=parseCv(cv);
  doc.sections.find(s=>s.type==="experience").items.push({title:"Registered Nurse",start:"Jan 2014",end:"Jan 2019"});
  const profile=searchProfileFromCv(cv,doc);
  assert.ok(profile.titles.includes("Registered Nurse"));
  assert.ok(!profile.relatedTitles["Data Engineer"].includes("Registered Nurse"));
});

test("exact keyword ranking preserves product names and word boundaries without inflating ATS",()=>{
  const listing={title:"SAP S4HANA Consultant",description:"Bring expertise in SAP MM, JavaScript and C++ for enterprise rollouts and end-to-end testing."};
  const doc=parseCv(cv+"\nSAP S/4HANA, SAP MM, Java, C++, C#, SQL");
  const rated=listingAtsMatch(listing,doc,["SAP S/4HANA","SAP MM","Java","C++","C#","SQL"]);
  assert.equal(rated.exactSkills,3);
  assert.deepEqual(rated.matched.slice(0,3),["SAP S/4HANA","SAP MM","C++"]);
  assert.equal(rated.score,listingAtsMatch(listing,doc).score);
});

test("international searches recognise local titles, accents and abbreviations",async()=>{
  const {searchMatcher,variantsFor}=await import("../dist/server/index.js");
  for(const [code,role,title] of [
    ["US","Registered Nurse","RN - Oncology"],["IN","Human Resources Business Partner","HRBP"],
    ["DE","Warehouse Associate","Lagermitarbeiter (w/m/d)"],["FR","Chef de projet","Project Manager (H/F)"],
    ["ES","Project Manager","Jefe de proyecto"],["FR","Développeur Java","Developpeur Java"],
    ["IN","Software Engineer","SDE II"],["US","Senior Backend Engineer","Sr. Back-end Engineer"],
    ["US","User Interface User Experience Designer","UI/UX Designer"]
  ]){
    const variants=await variantsFor(role,code,{onJobMatch(){}});
    assert.ok(searchMatcher(role.split(" "),variants)({title}),title);
  }
});

test("a new CV only prefills recognised locations and never carries over streets or postcodes",async()=>{
  const {resumeSearchPlace}=await import("../city-picker.mjs");
  for(const [text,country,city] of [
    ["80331 München","germany","Munich"],["Bangalore, India","india","Bengaluru"],
    ["London, United Kingdom","gb","London"],["52 West Street, Seattle, WA 98101","us","Seattle"],
    ["Unknown Road 12, India","india",""],["","germany",""]
  ])assert.deepEqual(resumeSearchPlace(text,"germany"),{country,city},text);
});

const aiCv=[
  "Alex Adams","AI Engineer","alex@example.invalid | Berlin, Germany","Experience",
  "AI Engineer, North Group, Berlin","Jan 2024 - Jan 2025",
  "- Developed machine learning models using PyTorch and TensorFlow.",
  "Skills","LLM, vector search, LangChain, RAG, Python, Docker"
].join("\n");

test("résumé skills expand to related occupations and market queries without sending free text",async()=>{
  const {searchMatcher,variantsFor}=await import("../dist/server/index.js");
  const profile=searchProfileFromCv(aiCv);
  const title=profile.titles[0];
  assert.equal(title,"Artificial Intelligence Engineer");
  assert.ok(profile.autoTitles.includes(title));
  assert.ok(profile.relatedTitles[title].includes("Machine Learning Engineer"));
  assert.ok(profile.relatedTitles[title].includes("Generative AI Engineer"));
  assert.ok(profile.skillSignals.every(s=>/^[a-z]+\d+$/.test(s)));
  for(const market of ["DE","US","IN","FR"]){
    const variants=await variantsFor(title,market,{onJobMatch(){}});
    assert.ok(variants.includes("AI Engineer"));
    assert.ok(variants.includes("Machine Learning Engineer"));
    if(market==="DE")assert.ok(variants.includes("KI Entwickler"));
    const match=searchMatcher(title.split(" "),variants,profile.skillSignals);
    for(const job of ["ML Engineer","AI Developer","AI/ML Engineer","GenAI Engineer","Senior LLM Engineer",
      "MLOps Engineer","KI-Entwickler (m/w/d)","KI-Ingenieur","Ingénieur IA","Junior Machine Learning Engineer"]){
      assert.ok(match({title:job}),job);
    }
    const description="Work on machine learning, PyTorch and TensorFlow for our customers.";
    assert.equal(match({title:"Research Engineer",description}),1);
    assert.equal(match({title:"Research Engineer",description:"Machine learning with Python"}),0);
    for(const unrelated of ["AI Sales Engineer","AI Trainer – Mechanical Engineers","Recruiter – ML Engineer","Sales Engineer","Civil Engineer","Sales Manager"]){
      assert.equal(match({title:unrelated,description}),0,unrelated);
    }
  }
  assert.equal(searchMatcher(title.split(" "),[])({title:"ML Engineer"}),0);
});

test("skill-backed suggestions work without an explicit job title and avoid guessing from generic tools",()=>{
  const skills=value=>searchProfileFromCv("Alex Adams\nalex@example.invalid\nSkills\n"+value);
  for(const [terms,role] of [
    ["Selenium, API testing, Appium","Quality Assurance Engineer"],
    ["Machine learning, PyTorch, TensorFlow","Machine Learning Engineer"],
    ["LangChain, vector search, RAG","Generative AI Engineer"],
    ["Demand planning, inventory management","Supply Chain Planner"],
    ["Journal entries, general ledger","Accountant"],
    ["SAP MM, SAP FI, SAP ECC","SAP Consultant"]
  ]){
    const profile=skills(terms);
    assert.equal(profile.titles[0],role,terms);
    assert.ok(profile.autoTitles.includes(role),role);
  }
  assert.deepEqual(skills("Python, Docker, SQL, Excel").titles,[]);
  const software=searchProfileFromCv(aiCv.replaceAll("AI Engineer","Software Engineer"));
  assert.ok(software.relatedTitles["Software Engineer"].includes("Machine Learning Engineer"));
});

test("job comparisons explain provider skills, keep editor scores and avoid guessing on stubs",()=>{
  const doc=parseCv(cv),job={title:"Data Engineer",skills:["Tableau","TABLEAU","Java","SQL"],description:"Python"};
  assert.equal(listingComparison(job,null),null);
  const partial=listingComparison(job,doc);
  assert.equal(partial.score,null);
  assert.ok(partial.matched.includes("Tableau") && partial.matched.includes("SQL"));
  assert.ok(partial.missing.includes("Java"));
  job.description="Maintain reporting pipelines and improve data quality with finance teams.";
  const match=listingComparison(job,doc,["SQL","Python"]);
  assert.equal(match.score,listingAtsMatch({...job,skills:[]},doc).score);
  assert.equal(match.matched.filter(x=>x.toLowerCase()==="tableau").length,1);
  assert.ok(match.matched.includes("SQL") && !match.matched.includes("Java"));
  assert.ok(match.missing.includes("Java"));
});
