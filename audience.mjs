// Same-site consent shared between the public catalog, checker and signup.
(()=>{
  const path=document.currentScript.dataset.page;
  const host="https://www.oneplatformcareers.com";
  const cookie="__Secure-op_metrics";
  const scope="; Domain=oneplatformcareers.com; Path=/; Secure; SameSite=Lax";
  const has=value=>document.cookie.split(/;\s*/).includes(value);
  const optedIn=()=>has(cookie+"=yes");
  const de=document.documentElement.lang==="de" || (path!=="/privacy" && navigator.language.startsWith("de"));
  let frame,loaded=false,pending=[],panel;
  function send(event){
    if(!frame || !optedIn())return;
    if(!loaded)pending.push(event);
    else frame.contentWindow.postMessage(event,host);
  }
  function page(){
    const data={event:"page_view",path};
    const params=new URLSearchParams(location.search);
    const source=params.get("utm_source")?.toLowerCase();
    const medium=params.get("utm_medium")?.toLowerCase();
    const campaign=params.get("utm_campaign")?.toLowerCase();
    if(["ig","instagram","facebook","linkedin","reddit","student_community","directory","referral","google","bing","search","ai_search","youtube","whatsapp","newsletter","tiktok","twitter","x","email","meta"].includes(source))
      data.utm_source=source==="ig"?"instagram":source;
    if(data.utm_source && ["paid_social","organic_social","community","referral","social","paid","organic","organic_search","cpc","ppc","email","bio","directory","display"].includes(medium))
      data.utm_medium=medium;
    if(data.utm_source && ["first100","organic1000"].includes(campaign))data.utm_campaign=campaign;
    // Never pass referring paths, private subdomains, search terms or IDs.
    try{
      const hostname=new URL(document.referrer).hostname;
      const base=["google.com","google.de","google.co.in","google.co.uk","bing.com","duckduckgo.com","yahoo.com",
        "instagram.com","facebook.com","linkedin.com","lnkd.in","reddit.com","whatsapp.com","youtube.com",
        "perplexity.ai","t.co","x.com","tiktok.com",
        "indeed.com","stepstone.de","ecosia.org","brave.com","threads.net","pinterest.com"]
        .find(domain=>hostname===domain || hostname.endsWith("."+domain));
      if(base)data.ref="https://"+base+"/";
      else if(hostname!=="oneplatformcareers.com" && !hostname.endsWith(".oneplatformcareers.com") && !data.utm_source){
        data.utm_source="referral";
        data.utm_medium="referral";
      }
    }catch{ /* Direct visits often have no referrer. */ }
    return data;
  }
  function start(){
    if(frame || !optedIn())return;
    frame=document.createElement("iframe");
    frame.hidden=true;
    frame.style.display="none";
    frame.title="One Platform Analytics";
    frame.referrerPolicy="no-referrer";
    frame.src=host+"/audience/frame";
    const current=frame;
    frame.addEventListener("load",()=>{
      if(frame!==current)return;
      loaded=true;
      for(const event of pending)send(event);
      pending=[];
    },{once:true});
    document.body.append(frame);
    send(page());
    if(has("__Host-op_new_signup=1")){
      document.cookie="__Host-op_new_signup=; Path=/; Secure; SameSite=Lax; Max-Age=0";
      send({event:"sign_up"});
    }
  }
  function stop(){
    frame?.remove();
    frame=null;
    pending=[];
    loaded=false;
    for(const pair of document.cookie.split(/;\s*/)){
      const name=pair.split("=")[0];
      if(/^_ga(_[a-zA-Z0-9]+)?$/.test(name))document.cookie=name+"="+scope+"; Max-Age=0";
    }
    if(has("__Host-op_new_signup=1"))document.cookie="__Host-op_new_signup=; Path=/; Secure; SameSite=Lax; Max-Age=0";
  }
  function choose(answer){
    document.cookie=cookie+"="+answer+scope+"; Max-Age=15552000";
    panel?.remove();
    panel=null;
    if(answer==="yes")start();
    else stop();
    status();
  }
  function promptChoice(){
    if(panel)return;
    panel=document.createElement("aside");
    const heading=de?"Cookie-Einstellungen":"Cookie preferences";
    panel.setAttribute("aria-label",heading);
    panel.lang=de?"de":"en";
    panel.style.cssText="position:fixed;inset:auto 12px 12px auto;width:min(410px,calc(100vw - 24px));max-height:60vh;overflow:auto;box-sizing:border-box;z-index:2147483646;background:white;color:#182824;padding:16px;border:1px solid #adbfba;border-radius:16px;box-shadow:0 6px 26px #162b2530;font:14px/1.45 system-ui;text-align:left";
    const title=document.createElement("strong");
    title.textContent=heading;
    const copy=document.createElement("p");
    copy.style.cssText="margin:6px 0 12px;color:inherit;font:inherit";
    copy.textContent=de?"Notwendige Cookies sorgen dafür, dass die Website funktioniert. Mit Ihrer Zustimmung helfen uns optionale Cookies zu verstehen, wie Besucher zu uns finden und welche Funktionen sie nutzen. ":"We use essential cookies to keep the site working. With your permission, optional cookies help us understand how visitors find us and which features they use. ";
    const privacy=document.createElement("a");
    privacy.href="https://app.oneplatformcareers.com/privacy?lang="+(de?"de":"en")+"#analytics";
    privacy.style.cssText="color:inherit;text-decoration:underline";
    privacy.textContent=de?"Datenschutzeinstellungen":"Privacy settings";
    copy.append(privacy);
    panel.append(title,copy);
    for(const [answer,label] of [["no",de?"Nur notwendige":"Essential only"],["yes",de?"Alle akzeptieren":"Accept all"]]){
      const button=document.createElement("button");
      button.type="button";
      button.style.cssText="display:inline-block;box-sizing:border-box;min-height:44px;width:48%;margin:0 1%;padding:8px 0;white-space:normal;vertical-align:middle;border-radius:10px;border:1px solid #20544b;color:#13453b;background:#f1faf7;font:600 14px system-ui;cursor:pointer";
      button.textContent=label;
      button.onclick=()=>choose(answer);
      panel.append(button);
    }
    // Keep controls reachable even if the visitor leaves the choice undecided.
    const anchor=path==="/ats-checker"?document.getElementById("check-form"):
      ["/login","/register"].includes(path)?document.querySelector("main .card form"):
      path==="/plans"?document.getElementById("pricing"):
      path==="/enhance-cv"?document.querySelector(".free-preview-layout"):null;
    if(anchor){
      Object.assign(panel.style,{position:"static",width:"100%",margin:"14px 0",maxHeight:"none",boxShadow:"none"});
      anchor.before(panel);
    }else document.body.append(panel);
  }
  const settings=document.getElementById("op-analytics-settings");
  function status(){
    if(!settings)return;
    settings.hidden=false;
    settings.textContent=optedIn()?(de?"Analyse deaktivieren":"Turn off analytics"):(de?"Analyseeinstellungen":"Analytics settings");
    settings.onclick=()=>optedIn()?choose("no"):promptChoice();
  }
  if(path==="/ats-checker")addEventListener("op:free-ats-complete",()=>send({event:"free_ats_check"}));
  function sync(){
    if(optedIn())start();
    else if(frame)stop();
    if(has(cookie+"=no") || optedIn()){panel?.remove();panel=null}
    else if(path!=="/privacy")promptChoice();
    status();
  }
  addEventListener("pageshow",sync);
  document.addEventListener("visibilitychange",sync);
  if("cookieStore" in window)window.cookieStore.addEventListener("change",sync);
  sync();
})();
