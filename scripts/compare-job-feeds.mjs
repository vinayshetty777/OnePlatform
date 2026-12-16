// Isolated job API sample. Only the approved query titles, place and filters
// leave this process. No raw CV or provider responses are written to disk.
import {readFileSync} from "node:fs";
import {getDocument} from "pdfjs-dist/legacy/build/pdf.mjs";
import {parseEnv} from "node:util";
import {jobSourceDb} from "../tests/job-source-fixture.mjs";
import {searchProfileFromCv,jobMatch} from "../studio-core.mjs";
import {jobSearchResponse} from "../dist/server/index.js";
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

const selection=process.argv.at(-1);
if(!["theirStack","fantastic","both"].includes(selection))throw Error("Choose theirStack, fantastic or both");
const regions=["NL","DK","SE","LU","DE","GB","US","IN","AU"];
const providers=selection==="both"?["fantastic","theirStack"]:[selection];
if(live && providers.includes("theirStack") && !secrets.THEIRSTACK_API_KEY)throw Error("Missing TheirStack key");
if(live && providers.includes("fantastic") && !secrets.FANTASTIC_JOBS_API_KEY)throw Error("Missing Fantastic.jobs key");
const send=globalThis.fetch;
const summary=[];
const blocked=new Set();
let current,lastRequest=0;
globalThis.fetch=async (input,opts)=>{
  const url=new URL(input);
  const ts=url.href==="https://api.theirstack.com/v1/jobs/search";
  const fj=url.origin==="https://data.fantastic.jobs" && ["/v1/active-ats","/v1/active-jb"].includes(url.pathname);
  if(!ts && !fj)return Response.json(url.hostname==="api.lever.co"?[]:{jobs:[],data:[],content:[],totalFound:0});
  const provider=ts?"theirStack":"fantastic";
  if(!current || current.provider!==provider || blocked.has(provider) || current.seen.has(url.pathname))throw Error("Sample request blocked");
  current.seen.add(url.pathname);
  let init={...opts,redirect:"error",signal:AbortSignal.timeout(25000)};
  if(ts){
    const query=JSON.parse(opts.body);
    if(query.job_country_code_or[0]!==current.country||query.page!==0)throw Error("Unexpected market");
    // Match the native Fantastic.jobs OR query. Keep this adjustment test-only.
    init.body=JSON.stringify({...query,job_title_or:current.titles,limit:10});
    await delay(Math.max(0,lastRequest+400-Date.now()));
    lastRequest=Date.now();
  }else if(url.searchParams.get("limit")!=="5" || url.searchParams.get("offset")!=="0")throw Error("Unbounded feed");
  const t=performance.now();
  current.start??=t;
  if(!live)return Response.json(ts?{data:[],metadata:{}}:[]);
  let response;
  try {response=await send(input,init);}
  catch(e){current.status.push(e.name);throw Error("Provider network failure");}
  current.status.push(response.status);
  if(!response.ok){
    if([401,402,403,429].includes(response.status))blocked.add(provider);
    const msg=await response.text();
    current.reason=msg.match(/(?:api_requests|jobs)(?=.{0,12}meter)/i)?.[0]||msg.match(/E-\d{3}/)?.[0]||"upstream";
    return Response.json({},{status:response.status});
  }
  const data=await response.json();
  current.end=performance.now();
  const rows=ts?data.data:data;
  if(!Array.isArray(rows)||rows.length>(ts?10:5))throw Error("Unexpected response");
  current.raw+=rows.length;
  current.credits+=Number(response.headers.get(ts?"x-credits-charged":"x-api-jobs-this-request")??rows.length);
  current.remaining=response.headers.get(ts?"x-credits-remaining":"x-api-jobs-remaining");
  return Response.json(data);
};
const {DB,sqlite}=jobSourceDb({after(){}});
sqlite.exec(readFileSync(new URL("../drizzle/0023_service_operations.sql",import.meta.url),"utf8").split("CREATE TABLE withdrawal_requests")[0]);
const base={DB,GOOGLE_JOBS_PROVIDER:"off",BUNDESAGENTUR_ENABLED:"0",REMOTIVE_ENABLED:"0",ARBEITNOW_ENABLED:"0",
  PAID_SOURCES_ALWAYS:"1",PAID_USER_DAILY_CALLS:40,FANTASTIC_JOBS_DAILY_CALLS:20,jobAccount:"comparison",onJobMatch(){}};
for(const country of regions){
  const u=new URL("https://profile.local/api/jobs");
  u.search=new URLSearchParams({country,role,auto:"1",days:"30",signals:profile.skillSignals.join(","),relatedTitles:profile.relatedTitles[role].join("|")});
  const initial=await (await jobSearchResponse(new Request(u),base,null,u)).json();
  const titles=[role,...initial.variants];
  if(titles.length>4 || titles.some(v=>!v || v.length>80 || /[@:\d]/.test(v)))throw Error("Review search terms before running");
  for(const provider of providers){
    if(blocked.has(provider))continue;
    const ts=provider==="theirStack";
    const url=new URL("https://"+provider+".local/api/jobs");
    url.search=new URLSearchParams(u.search);
    url.searchParams.set("auto",ts?"0":"1");
    url.searchParams.set("variants",titles.slice(1).join("|"));
    const env=ts?{...base,theirStackEvaluation:true,THEIRSTACK_ENABLED:"1",THEIRSTACK_API_KEY:secrets.THEIRSTACK_API_KEY||"fixture"}:
      {...base,FANTASTIC_JOBS_ENABLED:"1",FANTASTIC_JOBS_API_KEY:secrets.FANTASTIC_JOBS_API_KEY||"fixture",FANTASTIC_JOBS_PAGE_SIZE:5};
    current={provider,titles,country,raw:0,credits:0,status:[],seen:new Set()};
    const result=await (await jobSearchResponse(new Request(url),env,null,url)).json();
    const jobs=(result.jobs||[]).filter(job=>ts?job.provider==="theirStack":job.provider?.startsWith("fantastic"));
    const scores=jobs.map(job=>jobMatch(job,profile,cv).score).sort((a,b)=>a-b);
    const {start,end,seen,titles:_,...stats}=current;
    const out={...stats,calls:seen.size,ms:Math.round(end-start)||null,matches:jobs.length,
      median:scores.length?(scores[Math.floor((scores.length-1)/2)]+scores[Math.floor(scores.length/2)])/2:null,
      scores,examples:jobs.slice(0,2).map(job=>job.title.slice(0,100)),excluded:result.diagnostics?.[provider]};
    console.log("SAMPLE",JSON.stringify(out));
    if(!live && seen.size!==(ts?1:2))throw Error("Provider was not routed");
    summary.push(out);
  }
  if(providers.every(p=>blocked.has(p)))break;
}
sqlite.close();
console.log("COMPLETED",summary.length);
