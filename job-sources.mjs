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
  jsearch:connector("JSearch",paid,all,["JSEARCH_API_KEY","JSEARCH_MAX_PAGES","OPENWEBNINJA_JOBS_PRODUCT"],10,5,20,"Retain publisher and apply link"),
  theirStack:connector("TheirStack",paid,all,["THEIRSTACK_API_KEY","THEIRSTACK_ENABLED"],25,3,15,"Retain publisher and apply link"),
});
const aliases={regionalBoards:"searchapi",googleJobs:"searchapi",naukri:"searchapi",realtimeJobs:"jsearch"};
export const sourceId=name=>aliases[name] || name;
export const isGoogleJobSource=name=>["regionalBoards","googleJobs","jsearch","realtimeJobs","serpapi"].includes(name);
const prefix=id=>({searchapi:"SEARCHAPI",jsearch:"JSEARCH",theirStack:"THEIRSTACK",federalJobs:"USAJOBS",franceTravail:"FRANCE_TRAVAIL"})[id] || id.toUpperCase();
export const sourceEnvNames=[...new Set(Object.entries(jobSources).flatMap(([id,source])=>[
  ...source.env,...(source.tier!==free?[prefix(id)+"_DAILY_CALLS"]:[]),
  ...(source.tier!==free?[prefix(id)+"_MONTHLY_CALLS"]:[]),...(source.tier===paid?[prefix(id)+"_PRICE_PER_CALL"]:[]),
]).concat(["GOOGLE_JOBS_PROVIDER","PAID_MIN_FREE_RESULTS","PAID_SOURCES_ALWAYS","FREE_SOURCE_TIMEOUT_MS","JSEARCH_TIMEOUT_MS","JSEARCH_CONCURRENCY","PAID_USER_DAILY_CALLS","NAUKRI_MAX_PAGES","JOB_SEARCH_TRACE","ATS_BOARDS_PER_SEARCH","ADZUNA_IN_APPROVED","HIMALAYAS_DAILY_CALLS","HIMALAYAS_MONTHLY_CALLS","JOB_SOURCES_LOCAL_EXPANSION"]))];

export function googleJobsProvider(env){
  return ["searchapi","serpapi","jsearch","off"].includes(env.GOOGLE_JOBS_PROVIDER)?env.GOOGLE_JOBS_PROVIDER:"searchapi";
}
export const marketSupported=(name,market)=>jobSources[sourceId(name)].markets===all || jobSources[sourceId(name)].markets.includes(market);
export const sourceLabel=name=>({naukri:"Naukri via SearchApi",regionalBoards:"Regional boards via Google Jobs",googleJobs:"Google Jobs via SearchApi",
  realtimeJobs:"Real-Time Jobs Data"})[name] || jobSources[sourceId(name)].label;

export const unlimited=value=>String(value ?? "").trim().toLowerCase()==="unlimited";
const integer=(value,fallback)=>value!==undefined && value!=="" && Number.isSafeInteger(Number(value)) && Number(value)>=0?Number(value):fallback;
const missing=vars=>"missing "+vars.join(" / ");
const credentials={
  jooble:(env,market)=>env["JOOBLE_"+market+"_KEY"] || (String(env.JOOBLE_API_MARKET || "US").toUpperCase()===market && env.JOOBLE_API_KEY),
  federalJobs:env=>env.USAJOBS_API_KEY && (env.USAJOBS_USER_AGENT || env.USAJOBS_EMAIL),
};
export const joobleKey=credentials.jooble;
function skipReason(name,env,market,googleFallback=false){
  const id=sourceId(name),source=jobSources[id];
  if(env.jobFreeOnly && source.tier===paid)return "free preview uses free sources";
  if(!marketSupported(name,market) && !(id==="adzuna" && market==="IN" && env.ADZUNA_IN_APPROVED==="1"))return "market not supported";
  if(["arbeitnow","bundesagentur","remotive"].includes(id) && env[source.env[0]]==="0" || id==="theirStack" && env.THEIRSTACK_ENABLED!=="1")return "disabled";
  if(name==="naukri" && env.JOB_SOURCES_LOCAL_EXPANSION==="1")return "licensed redistribution not confirmed";
  if(!googleFallback && (id==="searchapi" && (name==="naukri"?googleJobsProvider(env)==="jsearch":googleJobsProvider(env)!=="searchapi") ||
    id==="jsearch" && googleJobsProvider(env)!=="jsearch"))return "Google Jobs provider setting";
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
  return absent.length?missing(absent):"";
}
export const isTechJob=role=>/\b(?:software|developer|programmer|data (?:analyst|engineer|scientist)|cloud|devops|cyber|sysadmin|machine learning|site reliability|qa engineer|informatik|entwickler|développeur)\b/iu.test(role);
const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))),
  byte=>byte.toString(16).padStart(2,"0")).join("");
export const normalizedJobQuery=value=>String(value || "").normalize("NFKC").trim().toLowerCase().replace(/\s*,\s*/gu,",").replace(/\s+/gu," ");
const cacheLife=12*60*60;
const monthCaps={serpapi:300,searchapi:600,jsearch:250,theirStack:150};

// A source that is still running when the search must answer. It finishes in the background and fills the cache.
class SourceLateError extends Error {}
const inflightBody='{"inflight":true}';
class SourceBudgetError extends Error {
  constructor(reason){super(reason);this.name="SourceBudgetError";}
}

async function reserve(env,id,tier,blocked){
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
  // "unlimited" removes a cap; the remaining caps still count calls for reporting.
  caps=caps.filter(([,,cap])=>cap!==null);
  if(!caps.length)return {};
  const period=scope=>scope==="month"?"strftime('%Y-%m','now')":"date('now')";
  const statements=caps.map(([scope])=>"(?, "+period(scope)+", ?)");
  const values=caps.flatMap(([,name,cap])=>[name,cap]);
  let rows;
  try{
    ({results:rows}=await env.DB.prepare(`WITH caps(provider,period,cap) AS (VALUES ${statements.join(",")})
      INSERT INTO job_provider_budget(provider,period,calls)
      SELECT provider,period,1 FROM caps WHERE NOT EXISTS (
        SELECT 1 FROM caps c LEFT JOIN job_provider_budget b ON b.provider=c.provider AND b.period=c.period
        WHERE COALESCE(b.calls,0)>=c.cap)
      ON CONFLICT(provider,period) DO UPDATE SET calls=calls+1 RETURNING provider,period,calls`).bind(...values).all());
    if(!rows.length){
      const actual=await Promise.all(caps.map(([scope,name])=>env.DB.prepare(
        "SELECT calls FROM job_provider_budget WHERE provider=? AND period="+period(scope)).bind(name).first()));
      const index=caps.findIndex((entry,i)=>(actual[i]?.calls || 0)>=entry[2]);
      throw new SourceBudgetError(caps[index]?.[3] || "budget reached");
    }
  }catch(error){
    const reason=error instanceof SourceBudgetError?error.message:"budget storage unavailable";
    blocked(reason);
    throw new SourceBudgetError(reason);
  }
  const remaining={};
  for(const [scope,name,cap] of caps){
    if(name!==id)continue;
    const count=rows.find(row=>row.provider===id && (scope==="month"?row.period.length===7:row.period.length===10))?.calls;
    remaining[scope]=Math.max(0,cap-count);
    if(count===Math.ceil(cap*.8) || count===cap)
      console.warn(JSON.stringify({event:"job_source_budget",provider:id,period:scope,calls:count,limit:cap,threshold:count===cap?100:80}));
  }
  return remaining;
}

const cost=(env,id)=>{const value=Number(env[prefix(id)+"_PRICE_PER_CALL"]);return Number.isFinite(value) && value>=0?Math.round(value*1e6):0;};
export function jobSourceRun(env,market,query){
  const metrics={}, warnings=new Set();
  // env.jobSearchDeadline (epoch ms): sources still running then are left to finish in the background.
  const deadline=Number(env.jobSearchDeadline) || 0;
  let late=false;
  const bounded=(promise,ms=Infinity)=>{
    const limit=Math.min(ms,deadline?deadline-Date.now():Infinity);
    if(limit===Infinity)return promise;
    let timer;
    const cutoff=new Promise((_,reject)=>{timer=setTimeout(()=>{
      env.jobSearchWaitUntil?.(promise.catch(()=>{}));
      reject(deadline && Date.now()>=deadline-5?new SourceLateError("still running"):Error("timed out"));
    },Math.max(0,limit));});
    return Promise.race([promise,cutoff]).finally(()=>clearTimeout(timer));
  };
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
  const fetchSource=async source=>{
    const name=source.name,id=sourceId(name),type=tier(source),stats=row(name);
    const listingKey=type===paid && env.DB?await digest(JSON.stringify(["job-paid-v3",name,market,query,source.position || null,
      env.OPENWEBNINJA_JOBS_PRODUCT || "",env.SEARCHAPI_MAX_PAGES || "",env.JSEARCH_MAX_PAGES || "",env.SERPAPI_MAX_PAGES || "",env.NAUKRI_MAX_PAGES || ""])):null;
    const store=async value=>{
      if(!listingKey)return;
      const body=JSON.stringify(value);
      if(new TextEncoder().encode(body).length>=1_900_000)return;
      try{await env.DB.prepare(`INSERT INTO job_paid_cache(cache_key,expires_at,body) VALUES(?,unixepoch()+?,?)
        ON CONFLICT(cache_key) DO UPDATE SET expires_at=excluded.expires_at,body=excluded.body`).bind(listingKey,cacheLife,body).run();}
      catch{/* Return the fetched jobs when cache writes fail. */}
    };
    if(listingKey){
      let value;
      // The same query already running for another request (or in the background) is awaited, not paid for again.
      const waitUntilTime=deadline || Date.now()+50000;
      for(;;){
        value=undefined;
        try{
          const hit=await env.DB.prepare("SELECT body FROM job_paid_cache WHERE cache_key=? AND expires_at>unixepoch()").bind(listingKey).first();
          if(hit)value=JSON.parse(hit.body);
        }catch{/* A cache outage does not bypass the budget. */}
        if(!value?.inflight)break;
        if(Date.now()+400>=waitUntilTime){
          if(deadline)throw new SourceLateError("still running");
          value=undefined;break;
        }
        await new Promise(resolve=>setTimeout(resolve,400));
      }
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
    const once=async (perform,preflight)=>{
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
      const remaining=await reserve(env,id,type,reason=>warn(name,reason,true));
      if(type===paid)stats.remaining=remaining;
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
        const result=await perform();
        if(probe)await env.DB.prepare("DELETE FROM job_provider_pause WHERE provider=? AND expires_at=?").bind(id,probe).run();
        return result;
      }
      catch(error){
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
    const request=async(perform,preflight)=>{
      try{return await once(perform,preflight);}
      catch(error){
        if(!["TimeoutError","AbortError"].includes(error.name) && error.status!==429 && !(error.status>=500 && error.status<600))throw error;
        if(error.retryAfterMs>5000)throw error;
        await new Promise(resolve=>setTimeout(resolve,Math.max(error.retryAfterMs || 0,300+Math.random()*200)));
        return once(perform,preflight);
      }
    };
    request.cacheHit=()=>{stats.cacheHits++;};
    if(listingKey)try{await env.DB.prepare(`INSERT INTO job_paid_cache(cache_key,expires_at,body) VALUES(?,unixepoch()+90,?)
      ON CONFLICT(cache_key) DO UPDATE SET expires_at=excluded.expires_at,body=excluded.body WHERE job_paid_cache.expires_at<=unixepoch()`).bind(listingKey,inflightBody).run();}
      catch{/* Without the marker a parallel request may call the source too. */}
    const clearMarker=async()=>{
      if(listingKey)try{await env.DB.prepare("DELETE FROM job_paid_cache WHERE cache_key=? AND body=?").bind(listingKey,inflightBody).run();}catch{/* It expires in 90s. */}
    };
    let value;
    try{const perform=()=>source.fetch({...env,freeResults,jobSourceRequest:request},request);value=await (env.auditSource?env.auditSource(name,perform):perform());}
    catch(error){
      // A timeout is not remembered as "unavailable": JSearch is often just slow, and a retry or Load more should call it again.
      const timedOut=["TimeoutError","AbortError"].includes(error?.name) || /timed? ?out/i.test(String(error?.message || ""));
      if(type===paid && stats.calls && !stats.skipped && !timedOut && !(error instanceof SourceBudgetError))await store({unavailable:true});
      await clearMarker();
      throw error;
    }
    stats.results+=(Array.isArray(value)?value:value.jobs).length;
    if(!stats.skipped || stats.calls && stats.results)await store(value);
    await clearMarker();
    return value;
  };
  // A slow free board must not hold up the whole search: after FREE_SOURCE_TIMEOUT_MS (default 20s) it counts as unavailable.
  const freeTimeout=integer(env.FREE_SOURCE_TIMEOUT_MS,20000);
  const timed=source=>bounded(fetchSource(source),tier(source)===paid || !freeTimeout?Infinity:freeTimeout);
  const settle=async (sources,consume)=>{
    const results=await Promise.allSettled(sources.map(timed));
    for(const [i,result] of results.entries()){
      if(result.status==="rejected" && result.reason instanceof SourceBudgetError)continue;
      if(result.status==="rejected" && result.reason instanceof SourceLateError){late=true;continue;}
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
      const value=await bounded(fetchSource(source));
      consume(source,{status:"fulfilled",value});
      return true;
    }catch(error){
      if(error instanceof SourceLateError){late=true;return "late";}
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
    get late(){return late;},
    get searchApiCalls(){return searchApiCalls;},
    matched(name,key){const stats=row(name);stats.uniqueIds.add(key);stats.unique=stats.uniqueIds.size;},
    async run(sources,consume,count,{more=false,role="",defer=()=>{},googleChoice}={}){
      const freeSources=sources.filter(source=>tier(source)!==paid && eligible(source));
      const paidSources=sources.filter(source=>tier(source)===paid && !isGoogleJobSource(source.name) && eligible(source));
      // PAID_SOURCES_ALWAYS=1 calls Google Jobs/JSearch on every search, not only when free sources are thin,
      // so the paid calls start at the same time as the free boards instead of waiting for them.
      const always=env.PAID_SOURCES_ALWAYS==="1";
      const freeDone=settle(freeSources,consume).then(()=>{freeResults=count();});
      if(!always)await freeDone;
      const thin=always || freeResults<integer(env.PAID_MIN_FREE_RESULTS,40);
      const mode=googleChoice || googleJobsProvider(env);
      const googleSources=sources.filter(source=>isGoogleJobSource(source.name));
      const primary=googleSources.find(source=>sourceId(source.name)===mode);
      const alternatives=mode!=="off" && !googleChoice?["searchapi","serpapi","jsearch"]
        .filter(id=>id!==mode).map(id=>googleSources.find(source=>sourceId(source.name)===id)).filter(Boolean):[];
      let activeGoogle=googleChoice;
      if(mode==="off"){
        for(const source of googleSources)warn(source.name,"Google Jobs provider setting");
      }else if(primary){
        if(thin || more){
          const tried=new Set();
          for(const candidate of [primary,...alternatives]){
            tried.add(candidate);
            const outcome=await tryGoogle(candidate,consume);
            if(outcome==="late"){activeGoogle=sourceId(candidate.name);for(const other of alternatives)if(!tried.has(other))warn(other.name,"Google Jobs provider setting");break;}
            if(!outcome)continue;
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
      const selected=[];
      for(const source of paidSources){
        if(source.name==="naukri" && activeGoogle==="jsearch"){
          warn(source.name,"JSearch was selected for Google Jobs");continue;
        }
        if(sourceId(source.name)==="theirStack" && !isTechJob(role) && !(["US","GB","DE"].includes(market) && thin)){
          warn(source.name,"outside the role or market criteria");continue;
        }
        if(thin || more)selected.push(source);
        else{warn(source.name,"free results met the target");defer(source);}
      }
      await Promise.all([settle(selected,consume),freeDone]);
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
      }catch{console.error("Could not store job source totals");}
      return providers;
    },
  };
}

export async function logDailyJobSources(env){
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
}
