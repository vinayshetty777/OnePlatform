import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {workspaceFetch} from "../draft-client.mjs";
const url=new URL(process.argv[2]);
const reads=process.argv.includes("--projects-only");
if(!reads && !process.argv.includes("--smoke") && !process.argv.includes("--confirmed-isolated-quota") && !url.hostname.endsWith(".local.workers.dev"))
  throw Error("Confirm independent staging request and D1 quotas first.");
if(!/^https:\/\/op-staging-\d{4}-[a-f0-9]{4}\.[a-z0-9-]+\.workers\.dev\/$/.test(url.href))throw Error("Only disposable staging hosts allowed");
const secret=readFileSync(join(tmpdir(),url.hostname.split(".")[0]+".token"),"utf8");
const sha=s=>createHash("sha256").update(s).digest("hex");
async function wave(start,count,parallel){
  const at=performance.now();
  const rate=process.argv.includes("--ramp")?(start?30:24):0;
  let next=0,failures=0,drafts=0,requests=0;
  const samples={},errors={},retries={};
  const add=(name,t)=>(samples[name]??=[]).push(Math.round(performance.now()-t));
  async function call(index,route,id){
    if(reads && route!=="project")throw Error("Read-only profile");
    const t=performance.now();
    let attempts=0;
    const signal=AbortSignal.timeout(20000);
    const send=()=>{
      if(attempts++)retries[route]=(retries[route]||0)+1;
      requests++;
      return fetch(url,{method:"POST",headers:{"X-Test":secret,"Content-Type":"application/json"},redirect:"error",signal,body:JSON.stringify({index,route,id})});
    };
    const path={project:"/api/resume-projects?name=Resume",account:"/api/account"}[route];
    const response=path?await workspaceFetch(path,{signal},send):await send();
    const result=await response.json().catch(()=>({}));
    add(route,t);
    if(!response.ok)throw Error(route+" HTTP "+response.status+" "+(result.error||"").slice(0,80));
    return result;
  }
  async function journey(i){
    const user="stage-"+i;
    const t=performance.now();
    if(!reads && (await call(i,"account")).storageKey!==sha(user))throw Error("Account mismatch");
    if((await call(i,"project")).cv!==user)throw Error("Project mismatch");
    if(!reads && i%10===0){
      const a=performance.now();
      const {id}=await call(i,"draft");
      if(!id)throw Error("Missing queue receipt");
      let result;
      do{
        await delay(1100);
        result=await call(i,"poll",id);
        if(performance.now()-a>30000)throw Error("Draft over 30 seconds");
      }while(result.queued);
      if(result.summary!=="Reporting analyst with SQL experience at "+user+".")throw Error("Draft mismatch");
      drafts++;add("draftEndToEnd",a);
    }
    add("journey",t);
  }
  await Promise.all(Array.from({length:parallel},async()=>{
    while(next<count && failures<(reads?1:20)){
      const i=next++;
      if(rate)await delay(Math.max(0,at+i*1000/rate-performance.now()));
      if(i && i%1000===0)console.log("Started",i,"of",count);
      try{await journey(start+i);}
      catch(e){failures++;errors[e.message]=(errors[e.message]||0)+1;}
    }
  }));
  const timings={};
  for(const [name,data] of Object.entries(samples)){
    data.sort((a,b)=>a-b);
    const q=n=>data[Math.ceil(data.length*n)-1];
    timings[name]={n:data.length,p50:q(.5),p95:q(.95),p99:q(.99)};
  }
  console.log(JSON.stringify({users:next,parallel,rate,requests,failures,drafts,seconds:Math.round((performance.now()-at)/100)/10,timings,errors,retries}));
  if(failures)process.exitCode=1;
}
if(process.argv.includes("--smoke"))await wave(0,10,3);
else {
  if(!process.argv.includes("--second-only"))await wave(0,5000,48);
  if(!process.exitCode)await wave(5000,10000,96);
}
