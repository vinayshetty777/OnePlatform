import {careerjetLocales} from "./job-sources.mjs";

export function remoteEligible(value,market){
  const words=[value].flat().join(",").toLowerCase().split(/[,;|]/).map(s=>s.trim());
  const countries={US:"united states|usa",GB:"united kingdom|uk|great britain",DE:"germany",FR:"france",ES:"spain",IT:"italy",PL:"poland",
    NL:"netherlands",DK:"denmark",SE:"sweden",NO:"norway",CH:"switzerland",AT:"austria",BE:"belgium",IE:"ireland",AU:"australia",IN:"india"};
  const europe=/^(AT|BE|CH|DE|DK|ES|FR|GB|IE|IT|NL|NO|PL|SE)$/;
  return words.some(w=>w===market.toLowerCase() || countries[market]?.split("|").includes(w) ||
    /^(worldwide|anywhere|global|anywhere in the world)$/.test(w) ||
    /^(europe|emea)$/.test(w) && europe.test(market) ||
    /^(eu|european union)$/.test(w) && europe.test(market) && !["GB","CH","NO"].includes(market) ||
    /^(apac|asia pacific)$/.test(w) && ["AU","IN"].includes(market) ||
    w==="north america" && market==="US");
}

function offsetHours(value){
  const match=String(value).match(/^(?:UTC)?([+-]?)(\d{1,2})(?::(\d{2}))?$/);
  return match?(match[1]==="-"?-1:1)*(Number(match[2])+Number(match[3] || 0)/60):NaN;
}
export function additionalConnectors({json,raw,pagedJobs,place,text,publicUrl,relativePosted}){
  const credit=(label,url)=>({label,url});
  let remoteOkCache;
  const remoteOkFeed=env=>{
    if(remoteOkCache?.expires>Date.now()){env.jobSourceRequest?.cacheHit?.();return remoteOkCache.value;}
    const value=json(env,"https://remoteok.com/api",{headers:{"User-Agent":"One Platform Careers jobs feed"},redirect:"error"});
    remoteOkCache={value,expires:Date.now()+3600000};
    value.catch(()=>{if(remoteOkCache?.value===value)remoteOkCache=undefined;});
    return value;
  };
  const convert=(result,normalize)=>({next:result.next,partial:result.partial,jobs:result.listings.map(normalize)});
  return {
    async careerjet(env,market,role,location,_days,cursor,area){
      const params=new URLSearchParams({locale_code:careerjetLocales[market],keywords:role,location,user_ip:env.jobUserIp,user_agent:env.jobUserAgent,
        page_size:"50",radius:area==="city"?"10":area==="metro"?"30":"60"});
      const result=await pagedJobs(async offset=>{
        const page=1+offset/50;
        params.set("page",String(page));
        const data=await json(env,"https://search.api.careerjet.net/v4/query?"+params,{redirect:"error",
          headers:{Authorization:"Basic "+btoa(env.CAREERJET_API_KEY+":"),Referer:env.CAREERJET_REFERRER}});
        if(!Array.isArray(data.jobs))throw Error("Unexpected Careerjet response");
        return {items:data.jobs,more:page<10 && (Number(data.pages)>page || Number(data.hits)>page*50)};
      },50,Math.min(3,10-(cursor || 0)/50),cursor || 0);
      return convert(result,j=>({title:j.title,company:j.company,location:j.locations,posted:j.date,description:text(j.description),
        url:j.url,source:"Careerjet",sourceCountry:market,attribution:credit("Careerjet","https://www.careerjet.com/"),attributionRequired:true}));
    },
    async careeronestop(env,market,role,location,days,cursor,area){
      const result=await pagedJobs(async offset=>{
        const params=[env.CAREERONESTOP_USER_ID,role,location || "US",area==="city"?10:25,"Relevance","DESC",offset+1,50,days || 0].map(encodeURIComponent);
        const data=await json(env,"https://api.careeronestop.org/v2/jobsearch/"+params.join("/"),{redirect:"error",
          headers:{Authorization:"Bearer "+env.CAREERONESTOP_TOKEN,Accept:"application/json"}});
        if(!Array.isArray(data.Jobs))throw Error("Unexpected CareerOneStop response");
        return {items:data.Jobs,total:Number(data.Jobcount ?? data.JobCount ?? data.TotalJobs)};
      },50,3,cursor || 0);
      return convert(result,j=>({title:j.JobTitle,company:j.Company,location:j.Location,posted:j.AccquisitionDate || j.AcquisitionDate || j.DatePosted,
        description:text(j.Description),url:j.URL || j.JobURL,source:"CareerOneStop",sourceCountry:market,
        attribution:credit("CareerOneStop","https://www.careeronestop.org/")}));
    },
    async jobtech(env,market,role,location,days,cursor){
      const codes={stockholm:"0180",göteborg:"1480",malmö:"1280",uppsala:"0380"};
      const city=location.split(",")[0].trim();
      const municipality=codes[city.toLowerCase()];
      const result=await pagedJobs(async offset=>{
        const params=new URLSearchParams({q:municipality || !city?role:role+" "+city,limit:50,offset});
        if(municipality)params.set("municipality",municipality);
        if(days)params.set("published-after",new Date(Date.now()-days*86400000).toISOString().slice(0,19));
        const data=await json(env,"https://jobsearch.api.jobtechdev.se/search?"+params);
        if(!Array.isArray(data.hits))throw Error("Unexpected JobTech response");
        return {items:data.hits,total:Number(data.total?.value)};
      },50,3,cursor || 0);
      return convert(result,j=>{
        const a=j.workplace_address || {};
        return {title:j.headline,company:j.employer?.name,location:a.city || a.municipality,places:[place(a.city || a.municipality,{city:a.city || a.municipality,region:a.region,country:market})],
          description:text(j.description?.text),posted:j.publication_date,url:j.webpage_url,source:"Arbetsförmedlingen",sourceCountry:market,
          attribution:credit("Arbetsförmedlingen","https://arbetsformedlingen.se/platsbanken/")};
      });
    },
    async serpapi(env,market,role,location,_days,cursor){
      const params=new URLSearchParams({engine:"google_jobs",api_key:env.SERPAPI_API_KEY,q:role,gl:market.toLowerCase(),
        hl:careerjetLocales[market]?.split("_")[0] || "en"});
      if(location)params.set("location",location);
      const pages=Math.max(1,Math.min(3,Number(env.SERPAPI_MAX_PAGES)||1));
      const jobs=[];
      let token=cursor;
      for(let page=0;page<pages;page++){
        if(token)params.set("next_page_token",token);
        let value;
        try{value=await json(env,"https://serpapi.com/search.json?"+params,{redirect:"error"});}
        catch(error){if(!jobs.length)throw error;return {jobs,next:token,partial:true};}
        if(value.error)throw Error("SerpApi search failed");
        const rows=value.jobs_results || [];
        for(const j of rows){
          const links=(j.apply_options || []).map(x=>publicUrl(x.link)).filter(Boolean);
          if(!links.length)continue;
          jobs.push({title:j.title,company:j.company_name,location:j.location,description:text(j.description),sourceCountry:market,
            posted:relativePosted(j.detected_extensions?.posted_at),url:links[0].href,identityUrls:links.map(link=>link.href),source:j.via || "SerpApi"});
        }
        const next=value.serpapi_pagination?.next_page_token;
        if(!next || next===token || rows.length<10)return {jobs};
        token=next;
      }
      return {jobs,next:token,partial:Boolean(token)};
    },
    async himalayas(env,market,role,_,_days,cursor){
      const headers=env.HIMALAYAS_API_KEY?{Authorization:"Bearer "+env.HIMALAYAS_API_KEY}:{};
      const result=await pagedJobs(async offset=>{
        const params=new URLSearchParams({q:role,country:market,page:1+offset/20,...(env.jobTimezone && {timezone:env.jobTimezone})});
        const data=await json(env,"https://himalayas.app/jobs/api/search?"+params,{headers,redirect:"error"});
        if(!Array.isArray(data.jobs))throw Error("Unexpected Himalayas response");
        return {items:data.jobs,more:data.jobs.length>0};
      },20,3,cursor || 0);
      result.listings=result.listings.filter(j=>(!j.expiryDate || Number(j.expiryDate)>Date.now()/1000) &&
        (!j.locationRestrictions?.length || remoteEligible(j.locationRestrictions,market)) &&
        (!env.jobTimezone || !j.timezoneRestrictions?.length || j.timezoneRestrictions.some(zone=>Number(zone)===offsetHours(env.jobTimezone))));
      return convert(result,j=>({title:j.title,company:j.companyName,description:text(j.excerpt),location:"Remote",places:[place("Remote",{country:market})],
        posted:j.pubDate?new Date(j.pubDate*1000).toISOString():undefined,url:j.applicationLink,remote:true,remoteEligible:true,sourceCountry:market,source:"Himalayas",
        eligibility:j.locationRestrictions?.length?"Published country restrictions":"No country restriction supplied",
        attribution:credit("Himalayas",publicUrl(j.guid)?.href || "https://himalayas.app/"),attributionRequired:true}));
    },
    async remoteok(env,market){
      const rows=await remoteOkFeed(env);
      if(!Array.isArray(rows))throw Error("Unexpected Remote OK response");
      return rows.filter(j=>j.position && remoteEligible(j.location,market)).map(j=>({title:j.position,
        company:j.company,description:text(j.description),location:"Remote",places:[place("Remote",{country:market})],remote:true,remoteEligible:true,
        posted:j.date,url:j.url,sourceCountry:market,source:"Remote OK",attribution:credit("Remote OK",j.url),attributionRequired:true}));
    },
    async talent(env,market){
      const url=publicUrl(env.TALENT_FEED_URL);
      if(!url)throw Error("Invalid Talent.com feed configuration");
      const headers={Accept:"application/xml",...(env.TALENT_FEED_TOKEN && {Authorization:"Bearer "+env.TALENT_FEED_TOKEN})};
      const xml=await raw(env,url.href,{headers,redirect:"error"});
      if(!/<(?:jobs|source|rss)\b/i.test(xml))throw Error("Unexpected Talent.com feed");
      return xmlJobs(xml,"job",["title","company","city","state","country","date","url","description"])
        .filter(row=>row.country.toUpperCase()===market).map(j=>({title:j.title,company:j.company,location:j.city,
          places:[place(j.city,{city:j.city,region:j.state,country:market})],posted:j.date,url:j.url,description:text(j.description),
          source:"Talent.com",sourceCountry:market,attribution:credit("Talent.com","https://www.talent.com/"),attributionRequired:true}));
    },
    async nav(env){
      const origin="https://pam-stilling-feed.nav.no";
      const route=origin+"/api/v1/feed";
      if(!env.DB)throw Error("NAV index storage unavailable");
      const now=Date.now();
      const lease=await env.DB.prepare("INSERT INTO job_feed_state(provider,refresh_after) VALUES('nav',?) ON CONFLICT(provider) DO UPDATE SET refresh_after=excluded.refresh_after WHERE job_feed_state.refresh_after<=? RETURNING cursor,event_offset").bind(now+300000,now).first();
      let unavailable=false;
      if(lease){
        const headers={Authorization:"Bearer "+env.NAV_JOB_FEED_TOKEN,Accept:"application/json"};
        try{
          const url=new URL(lease.cursor || route,origin);
          if(url.origin!==origin || !/^\/api\/v1\/feed(?:\/[^/]+)?$/.test(url.pathname))throw Error("Unexpected NAV cursor");
          const feed=await json(env,url.href,{headers:{...headers,...(!lease.cursor && {"If-Modified-Since":new Date(now-30*86400000).toUTCString()})},redirect:"error"});
          if(!Array.isArray(feed.items))throw Error("Unexpected NAV feed");
          const start=lease.event_offset;
          const items=feed.items.slice(start,start+15);
          for(const item of items){
            const row=item._feed_entry || item;
            if(!row.uuid)continue;
            const remove=()=>env.DB.prepare("DELETE FROM job_feed_listings WHERE provider='nav' AND id=?").bind(row.uuid).run();
            if(row.status && row.status!=="ACTIVE"){await remove();continue;}
            const detail=await json(env,origin+"/api/v1/feedentry/"+encodeURIComponent(row.uuid),{headers,redirect:"error"});
            const ad=detail.json || detail.ad_content || detail.ad || detail;
            if(!ad.title || detail.status && detail.status!=="ACTIVE"){await remove();continue;}
            const places=(ad.workLocations || []).filter(a=>!a.country || /^(?:no|nor|norway|norge)$/i.test(a.country)).map(a=>place(a.city || a.municipal || a.county,{city:a.city || a.municipal,region:a.county,country:"NO"}));
            const listing={title:ad.title,company:ad.employer?.name || ad.businessName,location:places.map(p=>p.name).join("; "),places,
              posted:ad.published,url:publicUrl(ad.applicationUrl || ad.application_url)?.href || "https://arbeidsplassen.nav.no/stillinger/stilling/"+row.uuid,
              sourceCountry:"NO",source:"NAV Arbeidsplassen",description:"",attribution:credit("NAV Arbeidsplassen","https://arbeidsplassen.nav.no/")};
            await env.DB.prepare("INSERT INTO job_feed_listings(provider,id,expires_at,body) VALUES('nav',?,?,?) ON CONFLICT(provider,id) DO UPDATE SET expires_at=excluded.expires_at,body=excluded.body").bind(row.uuid,Date.parse(ad.expires) || now+7*86400000,JSON.stringify(listing)).run();
          }
          const remaining=start+items.length<feed.items.length;
          await env.DB.prepare("UPDATE job_feed_state SET cursor=?,event_offset=?,refresh_after=? WHERE provider='nav'").bind(remaining?url.href:feed.next_url || url.href,remaining?start+items.length:feed.next_url?0:feed.items.length,now+(remaining || feed.next_url?30000:300000)).run();
          await env.DB.prepare("DELETE FROM job_feed_listings WHERE provider='nav' AND expires_at<=?").bind(now).run();
        }catch(error){unavailable=true;}
      }
      const {results}=await env.DB.prepare("SELECT body FROM job_feed_listings WHERE provider='nav' AND expires_at>? ORDER BY expires_at DESC LIMIT 3000").bind(now).all();
      if(unavailable && !results.length)throw Error("NAV synchronization unavailable");
      return {jobs:results.map(row=>JSON.parse(row.body)),partial:true,unavailable};
    }
  };
}
export function xmlJobs(xml,element,fields){
  return Array.from(xml.matchAll(new RegExp("<"+element+"(?:\\s[^>]*)?>([\\s\\S]*?)</"+element+">","gi")),match=>
    Object.fromEntries(fields.map(field=>[field,(match[1].match(new RegExp("<"+field+"(?:\\s[^>]*)?>([\\s\\S]*?)</"+field+">","i"))?.[1] || "")
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1").replace(/&amp;/g,"&").trim()])));
}
