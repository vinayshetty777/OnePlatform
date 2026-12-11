import test from "node:test";
import assert from "node:assert/strict";
import {jobSearchResponse,jobSeniority} from "../dist/server/index.js";
import {countryNames,worldCountries,worldPlaceCountry} from "../job-geo.mjs";
import {jobSourceDb} from "./job-source-fixture.mjs";
const env={SEARCHAPI_API_KEY:"fixture",JSEARCH_API_KEY:"ak_fixture",ARBEITNOW_ENABLED:"0",BUNDESAGENTUR_ENABLED:"0",REMOTIVE_ENABLED:"0"};
test("countries without a curated city list use their own search and reject other countries",async t=>{
  assert.equal(Object.keys(countryNames).length,249);
  assert.equal(Object.keys(worldCountries).length,246);
  assert.equal(worldPlaceCountry({name:"Atlanta, Georgia, USA"}),"US");
  assert.equal(worldPlaceCountry({name:"Tbilisi, Georgia"}),"GE");
  t.mock.method(globalThis,"fetch",async raw=>{
    const url=new URL(raw);
    if(url.hostname!=="api.openwebninja.com")throw Error("Offline source");
    assert.equal(url.searchParams.get("country"),"gh");
    assert.match(url.searchParams.get("query"),/Accra, Ghana/);
    const row=(city,country)=>({job_title:"Data Analyst",job_city:city,job_country:country,job_location:city,employer_name:"Example",job_apply_link:"https://example.org/"+city});
    return Response.json({data:{jobs:[row("Accra","GH"),row("Kumasi","GH"),row("Lagos","NG")]}});
  });
  const url=new URL("https://world.example/api/jobs?country=gh&role=data&location=Accra");
  const result=await (await jobSearchResponse(new Request(url),{...env,DB:jobSourceDb(t).DB,GOOGLE_JOBS_PROVIDER:"jsearch",SEARCHAPI_API_KEY:""},null,url)).json();
  assert.deepEqual(result.jobs.map(x=>x.url),["https://example.org/Accra"]);
});
test("world searches route a direct JSearch key to OpenWeb Ninja",async t=>{
  const requests=[];
  const deadlines=new WeakMap();
  const timeout=AbortSignal.timeout.bind(AbortSignal);
  t.mock.method(AbortSignal,"timeout",ms=>{
    const signal=timeout(ms);
    deadlines.set(signal,ms);
    return signal;
  });
  t.mock.method(globalThis,"fetch",async(raw,options)=>{
    const url=new URL(raw);
    if(!url.hostname.includes("openwebninja") && !url.hostname.includes("rapidapi"))throw Error("Offline source");
    assert.equal(deadlines.get(options.signal),25000);
    requests.push([url.origin+url.pathname,url.searchParams.get("country"),options.headers["x-api-key"]]);
    return Response.json({data:{jobs:[{job_title:"Data Analyst",employer_name:"Example",job_city:"Paris",job_country:"FR",
      job_location:"Paris, France",job_description:"Analyse sales data.",job_apply_link:"https://example.org/paris"}]}});
  });
  const url=new URL("https://world.example/api/jobs?country=fr&role=data&location=Paris");
  const response=await jobSearchResponse(new Request(url),{...env,DB:jobSourceDb(t).DB,GOOGLE_JOBS_PROVIDER:"jsearch",OPENWEBNINJA_JOBS_PRODUCT:"jsearch",SEARCHAPI_API_KEY:""},null,url);
  assert.deepEqual(requests,[["https://api.openwebninja.com/jsearch/search-v2","fr","ak_fixture"]]);
  const data=await response.json();
  assert.equal(data.jobs[0]?.source,"JSearch");
});
test("the selected Real-Time Jobs Data product uses numbered single pages and keeps the selected city and experience",async t=>{
  const pages=[];
  t.mock.method(globalThis,"fetch",async raw=>{
    const url=new URL(raw);
    if(url.hostname!=="api.openwebninja.com")throw Error("Offline source");
    assert.equal(url.pathname,"/realtime-jobs-data/google-jobs/search");
    assert.equal(url.searchParams.get("num_pages"),"1");
    assert.equal(url.searchParams.get("date_posted"),"3days");
    assert.equal(url.searchParams.get("country"),"de");
    assert.equal(url.searchParams.has("cursor"),false);
    const page=Number(url.searchParams.get("page"));pages.push(page);
    return Response.json({status:"OK",data:Array.from({length:page===1?10:1},(_,i)=>({
      job_title:"Data Analyst",employer_name:"Example",job_city:i===2?"Munich":"Berlin",job_country:"DE",
      job_location:i===2?"Munich":"Berlin",job_description:"Analyse data.",required_experience_years:i===1?4:1,
      job_apply_link:"https://example.org/"+page+"/"+i,job_posted_at_datetime_utc:new Date().toISOString()
    }))});
  });
  const config={...env,DB:jobSourceDb(t).DB,GOOGLE_JOBS_PROVIDER:"jsearch",SEARCHAPI_API_KEY:"",OPENWEBNINJA_JOBS_PRODUCT:"realtime-jobs-data"};
  const url=new URL("https://product.example/api/jobs?country=germany&role=data&location=Berlin&days=3&entry=1");
  const get=async()=>await (await jobSearchResponse(new Request(url),config,null,url)).json();
  const first=await get();
  assert.deepEqual(first.providers,["Real-Time Jobs Data"]);assert.equal(first.jobs.length,8);
  assert.ok(first.jobs.every(j=>j.source==="Real-Time Jobs Data"));assert.ok(first.next);
  url.searchParams.set("after",first.next);
  const last=await get();assert.equal(last.jobs.length,1);assert.equal(last.next,null);
  assert.deepEqual(pages,[1,2]);
});
test("entry-level evidence covers ordinary titles and respects an explicit experience requirement",()=>{
  assert.equal(jobSeniority({title:"Junior Analyst",description:"Requires 4 years of hands-on experience."}),"Mid-level");
  assert.equal(jobSeniority({title:"Analyst",description:"1 to 2 years working in analytics."}),"Entry / associate");
  assert.equal(jobSeniority({title:"Analyst",description:"1 bis 2 Jahre praktische Erfahrung mit SQL."}),"Entry / associate");
  assert.equal(jobSeniority({title:"Senior Engineer",experienceRange:{min:1}}),"Senior / lead");
});
for(const [country,city,state,other] of [["india","Mumbai","Maharashtra","Navi Mumbai"],["germany","Munich","Bavaria","Garching"]]){
  test(country+" pages keep city, date and entry scope, and are reusable across sessions",async t=>{
    const calls=[],countryName=country==="india"?"India":"Germany",config={...env,DB:jobSourceDb(t).DB};
    const listing=(id,title,location,days,description)=>({title,company_name:"Employer",location:location+", "+countryName,description,
      detected_extensions:{posted_at:days+" days ago"},apply_links:[{link:"https://employer.example/jobs/"+id}]});
    t.mock.method(globalThis,"fetch",async raw=>{
      const url=new URL(raw);
      if(url.hostname==="boards-api.greenhouse.io" && url.pathname.includes("/capco/")){
        const fresh=new Date().toISOString();
        const opening=(id,place,extra={})=>({title:"Software Engineer",company_name:"Reference Co",
          location:{name:place+", "+countryName},first_published:fresh,content:"1 year of professional experience required.",
          absolute_url:"https://reference.example/jobs/"+id,...extra});
        return Response.json({jobs:[opening("opening-a",city),opening("opening-b",city),opening("outside",other),
          opening("updated-date",city,{first_published:null,updated_at:fresh}),opening("undated",city,{first_published:null}),
          opening("old-publication",city,{first_published:"2020-01-01",updated_at:fresh})]});
      }
      if(url.hostname==="www.searchapi.io"){
        const engine=url.searchParams.get("engine");calls.push(engine);
        if(engine==="naukri_jobs"){
          assert.equal(url.searchParams.get("q"),"software engineer");
          const second=url.searchParams.get("page")==="2";
          return Response.json({jobs:[{title:"Software Developer",company_name:"Example",location:"Mumbai",experience:{min:0,max:2,text:"0-2 Yrs"},
            date:new Date().toISOString().slice(0,10),link:"https://employer.example/jobs/"+(second?"later":"naukri")}],pagination:second?{}:{next:2}});
        }
        assert.equal(engine,"google_jobs");
        assert.equal(url.searchParams.get("location").toLowerCase(),[city,state,countryName].join(", ").toLowerCase());
        assert.doesNotMatch(url.searchParams.get("q"),/junior/i);
        const second=url.searchParams.get("next_page_token")==="next";
        const row=listing("requisition",country==="india"?"Software Engineer I":"Softwareentwickler",city,0,"0 bis 2 Jahre Berufserfahrung");
        return Response.json({jobs:second?[row,listing("two","Junior Software Engineer",city,0,"")]:
          [row,listing("not-city","Software Engineer I",other,0,""),listing("stale","Software Engineer I",city,8,""),
           listing("senior","Senior Software Engineer",city,0,""),listing("unknown","Software Engineer",city,0,""),
           listing("wrong","Office Administrator",city,0,""),...Array.from({length:4},(_,i)=>listing("wrong"+i,"Office Administrator",city,0,""))],pagination:second?{}:{next_page_token:"next"}});
      }
      if(url.hostname==="api.openwebninja.com"){
        assert.equal(url.pathname,"/jsearch/search-v2");
        calls.push("jsearch");assert.doesNotMatch(url.searchParams.get("query"),/junior/i);
        const second=url.searchParams.has("cursor");
        return Response.json({data:{jobs:second?[]:[{job_title:"Software Engineer I",employer_name:"Other",job_city:city,
          job_country:country==="india"?"IN":"DE",job_location:city,job_description:"Develop software.",job_apply_link:"https://other.example/job"}],cursor:second?null:"j2"}});
      }
      throw Error("Source unavailable in fixture");
    });
    const endpoint=new URL("https://"+country+".example/api/jobs");
    endpoint.search=new URLSearchParams({country,location:city,role:"SWE",variants:"Software Developer",entry:"1",days:"7"});
    async function get(query){const r=await jobSearchResponse(new Request(query),config,null,query);return {status:r.status,...await r.json()};}
    const one=await get(endpoint);assert.equal(one.status,200);assert.ok(one.next);
    assert.deepEqual(one.jobs.filter(j=>j.source==="Greenhouse").map(j=>j.url).sort(),[
      "https://reference.example/jobs/opening-a","https://reference.example/jobs/opening-b",
      "https://reference.example/jobs/undated","https://reference.example/jobs/updated-date"]);
    assert.ok(one.jobs.some(j=>j.url.endsWith("/requisition")));assert.ok(!calls.includes("jsearch"));
    assert.deepEqual(one.diagnostics.regionalBoards,{fetched:20,role:10,date:2,level:4,location:2,invalid:0,matched:1,duplicates:1,failed:0});
    const count=calls.length;assert.equal((await get(endpoint)).next,one.next);assert.equal(calls.length,count);
    const next=new URL(endpoint);next.searchParams.set("after",one.next);
    const two=await get(next);assert.equal(two.next,null);assert.ok(two.jobs.some(j=>j.url.endsWith("/two")));
    assert.equal(two.diagnostics.regionalBoards.duplicates,3);assert.ok(!two.jobs.some(j=>j.url.endsWith("/requisition")));
    const used=calls.length;await get(next);assert.equal(calls.length,used);
    next.searchParams.set("location",other);assert.equal((await get(next)).status,410);
    endpoint.searchParams.set("unknown","1");assert.ok((await get(endpoint)).jobs.some(j=>j.url.endsWith("/unknown")));
    endpoint.searchParams.set("days","14");
    const dated=(await get(endpoint)).jobs;
    assert.ok(dated.some(job=>job.url.endsWith("/undated")));
    assert.ok(dated.some(job=>job.url.endsWith("/updated-date") && job.updated && !job.posted));
    assert.ok(!dated.some(job=>job.url.endsWith("/old-publication")));
  });
}
