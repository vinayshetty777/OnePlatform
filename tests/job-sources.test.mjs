import test from "node:test";
import assert from "node:assert/strict";
import {jobSearchResponse} from "../dist/server/index.js";
import {jobSourceDb} from "./job-source-fixture.mjs";
import {flushAlerts} from "../service-ops.mjs";
import {jobSourceRun,logDailyJobSources,isTechJob} from "../job-sources.mjs";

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
test("a hung paid source cannot block refresh or publish after the shared deadline",async t=>{
  const {DB}=jobSourceDb(t);
  const env={DB,THEIRSTACK_PRIMARY:"1",THEIRSTACK_ENABLED:"1",THEIRSTACK_LICENSE_SCOPE:"paid:fixture",THEIRSTACK_API_KEY:"fixture",
    GOOGLE_JOBS_PROVIDER:"off",onJobMatch(){},searchDeadline:Date.now()+180};
  const run=jobSourceRun(env,"DE",["refresh"]);
  let release,late,started=false;
  const hung=new Promise(resolve=>{release=resolve;});
  const events=[];
  try{
    await run.run([
      {name:"arbeitnow",fetch:async()=>[match(11)]},
      {name:"theirStack",fetch:async(_env,track,publish)=>{
        started=true;late=publish;
        return track(()=>hung);
      }}
    ],(source,result)=>events.push([source.name,result.status]),()=>1);
    assert.ok(started);
    assert.ok(run.metrics.theirStack.incomplete);
    assert.deepEqual(events,[["arbeitnow","fulfilled"],["theirStack","rejected"]]);
    late([match(12)]);
    assert.equal(events.length,2);
  }finally{release([]);}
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

test("interactive JSearch starts alongside free boards and streams a bounded set of unique title results",async t=>{
  const {env}=setup(t);
  const hits=[],requests=[];
  let active=0,peak=0,release;
  const slow=new Promise(resolve=>{release=resolve;});
  let waiting=false,finished=false;
  Object.assign(env,{JSEARCH_API_KEY:"ak_fixture",GOOGLE_JOBS_PROVIDER:"jsearch",GOOGLE_JOBS_ALWAYS:"1",
    PAID_MIN_FREE_RESULTS:"0",onJobMatch:row=>hits.push(row.url),jobAccount:"first"});
  t.mock.method(globalThis,"fetch",async(raw,options)=>{
    const url=new URL(raw);
    if(url.hostname==="boards-api.greenhouse.io" && url.pathname.includes("/stripe/")){
      waiting=true;
      await slow;
      finished=true;
    }
    if(url.hostname!=="api.openwebninja.com")return emptyBoard(url);
    const number=requests.length;
    requests.push({q:url.searchParams.get("query"),country:url.searchParams.get("country"),key:options.headers["x-api-key"],path:url.pathname});
    peak=Math.max(peak,++active);
    await new Promise(resolve=>setTimeout(resolve,15));
    active--;
    const job={job_title:"SAP S/4HANA Rollout Consultant (m/w/d)",employer_name:"Group "+number,
      job_city:"Berlin",job_country:"DE",job_location:"Berlin, Germany",job_apply_link:"https://job.example/"+number};
    return Response.json({data:{jobs:[job,job],cursor:number===0?"next-token":null}});
  });
  const resultPromise=lookup(env,"DE","SAP S/4HANA Consultant","Berlin");
  // The helper explicitly suppresses variants. A single query must be enough
  // to surface the first result before the pending free board finishes.
  try{
    for(let i=0;i<100 && !hits.length;i++)await new Promise(resolve=>setTimeout(resolve,10));
    assert.ok(waiting && !finished);
    assert.equal(hits.length,1);
  }finally{release();}
  const first=await resultPromise;
  assert.equal(first.jobs.length,1);
  assert.equal(first.sourceMetrics.jsearch.calls,1);
  assert.equal(first.diagnostics.jsearch.fetched,2);
  assert.equal(first.diagnostics.jsearch.duplicates,1);
  assert.ok(first.next);
  assert.equal(requests[0].country,"de");
  assert.equal(requests[0].path,"/jsearch/search-v2");
  assert.equal(requests[0].key,"ak_fixture");
  assert.equal(requests[0].q,"SAP S/4HANA Consultant Berlin Germany");
  const url=new URL("https://source-test.example/api/jobs?country=DE&role=SAP%20S%2F4HANA%20Consultant&location=Berlin");
  const get=async account=>await (await jobSearchResponse(new Request(url),{...env,jobAccount:account},null,url)).json();
  const expanded=await get("second");
  assert.equal(expanded.jobs.length,4);
  assert.equal(expanded.sourceMetrics.jsearch.calls,3);
  assert.equal(expanded.sourceMetrics.jsearch.cacheHits,1); // The original title was already fetched.
  assert.equal(peak,3);
  const hit=await get("third");
  assert.equal(hit.jobs.length,4);
  assert.equal(hit.sourceMetrics.jsearch.cacheHits,4);
  assert.equal(hit.sourceMetrics.jsearch.calls,0);
  assert.equal(requests.length,4);
});

test("JSearch gives a timed out page a fresh request deadline and preserves its search parameters",async t=>{
  const {env}=setup(t);
  Object.assign(env,{JSEARCH_API_KEY:"ak_fixture",GOOGLE_JOBS_PROVIDER:"jsearch",GOOGLE_JOBS_ALWAYS:"1"});
  const calls=[];
  t.mock.method(globalThis,"fetch",async(raw,options)=>{
    const url=new URL(raw);
    if(url.hostname!=="api.openwebninja.com")return emptyBoard(url);
    calls.push({signal:options.signal,url:url.href});
    if(calls.length===1)throw new DOMException("Test timeout","TimeoutError");
    return Response.json({data:{jobs:[],cursor:null}});
  });
  const result=await lookup(env,"IN","Accountant","Bengaluru");
  assert.equal(result.sourceMetrics.jsearch.calls,2);
  assert.notEqual(calls[0].signal,calls[1].signal);
  assert.equal(calls[0].url,calls[1].url);
  assert.equal(new URL(calls[1].url).searchParams.get("country"),"in");
});

test("SmartRecruiters streams page one and collects later matching jobs without double counting",async t=>{
  const {env}=setup(t);
  const hits=[];
  Object.assign(env,{JOB_SOURCES_LOCAL_EXPANSION:"1",ATS_BOARDS_PER_SEARCH:"50",GOOGLE_JOBS_PROVIDER:"off",
    onJobMatch:row=>hits.push(row.url)});
  let firstVisible=false;
  t.mock.method(globalThis,"fetch",async raw=>{
    const url=new URL(raw);
    if(url.hostname==="api.smartrecruiters.com" && url.pathname.includes("/Visa/")){
      const offset=Number(url.searchParams.get("offset"));
      if(offset===100)firstVisible=hits.length===1;
      return Response.json({totalFound:101,content:Array.from({length:offset?1:100},(_,i)=>({
        id:String(100000+i+offset),name:i===0?"Software Engineer":"Office Clerk",
        company:{name:"Example "+(i+offset)},location:{city:"Bengaluru",country:"IN"}}))});
    }
    return emptyBoard(url);
  });
  const result=await lookup(env,"IN","Software Engineer","Bengaluru");
  assert.ok(firstVisible);
  assert.equal(result.jobs.length,2);
  assert.equal(hits.length,2);
  assert.equal(result.diagnostics.smartrecruiters.fetched,101);
});

test("automatic CV search matches skills on free boards, stays out of the paid cache and preserves manual JSearch",async t=>{
  const {env}=setup(t);
  Object.assign(env,{JSEARCH_API_KEY:"ak_fixture",GOOGLE_JOBS_PROVIDER:"jsearch",GOOGLE_JOBS_ALWAYS:"1",THEIRSTACK_ENABLED:"1",THEIRSTACK_LICENSE_SCOPE:"paid:fixture",THEIRSTACK_API_KEY:"fixture"});
  const paid=[],queries=[];
  t.mock.method(globalThis,"fetch",async raw=>{
    const url=new URL(raw);
    if(url.hostname==="boards-api.greenhouse.io" && url.pathname.includes("/stripe/")){
      return Response.json({jobs:["ML Engineer","Research Engineer","AI Sales Engineer"].map((title,i)=>({
        title,company_name:"Company "+i,location:{name:"London, United Kingdom"},
        absolute_url:"https://openings.example/"+i,content:"Machine learning, deep learning and PyTorch for speech models."}))});
    }
    if(/rapidapi|openwebninja|jsearch|theirstack|searchapi|serpapi/.test(url.hostname)){
      paid.push(url.hostname);queries.push(url.searchParams.get("query"));
      return Response.json({data:{jobs:[]}});
    }
    return emptyBoard(url);
  });
  const url=new URL("https://source-test.example/api/jobs");
  url.search=new URLSearchParams({country:"GB",location:"London",role:"Artificial Intelligence Engineer",
    relatedTitles:"Machine Learning Engineer|Generative AI Engineer",signals:"ml0,ml1,ml2",auto:"1"});
  const run=async()=>await (await jobSearchResponse(new Request(url),env,null,url)).json();
  const first=await run();
  assert.deepEqual(first.jobs.map(j=>j.title).sort(),["ML Engineer","Research Engineer"]);
  assert.deepEqual(paid,[]);
  url.searchParams.delete("auto");
  await run();
  assert.ok(paid.some(host=>/rapidapi|openwebninja/.test(host)));
  assert.ok(queries.some(q=>q?.includes("AI Engineer")),JSON.stringify(queries));
  assert.ok(queries.some(q=>q?.includes("Machine Learning Engineer")));
  assert.doesNotMatch(queries.join("|"),/ml0|PyTorch|signals/);
});

test("paid CV searches stream JSearch across regional titles, resume empty pages and share cached results",async t=>{
  const {env}=setup(t);
  const hits=[],requests=[];
  let active=0,peak=0;
  Object.assign(env,{JSEARCH_API_KEY:"ak_fixture",GOOGLE_JOBS_PROVIDER:"jsearch",GOOGLE_JOBS_ALWAYS:"1",
    JSEARCH_AUTO:"1",JSEARCH_MAX_PAGES:"3",JSEARCH_DAILY_CALLS:"100",PAID_USER_DAILY_CALLS:"100",PAID_MIN_FREE_RESULTS:"0",
    onJobMatch:j=>hits.push(j),SEARCHAPI_API_KEY:"fixture",THEIRSTACK_ENABLED:"1",THEIRSTACK_LICENSE_SCOPE:"paid:fixture",THEIRSTACK_API_KEY:"fixture"});
  const other=[];
  t.mock.method(globalThis,"fetch",async raw=>{
    const url=new URL(raw);
    if(url.hostname!=="api.openwebninja.com"){
      if(/searchapi|serpapi|theirstack/.test(url.hostname))other.push(url.hostname);
      return emptyBoard(url);
    }
    const query=url.searchParams.get("query"),cursor=url.searchParams.get("cursor");
    const page=Number(cursor || 1);
    requests.push({query,page,country:url.searchParams.get("country")});
    const id=requests.length;
    peak=Math.max(peak,++active);
    await new Promise(resolve=>setTimeout(resolve,5));active--;
    const job={job_title:"Senior Machine Learning Engineer (m/w/d)Berlin - Hybrid",job_location:"Berlin  (+ 1 weiterer Standort)   • über Example Board",
      job_publisher:"Example Board",employer_name:"Group "+id,job_google_link:"https://google.example/"+id,
      apply_options:[{apply_link:"https://employer.example/"+id}]};
    const elsewhere={...job,job_location:"Hamburg • über Example Board",job_apply_link:"https://other.example/"+id};
    return Response.json({data:{jobs:page===2?[]:[job,elsewhere],cursor:page<4?String(page+1):null}});
  });
  const url=new URL("https://source-test.example/api/jobs?country=DE&role=Artificial+Intelligence+Engineer&location=Berlin&auto=1");
  const run=async()=>await (await jobSearchResponse(new Request(url),env,null,url)).json();
  const first=await run();
  assert.equal(peak,3);
  assert.equal(requests.length,12);
  assert.ok(requests.every(r=>r.country==="de" && r.query.includes("Berlin")));
  assert.ok(requests.some(r=>r.query.includes("KI Entwickler")));
  assert.equal(first.sourceMetrics.jsearch.calls,12);
  assert.equal(first.diagnostics.jsearch.location,8);
  assert.equal(first.jobs.length,8);
  assert.equal(hits.length,8);
  assert.ok(first.jobs.every(j=>j.title==="Senior Machine Learning Engineer (m/w/d)" && j.location==="Berlin" && j.publisher==="Example Board" && j.url.startsWith("https://employer.example/")));
  assert.ok(first.next);
  const repeat=await run();
  assert.equal(repeat.sourceMetrics.jsearch.cacheHits,1);
  assert.equal(repeat.sourceMetrics.jsearch.calls,0);
  assert.equal(repeat.jobs.length,8);
  url.searchParams.set("after",first.next);
  url.searchParams.set("more","1");
  const more=await run();
  assert.equal(more.jobs.length,4);
  assert.equal(requests.length,16);
  assert.ok(requests.slice(12).every(r=>r.page===4));
  assert.deepEqual(other,[]);
});

test("automatic JSearch respects regional geography and never falls through to another paid product",async t=>{
  const {env}=setup(t);
  Object.assign(env,{JSEARCH_API_KEY:"ak_fixture",JSEARCH_AUTO:"1",GOOGLE_JOBS_PROVIDER:"jsearch",
    SEARCHAPI_API_KEY:"fixture",THEIRSTACK_ENABLED:"1",THEIRSTACK_LICENSE_SCOPE:"paid:fixture",THEIRSTACK_API_KEY:"fixture",onJobMatch(){}});
  const countries=[],other=[];
  t.mock.method(globalThis,"fetch",async raw=>{
    const url=new URL(raw);
    if(url.hostname!=="api.openwebninja.com"){
      if(/searchapi|serpapi|theirstack/.test(url.hostname))other.push(url.hostname);
      return emptyBoard(url);
    }
    const country=url.searchParams.get("country");
    countries.push(country);
    if(country==="fr")return new Response("",{status:403});
    const place={in:"Bangalore, Karnataka · via Example",us:"New York, NY • via Example",gb:"London • via Example"}[country];
    return Response.json({data:{jobs:[{job_title:"Software Engineer",employer_name:"Example",job_location:place,
      job_apply_link:"https://employer.example/"+country,job_publisher:"Example"}],cursor:null}});
  });
  for(const [country,location] of [["IN","Bengaluru"],["US","New York"],["GB","London"],["FR","Paris"]]){
    const url=new URL("https://source-test.example/api/jobs");
    url.search=new URLSearchParams({country,location,role:"Software Engineer",auto:"1",variants:""});
    const result=await (await jobSearchResponse(new Request(url),env,null,url)).json();
    if(country==="FR")assert.equal(result.sourceMetrics.jsearch.failed,1);
    else assert.equal(result.jobs.length,1,country);
  }
  assert.deepEqual(countries,["in","us","gb","fr"]);
  assert.deepEqual(other,[]);
});

function fantasticSetup(t){
  // The regional response cache is origin-scoped and outlives each fixture DB.
  const endpoint="https://"+crypto.randomUUID()+".example/api/jobs";
  const {DB,sqlite}=jobSourceDb(t);
  const env={DB,JOB_SOURCES_LOCAL_EXPANSION:"1",ATS_BOARDS_PER_SEARCH:"1",BUNDESAGENTUR_ENABLED:"0",
    FANTASTIC_JOBS_ENABLED:"1",FANTASTIC_JOBS_API_KEY:"fake-token",FANTASTIC_JOBS_PAGE_SIZE:"2",
    GOOGLE_JOBS_PROVIDER:"off",jobAccount:"first",onJobMatch(){}};
  const requests=[];
  const install=handler=>t.mock.method(globalThis,"fetch",async(raw,options)=>{
    const url=new URL(raw);
    if(url.hostname==="data.fantastic.jobs")requests.push({url,headers:options.headers,redirect:options.redirect});
    return handler(url,options) || emptyBoard(url);
  });
  const search=async(params={},settings=env)=>{
    const url=new URL(endpoint);
    url.search=new URLSearchParams({country:"DE",role:"Software Engineer",variants:"Software Developer",auto:"1",days:"30",signals:"ml1",...params});
    const result=await jobSearchResponse(new Request(url),settings,null,url);
    assert.equal(result.status,200);
    return result.json();
  };
  return {env,sqlite,requests,install,search};
}
const fantasticRow=(n,overrides={})=>({title:"Software Engineer",organization:"Example "+n,source:"linkedin",
  locations_normalized:["Berlin, Berlin, Germany"],url:"https://www.linkedin.com/jobs/view/"+n,
  description_text:"Build reliable billing applications.",date_posted:new Date().toISOString(),...overrides});

test("Fantastic.jobs runs both feeds alongside automatic JSearch, keeps original links and excludes discovery and recruiter data",async t=>{
  const {env,sqlite,requests,install,search}=fantasticSetup(t);
  Object.assign(env,{JSEARCH_API_KEY:"ak_fixture",JSEARCH_AUTO:"1",GOOGLE_JOBS_PROVIDER:"jsearch",FANTASTIC_JOBS_PRICE_PER_JOB:"0.007"});
  install(url=>{
    if(url.hostname==="api.openwebninja.com")return Response.json({data:{jobs:[{
      job_title:"Software Engineer",employer_name:"Other",job_city:"Berlin",job_country:"DE",
      job_location:"Berlin, Germany",job_apply_link:"https://example.org/opening"}],cursor:null}});
    if(url.hostname!=="data.fantastic.jobs")return;
    if(url.pathname==="/v1/active-ats")return Response.json([fantasticRow(101,{url:"https://jobs.lever.co/neverdiscover/1",source:"lever"})]);
    return Response.json([fantasticRow(102,{recruiter_name:"Private contact"})]);
  });
  const result=await search({level:"Mid"});
  assert.deepEqual(new Set(result.jobs.map(j=>j.provider)),new Set(["fantasticAts","fantasticBoards","jsearch"]));
  assert.equal(requests.length,2);
  for(const {url,headers,redirect} of requests){
    assert.equal(headers.Authorization,"Bearer fake-token");
    assert.equal(redirect,"error");
    assert.equal(url.searchParams.get("title"),'"Software Engineer" OR "Software Developer"');
    assert.equal(url.searchParams.get("location"),'"Germany"');
    assert.equal(url.searchParams.get("description_format"),"text");
    assert.equal(url.searchParams.get("time_frame"),"6m");
    assert.equal(url.searchParams.get("ai_experience_level"),"2-5");
    assert.equal(url.searchParams.get("limit"),"2");
    assert.ok(Date.parse(url.searchParams.get("date_posted_gte")));
    assert.doesNotMatch(url.href,/ml1|fake-token/);
  }
  assert.equal(requests.find(r=>r.url.pathname.endsWith("-jb")).url.searchParams.get("exclude_recruiter_fields"),"true");
  assert.doesNotMatch(JSON.stringify(result),/fake-token|Private contact/);
  const job=result.jobs.find(j=>j.provider==="fantasticBoards");
  assert.equal(job.source,"Fantastic.jobs");
  assert.equal(job.publisher,"LinkedIn");
  assert.equal(job.url,"https://www.linkedin.com/jobs/view/102");
  assert.equal(job.seniority,"Mid-level");
  assert.match(job.description,/reliable billing/);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM job_ats_boards WHERE tenant='neverdiscover'").get().n,0);
  assert.equal(result.sourceMetrics.fantasticBoards.estimatedCostEur,.007);
  assert.equal(sqlite.prepare("SELECT calls FROM job_provider_budget WHERE provider='fantastic:jobs'").get().calls,2);
  const hit=await search({level:"Mid"},{...env,jobAccount:"second"});
  assert.equal(requests.length,2);
  for(const name of ["fantasticAts","fantasticBoards"]){
    assert.equal(hit.sourceMetrics[name].cacheHits,1);
    assert.equal(hit.sourceMetrics[name].calls,0);
    assert.equal(hit.sourceMetrics[name].estimatedCostEur,0);
  }
});

test("Fantastic.jobs country, explicit city, experience and dates reach both feeds and separate cached searches",async t=>{
  const {requests,install,search}=fantasticSetup(t);
  install(url=>{
    if(url.hostname!=="data.fantastic.jobs")return;
    const gb=url.searchParams.has("location_advanced");
    const locations_normalized=gb?["London, England, United Kingdom"]:["Pune, Maharashtra, India"];
    return Response.json([fantasticRow(121,{locations_normalized})]);
  });
  for(const [level,filter] of [["entry","0-2"],["Mid","2-5"],["Senior","5-10"],["Lead","10+"]]){
    const result=await search({country:"IN",level,days:"7",auto:"0"});
    assert.equal(result.jobs.length,1,"same link in both feeds");
    for(const {url} of requests.slice(-2)){
      assert.equal(url.searchParams.get("location"),'"India"');
      assert.equal(url.searchParams.get("ai_experience_level"),filter);
      assert.equal(url.searchParams.get("time_frame"),"7d");
    }
  }
  const world=await search({country:"GB",location:"London",days:"1",auto:"0",level:"unknown"});
  assert.equal(world.jobs.length,1);
  assert.equal(requests.length,10);
  for(const {url} of requests.slice(-2)){
    assert.equal(url.searchParams.get("location_advanced"),"London & (United <-> Kingdom)");
    assert.equal(url.searchParams.get("time_frame"),"24h");
    assert.ok(!url.searchParams.has("ai_experience_level"));
  }
});

test("Fantastic.jobs continues a full feed independently, without paying for another short page",async t=>{
  const {requests,install,search}=fantasticSetup(t);
  install(url=>{
    if(url.hostname!=="data.fantastic.jobs")return;
    if(url.pathname.endsWith("-jb"))return Response.json([fantasticRow(403)]);
    return Response.json(url.searchParams.get("offset")==="0"?[fantasticRow(401),fantasticRow(402)]:[fantasticRow(404)]);
  });
  const first=await search();
  assert.equal(first.jobs.length,3);
  assert.ok(first.next);
  assert.equal(first.paidDeferred,true);
  const more=await search({after:first.next,more:"1"});
  assert.deepEqual(more.jobs.map(j=>j.company),["Example 404"]);
  assert.equal(requests.length,3);
  assert.equal(requests.at(-1).url.searchParams.get("offset"),"2");
});

test("Fantastic.jobs skips missing keys, disabled feeds, exhausted call quotas and reservations exceeding shared job credits",async t=>{
  const {env,requests,install,search}=fantasticSetup(t);
  install(url=>url.hostname==="data.fantastic.jobs"?Response.json([fantasticRow(1),fantasticRow(2)]):undefined);
  await search({},{...env,FANTASTIC_JOBS_ENABLED:"0"});
  for(const [override,reason] of [[{FANTASTIC_JOBS_API_KEY:""},/missing FANTASTIC_JOBS_API_KEY/],
    [{FANTASTIC_JOBS_DAILY_CALLS:"0"},/daily budget/],[{FANTASTIC_JOBS_MONTHLY_JOBS:"1"},/job credit limit/]]){
    const result=await search({},{...env,...override});
    assert.match(result.sourceMetrics.fantasticAts.skipped,reason);
  }
  assert.equal(requests.length,0);
  const capped=await search({},{...env,FANTASTIC_JOBS_MONTHLY_JOBS:"2"});
  assert.equal(requests.length,1);
  assert.equal(capped.jobs.length,2);
  assert.match(capped.warnings.join(" "),/monthly job credit limit/);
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

test("automatic CV search queries the selected country across the EU, keeps matching local titles and rejects foreign listings",async t=>{
  const {readFileSync}=await import("node:fs");
  const config=name=>JSON.parse(readFileSync(new URL("../wrangler."+name+".jsonc",import.meta.url),"utf8").replace(/^\s*\/\/.*$/gm,"")).vars;
  const {env}=setup(t);
  for(const name of ["production","testing"]){
    const vars=config(name);
    assert.equal(vars.JSEARCH_AUTO,"1");
    assert.equal(vars.FANTASTIC_JOBS_ENABLED,"1");
    assert.equal(vars.GOOGLE_JOBS_PROVIDER,"jsearch");
    assert.equal(vars.JSEARCH_MAX_PAGES,"1");
  }
  const {JSEARCH_AUTO,GOOGLE_JOBS_PROVIDER,JSEARCH_MAX_PAGES,PAID_SOURCES_ALWAYS}=config("production");
  const hits=[],calls=[];
  Object.assign(env,{JSEARCH_API_KEY:"ak_fixture",JSEARCH_AUTO,GOOGLE_JOBS_PROVIDER,JSEARCH_MAX_PAGES,PAID_SOURCES_ALWAYS,
    PAID_USER_DAILY_CALLS:"200",JSEARCH_DAILY_CALLS:"200",onJobMatch:j=>hits.push(j.url)});
  const examples={
    fr:["Paris","Paris","Ingénieure en intelligence artificielle"],nl:["Amsterdam","Amsterdam","AI Ingenieur"],
    es:["Madrid","Madrid","Ingeniera de Inteligencia Artificial"],pl:["Kraków","Cracow Metropolitan Area","Inżynier AI","US"],
    it:["Rome","Roma","Ingegnere IA"],pt:["Lisbon","Lisboa","Engenheiro de IA"],at:["Vienna","Wien","KI Entwickler"]
  };
  t.mock.method(globalThis,"fetch",async raw=>{
    const url=new URL(raw);
    if(url.hostname!=="api.openwebninja.com")return emptyBoard(url);
    const code=url.searchParams.get("country");
    calls.push(code);
    const [,place,job_title,country]=examples[code] || ["",code.toUpperCase(),"AI Engineer",code.toUpperCase()];
    const row=(id,job_location,job_country)=>({job_title,job_location,job_country,employer_name:"Group "+id,job_apply_link:"https://openings.example/"+code+"/"+id});
    return Response.json({data:{jobs:[row("local",place,country),row("outside","Boston, MA","US"),row("wrong-city","Tokyo","JP")],cursor:"next-page"}});
  });
  const markets="AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE".toLowerCase().split(" ");
  for(const country of markets){
    const location=examples[country]?.[0] || "";
    const url=new URL("https://regional-auto.example/api/jobs");
    url.search=new URLSearchParams({country,location,role:"Artificial Intelligence Engineer",auto:"1",days:"7",placeChoice:"custom"});
    const before=calls.length;
    const result=await (await jobSearchResponse(new Request(url),env,null,url)).json();
    assert.ok(calls.length>before && calls.length-before<=4 && calls.slice(before).every(c=>c===country),country);
    assert.deepEqual(result.jobs?.map(j=>j.url),["https://openings.example/"+country+"/local"],country);
    assert.equal(hits.at(-1),result.jobs[0].url);
    assert.ok(result.next);
  }
  assert.equal(hits.length,markets.length);
});

test("a failed empty search can recover on an immediate retry",async()=>{
  const {regionalJobPage}=await import("../regional-search.mjs");
  const run=failed=>regionalJobPage("https://partial.example",["PT","Engineer"],null,async()=>({
    checked:2,failed,jobs:failed?[]:[{title:"AI Engineer"}],warnings:[],sourceMetrics:{}
  }));
  assert.equal((await run(1)).total,0);
  assert.equal((await run(0)).total,1);
});

test("automatic search can recover an empty city page without mixing other cities or leaking CV signals",async t=>{
  const {env}=setup(t),queries=[];
  Object.assign(env,{JSEARCH_API_KEY:"ak_fixture",GOOGLE_JOBS_PROVIDER:"jsearch",JSEARCH_AUTO:"1",PAID_SOURCES_ALWAYS:"1",JSEARCH_MAX_PAGES:"1"});
  t.mock.method(globalThis,"fetch",async raw=>{
    const url=new URL(raw);
    if(url.hostname!=="api.openwebninja.com")return emptyBoard(url);
    const q=url.searchParams.get("query");
    queries.push(q);
    const rows=["Warszawa","Kraków","Berlin"].map((job_location,i)=>({
      job_location,job_title:"Software Engineer",employer_name:"Group "+i,job_apply_link:"https://openings.example/"+i
    }));
    return Response.json({data:{jobs:q.includes("Warsaw")?[]:rows,cursor:null}});
  });
  const url=new URL("https://city-auto.example/api/jobs?country=pl&location=Warsaw&role=Software+Engineer&auto=1&variants=&signals=ml0,ml1");
  const result=await (await jobSearchResponse(new Request(url),env,null,url)).json();
  assert.deepEqual(queries,["Software Engineer Warsaw Poland","Software Engineer in Poland"]);
  assert.deepEqual(result.jobs.map(j=>j.location),["Warszawa"]);
});

test("typed searches use both Fantastic.jobs feeds alongside JSearch across regions without CV data, even after 319 monthly calls",async t=>{
  const {env,sqlite,install}=fantasticSetup(t);
  const calls=[];
  Object.assign(env,{JSEARCH_API_KEY:"ak_fixture",JSEARCH_AUTO:"1",GOOGLE_JOBS_PROVIDER:"jsearch",PAID_SOURCES_ALWAYS:"1",
    JSEARCH_MAX_PAGES:"1",JSEARCH_MONTHLY_CALLS:"5000",PAID_USER_DAILY_CALLS:"500",FANTASTIC_JOBS_DAILY_CALLS:"40"});
  sqlite.exec("INSERT INTO job_provider_budget(provider,period,calls) VALUES('jsearch',strftime('%Y-%m','now'),319)");
  let market="";
  install(url=>{
    if(url.hostname==="data.fantastic.jobs"){
      calls.push(url.pathname);
      const n=url.pathname.endsWith("-jb")?1:2;
      assert.equal(url.searchParams.get("location"),'"'+market+'"');
      assert.equal(url.searchParams.get("title"),'"Data engineer"');
      return Response.json([fantasticRow(n,{title:"Data Engineer",locations_normalized:[market]})]);
    }
    if(url.hostname==="api.openwebninja.com"){
      calls.push("jsearch");
      const code=url.searchParams.get("country");
      return Response.json({data:{jobs:[{job_title:"Data Engineer",job_location:market,job_country:code.toUpperCase(),
        employer_name:"Group",job_apply_link:"https://openings.example/"+code}]}});
    }
  });
  for(const [country,name] of Object.entries({nl:"Netherlands",dk:"Denmark",se:"Sweden",lu:"Luxembourg",in:"India",us:"United States",au:"Australia",gb:"United Kingdom",de:"Germany"})){
    market=name;calls.length=0;
    const url=new URL("https://typed-search.example/api/jobs");
    url.search=new URLSearchParams({country,role:"Data engineer",variants:"",days:"30"});
    const result=await (await jobSearchResponse(new Request(url),env,null,url)).json();
    assert.deepEqual(calls.sort(),["/v1/active-ats","/v1/active-jb","jsearch"],name);
    assert.deepEqual(result.jobs.map(j=>j.provider).sort(),["fantasticAts","fantasticBoards","jsearch"],name);
  }
});

test("Fantastic.jobs suppresses repeated ads with publisher aliases but keeps distinct roles and cities",async t=>{
  const {search,install}=fantasticSetup(t);
  const description_text=Array.from({length:160},(_,i)=>"word"+i).join(" ");
  const day="2026-01-05T00:00:00Z";
  const row=(id,description,city)=>fantasticRow(id,{date_posted:day,description_text:description,locations_normalized:[city+", Germany"]});
  install(url=>{
    if(url.hostname!=="data.fantastic.jobs")return;
    if(url.pathname.endsWith("-jb"))return Response.json([row(1,description_text,"Berlin"),row(2,description_text+" apply","Berlin")]);
    return Response.json([row(3,description_text,"Hamburg"),row(4,"A distinct software team in Berlin","Berlin")]);
  });
  const result=await search({days:""});
  assert.deepEqual(result.jobs.map(j=>j.company).sort(),["Example 1","Example 3","Example 4"]);
});

test("parallel users share one paid fetch per native page without sharing account or skill data",async t=>{
  const {env,sqlite,install,search}=fantasticSetup(t);
  Object.assign(env,{JSEARCH_API_KEY:"ak_fixture",JSEARCH_AUTO:"1",GOOGLE_JOBS_PROVIDER:"jsearch",PAID_SOURCES_ALWAYS:"1",JSEARCH_MAX_PAGES:"1"});
  let requests=0;
  install(async url=>{
    if(!["api.openwebninja.com","data.fantastic.jobs"].includes(url.hostname))return emptyBoard(url);
    requests++;
    await new Promise(resolve=>setTimeout(resolve,30));
    if(url.hostname==="data.fantastic.jobs")return Response.json([fantasticRow(url.pathname.endsWith("ats")?901:902,{recruiter_name:"private field"})]);
    return Response.json({data:{jobs:[{job_title:"Software Engineer",job_location:"Berlin, Germany",job_country:"DE",
      employer_name:"Example",job_apply_link:"https://openings.example/de"}]}});
  });
  const result=await Promise.all(Array.from({length:6},(_,i)=>search({variants:"",remote:String(i%2),signals:"ml"+i},{...env,jobAccount:"secret-id-"+i})));
  assert.equal(requests,3);
  assert.ok(result.every(row=>row.jobs.length===3));
  assert.equal(sqlite.prepare("SELECT sum(calls) AS n FROM job_provider_budget WHERE provider LIKE 'account:%'").get().n,3);
  const pages=sqlite.prepare("SELECT * FROM job_paid_cache").all();
  assert.equal(pages.length,3);
  assert.doesNotMatch(JSON.stringify(pages),/secret-id-|private field|fake-token|ak_fixture|ml[0-5]|pending/);
  const hit=await search({variants:"",auto:"0"},{...env,jobAccount:"capped",PAID_USER_DAILY_CALLS:"0"});
  assert.equal(hit.jobs.length,3);
  assert.equal(requests,3);
  sqlite.exec("UPDATE job_paid_cache SET expires_at=unixepoch()-1");
  await search({variants:""},{...env,jobAccount:"fresh"});
  assert.equal(requests,6);
});

test("shared publisher pages preserve distinct title, native window, city, language punctuation and cursors",async t=>{
  const {env,install,search}=fantasticSetup(t);
  Object.assign(env,{FANTASTIC_JOBS_ENABLED:"0",JSEARCH_API_KEY:"ak_fixture",JSEARCH_AUTO:"1",GOOGLE_JOBS_PROVIDER:"jsearch",
    JSEARCH_MAX_PAGES:"1",PAID_SOURCES_ALWAYS:"1",PAID_USER_DAILY_CALLS:"50"});
  const calls=[];
  install(url=>{
    if(url.hostname!=="api.openwebninja.com")return;
    calls.push(url.searchParams);
    return Response.json({data:{jobs:[{job_title:"Software Engineer",employer_name:"test",job_country:"DE",
      job_city:"Berlin",job_apply_link:"https://openings.example/"+calls.length}],cursor:!url.searchParams.has("cursor")?"second":null}});
  });
  const page=await search({variants:"",days:"7"});
  assert.ok(page.next);
  await search({variants:"",days:"7",after:page.next});
  assert.equal(calls[1].get("cursor"),"second");
  await search({variants:"",days:"3"});
  assert.equal(calls.length,2);
  await search({variants:"",days:"1"});
  await search({variants:"",days:"7",location:"Berlin"});
  await search({variants:"C++ Engineer|C# Engineer",days:"7"});
  assert.equal(calls.length,6);
  assert.equal(calls[2].get("date_posted"),"today");
  assert.match(calls[3].get("query"),/Berlin/);
  assert.equal(new Set(calls.slice(4).map(q=>q.get("query"))).size,2);
});

test("one failed title releases its lease and a retry fetches only the missing page",async t=>{
  const {env,install,search}=fantasticSetup(t);
  Object.assign(env,{FANTASTIC_JOBS_ENABLED:"0",JSEARCH_API_KEY:"ak_fixture",JSEARCH_AUTO:"1",GOOGLE_JOBS_PROVIDER:"jsearch",
    PAID_SOURCES_ALWAYS:"1",JSEARCH_MAX_PAGES:"1"});
  const calls=[];
  install(url=>{
    if(url.hostname!=="api.openwebninja.com")return;
    const q=url.searchParams.get("query");
    calls.push(q);
    if(q.includes("Developer") && calls.length<=2)return new Response("",{status:400});
    return Response.json({data:{jobs:[{job_title:"Software Engineer",employer_name:q,job_country:"DE",job_apply_link:"https://openings.example/"+calls.length}]}});
  });
  assert.equal((await search({})).jobs.length,1);
  assert.equal((await search({})).jobs.length,2);
  assert.equal(calls.length,3);
  assert.match(calls[2],/Developer/);
});

test("each selectable market keeps its own paid inventory when another CV changes local filters",async t=>{
  const {worldCountries,deepMarkets}=await import("../job-geo.mjs");
  const {env,search,install}=fantasticSetup(t);
  Object.assign(env,{JSEARCH_API_KEY:"ak_fixture",JSEARCH_AUTO:"1",GOOGLE_JOBS_PROVIDER:"jsearch",PAID_SOURCES_ALWAYS:"1",
    JSEARCH_MAX_PAGES:"1",JSEARCH_DAILY_CALLS:"1000",JSEARCH_MONTHLY_CALLS:"1000",PAID_USER_DAILY_CALLS:"2000",
    FANTASTIC_JOBS_DAILY_CALLS:"1000",FANTASTIC_JOBS_MONTHLY_CALLS:"1000",FANTASTIC_JOBS_MONTHLY_JOBS:"4000"});
  t.mock.method(console,"log",()=>{});
  const calls=[];
  install(url=>{
    if(url.hostname==="data.fantastic.jobs"){
      calls.push(url.pathname);
      return Response.json([]);
    }
    if(url.hostname==="api.openwebninja.com"){
      const code=url.searchParams.get("country");
      calls.push(code);
      return Response.json({data:{jobs:[{job_title:"Software Engineer",job_country:code.toUpperCase(),
        employer_name:"Example",job_apply_link:"https://openings.example/"+code}]}});
    }
  });
  const countries=[...Object.keys(worldCountries),...Object.keys(deepMarkets)];
  for(const country of countries){
    calls.length=0;
    const params={country,variants:"",days:"30"};
    const cold=await search(params);
    assert.deepEqual(calls.sort(),["/v1/active-ats","/v1/active-jb",country.toLowerCase()],country);
    const warm=await search({...params,remote:"1",signals:"ai2"},{...env,jobAccount:"other"});
    assert.equal(calls.length,3,country);
    assert.deepEqual(warm.jobs.map(j=>j.url),cold.jobs.map(j=>j.url),country);
    assert.ok(warm.jobs.every(j=>j.url.endsWith("/"+country.toLowerCase())),country);
  }
});

test("a paid limit on new queries does not hide a cached fourth title",async t=>{
  const {env,search,install}=fantasticSetup(t);
  Object.assign(env,{FANTASTIC_JOBS_ENABLED:"0",JSEARCH_API_KEY:"ak_fixture",JSEARCH_AUTO:"1",GOOGLE_JOBS_PROVIDER:"jsearch",
    JSEARCH_MAX_PAGES:"1",PAID_SOURCES_ALWAYS:"1"});
  let calls=0;
  install(url=>{
    if(url.hostname!=="api.openwebninja.com")return;
    calls++;
    return Response.json({data:{jobs:[{job_title:"Software Engineer",employer_name:"Group",job_country:"DE",
      job_apply_link:"https://openings.example/de"}]}});
  });
  const first=await search({variants:""});
  const next=await search({role:"Software Developer",variants:"Software Programmer|Developer|Software Engineer"},
    {...env,jobAccount:"capped",PAID_USER_DAILY_CALLS:"0"});
  assert.equal(first.jobs.length,1);
  assert.deepEqual(next.jobs.map(j=>j.url),first.jobs.map(j=>j.url));
  assert.equal(calls,1);
});

test("24h excludes undated and old primary jobs and keeps precise timestamps even across midnight",async t=>{
  const {search,install}=primarySetup(t);
  const recent=new Date(Date.now()-23*3600000).toISOString();
  const old=new Date(Date.now()-25*3600000).toISOString();
  install(url=>{
    if(url.hostname==="api.theirstack.com")return Response.json({data:[
      stackJob(1),{...stackJob(4),date_posted:old.slice(0,10),discovered_at:recent},
      {...stackJob(5),date_posted:null,discovered_at:recent},
      {...stackJob(2),posted_at:recent,date_posted:recent.slice(0,10)},
      {...stackJob(3),posted_at:old,date_posted:old.slice(0,10),discovered_at:recent}]});
    if(url.hostname==="api.openwebninja.com")return Response.json({data:{jobs:[recent,old,null].map((stamp,i)=>({
      job_title:"Software Engineer",employer_name:"Feed "+i,job_city:"Berlin",job_country:"DE",
      job_apply_link:"https://openings.example/recent/"+i,job_posted_at_datetime_utc:stamp}))}});
    if(url.hostname==="data.fantastic.jobs")return Response.json([]);
  });
  const result=await search({days:"1",recent:"1",variants:""});
  assert.deepEqual(result.jobs.map(x=>x.company).sort(),["Feed 0","Org 1","Org 2"]);
});

test("24h filters original publication across live and cached results in both market paths",async t=>{
  const {search,install,requests,env}=fantasticSetup(t);
  const started=Date.now();
  let elapsed=0;
  t.mock.method(Date,"now",()=>started+elapsed);
  const recent=new Date(started-86400000+30000).toISOString();
  const today=new Date(started).toISOString();
  install(url=>{
    if(url.hostname!=="data.fantastic.jobs")return;
    const locations_normalized=[url.searchParams.get("location")?.includes("United Kingdom")?"London, England, United Kingdom":"Berlin, Berlin, Germany"];
    return Response.json([
      fantasticRow(331,{locations_normalized,date_posted:recent}),
      fantasticRow(332,{locations_normalized,date_posted:url.pathname.endsWith("ats")?null:"2021-12-01T00:00:00Z",date_created:today})]);
  });
  const emitted=[];
  env.onJobMatch=job=>emitted.push(job.company);
  for(const country of ["DE","GB"]){
    const first=await search({country,days:"1",variants:""});
    assert.deepEqual(first.jobs.map(j=>j.company),["Example 331"]);
  }
  assert.deepEqual(emitted,["Example 331","Example 331"]);
  const calls=requests.length;
  elapsed=31000;
  for(const country of ["DE","GB"]){
    const next=await search({country,days:"1",variants:""});
    assert.deepEqual(next.jobs,[]);
    assert.equal(next.total,0);
  }
  assert.equal(requests.length,calls);
});

test("a compatible date slice avoids both paid feeds and records the real daily usage",async t=>{
  const {env,sqlite,requests,search,install}=fantasticSetup(t);
  env.FANTASTIC_USD_PER_CREDIT="0.0025";
  install(url=>{
    if(url.hostname!=="data.fantastic.jobs")return;
    const i=url.pathname.endsWith("ats")?901:910;
    return Response.json([fantasticRow(i),fantasticRow(i+1,{date_posted:new Date(Date.now()-20*86400000).toISOString()})]);
  });
  const first=await search({});
  assert.equal(first.jobs.length,4);
  const recent=await search({days:"14"});
  assert.equal(recent.jobs.length,2);
  assert.equal(requests.length,2);
  assert.equal(recent.sourceMetrics.fantasticAts.windowHits,1);
  const daily=sqlite.prepare("SELECT * FROM job_inventory_daily WHERE provider='fantastic'").get();
  assert.deepEqual([daily.calls,daily.credits,daily.cache_hits,daily.window_hits,daily.estimated_usd_micros],[2,4,2,2,10000]);
  await search({days:"7"});
  assert.equal(requests.length,4,"a different native publication window must be queried");
  await search({days:"14",level:"Mid"});
  assert.equal(requests.length,6,"different experience must be queried");
  const events=[];
  t.mock.method(console,"log",x=>events.push(JSON.parse(x)));
  sqlite.exec("UPDATE job_inventory_daily SET day=date('now','-1 day')");
  await logDailyJobSources(env);
  await logDailyJobSources(env);
  assert.equal(events.filter(e=>e.event==="job_inventory_daily").length,1);
});

test("incomplete or undated pages never suppress a wider search",async t=>{
  const {requests,search,install}=fantasticSetup(t);
  install(url=>url.hostname==="data.fantastic.jobs"?Response.json([fantasticRow(111)]):undefined);
  await search({days:"14"});
  await search({days:"30"});
  assert.equal(requests.length,4);
  await search({days:"7",variants:"QA Engineer"});
  await search({days:"7",variants:"QA Specialist"});
  assert.equal(requests.length,8);
});

test("an incremental check brings in new jobs without extending the original deadline",async t=>{
  const {env,sqlite,requests,search,install}=fantasticSetup(t);
  const base=Date.now();
  install(url=>{
    if(url.hostname!=="data.fantastic.jobs")return;
    const i=url.pathname.endsWith("ats")?110:120;
    const delta=url.searchParams.get("date_created_gte");
    return Response.json(delta?[fantasticRow(i+1)]:[fantasticRow(i,{date_posted:new Date(base-86400000).toISOString()})]);
  });
  await search({});
  await search({},{...env,jobAccount:"repeat"});
  const earlier=sqlite.prepare("SELECT max(expires_at) AS value FROM job_paid_cache").get().value;
  sqlite.prepare("UPDATE job_paid_cache SET body=json_set(body,'$.inventory.fetched',?)").run(base-7*3600000);
  const results=await Promise.all(["third","fourth"].map(jobAccount=>search({},{...env,jobAccount})));
  assert.equal(requests.length,4);
  assert.equal(requests.filter(({url})=>url.searchParams.has("date_created_gte")).length,2);
  assert.ok(results.some(row=>row.jobs.length===4));
  const later=await search({},{...env,jobAccount:"fifth"});
  assert.equal(later.jobs.length,4);
  assert.equal(requests.length,4);
  assert.ok(sqlite.prepare("SELECT max(expires_at) AS value FROM job_paid_cache").get().value<=earlier);
});

test("expired ads disappear and the next request can refill the page",async t=>{
  const {env,search,install,requests}=fantasticSetup(t);
  install(url=>url.hostname==="data.fantastic.jobs"?Response.json([fantasticRow(23,{date_valid_through:"2020-01-01T10:00:00Z"}),fantasticRow(25)]):undefined);
  const first=await search({});
  assert.deepEqual(first.jobs.map(j=>j.company),["Example 25"]);
  await search({},{...env,jobAccount:"other"});
  assert.equal(requests.length,4);
});

test("Fantastic.jobs request-meter 403 pauses misses, retains hits, and rechecks after the pause",async t=>{
  const {env,sqlite,search,install,requests}=fantasticSetup(t);
  let exhausted=false;
  install(url=>url.hostname==="data.fantastic.jobs"?(exhausted?
    Response.json({message:'API Key has exceeded the allowed limit for "api_requests" meter.'},{status:403}):
    Response.json([fantasticRow(99)])):undefined);
  await search({});
  exhausted=true;
  const paused=await search({location:"Berlin"});
  assert.match(paused.sourceMetrics.fantasticAts.skipped,/API request quota/);
  const count=requests.length;
  assert.equal((await search({},{...env,jobAccount:"cached"})).jobs.length,1);
  await search({location:"Munich"});
  assert.equal(requests.length,count);
  sqlite.exec("UPDATE job_provider_pause SET expires_at=unixepoch()-1");
  exhausted=false;
  const recovered=await search({location:"Berlin"},{...env,jobAccount:"recovery"});
  assert.equal(recovered.jobs.length,1);
  assert.equal(sqlite.prepare("SELECT count(*) AS n FROM job_provider_pause").get().n,0);
  // A concurrent sibling can arrive before the probe succeeds. On the next
  // request both feeds must be available and neither may have billed twice.
  await search({location:"Berlin"},{...env,jobAccount:"both"});
  assert.equal(requests.length,count+2);
});

test("TheirStack tech routing includes AI and ML engineer titles across markets",()=>{
  for(const role of ["Artificial Intelligence Engineer","AI Engineer","MLOps Engineer","Senior ML Engineer","Generative AI Engineer"])assert.ok(isTechJob(role),role);
  for(const role of ["Retail Associate","Account Manager","Maintenance Engineer"])assert.equal(isTechJob(role),false,role);
});

function primarySetup(t){
  const fixture=fantasticSetup(t);
  Object.assign(fixture.env,{THEIRSTACK_ENABLED:"1",THEIRSTACK_LICENSE_SCOPE:"paid:fixture",THEIRSTACK_PRIMARY:"1",THEIRSTACK_API_KEY:"test-stack",GOOGLE_JOBS_PROVIDER:"jsearch",
    JSEARCH_API_KEY:"ak_fixture",JSEARCH_AUTO:"1",JSEARCH_MAX_PAGES:"1",PAID_SOURCES_ALWAYS:"1",PAID_USER_DAILY_CALLS:100,JSEARCH_DAILY_CALLS:100});
  return fixture;
}
const stackJob=(i,code="DE",title="Software Engineer")=>({job_title:title,company:"Org "+i,
  country_code:code,location:code==="DE"?"Berlin, Germany":code,url:"https://openings.example/ts/"+code+"/"+i,
  date_posted:new Date().toISOString().slice(0,10),description:"Develop software for customers."});

test("unapproved access skips TheirStack without losing the JSearch supplement",async t=>{
  const {env,search,install}=primarySetup(t);
  let stackCalls=0;
  install(url=>{
    if(url.hostname==="api.theirstack.com"){stackCalls++;return Response.json({data:[stackJob(1)]});}
    if(url.hostname==="api.openwebninja.com")return Response.json({data:{jobs:[{job_title:"Software Engineer",
      employer_name:"Other",job_location:"Berlin, Germany",job_country:"DE",job_apply_link:"https://openings.example/other"}]}});
  });
  for(const scope of [undefined,"evaluation","paid:","monthly"]){
    const result=await search({variants:"",theirStackEvaluation:"true",THEIRSTACK_LICENSE_SCOPE:"paid:fake"},
      {...env,THEIRSTACK_LICENSE_SCOPE:scope});
    assert.equal(result.sourceMetrics.theirStack.skipped,"commercial access not configured");
    assert.deepEqual(result.jobs.map(j=>j.company),["Other"]);
  }
  assert.equal(stackCalls,0);
});

for(const shared of ["0","1"])test("TheirStack isolates internal, commercial and revoked access with JOB_SHARED_PAGES="+shared,async t=>{
  const {env,search,install}=primarySetup(t);
  Object.assign(env,{JOB_SHARED_PAGES:shared,GOOGLE_JOBS_PROVIDER:"off",FANTASTIC_JOBS_ENABLED:"0"});
  let calls=0;
  install(url=>{
    if(url.hostname==="api.theirstack.com")return Response.json({data:[stackJob(++calls)]});
  });
  const jobs=async extra=>(await search({variants:""},{...env,...extra})).jobs.map(j=>j.company);
  assert.deepEqual(await jobs({theirStackEvaluation:true}),["Org 1"]);
  assert.deepEqual(await jobs({}),["Org 2"]);
  assert.deepEqual(await jobs({jobAccount:"second"}),["Org 2"]);
  assert.deepEqual(await jobs({THEIRSTACK_LICENSE_SCOPE:"paid:next"}),["Org 3"]);
  assert.deepEqual(await jobs({THEIRSTACK_LICENSE_SCOPE:""}),[]);
  assert.equal(calls,3);
});

test("pilot defers fresh paid requests behind relevant free jobs and retains Load more",async t=>{
  const {env,search,install,requests}=primarySetup(t);
  Object.assign(env,{PAID_SOURCES_ALWAYS:"0",PAID_MIN_FREE_RESULTS:"1",ATS_BOARDS_PER_SEARCH:"12"});
  const paid=[];
  install(url=>{
    if(url.hostname==="boards-api.greenhouse.io")return Response.json({jobs:[{title:"Software Engineer",company_name:"Free",
      location:{name:"Berlin, Germany"},absolute_url:"https://openings.example/free",content:"Build web applications"}]});
    if(url.hostname==="api.theirstack.com"){paid.push("ts");return Response.json({data:[stackJob(3)]});}
    if(url.hostname==="api.openwebninja.com"){paid.push("j");return Response.json({data:{jobs:[]}});}
  });
  const params={variants:"",auto:"0"};
  const first=await search(params);
  assert.equal(first.jobs.length,1);
  assert.ok(first.paidDeferred && first.next);
  assert.deepEqual(paid,[]);
  assert.equal(requests.length,0);
  const more=await search({...params,more:"1",after:first.next});
  assert.ok(more.jobs.some(job=>job.company==="Org 3"));
  assert.deepEqual(paid,["ts","j"]);
});

test("pilot keeps all cached primary and fallback matches after budgets run out",async t=>{
  const {env,search,install,requests}=primarySetup(t);
  Object.assign(env,{PAID_SOURCES_ALWAYS:"0",PAID_MIN_FREE_RESULTS:"40"});
  let calls=0;
  install(url=>{
    if(url.hostname==="api.theirstack.com"){calls++;return Response.json({data:[stackJob(2)]});}
    if(url.hostname==="api.openwebninja.com"){calls++;return Response.json({data:{jobs:[{job_title:"Software Engineer",
      employer_name:"Other",job_location:"Berlin, Germany",job_country:"DE",job_apply_link:"https://openings.example/other"}]}});}
    if(url.hostname==="data.fantastic.jobs")return Response.json([fantasticRow(url.pathname.endsWith("ats")?901:902)]);
  });
  const first=await search({variants:""});
  assert.equal(first.jobs.length,4);
  const again=await search({variants:""},{...env,jobAccount:"next",PAID_USER_DAILY_CALLS:"0",PAID_MIN_FREE_RESULTS:"1"});
  assert.deepEqual(again.jobs.map(j=>j.company).sort(),first.jobs.map(j=>j.company).sort());
  assert.equal(again.sourceMetrics.fantasticBoards.cacheHits,1);
  assert.equal(calls,2);
  assert.equal(requests.length,2);
});

test("job credit alerts use settled page sizes and are delivered once per threshold",async t=>{
  const {env,search,install,sqlite}=primarySetup(t);
  Object.assign(env,{OPS_MONITORING:"1",THEIRSTACK_MONTHLY_JOBS:"100",FANTASTIC_JOBS_ENABLED:"0"});
  sqlite.exec("CREATE TABLE service_alerts(hour INTEGER,event TEXT,occurrences INTEGER DEFAULT 1,sent INTEGER DEFAULT 0,PRIMARY KEY(hour,event))");
  sqlite.exec("INSERT INTO job_provider_budget(provider,period,calls) VALUES('theirStack:jobs',strftime('%Y-%m','now'),68)");
  install(url=>{
    if(url.hostname==="api.theirstack.com")return Response.json({data:[stackJob(5)]});
    if(url.hostname==="api.openwebninja.com")return Response.json({data:{jobs:[]}});
  });
  const sent=[];
  const flush=()=>flushAlerts(env,async row=>{sent.push(row.event);return "preview";});
  await search({variants:""});
  await flush();
  assert.deepEqual(sent,[]);
  await search({variants:"",days:"7"});
  await flush();
  await flush();
  assert.deepEqual(sent,["jobs_theirStack_jobs_month_70_percent"]);
});

test("primary TheirStack starts first and owns duplicates even when JSearch finishes first",async t=>{
  const {env,search,requests,install,sqlite}=primarySetup(t);
  const started=[],hits=[];
  env.onJobMatch=job=>hits.push(job.provider);
  let queries=[],finished=false;
  install(async (url,options)=>{
    if(url.hostname==="api.theirstack.com"){
      const query=JSON.parse(options.body);
      queries.push(query);
      started.push("TS");
      assert.equal(options.headers.Authorization,"Bearer test-stack");
      await new Promise(resolve=>setTimeout(resolve,75));
      finished=true;
      return Response.json({data:Array.from({length:10},(_,i)=>stackJob(i+query.page*10)),metadata:{total_results:null}});
    }
    if(url.hostname==="api.openwebninja.com"){
      started.push(finished?"late":"concurrent");
      return Response.json({data:{jobs:[0,20].map(i=>({job_title:"Software Engineer",employer_name:"Org "+i,job_city:"Berlin",job_country:"DE",
        job_location:"Berlin, Germany",job_apply_link:"https://openings.example/j/"+i}))}});
    }
    return emptyBoard(url);
  });
  const params={variants:"Software Developer|Software Programmer|Developer",location:"Berlin"};
  const first=await search(params);
  assert.equal(first.jobs.length,11);
  assert.equal(first.jobs.find(j=>j.company==="Org 0").provider,"theirStack");
  assert.equal(hits[0],"theirStack");
  assert.equal(started[0],"TS");
  assert.ok(started.includes("concurrent"));
  assert.deepEqual(queries[0].job_title_or,["Software Engineer","Software Developer","Software Programmer","Developer"]);
  assert.deepEqual(queries[0].job_location_pattern_or,["Berlin"]);
  assert.equal(queries[0].limit,10);
  assert.equal(queries[0].posted_at_max_age_days,30);
  assert.equal(first.sourceMetrics.theirStack.jobCredits,10);
  assert.equal(first.sourceMetrics.fantasticBoards.standby,true);
  assert.equal(first.paidDeferred,true);
  const repeat=await search({...params,auto:"0"},{...env,jobAccount:"another"});
  assert.equal(repeat.sourceMetrics.theirStack.cacheHits,1);
  assert.equal(repeat.sourceMetrics.theirStack.calls,0);
  assert.equal(repeat.jobs.length,11);
  const next=await search({...params,after:first.next,more:"1"});
  assert.equal(next.jobs.length,10);
  assert.deepEqual(queries.map(q=>q.page),[0,1]);
  assert.equal(requests.length,0);
  assert.equal(sqlite.prepare("SELECT credits FROM job_inventory_daily WHERE provider='theirStack'").get().credits,20);
});

test("primary routing accepts manual non-tech titles in every target country and bypasses all paid feeds for free-only",async t=>{
  const {env,install,requests,search}=primarySetup(t);
  const countries=[];
  install((url,options)=>{
    if(url.hostname==="api.theirstack.com"){
      const data=JSON.parse(options.body);
      countries.push(data.job_country_code_or[0]);
      assert.deepEqual(data.job_title_or,["Marketing Manager"]);
      assert.ok(data.posted_at_gte);
      return Response.json({data:Array.from({length:6},(_,i)=>stackJob(i,countries.at(-1),"Marketing Manager"))});
    }
    if(url.hostname==="api.openwebninja.com")return Response.json({data:{jobs:[]}});
    if(url.hostname==="data.fantastic.jobs")return Response.json([]);
  });
  const list=["NL","DK","SE","LU","DE","GB","US","IN","AU"];
  for(const country of list){
    const params={role:"Marketing Manager",country,auto:"0",days:"0",variants:""};
    const row=await search(params);
    assert.equal(row.sourceMetrics.theirStack.calls,1,country);
    assert.equal(row.sourceMetrics.jsearch.calls,1,country);
    assert.equal(row.jobs.length,6,country);
    const free=await search(params,{...env,jobFreeOnly:true});
    assert.equal(free.jobs.length,0);
  }
  assert.deepEqual(countries,list);
  assert.equal(requests.length,0);
});

test("Fantastic.jobs fills sparse results or an unavailable primary without replacing valid matches",async t=>{
  const {search,install,requests}=primarySetup(t);
  install((url,options)=>{
    if(url.hostname==="api.theirstack.com"){
      const q=JSON.parse(options.body);
      if(q.posted_at_max_age_days===7)return Response.json({},{status:402});
      return Response.json({data:[stackJob(10)]});
    }
    if(url.hostname==="api.openwebninja.com"){
      const size=url.searchParams.get("date_posted")==="week"?6:1;
      return Response.json({data:{jobs:Array.from({length:size},(_,i)=>({job_title:"Software Engineer",employer_name:"Other "+i,
        job_location:"Berlin, Germany",job_country:"DE",job_apply_link:"https://openings.example/j/"+i}))}});
    }
    if(url.hostname==="data.fantastic.jobs")return Response.json([fantasticRow(url.pathname.endsWith("ats")?901:902)]);
  });
  const thin=await search({variants:""});
  assert.equal(thin.jobs.length,4);
  assert.equal(requests.length,2);
  const failed=await search({variants:"",days:"7"});
  assert.equal(failed.jobs.length,8);
  assert.equal(failed.sourceMetrics.theirStack.failed,1);
  assert.equal(requests.length,4);
});

test("TheirStack reserves full credits, settles short pages and serves shared inventory at the cap",async t=>{
  const {env,search,sqlite,install}=primarySetup(t);
  const inventory=jobSourceDb(t);
  Object.assign(env,{JOB_DB:inventory.DB,THEIRSTACK_MONTHLY_JOBS:"12",FANTASTIC_JOBS_ENABLED:"0"});
  let calls=0;
  install(url=>{
    if(url.hostname==="api.theirstack.com"){
      calls++;
      return Response.json({data:Array.from({length:6},(_,i)=>stackJob(i))});
    }
    if(url.hostname==="api.openwebninja.com")return Response.json({data:{jobs:[]}});
  });
  const first=await search({variants:""});
  assert.equal(first.jobs.length,6);
  assert.equal(sqlite.prepare("SELECT calls FROM job_provider_budget WHERE provider='theirStack:jobs'").get().calls,6);
  assert.equal(sqlite.prepare("SELECT count(*) n FROM job_paid_cache").get().n,0);
  assert.ok(inventory.sqlite.prepare("SELECT count(*) n FROM job_paid_cache").get().n>0);
  const blocked=await search({variants:"",days:"7"});
  assert.match(blocked.sourceMetrics.theirStack.skipped,/job credit/);
  const repeat=await search({variants:""},{...env,jobAccount:"other"});
  assert.equal(repeat.sourceMetrics.theirStack.cacheHits,1);
  assert.equal(repeat.jobs.length,6);
  assert.equal(calls,1);
});
