// Opt-in local comparison. No CV text or profile is persisted or sent to the providers.
// Capture fixture files outside the repository. Replays never go online.
import {readFileSync, writeFileSync,existsSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {isAbsolute,relative} from "node:path";
import {parseEnv} from "node:util";
import {getDocument} from "pdfjs-dist/legacy/build/pdf.mjs";
import {createHash} from "node:crypto";
import {jobSourceDb} from "../tests/job-source-fixture.mjs";
import {searchProfileFromCv,jobMatch} from "../studio-core.mjs";
import {setTimeout as delay} from "node:timers/promises";
const live=process.argv.includes("--live");
const file=process.env.QA_CAPTURE;
if(!file||!process.env.QA_CV||live&&existsSync(file))throw Error("Choose a local QA_CV and a private QA_CAPTURE outside the project. Live capture requires a new file.");
const relativeCapture=relative(fileURLToPath(new URL("../",import.meta.url)),file);
if(!isAbsolute(relativeCapture)&&!/^\.\.[\\/]/.test(relativeCapture))throw Error("Keep private provider captures outside the repository");
const pdf=await getDocument({data:new Uint8Array(readFileSync(process.env.QA_CV)),verbosity:0}).promise;
let cv="";
for(let i=1;i<=pdf.numPages;i++){
 const page=await pdf.getPage(i);
 cv+=(await page.getTextContent()).items.map(x=>x.str+(x.hasEOL?"\n":" ")).join("")+"\n";
}
const profile=searchProfileFromCv(cv), role=profile.titles[0];
if(!/^[\p{L} +#/-]{3,70}$/u.test(role))throw Error("Check role before live sampling");
const secrets=live?parseEnv(readFileSync(process.env.QA_ENV,"utf8")):{};
if(live && (!secrets.JSEARCH_API_KEY?.startsWith("ak_") || process.env.QA_J_ONLY!=="1" && !secrets.FANTASTIC_JOBS_API_KEY))throw Error("Local keys unavailable");
const markets=["NL","DK","SE","LU","DE","GB","US","IN","AU"];
const native=globalThis.fetch;
const recordings=live?{}:JSON.parse(readFileSync(file,"utf8"));
const scores=new Map();
let counts,mode,missing=0,budget={J:markets.length*8,F:markets.length*8},issues={},last=0;
const hash=value=>createHash("sha256").update(value).digest("hex");
globalThis.fetch=async (input,opts)=>{
 const u=new URL(input);
 const provider=u.origin==="https://data.fantastic.jobs" && /^\/v1\/active-(ats|jb)$/.test(u.pathname)?"F":
 u.origin==="https://api.openwebninja.com" && u.pathname==="/jsearch/search-v2"?"J":null;
 // Isolate paid coverage. No free traffic or alternative provider is requested.
 if(!provider)return Response.json(u.hostname==="api.lever.co"?[]:{jobs:[],content:[],data:[],totalFound:0});
 if(u.searchParams.has("date_posted_gte"))u.searchParams.set("date_posted_gte",Math.round((Date.now()-Date.parse(u.searchParams.get("date_posted_gte")))/86400000));
 const key=hash(u.href);
 let row=recordings[key];
 if(live){
  if(!row){
   if(issues[provider])throw Error("Sample paused");
   if(budget[provider]--<=0){issues[provider]="sample cap";throw Error("Sample paused");}
   if(provider==="J"){last=Math.max(last+255,Date.now());await delay(last-Date.now());}
   const start=performance.now();
   try{
    const reply=await native(input,{...opts,redirect:"error"});
    if(!reply.ok){
     if([401,403,429].includes(reply.status))issues[provider]=reply.status;
     console.log("provider error",provider,reply.status);
     return Response.json({}, {status:reply.status});
    }
    const data=await reply.json();
    row=recordings[key]={data,ms:Math.round(performance.now()-start)};
    writeFileSync(file,JSON.stringify(recordings));
   }catch(e){issues[provider]=e.cause?.code||e.name;throw e;}
  }
 }else{
  if(!row){missing++;throw Error("No matching recording");}
  if(mode==="timed")await delay(row.ms);
 }
 counts[provider]++;
 if(provider==="F")counts.credits+=row.data.length;
 return Response.json(row.data);
};
const before=await import(process.env.QA_BASELINE||"../dist/server/index.js");
const after=live?before:await import("../dist/server/index.js");
function instance(){
 const {DB,sqlite}=jobSourceDb({after(){}});
 sqlite.exec(readFileSync(new URL("../drizzle/0023_service_operations.sql",import.meta.url),"utf8").split("CREATE TABLE withdrawal_requests")[0]);
 return {env:{DB,GOOGLE_JOBS_PROVIDER:"jsearch",JSEARCH_AUTO:"1",PAID_SOURCES_ALWAYS:"1",JSEARCH_MAX_PAGES:"1",FANTASTIC_JOBS_ENABLED:process.env.QA_J_ONLY==="1"?"0":"1",JSEARCH_API_KEY:secrets.JSEARCH_API_KEY||"ak_stub",FANTASTIC_JOBS_API_KEY:secrets.FANTASTIC_JOBS_API_KEY||"fixture",ARBEITNOW_ENABLED:"0",REMOTIVE_ENABLED:"0",BUNDESAGENTUR_ENABLED:"0",JOB_SEARCH_TRACE:"1",JSEARCH_DAILY_CALLS:500,FANTASTIC_JOBS_DAILY_CALLS:100,PAID_USER_DAILY_CALLS:100},sqlite};
}
const rows=[];
async function benchmark(mod,country,stage){
 const {env,sqlite}=instance();
 const out=[];
 let variants;
 for(const scenario of ["initial","remote","fortnight","alternate","week"]){
  const u=new URL("https://"+stage+"-"+scenario+".local/api/jobs");
  u.search=new URLSearchParams({country,role,auto:"1",days:scenario==="fortnight"?"14":scenario==="week"?"7":"30",signals:profile.skillSignals.join(","),relatedTitles:profile.relatedTitles[role].join("|"),...(scenario==="remote"?{remote:"1"}:{}),...(scenario==="alternate"?{role:variants[0],variants:[role,...variants.slice(1)].join("|")}:{})});
  counts={J:0,F:0,credits:0,replay:scenario};
  const t=performance.now();let first=null;
  const r=await mod.jobSearchResponse(new Request(u),{...env,JOB_SHARED_PAGES:"1",JOB_INVENTORY:stage==="before"?"0":"1",jobAccount:scenario,onJobMatch:()=>{first??=Math.round(performance.now()-t)}},null,u);
  const page=await r.json();
  if(!r.ok)throw Error("Search HTTP "+r.status);
  variants??=page.variants||[];
  const elapsed=Math.round(performance.now()-t);
  const ranked=page.jobs.map(j=>{
    const key=hash(JSON.stringify(j));
    if(!scores.has(key))scores.set(key,jobMatch(j,profile,cv).score);
    const u=new URL(j.url);
    const id=/(^|\.)linkedin\.com$/.test(u.hostname)&&u.pathname.match(/^\/jobs\/view\/(?:[^/]+-)?(\d{5,18})\/?$/i)?.[1];
    // Match canonical provider IDs. Two Fantastic feeds can carry the same
    // opening at distinct URLs, so also check employer/title/place and score.
    return [hash(j.url),scores.get(key),hash([j.company,j.title,j.location].join("|")),j.provider,id?hash(id):null];
  }).sort((a,b)=>a[0].localeCompare(b[0]));
  const result={country,stage,scenario,...counts,ms:elapsed,first,jobs:ranked.length,signature:hash(JSON.stringify(ranked)),variants:variants.length};
  rows.push(result);out.push({...result,ranked});
  if(live)console.log(country,counts,ranked.length,result.ms,variants.length,issues);
 }
 sqlite.close();
 return out;
}
mode=process.argv.includes("--timed")?"timed":"fast";
for(const country of markets.filter(c=>!process.env.QA_MARKETS||process.env.QA_MARKETS.split(",").includes(c))){
 const old=await benchmark(before,country,"before");
 if(live){if(issues.F||issues.J)break;continue;}
 const next=await benchmark(after,country,"after");
 console.table(old.map((a,i)=>({country,scenario:a.scenario,beforeJobs:a.jobs,afterJobs:next[i].jobs,J:a.J+"→"+next[i].J,F:a.F+"→"+next[i].F,credits:a.credits+"→"+next[i].credits,beforeMs:a.ms,afterMs:next[i].ms})));
 old.forEach((r,i)=>{
   if(r.signature===next[i].signature)return;
   const unmatched=[...next[i].ranked];
   const same=r.ranked.every(([url,score,job,source,id])=>{
    const index=unmatched.findIndex(([other,n,key,provider,li])=>n===score && (url===other || id&&id===li ||
     job===key && source!==provider && [source,provider].every(p=>p.startsWith("fantastic"))));
    if(index<0)return false;
    unmatched.splice(index,1);
    return true;
   });
   if(same && !unmatched.length){console.log("Alternate links",country,r.scenario);return;}
   for(const [a,b] of [[r,next[i]],[next[i],r]]){
    const changes=a.ranked.filter(row=>!b.ranked.some(other=>other.join()===row.join()));
    console.log("Difference",country,r.scenario,a.stage,changes.map(([id,n,job,p])=>[id.slice(0,8),n,job.slice(0,8),p]));
   }
   process.exitCode=1;
 });
}
writeFileSync(file+(process.env.QA_J_ONLY==="1"?".jonly":"")+"."+ (live?"live":mode)+".json",JSON.stringify(rows));
console.log("Missing recordings",missing,"provider issues",issues);
if(!rows.length||missing||Object.keys(issues).length)process.exitCode=1;
