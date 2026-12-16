import {chatSource} from "/cv-assets/prep-chat-source.js";
import {practiceCases} from "/cv-assets/prep-library.js";
import {sources} from "/cv-assets/interview-answers.mjs";
const $=id=>document.getElementById("chat-"+id);
const endpoint="/api/interview-chat";
const prompts={
  practice:"What is one likely interview question for this role, and how should I approach it?",
  example:"Which example from my résumé best supports this application, and why?"
};

// Only the two fixed exercises have a non-generative version. Never pass
// free text to another provider or present an excerpt as an AI response.
function exercise(kind,{role,company,resume,job}){
  if(kind==="practice"){
    const example=practiceCases(role,company,"Mid-career","")[0];
    return [example[1],example[6]].filter(Boolean).join("\n\n");
  }
  if(kind==="example"){
    const {facts,requirements}=sources(resume,job || role);
    const terms=new Set(requirements.flatMap(row=>[...row.terms]));
    const score=fact=>[...fact.terms].filter(term=>terms.has(term)).length*3+Number(/\d/.test(fact.line));
    const top=facts.sort((a,b)=>score(b)-score(a))[0];
    if(top)return "An example from your résumé\n“"+top.line+"”\n\nPractise explaining the problem, your action and what changed.";
  }
  return "";
}

export function setupChat(owner,session){
  const panel=document.getElementById("prep-chat");
  const input=$("question"),log=$("log"),share=$("share"),form=$("form");
  const headers={"X-Workspace-Account":owner,"Content-Type":"application/json"};
  let last={},turn=null,quota=null,version=0,refreshTimer,checking=0;
  const source=chatSource(headers,session,changed);
  const status=message=>{$("status").textContent=message;};
  function render(){
    $("count").textContent=quota?quota.remaining+" of "+quota.limit+" left today":"10 questions a day";
    input.disabled=Boolean(turn) || quota?.remaining===0 || !owner;
    $("fields").disabled=Boolean(turn) || source.busy();
    $("adjust").disabled=Boolean(turn);
    for(const button of panel.querySelectorAll("[data-mode]"))button.disabled=Boolean(turn);
    $("send").disabled=input.disabled || source.busy() || !input.value.trim() || !quota;
    $("send").textContent=turn?"Asking…":"Send ↑";
    $("practice").disabled=$("example").disabled=input.disabled || source.busy() || !quota;
    share.disabled=Boolean(turn) || source.busy() || !owner;
  }
  function updateQuota(data){
    if(Number.isInteger(data.remaining)){
      quota={remaining:data.remaining,limit:data.limit};
      if(!data.remaining)status("Daily limit reached. You can ask again after 00:00 UTC.");
    }
    render();
  }
  async function check(){
    if(!owner){status("Reload Interview Prep to confirm your account.");render();return;}
    if(turn || !panel.open)return;
    const id=++checking;
    try{
      const response=await fetch(endpoint,{headers,cache:"no-store"});
      const data=await response.json();
      if(id!==checking)return;
      if(!response.ok)throw Error();
      if(!quota?.remaining && data.remaining)status("");
      updateQuota(data);
      clearTimeout(refreshTimer);
      refreshTimer=setTimeout(check,Math.max(1000,Date.parse(data.day+"T00:00:00Z")+86401000-Date.now()));
    }catch{
      if(id===checking){quota=null;status("Couldn’t check your allowance. Reopen the chat to retry.");render();}
    }
  }
  function clear(keepInput=false){
    version++;
    turn?.abort();turn=null;last={};log.replaceChildren();
    if(!keepInput)input.value="";
    $("local").hidden=true;$("tip").textContent="";
    status("");render();
  }
  function changed(resetConsent){
    clear(true);
    compact(false);
    if(resetConsent)share.checked=false;
    const {role,company,resume,job,project,practice,letter}=source.get();
    input.placeholder=role && company?"What should I prepare for this interview?":"What might I be asked for a Data Engineer role at SAP?";
    const items=[resume && "résumé or notes",job && "job description",practice && "practice question",
      project && ("application status and saved letter for “"+project+"”"),letter && "cover letter"].filter(Boolean);
    $("share-row").hidden=!items.length;
    $("share-label").textContent="Include my "+items.join(", ")+" with this chat";
  }
  function compact(value){
    $("fields").hidden=value;
    $("overview").hidden=!value;
    if(value){
      const {role,company}=source.get();
      $("selection").textContent=[role,company].filter(Boolean).join(" · ") || "Your interview materials";
    }
  }
  $("adjust").onclick=()=>compact(false);
  function add(who,text){
    const row=document.createElement("p"),by=document.createElement("strong");
    by.textContent=who;row.dir="auto";row.append(by,document.createTextNode(text));
    log.append(row);log.scrollTop=log.scrollHeight;
  }
  function needs(message,field){
    compact(false);
    status(message);field.focus();field.scrollIntoView({block:"nearest"});
  }
  for(const kind of Object.keys(prompts))$(kind).onclick=()=>{
    input.value=prompts[kind];render();form.requestSubmit();
  };
  $("clear").onclick=()=>{clear();share.checked=false;source.reset();check();input.focus();};
  share.onchange=()=>clear(true);
  panel.ontoggle=()=>{if(panel.open){source.sync();check();}};
  input.oninput=()=>{$("local").hidden=true;render();};
  input.onkeydown=e=>{
    if(e.key==="Enter" && !e.shiftKey && !e.isComposing && !$("send").disabled){
      e.preventDefault();form.requestSubmit();
    }
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    source.sync();
    const question=input.value.trim();
    if(turn || source.busy() || !question || !quota?.remaining || !owner)return;
    const data=source.get();
    const {role,company,...materials}=data;
    const kind=Object.keys(prompts).find(key=>question===prompts[key]);
    if(source.needsSelection())return needs("Choose a saved application first, or switch to Résumé & JD.",$("project"));
    if(source.pendingLink())return needs("Select Read link or paste the job description before sending.",$("read"));
    if(kind==="practice" && (!role || !company))
      return needs("Fill in the "+(!role && !company?"role and company":!role?"role":"company")+" above, then press Send.",!role?$("role"):$("company"));
    if(kind==="example" && !materials.resume)
      return needs("Choose an application with a résumé or upload one, then press Send.",source.suggestSource());
    if(kind==="example" && !share.checked)
      return needs("Tick the box to include your résumé, then press Send.",share);
    const body={question,role,company,...last,share:share.checked};
    if(share.checked)Object.assign(body,materials);
    const id=++version;
    checking++;
    turn=new AbortController();compact(true);render();status("Reviewing your question…");
    $("local").hidden=true;
    function failed(message){
      status(message);
      if(kind){
        const tip=exercise(kind,body);
        if(tip){$("tip").textContent=tip;$("local").hidden=false;}
      }
      ($("local").hidden?$("status"):$("local")).scrollIntoView({block:"nearest"});
    }
    try{
      const response=await fetch(endpoint,{method:"POST",headers,body:JSON.stringify(body),
        signal:AbortSignal.any([turn.signal,AbortSignal.timeout(42000)])});
      const result=await response.json();
      if(id!==version)return;
      updateQuota(result);
      if(!response.ok){
        if(response.status===503)failed("Interview chat is unavailable. Your question is ready to retry and your daily allowance is unchanged.");
        else status(result.error || "Couldn’t send your question.");
        return;
      }
      add("You",question);add("Interview Prep Agent",result.answer);
      if(!result.declined)last={lastQuestion:question,lastAnswer:result.answer};
      input.value="";if(result.remaining)status("");
      log.scrollIntoView({block:"nearest"});
    }catch{
      if(id===version)failed("Connection interrupted. Reopen chat to check your allowance.");
    }finally{
      if(id===version){turn=null;render();if(!input.disabled)input.focus({preventScroll:true});}
    }
  };
  window.addEventListener("pagehide",()=>{clearTimeout(refreshTimer);checking++;clear();share.checked=false;source.reset();panel.open=false;});
  window.addEventListener("focus",check);
  source.sync();check();
  return source.sync;
}
