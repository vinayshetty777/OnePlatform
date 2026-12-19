import {readCvUpload,showCvUpload} from "/cv-assets/cv-upload-ui.mjs";
import {connectAtsHandoff,reportAtsCheck} from "/cv-assets/ats-handoff.js";
import {freeDisplayScore,cvChecks} from "/cv-assets/ats-rules.js";
import {readFile} from "/cv-assets/ats-upload.js";
import {parseCv,atsReport} from "/cv-assets/studio-core.js";
import {saveGuest,recoverGuest,forgetGuest} from "/cv-assets/ats-guest.js";

const $=id=>document.getElementById(id);
const guest=document.body.dataset.guest==="1";
const guestRetention=$("guest-retention").textContent;
const account=guest?null:await document.querySelector(".op-header")?.accountReady;
const savedKey=account?.storageKey && "ats:result:"+account.storageKey;
let busy=false,ready=false,previewUsed=false,imported="",reading=null,scored=null;
function update(){
  $("controls").disabled=busy || !ready;
  $("run").disabled=$("controls").disabled;
}
function node(tag,text){
  const n=document.createElement(tag);n.textContent=text;return n;
}
function analyse(text,facts,job){
  const resume=parseCv(text),report=atsReport(resume,job,{sourceCv:text});
  const checks=cvChecks({facts,text,resume,report});
  const issues=checks.filter(c=>c.status==="warn" || c.status==="fail")
    .sort((a,b)=>Number(b.status==="fail")-Number(a.status==="fail"));
  return {score:report.score,missing:report.hasJob?report.missing.map(k=>k.term):null,
    suggestions:issues.filter(c=>c.id!=="keywords").map(c=>c.label+" — "+c.fix).slice(0,4)};
}
function display(result,restoring=false){
  scored=result;
  const {score,missing,suggestions}=result;
  $("overall").textContent=freeDisplayScore(score);
  const detail=$("report");
  detail.replaceChildren();
  if(missing){
    detail.append(node("h3","Missing job keywords"));
    if(missing.length){
      const terms=node("div","");terms.className="terms";
      for(const term of missing)terms.append(node("span",term));
      detail.append(terms,node("p","Include a term only if it reflects your experience."));
    }else detail.append(node("p","No missing keywords detected for this posting."));
  }
  detail.append(node("h3","What to review"));
  if(suggestions.length){
    const list=node("ul","");
    for(const fix of suggestions)list.append(node("li",fix));
    detail.append(list);
  }else detail.append(node("p","No additional formatting issues flagged."));
  if(!missing)detail.append(node("p","Add a job description on your next check to compare keywords and the role title."));
  if(restoring){
    $("jd").value=result.job;
    reading=Promise.resolve(result);
    $("file").required=false;
    showCvUpload($("file"),result.name,"Ready from your previous check");
  }
  const hasJob=Boolean(result.job.trim());
  $("guest-next").hidden=!guest;
  $("member-next").hidden=guest;
  if(guest){
    $("again").hidden=false;
    $("guest-note").textContent=hasJob
      ?"See how your résumé could fit this job. One free preview per account."
      :"Add a job posting after signup for your one free preview.";
  }else if(previewUsed){
    $("member-title").textContent="Your free résumé preview is saved";
    $("member-info").textContent="Reopen your saved résumé or change its template. ATS checks stay unlimited.";
    $("open-preview").textContent="View saved preview →";
    $("open-preview").href="/enhance-cv";
  }else{
    $("member-title").textContent=hasJob?"See your résumé tailored to this job":"Tailor this résumé to a job";
    $("member-info").textContent=hasJob
      ?"Review your résumé and posting before using your one free preview."
      :"Add a job link or description on the next page for your one free preview.";
    $("open-preview").textContent=hasJob?"Preview my résumé →":"Add job posting →";
  }
  $("score-card").hidden=false;
  $("message").textContent=restoring?"Your previous result is ready.":"Score ready.";
  if(!guest && savedKey)try{sessionStorage.setItem(savedKey,JSON.stringify(result));}catch{}
  $("results").focus({preventScroll:true});
  $("score-card").scrollIntoView({block:"start"});
}
function changed(){
  scored=null;
  $("score-card").hidden=true;
  $("message").textContent="";
}
$("file").onchange=()=>{
  if(!$("file").files.length)return;
  changed();
  reading=readCvUpload($("file"),$("file").files[0],readFile);
  reading.catch(()=>{});
};
function mode(link){
  $("link-box").hidden=!link;
  $("url").disabled=!link;
  $("paste").setAttribute("aria-pressed",String(!link));
  $("link-mode").setAttribute("aria-pressed",String(link));
  const ready=imported && imported===$("url").value.trim();
  $("jd-label").hidden=!link || !ready;
  $("jd").hidden=link && !ready;
  changed();
}
if(guest)$("again").onclick=()=>{
  const field=$("link-box").hidden?$("jd"):$("url");
  field.focus();field.select();$("check-form").scrollIntoView({block:"center"});
};
$("url").oninput=()=>{
  $("jd-label").hidden=$("jd").hidden=!imported || imported!==$("url").value.trim();
};
$("paste").onclick=()=>mode(false);
$("link-mode").onclick=()=>mode(true);
$("check-form").oninput=changed;
async function request(path,body){
  const headers=guest?{}:{"X-Workspace-Account":account.storageKey};
  if(body)headers["Content-Type"]="application/json";
  else headers["X-ATS-Resume"]="signup";
  const r=await fetch(path,{headers,cache:"no-store",...(body?{method:"POST",body:JSON.stringify(body)}:{signal:AbortSignal.timeout(6000)})});
  const data=await r.json().catch(()=>({}));
  if(!r.ok){throw Error(data.error || (path==="/api/ats-job-text"?"Unable to read this link. Choose Paste description and copy the job text.":"Please retry."));}
  return data;
}
async function loadPosting(){
  const url=$("url").value.trim();
  if(!url)throw Error("Enter a public job link or choose Paste description.");
  changed();
  $("message").textContent="Reading the posting…";
  const data=await request("/api/ats-job-text",{url});
  if(!data.text?.trim())throw Error("No readable job found. Choose Paste description and copy the job text.");
  $("jd").value=data.text;imported=url;
  $("jd").hidden=$("jd-label").hidden=false;
  $("message").textContent=data.truncated?"This long posting was shortened. Review the text before checking.":"Description imported. You can edit it before checking.";
}
async function run(action){
  if(busy || !ready)return;
  busy=true;update();
  try{await action();}catch(err){$("message").textContent=err.message;}
  finally{busy=false;update();}
}
$("read").onclick=()=>run(loadPosting);
$("check-form").onsubmit=e=>{
  e.preventDefault();
  run(async()=>{
    if(!$("link-box").hidden && (!imported || imported!==$("url").value.trim()))await loadPosting();
    $("message").textContent="Checking your résumé…";
    const {text,facts,portrait,name}=await (reading || readCvUpload($("file"),$("file").files[0],readFile));
    if(!text || text.trim().length<40 || facts.scanned)throw Error("We couldn’t read enough text. Upload a text PDF, DOCX or TXT.");
    const job=$("jd").value;
    const result={...analyse(text,facts,job),text,job,name,facts,unreadablePages:facts.unreadablePages,
      url:$("link-box").hidden?"":imported,expires:Date.now()+3600000};
    if(guest){
      try{
        await saveGuest(result);
        $("guest-retention").textContent=guestRetention;
      }catch{
        $("guest-retention").textContent="Your score is ready. Browser storage is unavailable, so it won’t carry over to signup.";
      }
    }else{
      result.portrait=portrait;
    }
    display(result);
    window.dispatchEvent(new Event("op:free-ats-complete"));
    if(!guest)reportAtsCheck(account?.storageKey);
  });
};
$("forget-result").onclick=()=>{forgetGuest();location.reload();};
$("guest-info").hidden=!guest;
$("au-ats-note").hidden=account?.country!=="au";
connectAtsHandoff(account?.storageKey,()=>scored);
update();
if(guest){
  const result=await recoverGuest();
  if(result)display(result,true);
  addEventListener("pageshow",e=>{if(e.persisted)location.reload();});
}else{
  let previous;
  try{
    const status=await request("/api/ats-score");
    previewUsed=status.previewUsed;
    if(status.secret)previous=await recoverGuest(status.secret);
  }catch{ /* A failed signup handoff must never prevent a new local check. */ }
  if(!previous && savedKey)try{
    const stored=JSON.parse(sessionStorage.getItem(savedKey));
    if(stored?.expires>Date.now())previous=stored;
    else sessionStorage.removeItem(savedKey);
  }catch{}
  if(previous)display(previous,true);
}
ready=true;
update();
