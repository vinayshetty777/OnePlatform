import {connectAtsHandoff} from "/cv-assets/ats-handoff.js";
import {freeDisplayScore} from "/cv-assets/ats-rules.js";
import {readFile} from "/cv-assets/ats-upload.js";

const $=id=>document.getElementById(id);
let remaining=null, busy=false, attempt=crypto.randomUUID(), imported="";
function update(){
  $("controls").disabled=busy;
  $("run").disabled=busy || remaining===0 || remaining===null;
  if(remaining!==null)$("balance").textContent=remaining+" of 3 free checks remaining";
}
let scored=null;
function changed(){
  scored=null;
  attempt=crypto.randomUUID();
  $("results").hidden=true;
  $("message").textContent="";
}
function mode(link){
  $("link-box").hidden=!link;
  $("url").disabled=!link;
  $("paste").setAttribute("aria-pressed",String(!link));
  $("link-mode").setAttribute("aria-pressed",String(link));
  $("jd-label").hidden=!link || !imported;
  $("jd").hidden=link && !imported;
  changed();
}
$("paste").onclick=()=>mode(false);
$("link-mode").onclick=()=>mode(true);
document.querySelector("form").oninput=changed;
async function request(path,body){
  const r=await fetch(path,body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{});
  const data=await r.json();
  if(!r.ok){if(r.status===402)remaining=0;throw Error(data.error || "Please retry.");}
  return data;
}
async function loadPosting(){
  const url=$("url").value.trim();
  if(!url)throw Error("Enter a public job link or choose Paste description.");
  changed();
  $("message").textContent="Reading the posting…";
  const data=await request("/api/ats-job-text",{url});
  $("jd").value=data.text;imported=url;
  $("jd").hidden=$("jd-label").hidden=false;
  $("message").textContent="Description imported. You can edit it before checking.";
}
async function run(action){
  if(busy)return;
  busy=true;update();
  try{await action();}catch(err){$("message").textContent=err.message;}
  finally{busy=false;update();}
}
$("read").onclick=()=>run(loadPosting);
document.querySelector("form").onsubmit=e=>{
  e.preventDefault();
  run(async()=>{
    if(!$("link-box").hidden && (!imported || imported!==$("url").value.trim()))await loadPosting();
    $("message").textContent="Checking your résumé…";
    const {text,facts,portrait}=await readFile($("file").files[0]);
    const data=await request("/api/ats-score",{id:attempt,resume:text,facts,job:$("jd").value});
    scored={text,portrait,job:$("jd").value,url:$("link-box").hidden?"":imported,unreadablePages:facts.unreadablePages};
    remaining=data.remaining;
    $("overall").textContent=freeDisplayScore(data.score);
    $("scores").replaceChildren(...data.platforms.map(({name,score:estimate})=>{
      const score=freeDisplayScore(estimate);
      const tile=document.createElement("div"),title=document.createElement("b"),bar=document.createElement("progress");
      tile.className="tile";title.textContent=name;bar.max=100;bar.value=score;bar.setAttribute("aria-label",name+" estimated score");
      tile.append(title,score+" / 100",bar);return tile;
    }));
    $("results").hidden=false;$("message").textContent="Scores ready.";
    $("results").focus();attempt=crypto.randomUUID();
  });
};
const account = await document.querySelector(".op-header")?.accountReady;
connectAtsHandoff(account?.storageKey, () => scored);
update();
try{remaining=(await request("/api/ats-score")).remaining;update();}
catch{$("message").textContent="Unable to load your free checks. Refresh to retry.";}
