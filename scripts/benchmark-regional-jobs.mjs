// Opt-in benchmark of the built search handler. Reuse two employer snapshots as
// independent reference sets. The limit includes paid pages and public requests.
import {jobSearchResponse} from "../dist/server/index.js";
if(!process.argv.includes("--live"))throw Error("Pass --live to use up to 20 provider requests.");
try{process.loadEnvFile(new URL("../.env.local",import.meta.url));}catch(e){if(e.code!=="ENOENT")throw e;}
const env={...process.env,REMOTIVE_ENABLED:"0",ARBEITNOW_ENABLED:"0"};
const jsearchSample=process.argv.includes("--jsearch-sample");
const limit=jsearchSample?4:20;
const real=globalThis.fetch,counts={},issues=new Set(),stopped=new Set(),snapshots=new Map(),rows=[];
let active,cityName,countryName,total=0;
const allowedBoards={india:"https://boards-api.greenhouse.io/v1/boards/capco/jobs?content=true",germany:"https://api.ashbyhq.com/posting-api/job-board/enpal"};
globalThis.fetch=async (input,opts)=>{
  const url=new URL(input), address=url.href;
  const employer=!jsearchSample && address===allowedBoards[countryName];
  const name=employer?"employer":url.hostname==="www.searchapi.io"?url.searchParams.get("engine"):
    ["api.openwebninja.com","jsearch.p.rapidapi.com"].includes(url.hostname)?"jsearch":
    url.hostname==="rest.arbeitsagentur.de" && url.pathname.endsWith("/v6/jobs")?"agency":"";
  if(employer && snapshots.has(address))return Response.json(snapshots.get(address));
  if(!name || (!employer && !active.has(name)) || stopped.has(name) || total>=limit)throw Error("Outside benchmark budget");
  total++;counts[name]=(counts[name]||0)+1;
  try{
    const r=await real(url,opts);
    if(!r.ok){
      issues.add(name+" HTTP "+r.status);
      if([401,403,429].includes(r.status))stopped.add(url.hostname==="www.searchapi.io" && r.status===429?"naukri_jobs":name);
      if(url.hostname==="www.searchapi.io" && r.status===429)stopped.add("google_jobs");
      if([401,403,429].includes(r.status))stopped.add(name);
    }else if(employer)snapshots.set(address,await r.clone().json());
    return r;
  }catch(e){issues.add(name+" network "+(e.cause?.code||e.name));stopped.add(name);throw e;}
};
async function page(url){
  const r=await jobSearchResponse(new Request(url),env,null,url);
  return r.json();
}
const more=[];
for(const [country,city] of [["india","Mumbai"],["germany","Berlin"],["india","Bengaluru"],["germany","Munich"]]){
  for(const role of ["software engineer","data"]){
    if(jsearchSample && role!==(country==="india"?"data":"software engineer"))continue;
    countryName=country;cityName=city;
    active=new Set(country==="india"?["naukri_jobs",role==="data"?"google_jobs":"jsearch"]:
      ["agency",role==="data"?"jsearch":"google_jobs"]);
    if(jsearchSample)active=new Set(["jsearch"]);
    const url=new URL("https://benchmark.local/api/jobs");
    url.search=new URLSearchParams({country,location:city,role,days:"7",entry:"1"});
    const result=await page(url);
    const stats=Object.values(result.diagnostics||{});
    const sum=k=>stats.reduce((n,s)=>n+s[k],0);
    rows.push({country,city,role,fetched:sum("fetched"),wrongRole:sum("role"),wrongDate:sum("date"),
      wrongPlace:sum("location"),wrongLevel:sum("level"),duplicates:sum("duplicates"),unique:result.jobs?.length??0,
      sourceMatches:Object.fromEntries(Object.entries(result.diagnostics||{}).filter(([,s])=>s.fetched).map(([k,s])=>[k,s.matched])),
      ...(result.error?{error:result.error}:{})});
    if(result.next){url.searchParams.set("after",result.next);more.push({url,country,city,role,allowed:active});}
  }
}
for(const item of more){
  if(total>=limit || jsearchSample)break;
  active=item.allowed;countryName=item.country;cityName=item.city;
  const result=await page(item.url);
  rows.push({page:2,country:countryName,city:cityName,role:item.role,additional:result.jobs?.length??0,...(result.error?{error:result.error}:{})});
}
console.log(JSON.stringify({requests:counts,total,providerIssues:[...issues],rows},null,2));
