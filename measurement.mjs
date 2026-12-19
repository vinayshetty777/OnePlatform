// www normally redirects to the apex. Reserve one isolated, same-site origin
// for the Google tag so it cannot inspect either the public or app DOM.
import {site,appOrigin} from "./search-visibility.mjs";

const collector="https://www.oneplatformcareers.com";
const enabled=env=>/^G-[A-Z0-9]{6,15}$/.test(env.GA4_ID||"");

export function measurementMarkup(url,env,headers,listed){
  if(!enabled(env) || ![site,appOrigin].includes(url.origin))return "";
  const policy=headers.get("Content-Security-Policy")||"";
  const path=url.pathname;
  // The registration and login forms permit only scripts with a per-response
  // nonce. Reuse it for our local script, never on a token redemption page.
  const nonce=["/register","/login"].includes(path) && policy.match(/script-src 'nonce-([a-f0-9]{64})'/)?.[1];
  if((!nonce && !policy.includes("script-src 'self'")) || policy.includes("frame-src"))return "";
  const known=listed || /^\/(home|login|register|verify-email|confirm-email|plans|jobs|jobs\/prep|ats-checker|applications|profile|support|privacy|impressum|terms|interview-prep|resume-builder|cover-letter|enhance-cv|germany|india|[a-z]{2})$/.test(path);
  if(!known || !/^\/[a-z0-9/-]*$/.test(path))return "";
  headers.set("Content-Security-Policy",policy+"; frame-src "+(nonce?"":"'self' ")+collector);
  const auth=nonce?' nonce="'+nonce+'"':"";
  return '<script defer'+auth+' src="/cv-assets/audience.js" data-page="'+path+'"></script>';
}

export function measurementFrame(request,env){
  const headers={"Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow","Referrer-Policy":"no-referrer",
    "X-Content-Type-Options":"nosniff","Content-Type":"text/html; charset=utf-8"};
  if(!enabled(env) || request.method!=="GET" || request.url!==collector+"/audience/frame" ||
     !/(^|;\s*)__Secure-op_metrics=yes(;|$)/.test(request.headers.get("Cookie")||""))
    return new Response(null,{status:404,headers});
  const nonce=crypto.randomUUID();
  headers["Content-Security-Policy"]="default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors "+site+" "+appOrigin+
    "; script-src 'nonce-"+nonce+"' https://www.googletagmanager.com; connect-src https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com; img-src https://*.google-analytics.com https://www.googletagmanager.com";
  const code="("+collectorClient+")("+JSON.stringify(env.GA4_ID)+");";
  return new Response('<!doctype html><meta charset="utf-8"><title>One Platform</title><script nonce="'+nonce+'">'+code+'</script>',{headers});
}

// Keep this independent of Wrangler’s module helpers in the isolated document.
const collectorClient=String.raw`function collectorClient(id){
  const allowed=["https://oneplatformcareers.com","https://app.oneplatformcareers.com"];
  const consent=()=>document.cookie.split(/;\s*/).includes("__Secure-op_metrics=yes");
  if(window.parent===window || !consent())return;
  let active=false;
  window.dataLayer=[];
  function gtag(){window.dataLayer.push(arguments)}
  addEventListener("message",e=>{
    if(e.source!==parent || !allowed.includes(e.origin) || !consent())return;
    const d=e.data;
    if(!active && d?.event==="page_view" && /^\/[a-z0-9/-]*$/.test(d.path)){
      const loc=new URL(e.origin+d.path);
      const pick=(key,values)=>{if(values.includes(d[key]))loc.searchParams.set(key,d[key])};
      pick("utm_source",["instagram","facebook","linkedin","reddit","student_community","directory","referral","google","bing","search","ai_search","youtube","whatsapp","newsletter","tiktok","twitter","x","email","meta"]);
      pick("utm_medium",["paid_social","organic_social","community","referral","social","paid","organic","organic_search","cpc","ppc","email","bio","directory","display"]);
      pick("utm_campaign",["first100","organic1000"]);
      const ref=/^https:\/\/[a-z0-9.-]{1,120}\/$/.test(d.ref)?d.ref:"";
      active=true;
      gtag("consent","default",{analytics_storage:"granted",ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied"});
      // The stream's Google container configures its destination on initialization.
      // Set defaults BEFORE js so the automatic frame view is suppressed too.
      const settings={send_page_view:false,page_location:loc.href,page_title:"One Platform "+d.path,
        page_referrer:ref,cookie_domain:"oneplatformcareers.com",cookie_flags:"SameSite=Lax;Secure",
        cookie_expires:15552000,cookie_update:false,allow_google_signals:false,allow_ad_personalization_signals:false};
      gtag("set",settings);
      gtag("js",new Date());
      gtag("config",id,settings);
      gtag("event","page_view");
      const tag=document.createElement("script");
      tag.async=true;
      tag.referrerPolicy="no-referrer";
      tag.src="https://www.googletagmanager.com/gtag/js?id="+id;
      document.head.append(tag);
    }else if(active && d?.event==="sign_up")gtag("event","sign_up",{method:"email"});
    else if(active && d?.event==="free_ats_check")gtag("event","free_ats_check");
  });
}`;
