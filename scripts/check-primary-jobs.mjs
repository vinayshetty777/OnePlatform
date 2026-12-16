// Isolated job API sample. Only the approved query titles, place and filters
// leave this process. No raw CV or provider responses are written to disk.
import {readFileSync} from "node:fs";
import {getDocument} from "pdfjs-dist/legacy/build/pdf.mjs";
import {parseEnv} from "node:util";
import {jobSourceDb} from "../tests/job-source-fixture.mjs";
import {searchProfileFromCv,jobMatch} from "../studio-core.mjs";
import {jobSearchResponse} from "../dist/server/index.js";
import {createHash} from "node:crypto";
import {setTimeout as delay} from "node:timers/promises";
const live=process.argv.includes("--live");
const secrets=live?parseEnv(readFileSync(process.env.QA_ENV,"utf8")):{};
const pdf=await getDocument({data:new Uint8Array(readFileSync(process.env.QA_CV)),verbosity:0}).promise;
let cv="";
for(let i=1;i<=pdf.numPages;i++){
 const page=await pdf.getPage(i);
 cv+=(await page.getTextContent()).items.map(x=>x.str+(x.hasEOL?"\n":" ")).join("")+"\n";
}
const profile=searchProfileFromCv(cv), role=profile.titles[0];
if(!/^[\p{L} +#/-]{3,70}$/u.test(role))throw Error("Check role before live sampling");

// Live mode uses the actual search worker and its unmodified query parameters.
// Compare isolated providers by replaying the exact same pages in memory.
const markets=["NL","DK","SE","LU","DE","GB","US","IN","AU"];
const native=globalThis.fetch;
if(live && (!secrets.JSEARCH_API_KEY?.startsWith("ak_") || !secrets.THEIRSTACK_API_KEY))throw Error("Missing local keys");
const records=new Map(), stopped=new Set();
let market,stage,requests,missing=0;
const hash=x=>createHash("sha256").update(x).digest("hex");
globalThis.fetch=async(input,opts)=>{
  const u=new URL(input);
  const name=u.href==="https://api.theirstack.com/v1/jobs/search"?"TS":
    u.origin==="https://api.openwebninja.com" && u.pathname==="/jsearch/search-v2"?"J":
    u.origin==="https://data.fantastic.jobs" && ["/v1/active-ats","/v1/active-jb"].includes(u.pathname)?"F":null;
  if(!name)return Response.json(u.hostname==="api.lever.co"?[]:{jobs:[],data:[],content:[],totalFound:0});
  const identity=hash(u.href+"|"+(opts.body||""));
  if(stage!=="pair"){
    if(stage==="cached" || !records.has(identity)){missing++;throw Error("Unexpected paid request");}
    return Response.json(records.get(identity));
  }
  if(name==="TS"){
    const q=JSON.parse(opts.body);
    if(q.job_country_code_or[0]!==market || q.page!==0 || q.limit!==10 || q.job_title_or.length!==4 || q.posted_at_max_age_days!==30)
      throw Error("Unexpected TheirStack search");
  }
  if(name==="J" && (u.searchParams.get("country")!==market.toLowerCase() || u.searchParams.get("num_pages")!=="1" || u.searchParams.has("cursor")))throw Error("Unexpected JSearch search");
  if(name==="F" && u.searchParams.get("limit")!=="5")throw Error("Unbounded fallback");
  if(stopped.has(name) || requests.filter(x=>x.name===name).length>=({TS:1,J:4,F:2})[name])throw Error("Sample capped");
  const started=performance.now();
  const entry={name};
  requests.push(entry);
  if(!live){
    const stub=name==="TS"?{data:Array.from({length:10},(_,i)=>({job_title:role,company:"Practice "+i,country_code:market,location:market,url:"https://example.org/"+i})),metadata:{}}:
      name==="J"?{data:{jobs:[]}}:[];
    records.set(identity,stub);
    return Response.json(stub);
  }
  const response=await native(input,{...opts,redirect:"error"});
  entry.status=response.status;
  if([401,402,403,429].includes(response.status))stopped.add(name);
  if(!response.ok)return response;
  const data=await response.json();
  entry.ms=Math.round(performance.now()-started);
  entry.raw=(name==="TS"?data.data:name==="J"?data.data.jobs:data).length;
  if(name==="TS"){
    entry.credits=Number(response.headers.get("x-credits-charged")??entry.raw);
    entry.remaining=response.headers.get("x-credits-remaining");
  }
  records.set(identity,data);
  return Response.json(data);
};
const databases=[];
function setup(){
  const {DB,sqlite}=jobSourceDb({after(){}});
  databases.push(sqlite);
  sqlite.exec(readFileSync(new URL("../drizzle/0023_service_operations.sql",import.meta.url),"utf8").split("CREATE TABLE withdrawal_requests")[0]);
  return DB;
}
const configs={pair:setup(),TS:setup(),J:setup()};
const scores=new Map();
async function run(s){
  stage=s;
  const u=new URL("https://"+s.toLowerCase()+".local/api/jobs");
  u.search=new URLSearchParams({country:market,role,auto:"1",days:"30",signals:profile.skillSignals.join(","),relatedTitles:profile.relatedTitles[role].join("|")});
  const t=performance.now();let first=null;
  const res=await jobSearchResponse(new Request(u),{DB:configs[s]||configs.pair,
    ...s!=="J"&&{THEIRSTACK_API_KEY:secrets.THEIRSTACK_API_KEY||"fixture"},
    ...s!=="TS"&&{JSEARCH_API_KEY:secrets.JSEARCH_API_KEY||"ak_stub"},
    ...["pair","cached"].includes(s)&&{FANTASTIC_JOBS_ENABLED:"1",FANTASTIC_JOBS_API_KEY:secrets.FANTASTIC_JOBS_API_KEY||"fixture"},
    theirStackEvaluation:true,THEIRSTACK_PRIMARY:"1",THEIRSTACK_ENABLED:"1",GOOGLE_JOBS_PROVIDER:"jsearch",JSEARCH_AUTO:"1",JSEARCH_MAX_PAGES:"1",
    JOB_SOURCES_LOCAL_EXPANSION:"1",PAID_SOURCES_ALWAYS:"1",PAID_USER_DAILY_CALLS:"100",JSEARCH_DAILY_CALLS:"500",BUNDESAGENTUR_ENABLED:"0",
    jobAccount:s,onJobMatch:()=>{first??=Math.round(performance.now()-t)}},null,u);
  const page=await res.json();
  if(!res.ok)throw Error("Search failed "+res.status);
  const ms=Math.round(performance.now()-t);
  const jobs=page.jobs.map(j=>{
    const key=hash(JSON.stringify([j.title,j.url,j.description,j.location,j.posted]));
    if(!scores.has(key))scores.set(key,jobMatch(j,profile,cv).score);
    return [hash(j.url),scores.get(key)];
  });
  const values=jobs.map(j=>j[1]).sort((a,b)=>a-b);
  return {ms,first,n:jobs.length,good:values.filter(n=>n>=70).length,median:values.length?(values[Math.floor(values.length/2)]+values[Math.floor((values.length-1)/2)])/2:null,
    signature:hash(JSON.stringify(jobs.sort())),providers:Object.fromEntries(["jsearch","theirStack","fantasticAts","fantasticBoards"].map(id=>[id,page.jobs.filter(j=>j.provider===id).length]))};
}
const selected=markets.filter(c=>!process.env.QA_MARKETS || process.env.QA_MARKETS.split(",").includes(c));
if(!selected.length)throw Error("Select at least one test market");
for(const code of selected){
  market=code;requests=[];records.clear();
  const start=Date.now();
  const pair=await run("pair");
  const cached=await run("cached");
  const J=await run("J"),TS=await run("TS");
  const same=pair.signature===cached.signature;
  const out={country:code,pair,cached,J,TS,requests,same,added:pair.n-J.n};
  console.log("PAIR",JSON.stringify(out));
  if(!same || requests[0]?.name!=="TS" || requests.filter(x=>x.name==="TS").length!==1||requests.filter(x=>x.name==="J").length!==4||requests.some(x=>x.status && x.status!==200))process.exitCode=1;
  if(stopped.has("TS")||stopped.has("J"))break;
  if(live)await delay(Math.max(0,1100-(Date.now()-start)));
}
for(const sqlite of databases)sqlite.close();
console.log("Unexpected replay requests",missing);
if(missing)process.exitCode=1;
