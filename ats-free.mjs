import {readCvUpload,showCvUpload} from "/cv-assets/cv-upload-ui.mjs";
import {connectAtsHandoff} from "/cv-assets/ats-handoff.js";
import {freeDisplayScore,cvChecks} from "/cv-assets/ats-rules.js";
import {readFile} from "/cv-assets/ats-upload.js";
import {parseCv,atsReport} from "/cv-assets/studio-core.js";
import {saveGuest,recoverGuest,forgetGuest} from "/cv-assets/ats-guest.js";

const $=id=>document.getElementById(id);
const guest=document.body.dataset.guest==="1";
const account=guest?null:await document.querySelector(".op-header")?.accountReady;
const savedKey=account?.storageKey && "ats:result:"+account.storageKey;
let remaining=null,busy=false,attempt=crypto.randomUUID(),imported="",reading=null,scored=null;
function update(){
  $("controls").disabled=busy || remaining===null || remaining===0;
  $("run").disabled=$("controls").disabled;
  if(guest){
    $("guest-next").hidden=$("again").hidden=!scored;
  }else if(remaining!==null){
    $("balance").textContent=remaining?remaining+" of 2 free checks remaining":"Both account checks used. Pro unlocks unlimited checks.";
  }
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
  $("results").hidden=false;
  $("member-next").hidden=guest;
  if(!guest)$("member-title").textContent=result.job?"See your résumé tailored to this job":"Add a job description for your tailored preview";
  $("message").textContent=restoring?"Your previous result is ready. No new check used.":"Score ready.";
  if(!guest && savedKey)try{sessionStorage.setItem(savedKey,JSON.stringify(result));}catch{}
  $("results").focus();
}
function changed(){
  scored=null;
  if(guest)$("guest-next").hidden=true;
  attempt=crypto.randomUUID();
  $("results").hidden=$("member-next").hidden=true;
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
  const r=await fetch(path,{headers,cache:"no-store",...(body?{method:"POST",body:JSON.stringify(body)}:{})});
  const data=await r.json().catch(()=>({}));
  if(!r.ok){if(!guest && r.status===402)remaining=0;throw Error(data.error || (path==="/api/ats-job-text"?"Unable to read this link. Choose Paste description and copy the job text.":"Please retry."));}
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
  if(busy || !remaining)return;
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
    if(!text || text.trim().length<40 || facts.scanned)throw Error("We couldn’t read enough text. Upload a text PDF, DOCX or TXT. No check was used.");
    const job=$("jd").value;
    const result={...analyse(text,facts,job),text,job,name,facts,unreadablePages:facts.unreadablePages,
      url:$("link-box").hidden?"":imported,expires:Date.now()+3600000};
    if(guest){
      try{
        await saveGuest(result);
        $("guest-retention").textContent="Finish signup in this browser within an hour to keep your latest result.";
      }catch{
        $("guest-retention").textContent="Your score is ready. Browser storage is unavailable, so it won’t carry over to signup.";
      }
    }else{
      const data=await request("/api/ats-score",{id:attempt,resume:text,facts,job});
      remaining=data.remaining;
      result.score=data.score;
      result.portrait=portrait;
    }
    attempt=crypto.randomUUID();
    update();display(result);
  });
};
$("forget-result").onclick=()=>{forgetGuest();location.reload();};
$("guest-info").hidden=!guest;
$("au-ats-note").hidden=account?.country!=="au";
connectAtsHandoff(account?.storageKey,()=>scored);
update();
if(guest){
  remaining=Infinity;
  const result=await recoverGuest();
  if(result)display(result,true);
  addEventListener("pageshow",e=>{if(e.persisted)location.reload();});
}else try{
  const {remaining:left,secret}=await request("/api/ats-score");
  remaining=left;
  let previous=secret?await recoverGuest(secret):null;
  if(!previous && savedKey)try{
    const stored=JSON.parse(sessionStorage.getItem(savedKey));
    if(stored?.expires>Date.now())previous=stored;
    else sessionStorage.removeItem(savedKey);
  }catch{}
  if(previous)display(previous,true);
}catch{$("message").textContent="Unable to load your free checks. Refresh to retry.";}
update();
