import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {createHash} from "node:crypto";
import {readdirSync,readFileSync} from "node:fs";
import worker from "../dist/server/index.js";
import {searchProfileFromCv,jobMatch,cvSearchTitle,withinJobSearchWindow} from "../studio-core.mjs";
import {runCvSearch} from "../cv-job-search.mjs";

const cv=`Alex Morgan
Platform Developer
alex@example.invalid | Bengaluru, India
Summary
Data engineer building analytics pipelines.
Experience
Data Engineer
Acme | Jan 2020 – Dec 2023
Built SQL and Python data pipelines and orchestrated them with Airflow.
Skills
SQL, Python
Languages
Deutsch C1`;
const compoundTitleCv=`Alex Morgan
ORACLE HEALTHCARE SOFTWARE & DATA ENGINEER
alex@example.invalid
Skills
Databricks – Unity Catalog, Notebooks, Databricks Dev Toolkit (MCP server, VS Code extension)
Cloud and Big Data – Apache Spark, Delta Lake, Kafka
Orchestration: Azure Data Factory, Python, SQL, SQL
Oracle Healthcare, Bengaluru – Mar 2020 to Apr 2023 (38 months)
Product: Patient Scheduling Platform
Experience
ORACLE HEALTHCARE SOFTWARE & DATA ENGINEER
Oracle Healthcare | Mar 2020 – Apr 2023
Built Delta Lake pipelines with Kafka and Azure Data Factory.
Processed events using Apache Spark and Unity Catalog.`;

const job=(skills=["SQL","Python","Airflow","dbt"])=>({title:"Data Engineer",skills,
  description:"Maintain data pipelines using "+skills.join(", ")+".",posted:new Date().toISOString()});

test("CV search prefers the recent role, counts four years, and detects tools and German proficiency",()=>{
  const profile=searchProfileFromCv(cv);
  assert.equal(profile.titles[0],"Data Engineer");
  assert.ok(profile.titles.includes("Platform Developer"));
  assert.equal(profile.level,"Mid");
  assert.equal(profile.years,4);
  assert.deepEqual(new Set(profile.skills),new Set(["SQL","Python","Airflow"]));
  assert.deepEqual(profile.languages,[{name:"Deutsch",level:"C1",code:"de"}]);
  assert.equal(profile.location,"Bengaluru, India");
  const undated=searchProfileFromCv("Alex Morgan\nData Engineer\nSkills\nSQL and Python");
  assert.equal(undated.level,"");
  assert.equal(undated.years,null);
});

test("CV search extracts a canonical occupation and ranks whole skills without wrapping brackets",()=>{
  const profile=searchProfileFromCv(compoundTitleCv);
  assert.deepEqual(profile.titles,["Data Engineer","Big Data Engineer","Databricks Engineer","Azure Data Engineer"]);
  assert.equal(profile.canonicalTitle,"Data Engineer");
  assert.equal(profile.level,"Mid");
  assert.equal(profile.years,3);
  assert.equal(cvSearchTitle("Acme Research | senior data engineer",["Acme Research"]),"Senior Data Engineer");
  assert.ok(cvSearchTitle("Lead Regional Cloud Platform Site Reliability Engineer").split(" ").length<=5);
  for(const skill of ["Unity Catalog","Apache Spark","Delta Lake","Kafka","Azure Data Factory",
    "Databricks Dev Toolkit MCP server, VS Code extension"])assert.ok(profile.skills.includes(skill),skill);
  assert.equal(profile.skills.filter(skill=>skill==="SQL").length,1);
  assert.ok(!profile.skills.includes("Oracle Healthcare"));
  assert.ok(!profile.skills.includes("Patient Scheduling Platform"));
  assert.ok(profile.skills.every(skill=>!/[()[\]]/.test(skill)));
  assert.equal(searchProfileFromCv(compoundTitleCv.replaceAll(/Mar 2020/gi,"May 2022")).level,"Entry");
});

test("CV search adds separate roles, counts overlapping dates once, and applies the 2, 5 and 8 year boundaries",()=>{
  const profileFor=(firstEnd,secondStart,secondEnd)=>searchProfileFromCv(`Alex Morgan
Data Engineer
Experience
Data Engineer
Acme | Jan 2015 – ${firstEnd}
Built Python pipelines.
Data Engineer
Example Labs | ${secondStart} – ${secondEnd}
Maintained SQL integrations.`);
  assert.equal(profileFor("Jun 2016","Mar 2016","Nov 2016").level,"Entry");
  assert.equal(profileFor("Jun 2016","Mar 2016","Dec 2016").level,"Mid");
  assert.equal(profileFor("Dec 2016","Jan 2018","Dec 2020").level,"Senior");
  assert.equal(profileFor("Dec 2018","Jul 2018","Dec 2022").level,"Lead");
});

test("saved profiles keep edited chips and discard employment metadata",()=>{
  const current=searchProfileFromCv(compoundTitleCv,{
    revision:2, titles:["Analytics Engineer"],canonicalTitle:"Analytics Engineer",years:3,level:"Senior",
    skills:["Oracle Healthcare","Patient Scheduling Platform","Python","Snowflake"],
  });
  assert.equal(current.level,"Senior");
  assert.deepEqual(current.titles,["Analytics Engineer"]);
  assert.deepEqual(current.skills,["Python","Snowflake"]);
  const undated=searchProfileFromCv("Alex Morgan\nData Engineer\nSkills\nSQL",{
    revision:2,titles:["Data Engineer"],years:0,level:"Entry",skills:["SQL"],
  });
  assert.equal(undated.level,"");
  assert.equal(undated.years,null);
});

test("server match scoring explains supported skills, missing skills and required languages",()=>{
  const profile=searchProfileFromCv(cv);
  const recent=job(),match=jobMatch(recent,profile,cv);
  assert.ok(match.score>75);
  assert.deepEqual(match.missing,["dbt"]);
  assert.deepEqual(match.matched,["SQL","Python","Airflow"]);
  const nurse={title:"Registered Nurse",description:"Assess patients and provide clinical care.",skills:["Patient care"],posted:recent.posted};
  assert.ok(jobMatch(nurse,profile,cv).score<20);
  const german={...recent,description:recent.description+" Fluent German required."};
  const limited=jobMatch(german,{...profile,languages:[]},cv.replace("Deutsch C1",""));
  assert.equal(jobMatch(german,profile,cv).score-limited.score,10);
  assert.ok(limited.reasons.some(reason=>reason.includes("German")));
});

const hash=text=>createHash("sha256").update(text).digest("hex");
function setup(t){
  const db=new DatabaseSync(":memory:");
  t.after(()=>db.close());
  for(const name of readdirSync(new URL("../drizzle/",import.meta.url)).filter(file=>file.endsWith(".sql")).sort())
    db.exec(readFileSync(new URL("../drizzle/"+name,import.meta.url),"utf8"));
  const DB={prepare(sql){const stmt=db.prepare(sql);return {bind:(...args)=>({
    first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)}),run:()=>stmt.run(...args),
  })};},batch:statements=>statements.map(statement=>statement.run())};
  const env={DB,SEARCHAPI_API_KEY:"fixture",GOOGLE_JOBS_PROVIDER:"searchapi",SEARCHAPI_MAX_PAGES:"1",
    ARBEITNOW_ENABLED:"0",REMOTIVE_ENABLED:"0",BUNDESAGENTUR_ENABLED:"0",ATS_BOARDS_PER_SEARCH:"2"};
  for(const user of ["pro","free"]){
    db.prepare("INSERT INTO accounts(user_id,display_name,country) VALUES(?,?,'gb')").run(user,user);
    db.prepare("INSERT INTO email_sessions VALUES(?,?,unixepoch()+3600)").run(hash(hash("session-"+user)),user);
  }
  db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) VALUES(?,?,'GB',1,1499,'GBP',?,?)")
    .run("test",hash("pro"),Date.now(),Date.now());
  const request=(user,path,body,origin="https://cv-search.example",method=body?"POST":"GET")=>worker.fetch(new Request("https://cv-search.example"+path,{
    method,headers:{cookie:"__Host-role-desk-session="+hash("session-"+user),origin,"content-type":"application/json","X-Data-Role-Desk":"session","X-Workspace-Account":hash(user)},
    body:body?JSON.stringify(body):undefined}),env);
  return {db,DB,env,request};
}

test("CV endpoint searches at most five roles, deduplicates, sorts, and reuses a 12-hour shared paid cache",async t=>{
  const {request,db}=setup(t);
  const calls=[];
  t.mock.method(globalThis,"fetch",async raw=>{
    const url=new URL(raw);
    if(url.hostname==="www.searchapi.io"){
      calls.push(url.searchParams.get("q"));
      return Response.json({jobs:[
        {title:"Data Engineer",company_name:"Duplicate",location:"London, United Kingdom",description:"SQL and Python required.",
          apply_links:[{link:"https://duplicate.example/paid"}]},
        {title:"Data Engineer",company_name:"Strong fit",location:"London, United Kingdom",description:"SQL, Python and Airflow.",
          apply_links:[{link:"https://employer.example/strong"}]},
      ]});
    }
    if(url.hostname==="boards-api.greenhouse.io" && url.pathname.includes("/stripe/"))return Response.json({jobs:[
      {title:"Data Engineer",company_name:"Duplicate",location:{name:"London, United Kingdom"},absolute_url:"https://duplicate.example/direct",content:"SAP and Excel"},
      ...["First","Second","Third","Fourth"].map(name=>({title:"Data Engineer",company_name:name,location:{name:"London, United Kingdom"},
        absolute_url:"https://employer.example/"+name,content:"Python and Airflow"})),
    ]});
    return Response.json(url.hostname==="api.lever.co"?[]:url.hostname==="api.smartrecruiters.com"?{content:[],totalFound:0}:{jobs:[]});
  });
  const filters={country:"gb",cities:["London"],days:"30"};
  const initial=await (await request("pro","/api/jobs/cv-profile",{cvText:cv,filters})).json();
  assert.ok(initial.search,JSON.stringify(initial));
  assert.equal(initial.search.profile.titles[0],"Data Engineer");
  assert.ok(!Object.hasOwn(initial.search,"cvText"));
  const titles=["Data Engineer","Data Analyst","Data Scientist","ML Engineer","QA Engineer","Product Manager"];
  const edited=await (await request("pro","/api/jobs/cv-profile",{profile:{...initial.search.profile,titles}})).json();
  assert.equal(edited.search.profile.titles.length,5);
  assert.equal((await request("pro","/api/jobs/from-cv",{filters},"https://other.invalid")).status,403);
  const first=await (await request("pro","/api/jobs/from-cv",{filters})).json();
  assert.ok(first.jobs.length>=5,JSON.stringify(first));
  assert.equal(first.jobs.filter(row=>row.company==="Duplicate").length,1);
  assert.deepEqual(first.jobs.map(row=>row.cvMatch.score),first.jobs.map(row=>row.cvMatch.score).sort((a,b)=>b-a));
  assert.ok(calls.length>0);
  assert.ok(calls.every(query=>!query.toLowerCase().includes("product manager")),calls.join(","));
  const lifetime=db.prepare("SELECT max(expires_at-unixepoch()) AS seconds FROM job_paid_cache").get().seconds;
  assert.ok(lifetime>43100 && lifetime<=43200);
  const before=calls.length;
  const second=await (await request("pro","/api/jobs/from-cv",{filters})).json();
  assert.equal(second.total,first.total);
  assert.equal(calls.length,before);
  assert.equal((await request("free","/api/jobs/from-cv",{filters})).status,402);
  assert.equal((await request("free","/api/jobs/cv-profile")).status,402);
  await request("pro","/api/profile/details",{profile:{headline:"Changed account profile"}},"https://cv-search.example","PUT");
  assert.equal(JSON.parse(db.prepare("SELECT body FROM job_profiles WHERE account_key=?").get(hash("pro")).body).search.cvText,cv);
  const app=await (await request("pro","/api/application",{title:"Data Engineer",company:"Strong fit",
    url:"https://employer.example/strong",description:"Build pipelines using SQL and Python",fromCv:true,saveToTracker:true})).json();
  const project=await (await request("pro","/api/resume-projects?name="+encodeURIComponent(app.project))).json();
  assert.equal(project.cv,cv);
  const tracker=await (await request("pro","/api/application?view=activity")).json();
  assert.equal(tracker.applications[0].status,"Saved");
});

test("the free teaser returns only three full jobs and does not call paid providers",async t=>{
  const {env,request,db}=setup(t);
  env.CV_SEARCH_FREE_TEASER="1";
  let paid=0;
  t.mock.method(globalThis,"fetch",async raw=>{
    const url=new URL(raw);
    if(url.hostname==="www.searchapi.io" || url.hostname.includes("rapidapi"))paid++;
    if(url.hostname==="boards-api.greenhouse.io" && url.pathname.includes("/stripe/"))return Response.json({jobs:
      [1,2,3,4,5].map(id=>({title:"Data Engineer",company_name:"Company "+id,location:{name:"London, United Kingdom"},
        absolute_url:"https://example.invalid/free/"+id,content:"SQL and Python data pipelines"}))});
    return Response.json(url.hostname==="api.lever.co"?[]:url.hostname==="api.smartrecruiters.com"?{content:[],totalFound:0}:{jobs:[]});
  });
  const filters={country:"gb",cities:["London"]};
  assert.equal((await request("free","/jobs")).status,302);
  await request("free","/api/jobs/cv-profile",{cvText:cv,filters,profile:{titles:["Data Engineer"],skills:["SQL"],level:"Mid"}});
  const response=await request("free","/api/jobs/from-cv",{filters});
  assert.equal(response.status,200);
  const result=await response.json();
  assert.equal(result.jobs.length,3,JSON.stringify(result));
  assert.equal(result.total,5);
  assert.equal(result.locked,2);
  assert.equal(result.next,null);
  assert.equal(paid,0);
  const exported=await (await request("free","/api/profile/export")).json();
  assert.equal(exported.profile.search.cvText,cv);
  db.prepare("INSERT INTO cv_job_search_pages VALUES('expires-with-account',?,unixepoch()+500,'{}')").run(hash("free"));
  const deletion=await request("free","/api/profile/delete",{confirm:"DELETE"});
  assert.equal(deletion.status,200);
  assert.equal(db.prepare("SELECT count(*) AS n FROM job_profiles WHERE account_key=?").get(hash("free")).n,0);
  assert.equal(db.prepare("SELECT count(*) AS n FROM cv_job_search_pages WHERE account_key=?").get(hash("free")).n,0);
});

test("CV continuation stops at 60 and resumes the remainder of the same provider page without duplicates",async t=>{
  const {DB}=setup(t),key="cursor-fixture",built={cvHash:"hash",cvText:cv,profile:searchProfileFromCv(cv),updatedAt:1};
  built.profile.titles=["Data Engineer"];
  const runner={db:DB,key,search:built,filters:{country:"gb",cities:["London"]},free:false,
    core:{jobMatch,cvSearchTitle,withinJobSearchWindow,jobMatchLevel:()=> "Mid",sameJobKey:(title,company)=>title+"|"+company},
    fetchPage:async()=>({jobs:Array.from({length:65},(_,i)=>({...job(),company:"Company "+i,location:"London",url:"https://example.invalid/"+i}))})};
  const first=await runCvSearch(runner);
  assert.equal(first.jobs.length,60);
  assert.ok(first.next);
  const next=await runCvSearch({...runner,after:first.next});
  assert.equal(next.jobs.length,5);
  assert.equal(next.total,65);
  assert.equal(new Set([...first.jobs,...next.jobs].map(result=>result.url)).size,65);
  assert.equal((await runCvSearch({...runner,key:"different",after:first.next})).status,410);
});

test("CV fallback retains the requested 24 hours even if the provider returns old jobs",async t=>{
  const {DB}=setup(t), profile=searchProfileFromCv(compoundTitleCv);
  const filters={country:"germany",area:"city",cities:["Berlin"],days:"1",remote:false};
  const calls=[];
  const result=await runCvSearch({db:DB,key:"rolling-day",search:{cvHash:"fixture",updatedAt:2,cvText:compoundTitleCv,profile},filters,
    core:{jobMatch,cvSearchTitle,withinJobSearchWindow,sameJobKey:(title,company)=>title+"|"+company},
    fetchPage:async(position,options)=>{
      calls.push(options.days);
      return {jobs:(position.exact?[1,25]:[25]).map(hours=>({...job(),company:"Org "+hours,
        posted:new Date(Date.now()-hours*3600000).toISOString(),url:"https://openings.example/"+hours}))};
    }});
  assert.equal(result.similar,true);
  assert.deepEqual([...new Set(calls)],["1"]);
  assert.deepEqual(result.jobs.map(x=>x.company),["Org 1"]);
});

test("an empty CV search retries only the canonical title country-wide and keeps that scope on continuation",async t=>{
  const {DB}=setup(t);
  const profile=searchProfileFromCv(compoundTitleCv);
  const filters={country:"germany",area:"city",cities:["Berlin"],days:"7",remote:false};
  const calls=[];
  const fetchPage=async (position,options)=>{
    calls.push({position,options});
    if(!position.exact)return {jobs:[],providers:["Fixtures"]};
    const jobs=Array.from({length:64},(_,i)=>({...job(),title:"Data Engineer",company:"Employer "+i,
      location:"Germany",url:"https://openings.example/"+i}));
    return {jobs,providers:["Fixtures"]};
  };
  const runner={db:DB,key:"canonical-retry",search:{cvHash:"fixture",updatedAt:2,cvText:compoundTitleCv,profile},filters,
    core:{jobMatch,cvSearchTitle,withinJobSearchWindow,jobMatchLevel:()=> "Mid",sameJobKey:(title,company)=>title+"|"+company},fetchPage};
  const first=await runCvSearch(runner);
  assert.equal(first.similar,true);
  assert.equal(first.jobs.length,60);
  assert.deepEqual(calls.slice(0,4).map(({position})=>position.role),profile.titles);
  assert.equal(calls[4].position.role,"Data Engineer");
  assert.deepEqual(calls[4].options,{...filters,area:"country",cities:[],remote:true});
  assert.equal(first.total,60);
  const second=await runCvSearch({...runner,after:first.next});
  assert.equal(second.similar,true);
  assert.equal(second.jobs.length,4);
  assert.equal(second.total,64);
  assert.equal(calls[5].options.area,"country");
  assert.equal(calls[5].position.exact,true);
});

test("CV search ignores project, university and internship lines when choosing roles",()=>{
  const mlCv=`Sam Rivera
Artificial Intelligence Engineer
sam@example.invalid | Berlin, Germany
Experience
Privacy-Preserving Recommendation System, SRH Berlin
SRH Berlin University | Oct 2024 – Mar 2025
Built a federated recommendation model with FAISS and drift monitoring in Evidently.
Research Intern
Fraunhofer Institute | Apr 2023 – Sep 2023
Trained TensorFlow CNN classifiers and tracked experiments in MLflow.
Skills
Python, FastAPI, Docker, MLflow, Azure, scikit-learn`;
  const profile=searchProfileFromCv(mlCv);
  assert.equal(profile.canonicalTitle,"Artificial Intelligence Engineer");
  assert.ok(profile.titles.includes("Machine Learning Engineer"),profile.titles.join(", "));
  assert.ok(profile.titles.includes("MLOps Engineer"),profile.titles.join(", "));
  assert.ok(!profile.titles.some(title=>/privacy|srh|berlin|recommendation/i.test(title)),profile.titles.join(", "));
  assert.ok(!profile.titles.some(title=>/intern/i.test(title)),profile.titles.join(", "));
  assert.equal(profile.revision,4);
});

test("an internship stays searchable when it is the only role on the CV",()=>{
  const profile=searchProfileFromCv(`Kim Lee
kim@example.invalid
Experience
Data Science Intern
Acme | Jan 2024 – Jun 2024
Built Python models for churn.
Skills
Python, SQL`);
  assert.match(profile.titles.join(" "),/Intern/);
});

test("one registered job search uses normal paid coverage, limits the response and survives races and refresh",async t=>{
  const {db,env,request}=setup(t);
  env.FREE_JOB_SEARCH="1";
  env.GOOGLE_JOBS_ALWAYS="1";
  const path="/api/jobs/free",origin="https://cv-search.example";
  let calls=0,paid=0;
  t.mock.method(globalThis,"fetch",async raw=>{
    const url=new URL(raw);
    calls++;
    if(url.hostname==="www.searchapi.io"){
      paid++;
      return Response.json({jobs:Array.from({length:11},(_,n)=>({title:"Data Engineer",company_name:"Test"+n,location:"London, United Kingdom",
        description:"Build reliable data pipelines using SQL, Spark and Python for reporting.",apply_links:[{link:"https://employer.example/job/"+n}]}))});
    }
    return Response.json(url.hostname==="api.lever.co"?[]:url.hostname==="api.smartrecruiters.com"?{content:[],totalFound:0}:{jobs:[]});
  });
  const input={query:"country=gb&role=Data+Engineer&location=London&days="};
  assert.equal((await request("free","/jobs")).status,302);
  assert.match(await (await request("free","/gb")).text(),/data-free-search="1"/);
  assert.equal((await request("free","/api/jobs?"+input.query)).status,402);
  assert.equal((await request("free","/api/jobs/from-cv",{})).status,402);
  assert.equal((await request("free",path,input,"https://other.invalid")).status,403);
  for(const query of [input.query+"&after=cursor",input.query+"&more=1","country=gb&role=a@b.com","country=gb&role="])
    assert.equal((await request("free",path,{query})).status,400);
  const empty=await request("free",path,{query:"country=gb&role=Nurse&location=London&days="});
  assert.equal(empty.status,200);
  assert.deepEqual((await empty.json()).jobs,[]);
  assert.equal((await (await request("free",path)).json()).used,false);
  const before=paid;
  const responses=await Promise.all([request("free",path,input),request("free",path,input)]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,429]);
  const result=await responses.find(r=>r.ok).json();
  assert.equal(result.jobs.length,5,JSON.stringify(result).slice(0,200));
  assert.equal(result.next,null);
  assert.equal(result.widerJobs,undefined);
  assert.ok(paid>before);
  const checkpoint=calls;
  const replay=await (await request("free",path)).json();
  assert.deepEqual(replay.saved.jobs,result.jobs);
  const denied=await request("free",path,{query:"country=us&role=Engineer"});
  assert.equal(denied.status,402);
  assert.equal((await denied.json()).url,"/plans");
  assert.equal(calls,checkpoint);
  const exported=await (await request("free","/api/profile/export")).json();
  assert.equal(exported.freeJobSearch[0].body.jobs.length,5);
  db.exec("UPDATE free_job_searches SET used_at=unixepoch()-21601");
  assert.deepEqual(await (await request("free",path)).json(),{used:true});
  assert.equal((await request("free",path,input)).status,402);
  assert.equal((await request("free","/api/profile/delete",{confirm:"DELETE"})).status,200);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM free_job_searches").get().n,0);
});
