import {tracks,trackFor,practiceCases,featured,companies,readingLinks} from "/cv-assets/prep-library.js";
const $=id=>document.getElementById(id);
function tag(name,value){const el=document.createElement(name);el.textContent=value;return el;}
export function reading(id,role,company){
  $(id).replaceChildren(...readingLinks(role,company).map(([name,url])=>{
    const a=tag("a",name+" ↗");a.href=url;a.target="_blank";a.rel="noopener noreferrer";return a;
  }));
}
export function studioControls(){
  let group="All",expanded=false,selectedRole="";
  const filters=["All",...new Set(tracks.map(t=>t.group))];
  function select(role){
    if(role!==$("role").value.trim()){
      $("jd").value="";$("link").value="";$("employer").value="";
      $("status").textContent="Track selected. Add a company or posting to tailor this session.";
    }
    $("role").value=role;$("role").dispatchEvent(new Event("input",{bubbles:true}));
    $("role").focus();$("target-form").scrollIntoView({block:"center"});
  }
  function draw(){
    const term=$("find-track").value.trim().toLowerCase();
    const matches=tracks.filter(t=>(group==="All" || t.group===group) && [t.title,...t.topics].join(" ").toLowerCase().includes(term));
    $("track-count").textContent=matches.length?matches.length+" available "+(matches.length===1?"track":"tracks"):"No track matches. You can still practise any job title above.";
    $("more-tracks").hidden=expanded || matches.length<=6;
    $("track-grid").replaceChildren(...(expanded?matches:matches.slice(0,6)).map(t=>{
      const b=tag("button","");b.type="button";b.append(tag("small",t.group),tag("strong",t.title),tag("small",t.topics.join(" · ")));
      b.dataset.role=t.title;b.setAttribute("aria-pressed",String(t.title===selectedRole));b.onclick=()=>select(t.title);return b;
    }));
    for(const b of $("track-groups").children)b.setAttribute("aria-pressed",String(b.textContent===group));
  }
  for(const name of filters){
    const b=tag("button",name);b.type="button";b.onclick=()=>{group=name;expanded=false;draw();};$("track-groups").append(b);
  }
  $("known-roles").replaceChildren(...tracks.map(t=>new Option(t.title,t.title)));
  $("known-companies").replaceChildren(...companies.map(c=>new Option(c,c)));
  for(const name of featured){const b=tag("button",name);b.type="button";b.onclick=()=>select(name);$("featured-roles").append(b);}
  $("find-track").oninput=()=>{expanded=false;draw();};
  $("more-tracks").onclick=()=>{expanded=true;draw();};
  function sync(){
    const role=$("role").value.trim(),company=$("employer").value.trim(),t=trackFor(role || "Data Analyst");
    selectedRole=role?t.title:"";
    $("peek-label").textContent=role?"First question":"Example question";
    $("peek-title").textContent=role || t.title;
    $("peek-prompt").textContent=role && t.title==="Custom role"?practiceCases(role,company,$("level").value,"")[0][1]:t.exercise;
    $("peek-topics").replaceChildren(...t.topics.map(word=>tag("span",word)));
    reading("prep-reading",role || t.title,company);
    for(const b of $("track-grid").children)b.setAttribute("aria-pressed",String(b.dataset.role===selectedRole));
    $("attachment-info").textContent=[$("resume").value.trim()?"résumé loaded":"",$("jd").value.trim()?"posting loaded":""].filter(Boolean).join(" · ");
  }
  for(const id of ["role","employer","resume","jd"])$(id).addEventListener("input",sync);
  draw();sync();return sync;
}
export function rehearsalTimer(){
  let interval=0,deadline=0,remaining=120000;
  function paint(){
    const seconds=Math.ceil(remaining/1000);
    $("clock").textContent=Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
    $("clock-toggle").textContent=interval?"Pause":remaining===0?"Start again":remaining<120000?"Continue":"Start timer";
  }
  function stop(){
    if(interval)remaining=Math.max(0,deadline-Date.now());
    clearInterval(interval);interval=0;paint();
  }
  function reset(){
    stop();remaining=120000;$("clock-status").textContent="";paint();
  }
  $("clock-toggle").onclick=()=>{
    if(interval){stop();return;}
    if(!remaining)reset();
    deadline=Date.now()+remaining;
    interval=setInterval(()=>{
      remaining=Math.max(0,deadline-Date.now());
      if(!remaining){stop();$("clock-status").textContent="Time’s up. Review your answer.";}
      else paint();
    },200);paint();
  };
  $("clock-reset").onclick=reset;
  window.addEventListener("pagehide",stop);
  return reset;
}
