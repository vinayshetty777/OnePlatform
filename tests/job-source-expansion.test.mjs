import test from "node:test";
import assert from "node:assert/strict";
import {jobSearchResponse} from "../dist/server/index.js";
import {remoteEligible,xmlJobs} from "../job-source-connectors.mjs";
import {atsTenant,boardRows,discoverBoards} from "../job-ats-registry.mjs";
import {jobSourceDb} from "./job-source-fixture.mjs";

const settings=t=>({DB:jobSourceDb(t).DB,JOB_SOURCES_LOCAL_EXPANSION:"1",GOOGLE_JOBS_PROVIDER:"off",ATS_BOARDS_PER_SEARCH:"1",BUNDESAGENTUR_ENABLED:"0"});
const date=new Date().toISOString();
async function search(env,{market="GB",city="London",remote=false,role="Data Engineer"}={}){
  const url=new URL("https://expanded.example/api/jobs");
  url.search=new URLSearchParams({country:market,role,location:city,variants:"",days:"30",...(remote && {remote:"1",timezone:"+0:00"})});
  const response=await jobSearchResponse(new Request(url,{headers:{"User-Agent":"test-agent"}}),env,null,url);
  assert.equal(response.status,200);
  return response.json();
}
function empty(url){
  if(url.hostname==="api.lever.co")return Response.json([]);
  if(url.hostname==="api.smartrecruiters.com")return Response.json({content:[]});
  if(url.hostname.includes("personio"))return new Response("<workzag-jobs/>");
  return Response.json({jobs:[],data:[]});
}
test("Careerjet sends Basic auth and transient requester details, paginates and preserves the redirect",async t=>{
  const env={...settings(t),CAREERJET_APPROVED:"1",CAREERJET_API_KEY:"fake-key",CAREERJET_REFERRER:"https://preview.example/jobs",
    jobUserIp:"192.0.2.1"};
  const pages=[];
  t.mock.method(globalThis,"fetch",async(raw,options)=>{
    const u=new URL(raw);
    if(u.hostname!=="search.api.careerjet.net")return empty(u);
    assert.equal(options.headers.Authorization,"Basic "+btoa("fake-key:"));
    assert.equal(options.headers.Referer,env.CAREERJET_REFERRER);
    assert.equal(u.searchParams.get("user_ip"),"192.0.2.1");
    assert.equal(u.searchParams.get("user_agent"),"test-agent");
    assert.equal(u.searchParams.get("locale_code"),"en_GB");
    assert.equal(u.searchParams.get("location"),"London");
    assert.equal(u.searchParams.get("keywords"),"Data Engineer");
    const page=Number(u.searchParams.get("page"));pages.push(page);
    return Response.json({pages:2,hits:51,jobs:Array.from({length:page===1?50:1},(_,i)=>({
      title:"Data Engineer",company:"Employer "+page+" "+i,locations:"London",date,url:"https://careerjet.co.uk/redirect/"+page+"/"+i
    }))});
  });
  const result=await search(env);
  assert.deepEqual(pages,[1,2]);
  assert.equal(result.jobs.length,51);
  assert.equal(result.jobs[0].attribution.label,"Careerjet");
  assert.match(result.jobs[0].url,/careerjet\.co\.uk\/redirect/);
  const blocked=await search({...env,CAREERJET_MONTHLY_CALLS:"0"});
  assert.equal(blocked.sourceMetrics.careerjet.skipped,"monthly budget reached");
});
test("CareerOneStop routes to the US Jobs v2 path and applies the correct auth, radius and posting window",async t=>{
  const env={...settings(t),CAREERONESTOP_USER_ID:"user",CAREERONESTOP_TOKEN:"fake"};
  t.mock.method(globalThis,"fetch",async(raw,options)=>{
    const u=new URL(raw);
    if(u.hostname!=="api.careeronestop.org")return empty(u);
    assert.match(decodeURIComponent(u.pathname),/\/user\/Data Engineer\/New York\/10\/Relevance\/DESC\/1\/50\/30/);
    assert.equal(options.headers.Authorization,"Bearer fake");
    return Response.json({Jobs:[{JobTitle:"Data Engineer",Company:"Employer",Location:"New York, NY",AcquisitionDate:date,URL:"https://employer.example/jobs/one"}]});
  });
  const result=await search(env,{market:"US",city:"New York"});
  assert.equal(result.jobs.find(j=>j.provider==="careeronestop")?.attribution?.label,"CareerOneStop");
});
test("JobTech issues localized municipality searches and parses publication and employer fields",async t=>{
  const env=settings(t);
  const offsets=[];
  t.mock.method(globalThis,"fetch",async raw=>{
    const u=new URL(raw);
    if(u.hostname!=="jobsearch.api.jobtechdev.se")return empty(u);
    assert.equal(u.searchParams.get("municipality"),"0180");
    assert.ok(u.searchParams.get("published-after"));
    const offset=Number(u.searchParams.get("offset"));offsets.push(offset);
    return Response.json({total:{value:51},hits:Array.from({length:offset?1:50},(_,i)=>({
      headline:"Data Engineer",employer:{name:"Stockholm Company "+(offset+i)},workplace_address:{municipality:"Stockholm"},
      publication_date:date,webpage_url:"https://arbetsformedlingen.se/platsbanken/annonser/"+(i+offset)
    }))});
  });
  const result=await search(env,{market:"SE",city:"Stockholm"});
  assert.deepEqual(offsets,[0,50]);
  assert.equal(result.jobs.length,51);
  assert.equal(result.jobs[0].attribution.label,"Arbetsförmedlingen");
  assert.equal(result.sourceMetrics.nav,undefined);
});
test("NAV reads the published feed envelope, stores active listings and keeps the declared apply URL",async t=>{
  const env={...settings(t),NAV_JOB_FEED_TOKEN:"fixture"};
  const requests=[];
  t.mock.method(globalThis,"fetch",async(raw,options)=>{
    const u=new URL(raw);
    if(u.hostname!=="pam-stilling-feed.nav.no")return empty(u);
    requests.push(u.pathname);
    assert.equal(options.headers.Authorization,"Bearer fixture");
    if(u.pathname.endsWith("/feed"))return Response.json({items:[{_feed_entry:{uuid:"1",status:"ACTIVE"}}],next_url:null});
    return Response.json({status:"ACTIVE",json:{title:"Data Engineer",employer:{name:"Oslo Employer"},published:date,
      workLocations:[{city:"Oslo",country:"NO"}],applicationUrl:"https://oslo.example/apply"}});
  });
  const result=await search(env,{market:"NO",city:"Oslo"});
  assert.deepEqual(requests,["/api/v1/feed","/api/v1/feedentry/1"]);
  assert.equal(result.jobs[0].url,"https://oslo.example/apply");
  assert.equal(result.jobs[0].attribution.label,"NAV Arbeidsplassen");
});
test("SerpApi handles the selected market and a full page cursor with no successful second Google provider",async t=>{
  const env={...settings(t),SERPAPI_API_KEY:"fixture",SERPAPI_MAX_PAGES:"2",GOOGLE_JOBS_PROVIDER:"serpapi",JSEARCH_API_KEY:"unused"};
  const tokens=[];
  t.mock.method(globalThis,"fetch",async raw=>{
    const u=new URL(raw);
    assert.ok(!u.hostname.includes("rapidapi") && !u.hostname.includes("searchapi.io"));
    if(u.hostname!=="serpapi.com")return empty(u);
    assert.equal(u.searchParams.get("gl"),"gb");
    assert.equal(u.searchParams.get("location"),"London");
    assert.equal(u.searchParams.get("api_key"),"fixture");
    const cursor=u.searchParams.get("next_page_token");tokens.push(cursor);
    return Response.json({jobs_results:Array.from({length:cursor?1:10},(_,i)=>({
      title:"Data Engineer",company_name:"Employer "+cursor+" "+i,location:"London",detected_extensions:{posted_at:"1 day ago"},
      apply_options:[{link:"https://example.org/"+cursor+"/"+i}]})),serpapi_pagination:{next_page_token:"next"}});
  });
  const result=await search(env);
  assert.deepEqual(tokens,[null,"next"]);assert.equal(result.jobs.length,11);
  assert.equal(result.sourceMetrics.jsearch.calls,0);
});
test("Talent uses the contracted feed and authorized market while keeping its tracking URL",async t=>{
  const env={...settings(t),TALENT_PUBLISHER_ID:"id",TALENT_FEED_URL:"https://feed.example/jobs",TALENT_MARKETS:"GB",TALENT_FEED_TOKEN:"fixture"};
  t.mock.method(globalThis,"fetch",async(raw,options)=>{
    const u=new URL(raw);
    if(u.hostname!=="feed.example")return empty(u);
    assert.equal(options.headers.Authorization,"Bearer fixture");
    return new Response("<jobs><job><title><![CDATA[Data Engineer]]></title><company>Company</company><city>London</city><country>GB</country><url>https://www.talent.com/redirect?a=1&amp;b=2</url></job></jobs>");
  });
  const result=await search(env);
  assert.equal(result.jobs.find(j=>j.provider==="talent")?.url,"https://www.talent.com/redirect?a=1&b=2");
});
test("remote connectors run only when requested and preserve geographic eligibility and attribution",async t=>{
  const env={...settings(t),HIMALAYAS_API_KEY:"test-himalayas"};
  const calls=[];
  t.mock.method(globalThis,"fetch",async(raw,options)=>{
    const u=new URL(raw);
    if(u.hostname==="himalayas.app"){
      assert.equal(options.headers.Authorization,"Bearer test-himalayas");
      assert.equal(u.searchParams.get("country"),"GB");calls.push("himalayas");
      return Response.json({jobs:u.searchParams.get("page")==="1"?[{title:"Data Engineer",companyName:"Worldwide Co",applicationLink:"https://himalayas.app/jobs/2",
        locationRestrictions:["GB"],timezoneRestrictions:[],pubDate:Math.floor(Date.now()/1000)}]:[]});
    }
    if(u.hostname==="remoteok.com"){
      calls.push("remoteok");
      return Response.json([{legal:"source credit"},{position:"Data Engineer",company:"Remote Co",location:"United Kingdom",date,url:"https://remoteok.com/remote-jobs/1"},
        {position:"Data Engineer",company:"Outside",location:"US",date,url:"https://remoteok.com/remote-jobs/2"}]);
    }
    return empty(u);
  });
  await search(env);assert.deepEqual(calls,[]);
  const result=await search(env,{remote:true});
  assert.deepEqual(result.jobs.map(j=>j.provider).sort(),["himalayas","remoteok"]);
  assert.ok(result.jobs.every(j=>j.attribution && j.attributionRequired));
  assert.equal(remoteEligible("EU","GB"),false);
  assert.equal(remoteEligible("Worldwide","IN"),true);
});
test("ATS discovery rejects lookalike hosts and only schedules verified boards",async t=>{
  const {DB,sqlite}=jobSourceDb(t);
  assert.equal(atsTenant("https://jobs.lever.co.bad.example/company/123"),null);
  assert.deepEqual(atsTenant("https://tenant.teamtailor.com/jobs/123"),{ats:"teamtailor",tenant:"tenant"});
  assert.deepEqual(atsTenant("https://join.com/companies/tenant/123"),{ats:"join",tenant:"tenant"});
  await discoverBoards({DB},"SE",[{url:"https://tenant.recruitee.com/o/example"}]);
  assert.deepEqual(await boardRows({DB},"SE",[]),[]);
  assert.equal(sqlite.prepare("SELECT status FROM job_ats_boards").get().status,"candidate");
  sqlite.exec("UPDATE job_ats_boards SET status='approved'");
  assert.equal((await boardRows({DB},"SE",[]))[0].tenant,"tenant");
  assert.deepEqual(xmlJobs("<rss><item><title>A &amp; B</title></item></rss>","item",["title"]),[{title:"A & B"}]);
});

test("approved Teamtailor boards only show the vacancies in their selected market",async t=>{
  const env=settings(t);
  env.DB.prepare("INSERT INTO job_ats_boards(ats,tenant,market,status,observed_at) VALUES('teamtailor','example','FR','approved',unixepoch())").bind().run();
  t.mock.method(globalThis,"fetch",async raw=>{
    const url=new URL(raw);
    if(url.hostname!=="example.teamtailor.com")return empty(url);
    assert.equal(url.pathname,"/jobs.rss");
    assert.equal(url.searchParams.get("per_page"),"100");
    return new Response("<rss><channel><item><title>Data Engineer</title><link>https://example.teamtailor.com/jobs/1</link><location>Paris, France</location></item>"+
      "<item><title>Data Engineer</title><link>https://example.teamtailor.com/jobs/2</link><location>London, UK</location></item></channel></rss>");
  });
  const result=await search(env,{market:"FR",city:"Paris"});
  assert.equal(result.jobs.length,1);assert.equal(result.jobs[0].source,"Teamtailor");
});
test("approved Recruitee uses the Careers Site token header",async t=>{
  const env={...settings(t),jobAccount:"recruitee-fixture"};
  env.ATS_TENANT_CREDENTIALS={"recruitee/example":"fixture"};
  env.DB.prepare("INSERT INTO job_ats_boards(ats,tenant,market,status,observed_at) VALUES('recruitee','example','FR','approved',unixepoch())").bind().run();
  t.mock.method(globalThis,"fetch",async(raw,options)=>{
    const url=new URL(raw);
    if(url.hostname!=="example.recruitee.com")return empty(url);
    assert.equal(options.headers["X-Careers-Sites-Token"],"fixture");
    return Response.json({offers:[{title:"Data Engineer",location:"Paris, France",careers_url:"https://example.recruitee.com/o/example"}]});
  });
  assert.equal((await search(env,{market:"FR",city:"Paris"})).jobs[0].source,"Recruitee");
});
test("a budget-paused SerpApi search falls back to one successful JSearch call",async t=>{
  const env={...settings(t),GOOGLE_JOBS_PROVIDER:"serpapi",SERPAPI_API_KEY:"fixture",SERPAPI_MONTHLY_CALLS:"0",JSEARCH_API_KEY:"ak_fixture"};
  let calls=0;
  t.mock.method(globalThis,"fetch",async raw=>{
    const url=new URL(raw);
    assert.notEqual(url.hostname,"serpapi.com");
    if(url.hostname!=="api.openwebninja.com")return empty(url);
    calls++;
    return Response.json({data:{jobs:[{job_title:"Data Engineer",employer_name:"Example",job_city:"London",job_country:"GB",
      job_apply_link:"https://example.com/job/1"}]}});
  });
  const result=await search(env);
  assert.equal(calls,1);
  assert.equal(result.sourceMetrics.serpapi.skipped,"monthly budget reached");
  assert.match(result.warnings.join(" "),/JSearch used as fallback/);
});

test("tenant-only BambooHR and JOIN list only authorized open postings",async t=>{
  const env={...settings(t),ATS_BOARDS_PER_SEARCH:"2",jobAccount:"tenant-fixture",
    ATS_TENANT_CREDENTIALS:{"bamboohr/example":"fixture-bamboo","join/example":"fixture-join"}};
  env.DB.prepare("INSERT INTO job_ats_boards(ats,tenant,market,label,status,observed_at) VALUES('bamboohr','example','FR','Bamboo employer','approved',unixepoch()),('join','example','FR','JOIN employer','approved',unixepoch())").bind().run();
  const joinCursors=[];
  t.mock.method(globalThis,"fetch",async(raw,options)=>{
    const u=new URL(raw);
    if(u.hostname==="example.bamboohr.com"){
      assert.equal(options.headers.Authorization,"Basic "+btoa("fixture-bamboo:x"));
      assert.equal(u.searchParams.get("statusGroups"),"Open");
      return Response.json([{title:"Data Engineer",status:"Open",location:{city:"Paris, France"},publicUrl:"https://example.bamboohr.com/careers/1"}]);
    }
    if(u.hostname==="api.join.com"){
      assert.equal(options.headers.Authorization,"Bearer fixture-join");
      assert.equal(options.headers["Join-Version"],"2026-11-17");
      assert.equal(u.searchParams.get("status"),"ONLINE");
      assert.equal(u.searchParams.get("countryCode"),"FR");
      const cursor=u.searchParams.get("cursor");joinCursors.push(cursor);
      return Response.json({data:[{title:"Data Engineer",status:cursor?"OFFLINE":"ONLINE",location:{city:"Paris"},publicUrl:"https://join.com/companies/example/1"}],nextCursor:cursor?null:"second"});
    }
    return empty(u);
  });
  const result=await search(env,{market:"FR",city:"Paris"});
  assert.equal(result.jobs.length,2);
  assert.deepEqual(joinCursors,[null,"second"]);
});
