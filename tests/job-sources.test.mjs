import test from "node:test";
import assert from "node:assert/strict";
import {jobSearchResponse} from "../dist/server/index.js";
import {jobSourceDb} from "./job-source-fixture.mjs";
import {jobSourceRun,logDailyJobSources} from "../job-sources.mjs";

const setup=t=>({env:{DB:jobSourceDb(t).DB,REMOTIVE_ENABLED:"0",ARBEITNOW_ENABLED:"0",BUNDESAGENTUR_ENABLED:"0"}});
async function lookup(env,country="GB",role="Data Analyst",location="London",more=false,after){
  const url=new URL("https://source-test.example/api/jobs");
  url.search=new URLSearchParams({country,role,location,variants:"",...(after && {after}),...(more && {more:"1"})});
  const response=await jobSearchResponse(new Request(url),env,null,url);
  assert.equal(response.status,200);
  return response.json();
}
const match=(id,city="London",role="Data Analyst")=>({title:role,company_name:"Employer "+id,location:city,
  description:"Help reporting teams",apply_links:[{link:"https://openings.example/"+id}]});
const emptyBoard=url=>Response.json(url.hostname==="api.lever.co"?[]:url.hostname==="api.smartrecruiters.com"?{content:[],totalFound:0}:{jobs:[]});

test("free results clear the threshold before paid calls, and Load more only calls the selected Google provider",async t=>{
  const {env}=setup(t);
  Object.assign(env,{SEARCHAPI_API_KEY:"fixture",JSEARCH_API_KEY:"fixture",PAID_MIN_FREE_RESULTS:"2"});
  const order=[];
  t.mock.method(globalThis,"fetch",async raw=>{
    const url=new URL(raw);
    if(url.hostname==="boards-api.greenhouse.io" && url.pathname.includes("/stripe/")){
      await new Promise(resolve=>setTimeout(resolve,10));
      order.push("free complete");
      return Response.json({jobs:[1,2].map(id=>({title:"Data Analyst",company_name:"Free "+id,location:{name:"London, United Kingdom"},
        absolute_url:"https://employer.example/"+id,content:"Reporting work"}))});
    }
    if(url.hostname==="www.searchapi.io"){order.push("searchapi");return Response.json({jobs:[match(3)]});}
    if(url.hostname.includes("rapidapi")){order.push("jsearch");return Response.json({data:[]});}
    return emptyBoard(url);
  });
  const first=await lookup(env);
  assert.deepEqual(order,["free complete"]);
  assert.ok(first.next);
  assert.match(first.warnings.join(" "),/free results met the target/);
  assert.match(first.warnings.join(" "),/Reed skipped: missing REED_API_KEY/);
  const more=await lookup(env,"GB","Data Analyst","London",true,first.next);
  assert.deepEqual(order,["free complete","searchapi"]);
  assert.equal(more.sourceMetrics.googleJobs.calls,1);
  assert.ok(more.jobs.some(job=>job.url==="https://openings.example/3"));
});

test("paid cache is shared, budgets cap actual calls, and account limits leave capacity for other accounts",async t=>{
  const {env}=setup(t);
  Object.assign(env,{SEARCHAPI_API_KEY:"fixture",SEARCHAPI_DAILY_CALLS:"5",SEARCHAPI_MONTHLY_CALLS:"2",
    PAID_USER_DAILY_CALLS:"1",SEARCHAPI_PRICE_PER_CALL:"0.015"});
  let calls=0;
  t.mock.method(globalThis,"fetch",async raw=>{
    const url=new URL(raw);
    if(url.hostname==="www.searchapi.io"){
      calls++;
      const role=url.searchParams.get("q").split(" in ")[0];
      return Response.json({jobs:[match(calls,"London",role)]});
    }
    return emptyBoard(url);
  });
  const alice={...env,jobAccount:"alice"},bob={...env,jobAccount:"bob"};
  const first=await lookup(alice);
  assert.equal(first.sourceMetrics.googleJobs.estimatedCostEur,.015);
  const cached=await lookup(bob,"GB","data analyst","LONDON");
  assert.equal(cached.sourceMetrics.googleJobs.cacheHits,1);
  assert.equal(cached.sourceMetrics.googleJobs.calls,0);
  const perUser=await lookup(alice,"GB","Product Analyst");
  assert.match(perUser.warnings.join(" "),/Google Jobs paused: your daily paid-call limit reached/);
  await lookup(bob,"GB","Product Analyst");
  const month=await lookup({...env,jobAccount:"carol"},"GB","Finance Analyst");
  assert.match(month.warnings.join(" "),/Google Jobs paused: monthly budget reached/);
  assert.equal(calls,2);
  assert.equal(month.failed,0);
});

test("an upstream monthly quota pauses the configured provider for other queries without a retry",async t=>{
  const {env}=setup(t);
  env.SEARCHAPI_API_KEY="fixture";
  let calls=0;
  t.mock.method(globalThis,"fetch",async raw=>{
    const url=new URL(raw);
    if(url.hostname!=="www.searchapi.io")return emptyBoard(url);
    calls++;
    return Response.json({error:"You have used all of the searches for the month."},{status:429});
  });
  for(const role of ["Data Analyst","Data Analyst","Finance Analyst"]){
    const result=await lookup(env,"GB",role);
    assert.match(result.warnings.join(" "),/Google Jobs paused: provider monthly quota reached/);
  }
  assert.equal(calls,1);
});

test("a budget-paused SearchApi search uses JSearch once and records the fallback",async t=>{
  const {env}=setup(t);
  Object.assign(env,{SEARCHAPI_API_KEY:"fixture",JSEARCH_API_KEY:"ak_fixture",SEARCHAPI_MONTHLY_CALLS:"0"});
  const calls=[];
  t.mock.method(globalThis,"fetch",async raw=>{
    const url=new URL(raw);
    if(url.hostname==="www.searchapi.io"){calls.push("SearchApi");return Response.json({jobs:[]});}
    if(url.hostname==="api.openwebninja.com"){
      calls.push("JSearch");
      return Response.json({data:{jobs:[{job_title:"QA Engineer (m/w/d)",employer_name:"Example",job_city:"Berlin",job_country:"DE",
        job_location:"Berlin",job_apply_link:"https://openings.example/qa"}]}});
    }
    return emptyBoard(url);
  });
  const result=await lookup(env,"DE","QA Engineer","Berlin");
  assert.deepEqual(calls,["JSearch"]);
  assert.equal(result.sourceMetrics.regionalBoards.calls,0);
  assert.match(result.warnings.join(" "),/Google Jobs paused: monthly budget reached/);
  assert.match(result.warnings.join(" "),/JSearch used as fallback/);
  assert.equal(result.jobs[0]?.source,"JSearch");
});

test("SearchApi is used only after the selected JSearch request fails",async t=>{
  const {env}=setup(t);
  Object.assign(env,{GOOGLE_JOBS_PROVIDER:"jsearch",SEARCHAPI_API_KEY:"fixture",JSEARCH_API_KEY:"ak_fixture"});
  const calls=[];
  t.mock.method(globalThis,"fetch",async raw=>{
    const url=new URL(raw);
    if(url.hostname==="api.openwebninja.com"){calls.push("JSearch");return Response.json({},{status:503});}
    if(url.hostname==="www.searchapi.io"){calls.push("SearchApi");return Response.json({jobs:[match(5)]});}
    return emptyBoard(url);
  });
  const result=await lookup(env);
  assert.deepEqual(calls,["JSearch","JSearch","SearchApi"]);
  assert.ok(result.providers.includes("Google Jobs via SearchApi"));
  assert.match(result.warnings.join(" "),/Google Jobs via SearchApi used as fallback/);
});

test("the recorded public Arbeitnow Berlin page returns its data-engineering listing",async t=>{
  const {env}=setup(t);
  Object.assign(env,{GOOGLE_JOBS_PROVIDER:"off",ARBEITNOW_ENABLED:"1"});
  // Minimal public page record, captured 2026-12-10. Job prose is omitted.
  const recorded={title:"Senior Data Engineer (m/w/d) – Schwerpunkt Databricks",company_name:"Windhoff Group",
    location:"Berlin",created_at:1796914861,remote:true,
    url:"https://www.arbeitnow.com/jobs/companies/windhoff-group/senior-data-engineer-schwerpunkt-databricks-berlin-185913"};
  t.mock.method(globalThis,"fetch",async raw=>{
    const url=new URL(raw);
    if(url.hostname==="www.arbeitnow.com")return Response.json({data:[recorded],links:{next:null}});
    return emptyBoard(url);
  });
  const result=await lookup(env,"DE","Data engineer","Berlin");
  assert.ok(result.jobs.some(job=>job.title===recorded.title && job.location==="Berlin" && job.source==="Arbeitnow"));
  assert.equal(result.diagnostics.arbeitnow.matched,1);
  assert.equal(result.diagnostics.arbeitnow.role,0);
});

test("Jooble, Adzuna, Reed and France Travail paginate and retain provider attribution",async t=>{
  const {env}=setup(t);
  Object.assign(env,{GOOGLE_JOBS_PROVIDER:"off",JOOBLE_API_KEY:"jooble-fixture",JOOBLE_API_MARKET:"GB",
    ADZUNA_APP_ID:"adzuna-id",ADZUNA_APP_KEY:"adzuna-key",REED_API_KEY:"reed-fixture",
    FRANCE_TRAVAIL_CLIENT_ID:"fr-fixture",FRANCE_TRAVAIL_CLIENT_SECRET:"fr-secret"});
  const pages={jooble:[],adzuna:[],reed:[],france:[]};
  let tokens=0;
  const date=new Date().toISOString();
  t.mock.method(globalThis,"fetch",async(raw,options)=>{
    const url=new URL(raw);
    if(url.hostname==="uk.jooble.org"){
      assert.equal(url.pathname,"/api/jooble-fixture");
      const {page,ResultOnPage}=JSON.parse(options.body);pages.jooble.push(page);
      return Response.json({totalCount:51,jobs:Array.from({length:page===1?ResultOnPage:1},(_,i)=>({
        title:"Data Analyst",company:"Jooble "+page+"-"+i,location:"London, United Kingdom",snippet:"Reporting",
        link:"https://uk.jooble.org/jdp/"+page+"-"+i+"?track=fixture"}))});
    }
    if(url.hostname==="api.adzuna.com"){
      const page=Number(url.pathname.split("/").at(-1));pages.adzuna.push(page);
      const gb=url.pathname.includes("/gb/");
      return Response.json({count:gb?51:0,results:gb?Array.from({length:page===1?50:1},(_,i)=>({
        title:"Data Analyst",company:{display_name:"Adzuna "+page+"-"+i},location:{display_name:"London",area:["UK","London"]},
        created:date,description:"Reporting",redirect_url:"https://www.adzuna.co.uk/land/"+page+"-"+i+"?tracking=fixture"})):[]});
    }
    if(url.hostname==="www.reed.co.uk"){
      assert.equal(options.headers.Authorization,"Basic "+btoa("reed-fixture:"));
      const skip=Number(url.searchParams.get("resultsToSkip"));pages.reed.push(skip);
      return Response.json({totalResults:51,results:Array.from({length:skip?1:50},(_,i)=>({
        jobTitle:"Data Analyst",employerName:"Reed "+skip+"-"+i,locationName:"London",jobDescription:"Reporting",
        jobUrl:"https://www.reed.co.uk/jobs/job/"+skip+"-"+i}))});
    }
    if(url.hostname==="entreprise.francetravail.fr"){
      tokens++;assert.equal(options.body.get("grant_type"),"client_credentials");
      assert.equal(options.body.get("scope"),"api_offresdemploiv2 o2dsoffre");
      return Response.json({access_token:"fr-token",expires_in:3600});
    }
    if(url.hostname==="geo.api.gouv.fr")return Response.json([{nom:"Paris",code:"75056"}]);
    if(url.hostname==="api.francetravail.io"){
      assert.equal(options.headers.Authorization,"Bearer fr-token");
      assert.equal(url.searchParams.get("commune"),"75056");
      const range=url.searchParams.get("range");pages.france.push(range);
      return Response.json({resultats:Array.from({length:range==="0-49"?50:1},(_,i)=>({
        id:range+"-"+i,intitule:"Data Analyst",description:"Reporting",entreprise:{nom:"France "+range+"-"+i},
        lieuTravail:{libelle:"Paris"},dateCreation:date,origineOffre:{urlOrigine:"https://candidat.francetravail.fr/offres/"+range+"-"+i}}))});
    }
    return emptyBoard(url);
  });
  const gb=await lookup(env);
  for(const [label,pattern] of [["Jooble",/track=fixture/],["Adzuna",/tracking=fixture/],["Reed",/reed\.co\.uk/]]){
    const job=gb.jobs.find(job=>job.source===label);
    assert.equal(job?.attribution?.label,label);assert.match(job.url,pattern);
  }
  assert.deepEqual(pages.jooble,[1,2]);assert.deepEqual(pages.adzuna,[1,2]);assert.deepEqual(pages.reed,[0,50]);
  const fr=await lookup(env,"FR","Data Analyst","Paris");
  assert.ok(fr.jobs.some(job=>job.attribution?.label==="France Travail"));
  await lookup(env,"FR","Reporting Analyst","Paris");
  assert.equal(tokens,1);
  assert.deepEqual(pages.france,["0-49","50-99","0-49","50-99"]);
});

test("daily statistics log a deduplicated jobs-per-euro rollup once",async t=>{
  const {DB,sqlite}=jobSourceDb(t);
  const run=jobSourceRun({DB,SEARCHAPI_API_KEY:"fixture",SEARCHAPI_PRICE_PER_CALL:"0.02"},"GB",["rollup"]);
  await run.run([{name:"googleJobs",fetch:(_,track)=>track(async()=>[])}],()=>{},()=>0);
  run.matched("googleJobs","one");run.matched("googleJobs","one");run.matched("googleJobs","two");
  await run.report();
  sqlite.exec("UPDATE job_source_daily SET day=date('now','-1 day'); UPDATE job_source_daily_jobs SET day=date('now','-1 day');");
  const logged=[];
  t.mock.method(console,"log",value=>logged.push(JSON.parse(value)));
  await logDailyJobSources({DB});await logDailyJobSources({DB});
  assert.equal(logged.length,1);
  assert.deepEqual({calls:logged[0].calls,unique:logged[0].uniqueJobs,yield:logged[0].uniqueJobsPerEuro},{calls:1,unique:2,yield:100});
});

test("USAJOBS sends the configured email and advances through result pages",async t=>{
  const {env}=setup(t);
  Object.assign(env,{GOOGLE_JOBS_PROVIDER:"off",USAJOBS_API_KEY:"federal-fixture",USAJOBS_USER_AGENT:"jobs@example.invalid"});
  const pages=[];
  t.mock.method(globalThis,"fetch",async(raw,options)=>{
    const url=new URL(raw);
    if(url.hostname!=="data.usajobs.gov")return emptyBoard(url);
    assert.equal(options.headers["Authorization-Key"],"federal-fixture");
    assert.equal(options.headers["User-Agent"],"jobs@example.invalid");
    assert.equal(url.searchParams.get("ResultsPerPage"),"100");
    const page=Number(url.searchParams.get("Page"));
    pages.push(page);
    const items=Array.from({length:page===1?100:1},(_,i)=>({MatchedObjectDescriptor:{
      PositionTitle:"Marketing Analyst",OrganizationName:"Agency "+page+"-"+i,
      PositionURI:"https://www.usajobs.gov/job/"+page+"-"+i,PositionLocationDisplay:"New York, NY",
      PositionLocation:[{LocationName:"New York, New York",CityName:"New York",CountryCode:"US",CountrySubDivisionCode:"NY"}],
      QualificationSummary:"Marketing analysis",PublicationStartDate:new Date().toISOString(),
    }}));
    return Response.json({SearchResult:{SearchResultItems:items,SearchResultCountAll:101}});
  });
  const result=await lookup(env,"US","Marketing Analyst","New York");
  assert.deepEqual(pages,[1,2]);
  assert.equal(result.sourceMetrics.federalJobs.results,101);
  assert.ok(result.jobs.some(job=>job.source==="USAJOBS"));
});

test("a short SearchApi page stops paging and paid variants share one call cap",async t=>{
  const {env}=setup(t);
  Object.assign(env,{SEARCHAPI_API_KEY:"fixture",SEARCHAPI_MAX_PAGES:"3",SEARCHAPI_MAX_CALLS_PER_SEARCH:"2"});
  const calls=[];
  t.mock.method(globalThis,"fetch",async raw=>{
    const url=new URL(raw);
    if(url.hostname!=="www.searchapi.io")return emptyBoard(url);
    calls.push(url.searchParams);
    return Response.json({jobs:[match(calls.length)],pagination:{next_page_token:"bogus-short-page"}});
  });
  const url=new URL("https://cap.example/api/jobs?country=GB&role=Data+Analyst&location=London");
  const result=await (await jobSearchResponse(new Request(url),env,null,url)).json();
  assert.equal(calls.length,2);
  assert.match(calls[0].get("q"),/^Data Analyst/i);
  assert.notEqual(calls[1].get("q"),calls[0].get("q"));
  assert.ok(calls.every(q=>!q.has("next_page_token")));
  assert.ok(result.sourceMetrics.googleJobs.remaining.month>=0);
});
test("expired upstream quota pause admits one probe and clears on recovery",async t=>{
  const {DB,sqlite}=jobSourceDb(t);
  sqlite.exec("INSERT INTO job_provider_pause VALUES ('searchapi',unixepoch()-1,'provider monthly quota reached')");
  let calls=0;
  const perform=async()=>{calls++;await new Promise(resolve=>setTimeout(resolve,10));return [];};
  const source={name:"googleJobs",fetch:(_,track)=>track(perform)};
  const run=i=>jobSourceRun({DB,SEARCHAPI_API_KEY:"fixture"},"DE",[i]).run([source],()=>{},()=>0);
  await Promise.all([run(1),run(2)]);
  assert.equal(calls,1);
  assert.equal(sqlite.prepare("SELECT count(*) AS n FROM job_provider_pause").get().n,0);
  await run(3);assert.equal(calls,2);
});
test("free provider retries a transient 429 once",async t=>{
  const run=jobSourceRun({},"DE",["retry"]);
  let attempts=0;
  const task=()=>{if(!attempts++)throw Object.assign(Error("throttled"),{status:429});return [];};
  await run.run([{name:"arbeitnow",fetch:(_,track)=>track(task)}],()=>{},()=>0);
  assert.equal(attempts,2);assert.equal(run.metrics.arbeitnow.calls,2);
});

test("world keyword boards get the selected country, skip Remotive and respect removed variants",async t=>{
  const {env}=setup(t);env.GOOGLE_JOBS_PROVIDER="off";
  const countries=[],terms=[];
  t.mock.method(globalThis,"fetch",async raw=>{
    const url=new URL(raw);
    assert.notEqual(url.hostname,"remotive.com");
    if(url.hostname==="api.smartrecruiters.com"){
      countries.push(url.searchParams.get("country"));terms.push(url.searchParams.get("q"));
      return Response.json({content:[],totalFound:0});
    }
    return emptyBoard(url);
  });
  const result=await lookup(env,"AU","Site Engineer","Sydney");
  assert.ok(countries.length);assert.deepEqual(new Set(countries),new Set(["au"]));
  assert.deepEqual(new Set(terms),new Set(["Site Engineer"]));
  assert.ok(!result.providers.includes("Remotive"));
  assert.ok(result.warnings.some(w=>w.includes("Australian coverage")));
});

test("PAID_SOURCES_ALWAYS calls Google Jobs even when free results meet the target",async t=>{
  const {env}=setup(t);
  Object.assign(env,{SEARCHAPI_API_KEY:"fixture",PAID_MIN_FREE_RESULTS:"2",PAID_SOURCES_ALWAYS:"1"});
  const order=[];
  t.mock.method(globalThis,"fetch",async raw=>{
    const url=new URL(raw);
    if(url.hostname==="boards-api.greenhouse.io" && url.pathname.includes("/stripe/"))
      return Response.json({jobs:[1,2].map(id=>({title:"Data Analyst",company_name:"Free "+id,location:{name:"London, United Kingdom"},
        absolute_url:"https://employer.example/"+id,content:"Reporting work"}))});
    if(url.hostname==="www.searchapi.io"){order.push("searchapi");return Response.json({jobs:[match(3)]});}
    return emptyBoard(url);
  });
  const first=await lookup(env);
  assert.deepEqual(order,["searchapi"]);
  assert.ok(first.jobs.some(job=>job.url==="https://openings.example/3"));
  assert.doesNotMatch(first.warnings.join(" "),/free results met the target/);
});

test("unlimited paid caps never pause a provider",async t=>{
  const {env}=setup(t);
  Object.assign(env,{SEARCHAPI_API_KEY:"fixture",PAID_SOURCES_ALWAYS:"1",PAID_USER_DAILY_CALLS:"unlimited",
    SEARCHAPI_DAILY_CALLS:"unlimited",SEARCHAPI_MONTHLY_CALLS:"unlimited",JOB_API_DAILY_CALL_LIMIT:"unlimited"});
  let calls=0;
  t.mock.method(globalThis,"fetch",async raw=>{
    const url=new URL(raw);
    if(url.hostname==="www.searchapi.io"){
      calls++;
      const role=url.searchParams.get("q").split(" in ")[0];
      return Response.json({jobs:[match(calls,"London",role)]});
    }
    return emptyBoard(url);
  });
  const roles=Array.from({length:15},(_,i)=>"Analyst Role "+i);
  for(const role of roles){
    const page=await lookup({...env,jobAccount:"alice"},"GB",role);
    assert.doesNotMatch(page.warnings.join(" "),/limit reached|budget reached/);
  }
  assert.equal(calls,15);
});

test("with PAID_SOURCES_ALWAYS, Google Jobs starts before free boards finish and a hung board times out",async t=>{
  const {env}=setup(t);
  Object.assign(env,{SEARCHAPI_API_KEY:"fixture",PAID_SOURCES_ALWAYS:"1",FREE_SOURCE_TIMEOUT_MS:"100"});
  const order=[];
  t.mock.method(globalThis,"fetch",async raw=>{
    const url=new URL(raw);
    if(url.hostname==="boards-api.greenhouse.io" && url.pathname.includes("/stripe/")){
      order.push("free start");
      await new Promise(resolve=>setTimeout(resolve,5000));
      return Response.json({jobs:[]});
    }
    if(url.hostname==="www.searchapi.io"){order.push("searchapi");return Response.json({jobs:[match(7)]});}
    return emptyBoard(url);
  });
  const started=Date.now();
  const page=await lookup(env);
  assert.ok(Date.now()-started<3000,"search waited for the hung board");
  assert.ok(order.indexOf("searchapi")>-1);
  assert.ok(page.jobs.some(job=>job.url==="https://openings.example/7"));
});

test("past the search deadline a slow paid source finishes in the background and the next search reads its cache",async t=>{
  const {DB}=jobSourceDb(t);
  let calls=0;
  const background=[];
  const slow=async()=>{calls++;await new Promise(resolve=>setTimeout(resolve,300));return [{title:"Data Engineer"}];};
  const sources=[{name:"googleJobs",fetch:(_,track)=>track(slow)},{name:"arbeitnow",fetch:(_,track)=>track(async()=>[{title:"Free"}])}];
  const base={DB,SEARCHAPI_API_KEY:"fixture",PAID_SOURCES_ALWAYS:"1"};
  const consumed=[];
  const first=jobSourceRun({...base,jobSearchDeadline:Date.now()+100,jobSearchWaitUntil:promise=>background.push(promise)},"DE",["late"]);
  const startedAt=Date.now();
  await first.run(sources,(source,result)=>consumed.push(source.name+":"+result.status),()=>consumed.length);
  assert.ok(Date.now()-startedAt<250,"the search answers at the deadline");
  assert.equal(first.late,true);
  assert.deepEqual(consumed,["arbeitnow:fulfilled"]);
  assert.doesNotMatch([...first.warnings].join(" "),/unavailable/);
  // A second search while the first call is still running waits for it instead of paying again.
  const waiting=jobSourceRun(base,"DE",["late"]);
  const seen=[];
  await waiting.run(sources.slice(0,1),(source,result)=>seen.push(result.value.length),()=>0);
  await Promise.all(background);
  assert.deepEqual(seen,[1]);
  assert.equal(calls,1);
});
