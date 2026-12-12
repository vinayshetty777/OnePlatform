const levels=["Entry","Mid","Senior","Lead"];
const text=(value,length)=>typeof value==="string"?value.trim().slice(0,length):"";
const list=(values,limit,length)=>[...new Map((Array.isArray(values)?values:[]).slice(0,40).map(value=>text(value,length))
  .filter(Boolean).map(value=>[value.toLowerCase(),value])).values()].slice(0,limit);
const pick=(value,choices,fallback="")=>choices.includes(value)?value:fallback;
const normalized=value=>String(value || "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
const digest=async value=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)))]
  .map(byte=>byte.toString(16).padStart(2,"0")).join("");

export function cvSearchFilters(input={},defaultCountry,isCountry){
  const country=text(input.country,30).toLowerCase();
  const salary=Number(input.salary);
  return {country:isCountry(country)?country:defaultCountry,cities:list(input.cities,3,100),
    area:pick(input.area,["city","state","country"],"city"),remote:input.remote===true,
    days:pick(String(input.days ?? 30),["","1","3","7","14","30"],"30"),
    workMode:pick(input.workMode,["Remote","Hybrid","On-site"]),
    level:pick(input.level,levels),language:text(input.language,40),sponsorship:input.sponsorship===true,
    salary:Number.isFinite(salary)?Math.min(50_000_000,Math.max(0,Math.floor(salary))):0,
    timezone:/^[+-]\d{1,2}:\d{2}$/.test(input.timezone || "")?input.timezone:"",
    emailMatches:input.emailMatches===true};
}

export async function savedCvSearch(db,key){
  const row=await db.prepare("SELECT json_extract(body,'$.search') AS search FROM job_profiles WHERE account_key=?").bind(key).first();
  return row?.search?JSON.parse(row.search):null;
}

async function saveSearch(db,key,search,expected){
  const body=JSON.stringify(search);
  return db.prepare(`INSERT INTO job_profiles(account_key,body,updated_at)
      SELECT ?,json_object('search',json(?)),0 WHERE ? IS NULL OR EXISTS (SELECT 1 FROM job_profiles WHERE account_key=? AND json_extract(body,'$.search.updatedAt')=?)
      ON CONFLICT(account_key) DO UPDATE SET body=json_set(job_profiles.body,'$.search',json(?))
      WHERE ? IS NULL OR json_extract(job_profiles.body,'$.search.updatedAt')=? RETURNING account_key`)
    .bind(key,body,expected,key,expected,body,expected,expected).first();
}

export async function availableJobSearchCv(db,key,core){
  const [resume,project]=await Promise.all([
    db.prepare("SELECT body FROM studio_documents WHERE account_key=? AND kind='resume'").bind(key).first(),
    db.prepare("SELECT json_extract(body,'$.cv') AS cv,json_extract(body,'$.sourceCv') AS sourceCv,json_extract(body,'$.document.sourceCv') AS documentSource FROM resume_projects WHERE account_key=? ORDER BY updated_at DESC LIMIT 1").bind(key).first(),
  ]);
  if(resume){
    const doc=core.migrateResume(JSON.parse(resume.body));
    const existing=text(doc.sourceCv,24000) || core.resumeText(doc).trim();
    if(existing.length>=40 && (doc.personal.name || doc.personal.headline || doc.summary))return existing.slice(0,24000);
  }
  return text(project?.sourceCv || project?.documentSource || project?.cv,24000);
}

export async function updateCvSearch({db,key,prior,input,core,defaultCountry,isCountry,homeLocation,refine,cvFromSaved}){
  let cvText=prior?.cvText || "";
  const newCv=input.useSaved===true || Object.hasOwn(input,"cvText");
  if(newCv){
    cvText=input.useSaved===true?await cvFromSaved():input.cvText;
    if(typeof cvText!=="string" || cvText.trim().length<40 || cvText.length>24000)return {error:"Choose a readable CV (40–24,000 characters).",status:400};
    cvText=core.cleanCvText(cvText).trim();
    if(cvText.length<40)return {error:"Choose a readable CV with at least 40 characters.",status:400};
  }
  if(!cvText)return {error:"Upload a CV or use a saved résumé first.",status:400};
  const cvHash=newCv?await digest(cvText):prior.cvHash;
  let profile=prior?.profile;
  if(!profile || cvHash!==prior.cvHash || newCv && profile.revision!==4){
    profile=core.searchProfileFromCv(cvText);
    const refined=await refine?.(profile,cvText) || [];
    if(refined.length){
      profile.titles=list(refined,4,100);
      profile.canonicalTitle=profile.titles[0];
    }
  }
  if(input.profile && (!Array.isArray(input.profile.titles) || !Array.isArray(input.profile.skills)))return {error:"Provide the roles and skills to save.",status:400};
  if(input.profile){
    const titles=list(list(input.profile.titles,5,100).map(title=>core.cvSearchTitle(title)),5,100);
    profile={...profile,titles,skills:list(input.profile.skills,20,90),level:pick(input.profile.level,["",...levels],profile.level)};
  }
  const filters=cvSearchFilters(input.filters || prior?.filters,defaultCountry,isCountry);
  if(newCv && filters.area==="city" && !filters.cities.length){
    const home=homeLocation?.(profile.location,filters.country);
    if(home)filters.cities=[home];
  }
  const updatedAt=Math.max(Date.now(),(prior?.updatedAt || 0)+1);
  const search={cvHash,cvText,profile,filters,updatedAt};
  if(!await saveSearch(db,key,search,newCv?null:prior?.updatedAt ?? null))return {error:"Your search profile changed. Reload and retry.",status:409};
  return {search};
}

const keysFor=(job,sameJobKey,listingUrl)=>{
  const identity=sameJobKey(job.title,job.company).split("|");
  const titleCompany=identity.every(Boolean)?identity.join("|"):normalized(job.title)+"|"+normalized(job.company);
  return [
    job.url?"url:"+listingUrl(job.url):"",
    job.company?"listing:"+titleCompany+"|"+normalized(job.location?.split(",")[0]):"",
    !job.url && !job.company?"text:"+normalized(job.title)+"|"+normalized(job.location):"",
  ].filter(Boolean);
};

const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
// A role search that misses the response deadline keeps running in the background. Its result is stored here,
// so the automatic follow-up request returns it at once instead of asking the job sources again.
const lateToken=async (identity,item)=>"late-"+(await digest(JSON.stringify([identity,item.role,item.city,item.after || "",item.exact || false]))).slice(0,40);
async function readLate(db,key,token,until){
  for(;;){
    const row=await db.prepare("SELECT body FROM cv_job_search_pages WHERE token=? AND account_key=? AND expires>unixepoch()").bind(token,key).first();
    if(row)return JSON.parse(row.body);
    if(Date.now()+300>=until)return null;
    await sleep(Math.min(400,until-Date.now()));
  }
}

export async function runCvSearch({db,key,search,filters,after,free,core,fetchPage,listingUrl=value=>value,widened=false,deadlineMs=0,waitUntil=promise=>promise}){
  const started=Date.now(),until=deadlineMs>0?started+deadlineMs:Infinity;
  const identity=await digest(JSON.stringify([search.cvHash,search.updatedAt,search.profile.revision,filters,free]));
  const locations=filters.area==="country" || !filters.cities.length?[""]:filters.cities;
  const titles=list(search.profile.titles.map(title=>core.cvSearchTitle(title)),5,100);
  const primary=titles.find(title=>title===search.profile.canonicalTitle) || titles[0];
  let first=widened && primary?[{role:primary,city:"",exact:true}]:titles.flatMap(role=>locations.map(city=>({role,city})));
  let later=[],seen=new Set(),previousTotal=0;
  if(after){
    if(free || !/^[a-f0-9-]{36}$/.test(after))return {error:"Invalid search continuation.",status:400};
    const row=await db.prepare("SELECT body FROM cv_job_search_pages WHERE token=? AND account_key=? AND expires>unixepoch()").bind(after,key).first();
    const state=row && JSON.parse(row.body);
    if(!state || state.identity!==identity)return {error:"This search has expired. Run it again for updated results.",status:410};
    ({first,later}=state);seen=new Set(state.seen);previousTotal=state.total;widened=Boolean(state.widened);
  }
  const activeFilters=widened?{...filters,cities:[],area:"country",remote:true,days:"30"}:filters;
  const jobs=new Map(),providers=new Set(),warnings=new Set();
  const filtered=job=>(!filters.workMode || job.workMode===filters.workMode) &&
    (!filters.level || core.jobMatchLevel(job)===filters.level) &&
    (!filters.language || job.language?.toLowerCase()===filters.language.toLowerCase()) &&
    (!filters.sponsorship || job.visa==="Offered") && (!filters.salary || Number(job.salaryMin)>=filters.salary);
  const remembered=new Set();
  let requests=0,successful=0;
  const pending=[];
  // Within the deadline a role search is awaited as before; past it, the search finishes in the background
  // and the role is retried from its stored result on the next ("Finding more jobs") request.
  const timedPage=async item=>{
    if(item.late){
      const stored=await readLate(db,key,item.late,until);
      if(stored)return stored.failed?Promise.reject(Error(stored.failed)):stored;
      if((item.tries || 0)<4)return {pending:{...item,tries:(item.tries || 0)+1}};
      const {late:_late,tries:_tries,...fresh}=item;
      item=fresh;
    }
    const attempt=fetchPage(item,activeFilters,free);
    if(until===Infinity)return attempt;
    let timer;
    const timeout=new Promise(resolve=>{timer=setTimeout(()=>resolve(null),Math.max(0,until-Date.now()));});
    const value=await Promise.race([attempt.then(result=>({result}),error=>({error})),timeout]).finally(()=>clearTimeout(timer));
    if(value?.error)throw value.error;
    if(value)return value.result;
    const late=await lateToken(identity,item);
    waitUntil(attempt.then(result=>result,error=>({failed:String(error?.message || "failed")}))
      .then(result=>db.prepare("INSERT OR REPLACE INTO cv_job_search_pages(token,account_key,expires,body) VALUES(?,?,unixepoch()+1800,?)")
        .bind(late,key,JSON.stringify(result)).run()).catch(()=>{}));
    return {pending:{...item,late,tries:1}};
  };
  // "Load more" keeps following next pages until it has new jobs to show, so a click never returns nothing
  // while a source still has pages.
  const requestLimit=after?Math.max(24,search.profile.titles.length*locations.length*4):Math.max(6,search.profile.titles.length*locations.length);
  while((first.length || later.length) && jobs.size<60 && requests<requestLimit && !(after && jobs.size>=20) && Date.now()+1500<until){
    // Start unused titles before following a provider's next page.
    const queue=first.length?first:later;
    // All roles start together (up to 6 role and city pairs), so the slowest role sets the wait, not the sum.
    const batch=queue.splice(0,6);
    requests+=batch.length;
    const pages=await Promise.allSettled(batch.map(timedPage));
    for(let i=0;i<pages.length;i++){
      const attempt=pages[i],position=batch[i];
      if(attempt.status==="rejected" || attempt.value.error){
        warnings.add("Some sources could not complete one of the searches.");
        continue;
      }
      if(attempt.value.pending){pending.push(attempt.value.pending);continue;}
      successful++;
      const page=attempt.value;
      for(const source of page.providers || [])providers.add(source);
      for(const warning of page.warnings || [])warnings.add(warning);
      const listings=page.jobs || [];
      let j=position.offset || 0;
      for(;j<listings.length && jobs.size<60;j++){
        const job=listings[j];
        if(!filtered(job))continue;
        const keys=await Promise.all(keysFor(job,core.sameJobKey,listingUrl).map(digest));
        const duplicate=keys.find(item=>seen.has(item) || remembered.has(item));
        if(duplicate)continue;
        for(const item of keys)remembered.add(item);
        jobs.set(keys[0],{...job,cvMatch:core.jobMatch(job,search.profile,search.cvText)});
      }
      if(j<listings.length)first.unshift({...position,offset:j});
      else if(page.next)later.push({role:position.role,city:position.city,exact:position.exact,after:page.next});
      // A source (usually JSearch) was still running: ask for this role again; that source then answers from its cache.
      if(page.late && (position.refresh || 0)<5)
        pending.push({role:position.role,city:position.city,exact:position.exact,...(position.after && {after:position.after}),refresh:(position.refresh || 0)+1});
    }
  }
  // Roles still running go first in the next request, which the page sends automatically.
  first.unshift(...pending);
  if(!successful && !jobs.size && !pending.length)return {error:"Job sources did not respond. Please retry.",status:503};
  if(!after && !widened && !jobs.size && !pending.length && primary && (titles.length>1 || filters.area!=="country" || !filters.remote || filters.days!=="30")){
    const wider=await runCvSearch({db,key,search,filters,free,core,fetchPage,listingUrl,widened:true,deadlineMs:until===Infinity?0:Math.max(4000,until-Date.now()),waitUntil});
    if(wider.total || wider.next)return wider;
    for(const source of wider.providers || [])providers.add(source);
    for(const warning of wider.warnings || [])warnings.add(warning);
  }
  const ordered=[...jobs.values()].sort((a,b)=>b.cvMatch.score-a.cvMatch.score || (Date.parse(b.posted)||0)-(Date.parse(a.posted)||0));
  const next=!free && (first.length || later.length)?crypto.randomUUID():null;
  if(next){
    const state={first,later,identity,widened,total:previousTotal+ordered.length,seen:[...seen,...remembered].slice(-1500)};
    await db.prepare("INSERT INTO cv_job_search_pages(token,account_key,expires,body) VALUES(?,?,unixepoch()+21600,?)").bind(next,key,JSON.stringify(state)).run();
  }
  return {jobs:free?ordered.slice(0,3):ordered,total:previousTotal+ordered.length,similar:widened,
    ...(free && {locked:Math.max(0,ordered.length-3)}),next,pending:next?pending.length:0,providers:[...providers],warnings:[...warnings]};
}
