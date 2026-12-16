// Run from the repository after node build.mjs. Paid endpoints require explicit opt-in.
import {AsyncLocalStorage} from "node:async_hooks";
import {readFileSync} from "node:fs";
import {parseEnv} from "node:util";
import {DatabaseSync} from "node:sqlite";
import {jobSearchResponse} from "../dist/server/index.js";
import {sourceEnvNames,sourceId,jobSources} from "../job-sources.mjs";
import {searchMatcher} from "../dist/server/index.js";
import {withinJobSearchWindow} from "../studio-core.mjs";
import {localAccounts} from "../local-accounts.mjs";
const paid=process.argv.includes("--paid");
let settings={};
try{settings=parseEnv(readFileSync(new URL("../.env.local",import.meta.url),"utf8"));}catch(error){if(error.code!=="ENOENT")throw error;}
Object.assign(settings,process.env);
const env=Object.fromEntries(sourceEnvNames.map(k=>[k,settings[k]]));
env.JOB_SOURCES_LOCAL_EXPANSION="1";
env.theirStackEvaluation=true;
const context=new AsyncLocalStorage(), nativeFetch=globalThis.fetch;
if(!paid)Object.assign(env,{GOOGLE_JOBS_PROVIDER:"off",SEARCHAPI_API_KEY:"",SERPAPI_API_KEY:"",JSEARCH_API_KEY:"",THEIRSTACK_ENABLED:"0",ARBEITNOW_COMMERCIAL_APPROVED:"0"});
// Keep free audits isolated from the preview account database.
if(paid)env.DB=localAccounts().DB;
else{
  const db=new DatabaseSync(":memory:");
  for(const file of ["0029_job_sources","0030_job_discovery"])db.exec(readFileSync(new URL("../drizzle/"+file+".sql",import.meta.url),"utf8"));
  env.DB={prepare(sql){
    const statement=db.prepare(sql);
    return {bind:(...args)=>({first:()=>statement.get(...args),all:()=>({results:statement.all(...args)}),run:()=>statement.run(...args)})};
  },batch:statements=>statements.map(command=>command.run())};
}
env.jobAccount="local-job-source-audit";
let paidAttempts=0;
let status, directRows, auditQuery, agencyQueries, samples;
// These feeds do not offer a keyword + city + date count. Apply those constraints
// independently to their wire records, before the app maps or filters them.
function countWire(source,raw,rows){
  const read={
    jobtech:x=>[x.headline,x.workplace_address?.city || x.workplace_address?.municipality,x.publication_date,x.webpage_url],
    pegel:x=>[x.title,x.location,x.postedAt,x.atsUrl],
    greenhouse:x=>[x.title,x.location?.name,x.first_published || x.updated_at,x.absolute_url],
    ashby:x=>[x.title,[x.location,...(x.secondaryLocations || []).map(p=>p.location)].join(";"),x.publishedAt,x.jobUrl],
    arbeitnow:x=>[x.title,x.location,new Date(x.created_at*1000).toISOString(),x.url],
    lever:x=>[x.text,(x.categories?.allLocations || [x.categories?.location]).join(";"),x.createdAt && new Date(x.createdAt).toISOString(),x.hostedUrl],
    workable:x=>[x.title,[x.city,x.state,x.country].join(","),x.published_on || x.created_at,x.shortlink || x.url],
    smartrecruiters:x=>[x.name,x.location?.city,x.releasedDate,x.id],
    personio:x=>[x.name,x.office,undefined,raw.origin+"/"+x.id],
    jooble:x=>[x.title,x.location,x.updated,x.link],
    adzuna:x=>[x.title,x.location?.display_name,x.created,x.redirect_url],
    workday:x=>{
      const age=String(x.postedOn || "").match(/(\d+)\s+days?/i);
      const posted=age?new Date(Date.now()-Number(age[1])*86400000).toISOString():undefined;
      return [x.title,x.locationsText,posted,x.externalPath];
    },
    reed:x=>[x.jobTitle,x.locationName,x.date?.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/,"$3-$2-$1"),x.jobId],
    federalJobs:x=>{const j=x.MatchedObjectDescriptor;return [j.PositionTitle,j.PositionLocationDisplay,j.PublicationStartDate,j.PositionURI];},
  }[source];
  if(!read || !Array.isArray(rows))return;
  const ids=directRows[source]??=new Set();
  for(const item of rows){
    const [title,city,date,id]=read(item);
    const example=samples[source]??=new Set();
    if(title && example.size<5)example.add(title);
    if(id && auditQuery.match({title}) && city?.toLowerCase().includes(auditQuery.city) && withinJobSearchWindow({posted:date},30))ids.add(id);
  }
}
env.auditSource=(name,fn)=>context.run(name,fn);
globalThis.fetch=async(raw,options)=>{
  const url=new URL(raw);
  if(/(?:searchapi\.io|serpapi\.com|rapidapi\.com|openwebninja\.com|theirstack\.com)$/i.test(url.hostname)){
    if(!paid)throw Error("Paid transport disabled for audit");
    paidAttempts++;
  }
  const source=context.getStore();
  try{
    const response=await nativeFetch(raw,options);
    if(source)(status[source]??=new Set()).add(response.status);
    if(source && response.ok){
      const json=response.json.bind(response);
      response.json=async()=>{
        const data=await json();
        if(source==="bundesagentur" && url.searchParams.get("page")==="1")agencyQueries.set(url.searchParams.get("was"),data.maxErgebnisse);
        countWire(source,url,Array.isArray(data)?data:data?.jobs || data?.data || data?.content || data?.jobPostings || data?.results || data?.SearchResult?.SearchResultItems || data?.hits || data?.Jobs);
        return data;
      };
      if(source==="personio"){
        const body=response.text.bind(response);
        response.text=async()=>{
          const xml=await body();
          const rows=Array.from(xml.matchAll(/<position>([\s\S]*?)<\/position>/g),m=>Object.fromEntries(["name","office","id"].map(k=>[k,m[1].match(new RegExp("<"+k+">([\\s\\S]*?)</"+k+">"))?.[1]])));
          countWire(source,url,rows);
          return xml;
        };
      }
    }
    return response;
  }catch(error){if(source)(status[source]??=new Set()).add("network error");throw error;}
};
const cities=[["Berlin","DE"],["Paris","FR"],["Amsterdam","NL"],["Madrid","ES"],["Warsaw","PL"],["Dublin","IE"],
  ["London","GB"],["New York","US"],["San Francisco","US"],["Sydney","AU"],["Melbourne","AU"],
  ["Bangalore","IN"],["Pune","IN"],["Stockholm","SE"],["Oslo","NO"]];
const comparisonCities=new Set(["Berlin","London","New York","Sydney","Bangalore"]);
const queries=[...cities.map(pair=>["Data Engineer",...pair]),...["QA Engineer","Marketing Manager"].flatMap(role=>
  cities.filter(([city])=>comparisonCities.has(city)).map(pair=>[role,...pair]))];
const marketFilter=process.argv.find(arg=>arg.startsWith("--market="))?.slice(9).toUpperCase();
const print=console.log;
console.log=(...args)=>console.error(...args);
const summary=[];
print("# Local job-source expansion audit\n");
for(const [role,location,country] of queries){
  if(marketFilter && marketFilter!==country)continue;
  status={};directRows={};samples={};agencyQueries=new Map();auditQuery={city:location.toLowerCase(),match:searchMatcher(role.split(" "),[])};
  const url=new URL("http://localhost/api/jobs");
  url.search=new URLSearchParams({country,role,location:location==="Bangalore"?"Bengaluru":location,days:30});
  const result=await (await jobSearchResponse(new Request(url),env,null,url)).json();
  if(!Array.isArray(result.jobs)){
    print("\n## "+role+" · "+location+"\n\n"+(result.error || "Search redirected")+".");
    summary.push([role,location,country,0,"Search unavailable"]);continue;
  }
  const sources=[...new Set(result.jobs.map(job=>job.provider))];
  summary.push([role,location,country,result.jobs.length,sources.join(", ") || "—"]);
  let agency="—", pegel="—";
  if(country==="DE"){
    const q=new URLSearchParams({was:role,wo:location,umkreis:25,veroeffentlichtseit:30,angebotsart:1,page:1,size:1});
    const response=await fetch("https://rest.arbeitsagentur.de/jobboerse/jobsuche-service/pc/v6/jobs?"+q,{headers:{"X-API-Key":"jobboerse-jobsuche"}});
    const publicFeed=await fetch("https://pegel.berlin/api/v1/jobs?"+new URLSearchParams({market:"berlin",postedWithin:"30d",pageSize:1,q:role}));
    pegel=publicFeed.ok?(await publicFeed.json()).pagination.totalCount:"HTTP "+publicFeed.status;
    agency=response.ok?(await response.json()).maxErgebnisse:"HTTP "+response.status;
  }
  print("\n## "+role+" · "+location+" · 30 days\n");
  print(result.jobs.length+" unique jobs. Variants: "+result.variants.join(", ")+".\n");
  print("| Provider | Configured | HTTP | Direct total¹ | Fetched | Relevant | Role | Location | Date | Dupe | Other | Shown | First five titles / status |");
  print("|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|");
  for(const [name,m] of Object.entries(result.sourceMetrics)){
    const d=result.diagnostics?.[name] || {};
    const id=sourceId(name),source=jobSources[id];
    const reason=m.skipped || (m.failed?"temporarily unavailable":"");
    const titles=result.jobs.filter(j=>j.provider===name).slice(0,5).map(j=>j.title.replaceAll("|","/")).join(" • ");
    const enabled=source.tier==="paid" && !paid?(settings[{searchapi:"SEARCHAPI_API_KEY",theirStack:"THEIRSTACK_API_KEY",jsearch:"JSEARCH_API_KEY",serpapi:"SERPAPI_API_KEY"}[id]]?"yes (test disabled)":"no"):reason.includes("missing") || reason.includes("not configured") || reason==="disabled"?"no":"yes";
    print("| "+[name,enabled,[...(status[name] || [])].join("/") || "—",name==="bundesagentur"?agency:name==="pegel"?pegel:directRows[name]?directRows[name].size+"†":"—",d.fetched ?? m.results ?? 0,(d.matched || 0)+(d.duplicates || 0),d.role || 0,d.location || 0,d.date || 0,d.duplicates || 0,(d.invalid || 0)+(d.level || 0),d.matched || 0,titles || reason || (samples[name]?.size?"Fetched: "+[...samples[name]].join(" • ").replaceAll("|","/"):"—")].join(" | ")+" |");
  }
  if(agencyQueries.size)print("\nAgency totals before local title, location and duplicate checks: "+[...agencyQueries].map(([term,count])=>term+" "+count).join(" · "));
  print("\nTop twenty: "+result.jobs.slice(0,20).map(j=>j.title).join(" • "));
  print("\nCoverage: "+[result.jobs.length+" relevant jobs",...Object.entries(result.sourceMetrics).map(([name,m])=>name+" "+(m.skipped || (result.diagnostics?.[name]?.matched || 0)+" jobs")),...result.warnings].join(" · "));
}
print("\n¹ Direct total is for the original title and location within 30 days. † means a locally counted comparison from the direct feed for the original title, city text and date (including undated listings). It is not a provider-reported total. A dash means no comparable direct count was available. Fetched includes variants and cross-board feeds.");

print("\nPaid provider HTTP calls: "+paidAttempts+".\n");
print("\n## Market totals\n");
print("| Role | City | Market | Unique jobs | Contributing providers |");
print("|---|---|---|---:|---|");
for(const row of summary)print("| "+row.join(" | ")+" |");
