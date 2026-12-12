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
  assert.equal(expanded.sourceMetrics.jsearch.calls,4);
  assert.equal(peak,3);
  const hit=await get("third");
  assert.equal(hit.jobs.length,4);
  assert.equal(hit.sourceMetrics.jsearch.cacheHits,1);
  assert.equal(hit.sourceMetrics.jsearch.calls,0);
  assert.equal(requests.length,5);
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
  Object.assign(env,{JSEARCH_API_KEY:"ak_fixture",GOOGLE_JOBS_PROVIDER:"jsearch",GOOGLE_JOBS_ALWAYS:"1",THEIRSTACK_ENABLED:"1",THEIRSTACK_API_KEY:"fixture"});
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
    onJobMatch:j=>hits.push(j),SEARCHAPI_API_KEY:"fixture",THEIRSTACK_ENABLED:"1",THEIRSTACK_API_KEY:"fixture"});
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
    SEARCHAPI_API_KEY:"fixture",THEIRSTACK_ENABLED:"1",THEIRSTACK_API_KEY:"fixture",onJobMatch(){}});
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
    const url=new URL("https://source-test.example/api/jobs");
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
    assert.equal(url.searchParams.get("location_advanced"),'"London" AND "United Kingdom"');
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
