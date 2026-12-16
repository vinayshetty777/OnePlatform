// Only public job listings and provider positions enter this cache. Account and
// résumé data stay outside it. Continuations are tied to the exact search.
const local=new Map(), pending=new Map();
function cachedPage(page){
  if(!page.sourceMetrics)return page;
  const sourceMetrics=Object.fromEntries(Object.entries(page.sourceMetrics).map(([name,value])=>[
    name,{...value,calls:0,...(value.jobCredits!=null?{jobCredits:0}:{}),estimatedCostEur:0,cacheHits:value.calls || value.cacheHits?1:0},
  ]));
  console.log(JSON.stringify({event:"job_search_sources",resultCacheHit:true,providers:sourceMetrics}));
  return {...page,sourceMetrics};
}
async function read(key){
  const hit=local.get(key);
  if(hit && hit.expires>Date.now())return hit.value;
  local.delete(key);
  try{return await (await globalThis.caches?.default?.match(key))?.json();}catch{return undefined;}
}
async function write(key,value,seconds){
  local.set(key,{value,expires:Date.now()+seconds*1000});
  if(local.size>240)local.delete(local.keys().next().value);
  try{await globalThis.caches?.default?.put(key,Response.json(value,{headers:{"Cache-Control":"public, max-age="+seconds}}));}catch{/* The isolate can still serve the cached page. */}
}
export async function regionalJobPage(origin,query,after,fetchPage,cacheResults=true){
  if(after && !/^[a-f0-9-]{36}$/.test(after))return {status:400,error:"Invalid search continuation."};
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(query)));
  const prefix=origin+"/regional-cache/v7/"+Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join("")+"/";
  const key=prefix+"page/"+(after||"first");
  const cached=cacheResults?await read(key):undefined;
  if(cached)return cachedPage(cached);
  if(cacheResults && pending.has(key))return cachedPage(await pending.get(key));
  const task=(async()=>{
    const state=after?await read(prefix+"position/"+after):null;
    if(after && !state)return {status:410,error:"This search has expired. Search again to refresh the results."};
    const {pageState,...result}=await fetchPage(state);
    if(!result.checked && !result.warnings?.length)return {status:503,error:"The job sources did not respond. Please retry."};
    const next=pageState?crypto.randomUUID():null;
    if(next)await write(prefix+"position/"+next,pageState,1800);
    const page={...result,next,total:result.jobs.length};
    if(cacheResults && (page.total || !result.failed) && !Object.values(result.sourceMetrics || {}).some(source=>source.incomplete || /budget|quota|credit limit|paid-call limit|rate limit|daily limit/i.test(source.skipped || ""))){
      const ttl=page.jobs.reduce((seconds,job)=>Number.isFinite(job.expiresAt)?
        Math.min(seconds,Math.floor((job.expiresAt-Date.now())/1000)):seconds,result.failed?60:300);
      if(ttl>0)await write(key,page,ttl);
    }
    return page;
  })();
  if(cacheResults)pending.set(key,task);
  try{return await task;}finally{pending.delete(key);}
}
