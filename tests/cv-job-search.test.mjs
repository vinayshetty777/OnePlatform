import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {createHash} from "node:crypto";
import {readdirSync,readFileSync} from "node:fs";
import worker from "../dist/server/index.js";
import {searchProfileFromCv,jobMatch} from "../studio-core.mjs";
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
  assert.equal(searchProfileFromCv("Alex Morgan\nData Engineer\nSkills\nSQL and Python").level,"Entry");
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
    method,headers:{cookie:"__Host-role-desk-session="+hash("session-"+user),origin,"content-type":"application/json","X-Data-Role-Desk":"session"},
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
    core:{jobMatch,jobMatchLevel:()=> "Mid",sameJobKey:(title,company)=>title+"|"+company},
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
