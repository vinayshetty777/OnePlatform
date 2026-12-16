import {thresholdAlert} from "./capacity.mjs";
const free="free_no_key", keyed="free_key", paid="paid";
const all="*";
export const careerjetLocales={AT:"de_AT",AU:"en_AU",BE:"nl_BE",CH:"de_CH",DE:"de_DE",DK:"da_DK",ES:"es_ES",FR:"fr_FR",GB:"en_GB",IE:"en_IE",IN:"en_IN",IT:"it_IT",NL:"nl_NL",NO:"no_NO",PL:"pl_PL",SE:"sv_SE",US:"en_US"};
const affiliateMarkets=Object.keys(careerjetLocales);
const board=(label,pageSize=null,maxPages=1)=>({label,tier:free,markets:all,env:[],pageSize,maxPages,dailyQuota:null,attribution:"Employer board link"});
const connector=(label,tier,markets,env,pageSize,maxPages,dailyQuota,attribution)=>({label,tier,markets,env,pageSize,maxPages,dailyQuota,attribution});

export const jobSources=Object.freeze({
  greenhouse:board("Greenhouse"), lever:board("Lever"), ashby:board("Ashby"), workable:board("Workable"),
  smartrecruiters:board("SmartRecruiters",100,8), personio:board("Personio"), workday:board("Workday",20,8),
  recruitee:board("Recruitee"), teamtailor:board("Teamtailor",100,2), bamboohr:board("BambooHR"), join:board("JOIN"),
  careerjet:connector("Careerjet",keyed,affiliateMarkets,["CAREERJET_API_KEY","CAREERJET_AFFID","CAREERJET_APPROVED","CAREERJET_REFERRER"],50,3,200,"Careerjet redirect and credit"),
  talent:connector("Talent.com",keyed,affiliateMarkets,["TALENT_PUBLISHER_ID","TALENT_FEED_URL","TALENT_FEED_TOKEN","TALENT_MARKETS"],null,1,24,"Talent.com tracking link and credit"),
  careeronestop:connector("CareerOneStop",keyed,["US"],["CAREERONESTOP_USER_ID","CAREERONESTOP_TOKEN"],50,3,200,"Official announcement and source credit"),
  jobtech:connector("Arbetsförmedlingen",free,["SE"],[],50,3,null,"Original Platsbanken listing"),
  nav:connector("NAV Arbeidsplassen",keyed,["NO"],["NAV_JOB_FEED_TOKEN"],1000,3,200,"Original NAV application link"),
  himalayas:connector("Himalayas",free,all,["HIMALAYAS_API_KEY"],20,3,null,"Himalayas credit and application link"),
  findwork:connector("Findwork",keyed,all,["FINDWORK_API_KEY"],null,1,100,"Provider-approved links"),
  workingnomads:connector("Working Nomads",free,all,[],null,1,null,"Publisher agreement required"),
  muse:connector("The Muse",keyed,["US"],["THEMUSE_API_KEY"],null,1,100,"Publisher agreement required"),
  remoteok:connector("Remote OK",free,all,[],null,1,null,"Original Remote OK listing"),
  serpapi:connector("Google Jobs via SerpApi",paid,all,["SERPAPI_API_KEY","SERPAPI_MAX_PAGES","SERPAPI_MAX_CALLS_PER_SEARCH"],10,1,25,"Original publisher and application link"),
  jobicy:connector("Jobicy",free,all,[],50,5,null,"Link to Jobicy"),
  arbeitnow:connector("Arbeitnow",free,["DE","GB"],["ARBEITNOW_ENABLED","ARBEITNOW_COMMERCIAL_APPROVED","ARBEITNOW_UK_FEED_URL"],100,8,null,"Link to supplied listing"),
  bundesagentur:connector("Bundesagentur für Arbeit",free,["DE"],["BUNDESAGENTUR_ENABLED"],100,3,null,"Agency or employer posting link"),
  pegel:connector("Pegel",free,["DE"],[],100,1,null,"Source: Pegel with a link to the vacancy on Pegel"),
  remotive:connector("Remotive",free,all,["REMOTIVE_ENABLED"],100,1,null,"Name Remotive and use its listing URL"),
  jooble:connector("Jooble",keyed,["DE","US","IN","GB","AU","FR","NL","ES","IT","IE","AT","CH","BE","PL","SE","DK","NO"],
    ["JOOBLE_API_KEY","JOOBLE_API_MARKET",...["DE","US","IN","GB","AU","FR","NL","ES","IT","IE","AT","CH","BE","PL","SE","DK","NO"].map(code=>"JOOBLE_"+code+"_KEY")],
    50,8,200,"Link Jooble attribution and preserve its redirect"),
  adzuna:connector("Adzuna",keyed,["US","GB","AU","DE","FR","NL","AT","BE","BR","CA","CH","ES","IT","MX","NZ","PL","SG","ZA"],
    ["ADZUNA_APP_ID","ADZUNA_APP_KEY"],50,3,200,"Linked Jobs by Adzuna mark and original redirect"),
  federalJobs:connector("USAJOBS",keyed,["US"],["USAJOBS_API_KEY","USAJOBS_USER_AGENT","USAJOBS_EMAIL"],100,5,200,"Link to the USAJOBS announcement"),
  reed:connector("Reed",keyed,["GB"],["REED_API_KEY"],50,3,200,"Link to Reed and preserve its job URL"),
  franceTravail:connector("France Travail",keyed,["FR"],["FRANCE_TRAVAIL_CLIENT_ID","FRANCE_TRAVAIL_CLIENT_SECRET"],50,3,200,"Credit France Travail or the named partner and preserve the original listing URL"),
  searchapi:connector("Google Jobs",paid,all,["SEARCHAPI_API_KEY","SEARCHAPI_MAX_PAGES","SEARCHAPI_MAX_CALLS_PER_SEARCH","SEARCHAPI_DAILY_LIMIT"],10,1,40,"Retain publisher and apply link"),
  fantastic:connector("Fantastic.jobs",paid,all,["FANTASTIC_JOBS_API_KEY","FANTASTIC_JOBS_ENABLED","FANTASTIC_JOBS_PAGE_SIZE","FANTASTIC_JOBS_MONTHLY_JOBS","FANTASTIC_JOBS_PRICE_PER_JOB"],5,1,20,"Retain publisher and original URL. Never seed employer discovery."),
  jsearch:connector("JSearch",paid,all,["JSEARCH_API_KEY","JSEARCH_MAX_PAGES","JSEARCH_AUTO","OPENWEBNINJA_JOBS_PRODUCT"],10,5,20,"Retain publisher and apply link"),
  theirStack:connector("TheirStack",paid,all,["THEIRSTACK_API_KEY","THEIRSTACK_ENABLED","THEIRSTACK_PRIMARY","THEIRSTACK_LICENSE_SCOPE","THEIRSTACK_USD_PER_CREDIT","THEIRSTACK_MONTHLY_JOBS"],25,3,15,"Retain publisher and apply link"),
});
const aliases={fantasticAts:"fantastic",fantasticBoards:"fantastic",regionalBoards:"searchapi",googleJobs:"searchapi",naukri:"searchapi",realtimeJobs:"jsearch"};
export const sourceId=name=>aliases[name] || name;
export const isGoogleJobSource=name=>["regionalBoards","googleJobs","jsearch","realtimeJobs","serpapi"].includes(name);
const prefix=id=>({fantastic:"FANTASTIC_JOBS",searchapi:"SEARCHAPI",jsearch:"JSEARCH",theirStack:"THEIRSTACK",federalJobs:"USAJOBS",franceTravail:"FRANCE_TRAVAIL"})[id] || id.toUpperCase();
export const sourceEnvNames=[...new Set(Object.entries(jobSources).flatMap(([id,source])=>[
  ...source.env,...(source.tier!==free?[prefix(id)+"_DAILY_CALLS"]:[]),
  ...(source.tier!==free?[prefix(id)+"_MONTHLY_CALLS"]:[]),...(source.tier===paid?[prefix(id)+"_PRICE_PER_CALL"]:[]),
]).concat(["JSEARCH_USD_PER_REQUEST","FANTASTIC_USD_PER_CREDIT","JOB_INVENTORY","JOB_SHARED_PAGES","GOOGLE_JOBS_PROVIDER","PAID_SOURCES_ALWAYS","FREE_SOURCE_TIMEOUT_MS","JSEARCH_TIMEOUT_MS","JSEARCH_CONCURRENCY","GOOGLE_JOBS_ALWAYS","PAID_MIN_FREE_RESULTS","PAID_USER_DAILY_CALLS","NAUKRI_MAX_PAGES","JOB_SEARCH_TRACE","ATS_BOARDS_PER_SEARCH","ADZUNA_IN_APPROVED","HIMALAYAS_DAILY_CALLS","HIMALAYAS_MONTHLY_CALLS","JOB_SOURCES_LOCAL_EXPANSION"]))];

export function googleJobsProvider(env){
  return ["searchapi","serpapi","jsearch","off"].includes(env.GOOGLE_JOBS_PROVIDER)?env.GOOGLE_JOBS_PROVIDER:"searchapi";
}
export const marketSupported=(name,market)=>jobSources[sourceId(name)].markets===all || jobSources[sourceId(name)].markets.includes(market);
export const sourceLabel=name=>({fantasticAts:"Fantastic.jobs career sites",fantasticBoards:"Fantastic.jobs job boards",naukri:"Naukri via SearchApi",regionalBoards:"Regional boards via Google Jobs",googleJobs:"Google Jobs via SearchApi",
  realtimeJobs:"Real-Time Jobs Data"})[name] || jobSources[sourceId(name)].label;

const integer=(value,fallback)=>value!==undefined && value!=="" && Number.isSafeInteger(Number(value)) && Number(value)>=0?Number(value):fallback;
const missing=vars=>"missing "+vars.join(" / ");
const credentials={
  jooble:(env,market)=>env["JOOBLE_"+market+"_KEY"] || (String(env.JOOBLE_API_MARKET || "US").toUpperCase()===market && env.JOOBLE_API_KEY),
  federalJobs:env=>env.USAJOBS_API_KEY && (env.USAJOBS_USER_AGENT || env.USAJOBS_EMAIL),
};
export const joobleKey=credentials.jooble;
export const unlimited=value=>String(value ?? "").trim().toLowerCase()==="unlimited";
// Only the loopback preview and internal audit runners set this boolean.
// Hosted searches need a reviewed, non-secret release reference. A key, a
// balance or a plan name alone cannot establish commercial rights.
function stackScope(env){
  if(env.theirStackEvaluation===true)return "evaluation";
  const scope=env.THEIRSTACK_LICENSE_SCOPE;
  return typeof scope==="string" && /^paid:[a-z0-9][a-z0-9_-]{2,63}$/i.test(scope)?scope:"";
}
function skipReason(name,env,market,googleFallback=false){
  const id=sourceId(name),source=jobSources[id];
  if(env.jobFreeOnly && source.tier===paid)return "free preview uses free sources";
  if(!marketSupported(name,market) && !(id==="adzuna" && market==="IN" && env.ADZUNA_IN_APPROVED==="1"))return "market not supported";
  if(["arbeitnow","bundesagentur","remotive"].includes(id) && env[source.env[0]]==="0" || id==="theirStack" && env.THEIRSTACK_ENABLED!=="1")return "disabled";
  if(name==="naukri" && env.JOB_SOURCES_LOCAL_EXPANSION==="1")return "licensed redistribution not confirmed";
  if(!googleFallback && (id==="searchapi" && (name==="naukri"?googleJobsProvider(env)==="jsearch":googleJobsProvider(env)!=="searchapi") ||
    id==="jsearch" && googleJobsProvider(env)!=="jsearch"))return "Google Jobs provider setting";
  if(id==="fantastic" && env.FANTASTIC_JOBS_ENABLED!=="1")return "disabled";
  if(id==="muse")return "official public API unavailable";
  if(id==="findwork")return env.FINDWORK_API_KEY?"publisher terms and feed contract not confirmed":"missing FINDWORK_API_KEY";
  if(id==="workingnomads")return "publisher agreement not configured";
  if(env.JOB_SOURCES_LOCAL_EXPANSION==="1" && id==="arbeitnow" && env.ARBEITNOW_COMMERCIAL_APPROVED!=="1")return "commercial access not configured";
  if(id==="careerjet" && env.CAREERJET_APPROVED!=="1")return "publisher approval and fixed egress not configured";
  if(id==="careerjet" && (!env.jobUserIp || !env.jobUserAgent || !env.CAREERJET_REFERRER))return "publisher request metadata not available";
  if(id==="talent" && env.TALENT_PUBLISHER_ID && !env.TALENT_FEED_URL)return "missing TALENT_FEED_URL";
  if(id==="talent" && env.TALENT_FEED_URL && !String(env.TALENT_MARKETS || "").split(/[,\s]+/).includes(market))return "market not supported";
  if(source.tier===free)return "";
  const keys=source.env.filter(key=>/(?:_KEY|_ID|_SECRET|_TOKEN)$/.test(key));
  if(credentials[id])return credentials[id](env,market)?"":missing(id==="jooble"?["JOOBLE_"+market+"_KEY","JOOBLE_API_KEY"]:["USAJOBS_API_KEY","USAJOBS_USER_AGENT"]);
  const absent=keys.filter(key=>!["TALENT_FEED_TOKEN","CAREERJET_AFFID"].includes(key)).filter(key=>!env[key]);
  if(absent.length)return missing(absent);
  if(id==="theirStack" && !stackScope(env))return "commercial access not configured";
  return "";
}
export const isTechJob=role=>/\b(?:software|developer|programmer|data (?:analyst|engineer|scientist)|cloud|devops|cyber|sysadmin|machine learning|artificial intelligence|(?:ai|ml|mlops|generative ai|genai)[ -](?:engineer|developer|scientist|architect|researcher)|site reliability|qa engineer|informatik|entwickler|développeur)\b/iu.test(role);
const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))),
  byte=>byte.toString(16).padStart(2,"0")).join("");
export const normalizedJobQuery=value=>String(value || "").normalize("NFKC").trim().toLowerCase().replace(/\s*,\s*/gu,",").replace(/\s+/gu," ");
const cacheLife=12*60*60;
// The key describes the publisher request, never the visitor. Only mapped
// public jobs and their continuation enter D1. A conditional lease lets
// simultaneous Workers share a cold fetch without sharing request promises.
const pageLeaseSeconds=65;
// A snapshot is private to the provider cache. No CV or account is stored.
// Refresh only a popular first page, once in its 12h life. This never renews
// its expiry: a full copy is still needed for removals and changed listings.
async function inventoryHit(db,key,row,value,policy){
  const snapshot=value.inventory;
  if(!snapshot?.ordered || !policy?.refresh || snapshot.checked)return value;
  const age=Date.now()-snapshot.fetched;
  try{
    if(!snapshot.repeated){
      await db.prepare("UPDATE job_paid_cache SET body=json_set(body,'$.inventory.repeated',1) WHERE cache_key=? AND body=?")
        .bind(key,row.body).run();
    }else if(age>=6*3600000 && age<cacheLife*1000 && row.ttl>90){
      const lock=await db.prepare("UPDATE job_paid_cache SET body=json_set(body,'$.inventory.checked',1) WHERE cache_key=? AND body=? RETURNING body")
        .bind(key,row.body).first();
      if(lock){
        const fresh=await policy.refresh(value);
        if(fresh){
          fresh.inventory.checked=true;
          const body=JSON.stringify(fresh);
          if(new TextEncoder().encode(body).length<1_900_000){
            await db.prepare("UPDATE job_paid_cache SET body=?, expires_at=min(expires_at,?) WHERE cache_key=? AND body=?")
              .bind(body,Math.floor(fresh.inventory.until/1000),key,lock.body).run();
          }
          return fresh;
        }
      }
    }
  }catch{/* The original page remains valid only until its existing deadline. */}
  return value;
}
async function sharedJobPage(db,key,load,onHit,deadline,policy){
  const lease=JSON.stringify({pending:crypto.randomUUID()});
  const stop=Math.min(deadline || Infinity,Date.now()+42000);
  let owner=false,timedOut=false;
  try{
    let wait=50;
    while(true){
      const row=await db.prepare("SELECT body,expires_at-unixepoch() AS ttl FROM job_paid_cache WHERE cache_key=? AND expires_at>unixepoch()").bind(key).first();
      if(row){
        const value=JSON.parse(row.body);
        if(Array.isArray(value.jobs)){
          onHit();
          return policy?.readOnly?value:inventoryHit(db,key,row,value,policy);
        }
        if(!value.pending)break;
      }else{
        if(policy?.siblings?.length){
          // First page only. A compatible time slice is reused with its original
          // expiry, never written back under a new key with a longer lifetime.
          const keys=policy.siblings;
          const {results}=await db.prepare("SELECT body FROM job_paid_cache WHERE cache_key IN ("+
            keys.map(()=>"?").join(",")+") AND expires_at>unixepoch() ORDER BY expires_at DESC").bind(...keys).all();
          for(const candidate of results){
            const shared=policy.project(JSON.parse(candidate.body));
            if(shared){onHit();policy.reused();return shared;}
          }
        }
        if(policy?.readOnly)return {jobs:[]};
        const claimed=await db.prepare(`INSERT INTO job_paid_cache(cache_key,expires_at,body) VALUES(?,unixepoch()+?,?)
          ON CONFLICT(cache_key) DO UPDATE SET expires_at=excluded.expires_at,body=excluded.body
          WHERE job_paid_cache.expires_at<=unixepoch() RETURNING cache_key`).bind(key,pageLeaseSeconds,lease).first();
        if(claimed){owner=true;break;}
        continue;
      }
      if(Date.now()+wait>=stop){timedOut=true;break;}
      await new Promise(resolve=>setTimeout(resolve,wait));
      wait=Math.min(1500,wait*2);
    }
  }catch{/* Cache unavailable. Real calls must still go through reserve(). */}
  if(policy?.readOnly)return {jobs:[]};
  if(timedOut)throw new DOMException("Publisher page is still loading","TimeoutError");
  if(!owner)return load();
  let stored=false;
  try{
    const value=await load();
    if(Array.isArray(value.jobs) && !value.incomplete && !value.unavailable){
      try{
        const body=JSON.stringify(value);
        if(new TextEncoder().encode(body).length<1_900_000){
          // Recheck empty markets sooner. Never cache a failed response as empty.
          const seconds=Math.max(0,Math.min(value.jobs.length?cacheLife:900,
            value.inventory?Math.floor((value.inventory.until-Date.now())/1000):cacheLife));
          await db.prepare("UPDATE job_paid_cache SET expires_at=unixepoch()+?,body=? WHERE cache_key=? AND body=?")
            .bind(seconds,body,key,lease).run();
          stored=true;
        }
      }catch{/* The subscriber can still use the fresh page. */}
    }
    return value;
  }finally{
    if(!stored)try{
      await db.prepare("DELETE FROM job_paid_cache WHERE cache_key=? AND body=?").bind(key,lease).run();
    }catch{/* A lost lease expires automatically. */}
  }
}

const monthCaps={fantastic:100,serpapi:300,searchapi:600,jsearch:250,theirStack:150};

class SourceBudgetError extends Error {
  constructor(reason){super(reason);this.name="SourceBudgetError";}
}

async function reserve(env,id,tier,blocked,pageSize){
  const source=jobSources[id];
  if(tier===free)return;
  if(!env.DB)throw new SourceBudgetError("budget storage unavailable");
  const tag=prefix(id);
  const capFor=(value,fallback)=>unlimited(value)?null:integer(value,fallback);
  let caps=[["day",id,capFor(env[tag+"_DAILY_CALLS"] ?? (id==="searchapi"?env.SEARCHAPI_DAILY_LIMIT:undefined),source.dailyQuota ?? 200),"daily budget reached"]];
  caps.unshift(["month",id,capFor(env[tag+"_MONTHLY_CALLS"],monthCaps[id] ?? (source.dailyQuota ?? 200)*30),"monthly budget reached"]);
  if(tier===paid){
    caps.push(["day","account:"+(env.jobAccount || "anonymous"),capFor(env.PAID_USER_DAILY_CALLS,10),"your daily paid-call limit reached"]);
  }
  // Reserve the entire page atomically with the request. Both feeds draw
  // from one credit pool. Never assume that a timed-out page was free.
  if(id==="fantastic")caps.push(["month","fantastic:jobs",integer(env.FANTASTIC_JOBS_MONTHLY_JOBS,500),"monthly job credit limit reached",pageSize]);
  if(id==="theirStack" && env.THEIRSTACK_MONTHLY_JOBS!==undefined)
    caps.push(["month","theirStack:jobs",integer(env.THEIRSTACK_MONTHLY_JOBS,0),"monthly job credit limit reached",pageSize || source.pageSize]);
  // "unlimited" removes a cap; the remaining caps still count calls for reporting.
  caps=caps.filter(([,,cap])=>cap!==null);
  if(!caps.length)return {remaining:{}};
  const period=scope=>scope==="month"?"strftime('%Y-%m','now')":"date('now')";
  const statements=caps.map(([scope])=>"(?, "+period(scope)+", ?, ?)");
  const values=caps.flatMap(([,name,cap,,amount=1])=>[name,cap,amount]);
  let rows;
  try{
    ({results:rows}=await env.DB.prepare(`WITH caps(provider,period,cap,amount) AS (VALUES ${statements.join(",")})
      INSERT INTO job_provider_budget(provider,period,calls)
      SELECT provider,period,amount FROM caps WHERE NOT EXISTS (
        SELECT 1 FROM caps c LEFT JOIN job_provider_budget b ON b.provider=c.provider AND b.period=c.period
        WHERE COALESCE(b.calls,0)+c.amount>c.cap)
      ON CONFLICT(provider,period) DO UPDATE SET calls=calls+excluded.calls RETURNING provider,period,calls`).bind(...values).all());
    if(!rows.length){
      const actual=await Promise.all(caps.map(([scope,name])=>env.DB.prepare(
        "SELECT calls FROM job_provider_budget WHERE provider=? AND period="+period(scope)).bind(name).first()));
      const index=caps.findIndex((entry,i)=>(actual[i]?.calls || 0)+(entry[4] ?? 1)>entry[2]);
      throw new SourceBudgetError(caps[index]?.[3] || "budget reached");
    }
  }catch(error){
    const reason=error instanceof SourceBudgetError?error.message:"budget storage unavailable";
    blocked(reason);
    throw new SourceBudgetError(reason);
  }
  const remaining={};
  let settleCredits;
  for(const [scope,name,cap,,amount=1] of caps){
    if(name===id || name===id+":jobs"){
      const current=rows.find(r=>r.provider===name && r.period.length===(scope==="month"?7:10));
      const notify=async (total,charged)=>{
        if(![70,85,95,100].some(n=>total*100>=cap*n && (total-charged)*100<cap*n))return;
        try{await thresholdAlert(env,"jobs_"+name.replace(":","_")+"_"+scope,total,cap,current.period);}
        catch{console.warn("Could not save budget alert");}
      };
      if(current && name===id)await notify(current.calls,1);
      if(current && name===id+":jobs")settleCredits=async (charged=amount)=>{
        // A short page may cross a threshold only while its full reservation is held.
        const unused=Math.max(0,amount-charged);
        let total=current.calls;
        if(unused)try{
          total=(await env.DB.prepare("UPDATE job_provider_budget SET calls=calls-? WHERE provider=? AND period=? RETURNING calls")
            .bind(unused,name,current.period).first()).calls;
        }catch{charged=amount;} // Unknown charges retain the full reservation.
        await notify(total,charged);
        const threshold=[100,80].find(n=>total*100>=cap*n && (total-charged)*100<cap*n);
        if(threshold)console.warn(JSON.stringify({event:"job_source_budget",provider:name,period:scope,reserved:total,limit:cap,threshold}));
      };
    }
    if(name!==id)continue;
    const count=rows.find(row=>row.provider===id && (scope==="month"?row.period.length===7:row.period.length===10))?.calls;
    remaining[scope]=Math.max(0,cap-count);
    if(count===Math.ceil(cap*.8) || count===cap)
      console.warn(JSON.stringify({event:"job_source_budget",provider:id,period:scope,calls:count,limit:cap,threshold:count===cap?100:80}));
  }
  return {remaining,settleCredits};
}

const cost=(env,id)=>{const value=Number(env[prefix(id)+"_PRICE_PER_CALL"]);return Number.isFinite(value) && value>=0?Math.round(value*1e6):0;};
export function jobSourceRun(env,market,query){
  const cache=env.JOB_DB || env.DB;
  const metrics={}, warnings=new Set();
  let searchApiCalls=integer(env.priorSearchApiCalls,0),serpApiCalls=integer(env.priorSerpApiCalls,0),freeResults=0;
  const row=name=>metrics[name]??={calls:0,results:0,unique:0,cacheHits:0,costMicros:0,uniqueIds:new Set()};
  const warn=(name,reason,paused=false)=>{
    row(name).skipped=reason;
    const label=paused && ["regionalBoards","googleJobs"].includes(name)?"Google Jobs":sourceLabel(name);
    warnings.add(label+(paused?" paused: ":" skipped: ")+reason+".");
  };
  const eligible=(source,report=true,googleFallback=false)=>{
    const reason=skipReason(source.name,env,market,googleFallback);
    if(reason && report && reason!=="market not supported")warn(source.name,reason);
    return !reason;
  };
  const tier=source=>source.name==="himalayas" && env.HIMALAYAS_API_KEY?keyed:jobSources[sourceId(source.name)].tier;
  let stackStarted,admitPaid;
  const fetchSource=async (source,consume)=>{
    const name=source.name,id=sourceId(name),type=tier(source),stats=row(name);
    const cacheVersion=id==="theirStack"?["ts-v4",env.THEIRSTACK_PRIMARY,stackScope(env)]:id==="fantastic"?["fantastic-v2",source.limit,source.experience]:id==="jsearch"?"job-jsearch-v6-"+(env.JSEARCH_AUTO || "0"):"job-paid-v4";
    const byPage=source.pageCache && type===paid && env.DB && env.JOB_SHARED_PAGES!=="0";
    const listingKey=!byPage && type===paid && env.DB?await digest(JSON.stringify([cacheVersion,name,market,query,source.position || null,
      env.OPENWEBNINJA_JOBS_PRODUCT || "",env.SEARCHAPI_MAX_PAGES || "",env.JSEARCH_MAX_PAGES || "",env.SERPAPI_MAX_PAGES || "",env.NAUKRI_MAX_PAGES || ""])):null;
    const store=async value=>{
      if(!listingKey)return;
      const body=JSON.stringify(value);
      if(new TextEncoder().encode(body).length>=1_900_000)return;
      try{await cache.prepare(`INSERT INTO job_paid_cache(cache_key,expires_at,body) VALUES(?,unixepoch()+?,?)
        ON CONFLICT(cache_key) DO UPDATE SET expires_at=excluded.expires_at,body=excluded.body`).bind(listingKey,cacheLife,body).run();}
      catch{/* Return the fetched jobs when cache writes fail. */}
    };
    if(listingKey){
      let value;
      try{
        const hit=await cache.prepare("SELECT body FROM job_paid_cache WHERE cache_key=? AND expires_at>unixepoch()").bind(listingKey).first();
        if(hit)value=JSON.parse(hit.body);
      }catch{/* A cache outage does not bypass the budget. */}
      if(value){
        stats.cacheHits++;
        if(value.unavailable){
          warn(name,"earlier request for this search was unavailable",true);
          throw new SourceBudgetError("cached upstream failure");
        }
        stats.results+=(Array.isArray(value)?value:value.jobs).length;
        return value;
      }
    }
    if(source.readOnly && !byPage)return {jobs:[]};
    const once=async (perform,preflight)=>{
      // A cap or provider refusal stops new calls, never cached sibling titles.
      if(request.cacheOnly)throw request.cacheOnly;
      if(env.searchStopped?.() || Date.now()>=(env.searchDeadline ?? Infinity))
        throw new DOMException("Search ended","TimeoutError");
      if(source.readOnly)throw new SourceBudgetError("standby");
      if(type===paid && admitPaid && !await admitPaid(source))throw new SourceBudgetError("deferred");
      if(id==="searchapi" && searchApiCalls>=integer(env.SEARCHAPI_MAX_CALLS_PER_SEARCH,6)){warn(name,"per-search call limit reached");throw new SourceBudgetError("per-search call limit reached");}
      if(id==="serpapi" && serpApiCalls>=integer(env.SERPAPI_MAX_CALLS_PER_SEARCH,6)){warn(name,"per-search call limit reached");throw new SourceBudgetError("per-search call limit reached");}
      let probe;
      if(type===paid && env.DB){
        const pause=await env.DB.prepare("SELECT reason,expires_at,unixepoch() AS now FROM job_provider_pause WHERE provider=?").bind(id).first();
        if(pause){
          const due=pause.expires_at<=pause.now || pause.expires_at>pause.now+3600;
          const lease=due && await env.DB.prepare("UPDATE job_provider_pause SET expires_at=unixepoch()+3600 WHERE provider=? AND (expires_at<=unixepoch() OR expires_at>unixepoch()+3600) RETURNING expires_at").bind(id).first();
          if(!lease){warn(name,pause.reason,true);throw new SourceBudgetError(pause.reason);}
          probe=lease.expires_at;
        }
      }
      if(type!==free && !env.DB)warn(name,"budget storage unavailable",true);
      const reservation=await reserve(env,id,type,reason=>warn(name,reason,true),source.limit);
      if(type===paid)stats.remaining=reservation.remaining;
      try{await preflight?.();}
      catch(error){
        if(error.name!=="UsageLimitError")throw error;
        const reason="platform job-source daily limit reached";
        warn(name,reason,true);
        throw new SourceBudgetError(reason);
      }
      if(id==="searchapi")searchApiCalls++;
      if(id==="serpapi")serpApiCalls++;
      stats.calls++;
      if(type===paid)stats.costMicros+=cost(env,id);
      try{
        const response=perform();
        if(id==="theirStack")stackStarted?.();
        const result=await response;
        const rows=id==="theirStack"?result?.data:result;
        await reservation?.settleCredits?.(Array.isArray(rows)?rows.length:undefined);
        if(id==="theirStack" && Array.isArray(result?.data)){
          stats.jobCredits=(stats.jobCredits || 0)+result.data.length;
        }
        if(id==="fantastic" && Array.isArray(result)){
          stats.jobCredits=(stats.jobCredits || 0)+result.length;
          const price=Number(env.FANTASTIC_JOBS_PRICE_PER_JOB);
          if(Number.isFinite(price) && price>0)stats.costMicros+=Math.round(result.length*price*1e6);
        }
        if(probe)await env.DB.prepare("DELETE FROM job_provider_pause WHERE provider=? AND expires_at=?").bind(id,probe).run();
        return result;
      }
      catch(error){
        await reservation?.settleCredits?.();
        if(id==="fantastic" && error.status===403 && error.meter){
          const reason=error.meter==="api_requests"?"provider API request quota reached":"provider job credit quota reached";
          warn(name,reason,true);
          await env.DB.prepare("INSERT OR REPLACE INTO job_provider_pause(provider,expires_at,reason) VALUES(?,unixepoch()+3600,?)")
            .bind(id,reason).run();
          throw new SourceBudgetError(reason);
        }
        if(type===paid && error.message==="SearchApi monthly quota exhausted"){
          const reason="provider monthly quota reached";
          warn(name,reason,true);
          await env.DB.prepare(`INSERT INTO job_provider_pause(provider,expires_at,reason)
            VALUES(?,unixepoch()+3600,?)
            ON CONFLICT(provider) DO UPDATE SET expires_at=excluded.expires_at,reason=excluded.reason`).bind(id,reason).run();
          throw new SourceBudgetError(reason);
        }
        throw error;
      }
    };
    const request=async(perform,preflight,deadline)=>{
      try{return await once(perform,preflight);}
      catch(error){
        if(!["TimeoutError","AbortError"].includes(error.name) && error.status!==429 && !(error.status>=500 && error.status<600))throw error;
        if(error.retryAfterMs>5000)throw error;
        const backoff=Math.max(error.retryAfterMs || 0,300+Math.random()*200);
        const stop=Math.min(deadline ?? Infinity,env.searchDeadline ?? Infinity);
        if(env.searchStopped?.() || Date.now()+backoff>=stop)throw error;
        await new Promise(resolve=>setTimeout(resolve,backoff));
        if(Date.now()>=stop)throw error;
        return once(perform,preflight);
      }
    };
    request.cacheHit=()=>{stats.cacheHits++;};
    if(byPage)request.page=async(identity,load,deadline,policy)=>{
      const pageKey=parts=>digest(JSON.stringify(["publisher-page-v1",market,name,id==="theirStack"?[cacheVersion,parts]:parts]));
      const [key,...siblings]=await Promise.all([identity,...(policy?.siblings || [])].map(pageKey));
      const options=policy && {...policy,siblings,reused:()=>{stats.windowHits=(stats.windowHits || 0)+1;},
        refresh:policy.refresh && (async page=>{
          stats.incrementalChecks=(stats.incrementalChecks || 0)+1;
          return policy.refresh(page);
        })};
      return sharedJobPage(cache,key,load,request.cacheHit,deadline,source.readOnly?{...options,readOnly:true}:options);
    };
    let value;
    // A streaming keyword source can publish page-sized batches before all its
    // queries finish. Keep the full aggregate for metering and the shared paid cache.
    let published=false;
    const publish=env.onJobMatch && typeof consume==="function" ? jobs=>{
      if(!jobs.length)return;
      consume(source,{status:"fulfilled",interim:true,value:{jobs}});
      published=true;
    }:undefined;
    try{const perform=()=>source.fetch({...env,freeResults,jobSourceRequest:request},request,publish);value=await (env.auditSource?env.auditSource(name,perform):perform());}
    catch(error){
      if(byPage && !stats.deferred)stats.incomplete=true;
      if(type===paid && id!=="jsearch" && id!=="fantastic" && id!=="theirStack" && stats.calls && !stats.skipped && !(error instanceof SourceBudgetError))await store({unavailable:true});
      throw error;
    }
    stats.results+=(Array.isArray(value)?value:value.jobs).length;
    if(byPage && value.incomplete)stats.incomplete=true;
    if(!value.incomplete && (!stats.skipped || stats.calls && stats.results))await store(value);
    return published?{...value,jobs:[]}:value;
  };
  // A slow free board must not hold up the whole search: after FREE_SOURCE_TIMEOUT_MS (default 20s) it counts as unavailable.
  const freeTimeout=integer(env.FREE_SOURCE_TIMEOUT_MS,20000);
  const timed=(source,consume)=>{
    const remaining=Math.min(env.searchDeadline==null ? Infinity : env.searchDeadline-Date.now(),
      tier(source)===paid || !freeTimeout ? Infinity : freeTimeout);
    if(!Number.isFinite(remaining))return fetchSource(source,consume);
    const expired=()=>{
      row(source.name).incomplete=true;
      return new DOMException("Search window elapsed","TimeoutError");
    };
    if(remaining<=0 || env.searchStopped?.())return Promise.reject(expired());
    let timer,finished=false;
    const pending=fetchSource(source,consume && ((...args)=>{if(!finished)consume(...args);}));
    return Promise.race([pending,new Promise((_,reject)=>{timer=setTimeout(()=>reject(expired()),remaining);})])
      .finally(()=>{finished=true;clearTimeout(timer);});
  };
  const settle=async (sources,consume)=>{
    // Process a finished board immediately for streaming clients. Legacy callers
    // retain their deterministic source order and the same free-first threshold.
    if(env.onJobMatch){
      await Promise.all(sources.map(async source=>{
        let value;
        try{value=await timed(source,consume);}
        catch(error){
          if(error instanceof SourceBudgetError)return;
          row(source.name).failed=(row(source.name).failed || 0)+1;
          warnings.add(sourceLabel(source.name)+" temporarily unavailable.");
          consume(source,{status:"rejected",reason:error});
          return;
        }
        consume(source,{status:"fulfilled",value});
      }));
      return;
    }
    const results=await Promise.allSettled(sources.map(source=>timed(source)));
    for(const [i,result] of results.entries()){
      if(result.status==="rejected" && result.reason instanceof SourceBudgetError)continue;
      if(result.status==="rejected"){
        row(sources[i].name).failed=(row(sources[i].name).failed || 0)+1;
        warnings.add(sourceLabel(sources[i].name)+" temporarily unavailable.");
      }
      consume(sources[i],result);
    }
  };
  const tryGoogle=async (source,consume)=>{
    if(!source || !eligible(source,true,true))return false;
    try{
      const value=await fetchSource(source,consume);
      consume(source,{status:"fulfilled",value});
      return true;
    }catch(error){
      if(!(error instanceof SourceBudgetError)){
        row(source.name).failed=(row(source.name).failed || 0)+1;
        warnings.add(sourceLabel(source.name)+" unavailable.");
        consume(source,{status:"rejected",reason:error});
      }
      return false;
    }
  };
  return {
    warnings,metrics,
    get serpApiCalls(){return serpApiCalls;},
    get searchApiCalls(){return searchApiCalls;},
    matched(name,key){const stats=row(name);stats.uniqueIds.add(key);stats.unique=stats.uniqueIds.size;},
    async run(sources,consume,count,{more=false,role="",defer=()=>{},googleChoice}={}){
      admitPaid=undefined;
      const freeSources=sources.filter(source=>tier(source)!==paid && eligible(source));
      const fantastic=sources.filter(source=>sourceId(source.name)==="fantastic" && eligible(source));
      // Opt-in pair for interactive and CV searches. Keep the existing free-only
      // gate and spend checks. Only resume sources with an outstanding cursor.
      if(env.THEIRSTACK_PRIMARY==="1" && !env.jobFreeOnly){
        const freeReady=settle(freeSources,consume);
        const pilot=env.PAID_SOURCES_ALWAYS==="0";
        const deferred=new Set();
        if(pilot && !more){
          // Check shared pages immediately. Only network misses wait for a
          // head start from the free boards. Always merge late free results.
          const threshold=integer(env.PAID_MIN_FREE_RESULTS,40);
          let timer;
          const decision=Promise.race([freeReady,new Promise(resolve=>{timer=setTimeout(resolve,1200);})])
            .then(()=>count()<threshold).finally(()=>clearTimeout(timer));
          admitPaid=async source=>{
            if(await decision)return true;
            if(!deferred.has(source.name)){
              deferred.add(source.name);
              row(source.name).deferred=true;
              defer(source);
            }
            return false;
          };
        }
        const j=googleJobsProvider(env)==="jsearch"?sources.find(s=>sourceId(s.name)==="jsearch"):undefined;
        const ts=sources.find(s=>s.name==="theirStack");
        const primaries=[ts,j].filter(Boolean);
        const active=primaries.filter(s=>eligible(s) &&
          !(env.jobAuto && sourceId(s.name)==="jsearch" && env.JSEARCH_AUTO!=="1"));
        // Give TheirStack the first reservation, even when only one paid
        // call remains. JSearch can fetch while TheirStack is in flight.
        // Consume the primary first so the same opening always retains its
        // TheirStack URL, irrespective of HTTP timing or cache hit order.
        const queued=[];
        let primaryPending=active.includes(ts);
        const started=new Promise(resolve=>{stackStarted=resolve;});
        const primaryReady=(primaryPending?settle([ts],consume):Promise.resolve()).finally(()=>{
          primaryPending=false;
          stackStarted();
          for(const [source,result] of queued)consume(source,result);
        });
        await started;
        const supplement=active.includes(j)?settle([j],(source,result)=>{
          if(primaryPending)queued.push([source,result]);
          else consume(source,result);
        }):Promise.resolve();
        await Promise.all([primaryReady,supplement]);
        const unavailable=active.length!==primaries.length || active.some(s=>{
          const m=metrics[s.name];
          return m?.failed || m?.skipped || m?.incomplete;
        });
        const continuing=fantastic.some(s=>s.position>0);
        const fallback=continuing || (!deferred.size && (unavailable || (!more && count()<5)));
        if(fallback && !env.searchStopped?.())await settle(fantastic,consume);
        else{
          for(const s of fantastic)row(s.name).standby=true;
          // A previous thin search may already have discovered extra matches.
          if(pilot && !more && !env.searchStopped?.())await settle(fantastic.map(s=>({...s,readOnly:true})),consume);
        }
        await freeReady;
        return googleChoice || (j && active.includes(j)?"jsearch":undefined);
      }
      if(env.jobAuto){
        // Only explicitly enabled paid feeds may run on résumé selection.
        const first=settle([...freeSources,...fantastic],consume);
        const jsearch=env.JSEARCH_AUTO==="1" && googleJobsProvider(env)==="jsearch" &&
          sources.find(source=>source.name==="jsearch");
        const used=jsearch && await tryGoogle(jsearch,consume);
        await first;
        return used?"jsearch":undefined;
      }
      const paidSources=sources.filter(source=>tier(source)===paid && sourceId(source.name)!=="fantastic" && !isGoogleJobSource(source.name) && eligible(source));
      const always=env.GOOGLE_JOBS_ALWAYS==="1" || env.PAID_SOURCES_ALWAYS==="1";
      const freeReady=settle(freeSources,consume);
      if(!always)await freeReady;
      freeResults=count();
      const fantasticReady=settle(fantastic,consume);
      const threshold=integer(env.PAID_MIN_FREE_RESULTS,40);
      const mode=googleChoice || googleJobsProvider(env);
      const googleSources=sources.filter(source=>isGoogleJobSource(source.name));
      const primary=googleSources.find(source=>sourceId(source.name)===mode);
      const alternatives=mode!=="off" && !googleChoice?["searchapi","serpapi","jsearch"]
        .filter(id=>id!==mode).map(id=>googleSources.find(source=>sourceId(source.name)===id)).filter(Boolean):[];
      let activeGoogle=googleChoice;
      if(mode==="off"){
        for(const source of googleSources)warn(source.name,"Google Jobs provider setting");
      }else if(primary){
        if(always || freeResults<threshold || more){
          const tried=new Set();
          for(const candidate of [primary,...alternatives]){
            tried.add(candidate);
            if(!await tryGoogle(candidate,consume))continue;
            activeGoogle=sourceId(candidate.name);
            if(candidate!==primary)warnings.add(sourceLabel(candidate.name)+" used as fallback for "+sourceLabel(primary.name)+".");
            for(const other of alternatives)if(!tried.has(other))warn(other.name,"Google Jobs provider setting");
            break;
          }
        }else if([primary,...alternatives].some(source=>eligible(source,true,true))){
          warn(primary.name,"free results met the target");
          defer(primary);
        }
      }
      await freeReady;
      const thin=(always?count():freeResults)<threshold;
      const selected=[];
      for(const source of paidSources){
        if(source.name==="naukri" && activeGoogle==="jsearch"){
          warn(source.name,"JSearch was selected for Google Jobs");continue;
        }
        if(sourceId(source.name)==="theirStack" && !isTechJob(role) && !(["US","GB","DE"].includes(market) && thin)){
          warn(source.name,"outside the role or market criteria");continue;
        }
        if(env.PAID_SOURCES_ALWAYS==="1" || thin || more)selected.push(source);
        else{warn(source.name,"free results met the target");defer(source);}
      }
      await Promise.all([settle(selected,consume),fantasticReady]);
      return activeGoogle;
    },
    async report(){
      const providers={};
      for(const [name,stats] of Object.entries(metrics)){
        const {uniqueIds,costMicros,...rest}=stats;
        providers[name]={...rest,estimatedCostEur:costMicros/1e6};
      }
      console.log(JSON.stringify({event:"job_search_sources",market,providers}));
      if(env.DB)try{
        const grouped=new Map();
        for(const [name,stats] of Object.entries(metrics)){
          const id=sourceId(name),item=grouped.get(id) || {calls:0,costMicros:0,ids:new Set()};
          item.calls+=stats.calls;item.costMicros+=stats.costMicros;
          for(const key of stats.uniqueIds)item.ids.add(key);
          grouped.set(id,item);
        }
        const statements=[];
        for(const [id,stats] of grouped){
          if(!stats.calls && !stats.ids.size)continue;
          statements.push(env.DB.prepare(`INSERT INTO job_source_daily(day,provider,calls,cost_micros) VALUES(date('now'),?,?,?)
            ON CONFLICT(day,provider) DO UPDATE SET calls=calls+excluded.calls,cost_micros=cost_micros+excluded.cost_micros`).bind(id,stats.calls,stats.costMicros));
          if(stats.ids.size){
            const ids=await Promise.all([...stats.ids].map(digest));
            statements.push(env.DB.prepare("INSERT OR IGNORE INTO job_source_daily_jobs(day,provider,listing_key) SELECT date('now'),?,value FROM json_each(?)").bind(id,JSON.stringify(ids)));
          }
        }
        if(statements.length)await env.DB.batch(statements);
        // Keep measured requests and returned job credits independent of plan
        // pricing. The optional USD estimate is a usage equivalent, not an invoice.
        const usage=[];
        for(const [name,stats] of Object.entries(metrics)){
          const id=sourceId(name);
          if(!["jsearch","fantastic","theirStack"].includes(id) || !(stats.calls || stats.cacheHits))continue;
          const price=Number(id==="jsearch"?env.JSEARCH_USD_PER_REQUEST:id==="theirStack"?env.THEIRSTACK_USD_PER_CREDIT:env.FANTASTIC_USD_PER_CREDIT);
          const units=id==="jsearch"?stats.calls:stats.jobCredits || 0;
          const micros=Number.isFinite(price)&&price>=0?Math.round(price*units*1e6):0;
          usage.push(env.DB.prepare(`INSERT INTO job_inventory_daily
            (day,provider,calls,credits,cache_hits,window_hits,incremental,estimated_usd_micros)
            VALUES(date('now'),?,?,?,?,?,?,?)
            ON CONFLICT(day,provider) DO UPDATE SET calls=calls+excluded.calls,credits=credits+excluded.credits,
              cache_hits=cache_hits+excluded.cache_hits,window_hits=window_hits+excluded.window_hits,
              incremental=incremental+excluded.incremental,estimated_usd_micros=estimated_usd_micros+excluded.estimated_usd_micros`)
            .bind(id,stats.calls,stats.jobCredits || 0,stats.cacheHits,stats.windowHits || 0,stats.incrementalChecks || 0,micros));
        }
        if(usage.length)await env.DB.batch(usage);
      }catch{console.error("Could not store job source totals");}
      return providers;
    },
  };
}

export async function logDailyJobSources(env){
  if(env.JOB_DB)await env.JOB_DB.prepare("DELETE FROM job_paid_cache WHERE expires_at<=unixepoch()").bind().run();
  const {results}=await env.DB.prepare(`UPDATE job_source_daily SET reported=1
    WHERE day<date('now') AND reported=0 RETURNING day,provider,calls,cost_micros,
    (SELECT COUNT(*) FROM job_source_daily_jobs j WHERE j.day=job_source_daily.day AND j.provider=job_source_daily.provider) AS unique_jobs`).bind().all();
  for(const {day,provider,calls,cost_micros,unique_jobs} of results){
    const estimatedCostEur=cost_micros/1e6;
    console.log(JSON.stringify({event:"job_source_daily",day,provider,calls,estimatedCostEur,uniqueJobs:unique_jobs,
      uniqueJobsPerEuro:estimatedCostEur?unique_jobs/estimatedCostEur:null}));
  }
  await env.DB.batch([
    env.DB.prepare("DELETE FROM job_paid_cache WHERE expires_at<=unixepoch()").bind(),

    env.DB.prepare("DELETE FROM job_provider_budget WHERE length(period)=10 AND period<date('now','-7 days') OR length(period)=7 AND period<strftime('%Y-%m','now','-2 months')").bind(),
    ...["job_source_daily","job_source_daily_jobs"].map(table=>env.DB.prepare("DELETE FROM "+table+" WHERE day<date('now','-35 days')").bind()),
  ]);
  const daily=await env.DB.prepare("UPDATE job_inventory_daily SET reported=1 WHERE reported=0 AND day<date('now') RETURNING *").bind().all();
  for(const {day,provider,calls,credits,cache_hits,window_hits,incremental,estimated_usd_micros} of daily.results){
    console.log(JSON.stringify({event:"job_inventory_daily",day,provider,calls,credits,cacheHits:cache_hits,
      windowHits:window_hits,incrementalChecks:incremental,estimatedUsd:estimated_usd_micros?estimated_usd_micros/1e6:null}));
  }
  await env.DB.prepare("DELETE FROM job_inventory_daily WHERE day<date('now','-35 days')").bind().run();
}
