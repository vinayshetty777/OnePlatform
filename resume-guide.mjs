// The guide changes which controls are visible. All inputs, AI actions, saves
// and exports belong to the same editor as the live preview.
const steps = [
  ["template", "Template", "Choose a template", "See each layout on the page. You can change it at any time."],
  ["contact", "Contact details", "Introduce yourself", "Add your name, the role you want and the best way to reach you."],
  ["experience", "Experience", "Your experience", "Start with your most recent role. Include internships or volunteer work. You can skip this step."],
  ["education", "Education", "Your education", "Start with your most recent qualification. Include coursework if it helps explain your skills."],
  ["skills", "Skills", "What do you do well?", "List the tools, techniques and skills you can demonstrate."],
  ["extras", "Other sections", "Make it your own", "Add projects, languages or credentials that support your application. This step is optional."],
  ["summary", "Summary", "Write your introduction", "Pull your strongest skills and results into two or three sentences. Start with a draft from your entries or write your own."],
  ["finish", "Review & download", "Review your résumé", "Check the page and download your résumé. You can also tailor it to a specific job."]
];
const core = ["experience", "education", "skills"];
const group = {template:"setup",finish:"review"};
const panel = {template:"manual",contact:"contact-panel",summary:"summary-panel",finish:"checks-panel"};
const exists = value => typeof value === "string" && !!value.trim();
const hasEntry = item => Object.entries(item).some(([field,value]) =>
  !["id","reviewId","opId"].includes(field) && exists(value));
const filled = section => section.visible !== false && (exists(section.text) || section.items?.some(hasEntry));

export function createResumeGuide({h, navigation, current, templates, choose, thumbnail, types, add, storageKey, hasJob, referral}) {
  const $ = id => document.getElementById(id);
  const nav = $("enhance-editor-nav"), pane = nav.parentElement, studio = pane.closest(".studio");
  const selectTab = navigation.select;
  const control = (label, onclick, props={}) => h("button",{type:"button",onclick,...props},label);
  const tabTitle = nav.querySelector("h1");
  tabTitle.replaceChildren("Résumé ",h("em",{},"builder"));
  const stepIndex = key => steps.findIndex(([id])=>id===key);
  const stateKey = storageKey && "studio:guide-step:"+storageKey;
  let index = 0, active = false, reviewing = false;
  const remember = () => {
    try { if (stateKey) sessionStorage.setItem(stateKey, steps[index][0]); } catch {}
  };
  const full = control("Full editor",()=>leave(true),{class:"guide-link",id:"guide-full"});
  const progress = h("div",{class:"guide-progress","aria-hidden":true},steps.map(()=>h("i")));
  const count = h("span",{class:"guide-count"});
  const toggle = h("summary",{},count,h("span",{},"All steps"));
  const menu = h("details",{class:"guide-menu"},toggle,
    h("nav",{"aria-label":"Résumé steps"},steps.map(([key,label],i)=>
      control([h("span",{},String(i+1).padStart(2,"0")),label],()=>go(i),{"data-step":key}))));
  const header = h("div",{class:"guide-top"},
    h("div",{class:"guide-row"},h("h1",{},"Résumé ",h("em",{},"builder")),full),progress,menu);
  const title = h("h2",{tabindex:"-1",id:"guide-title"});
  const description = h("p",{class:"guide-hint"});
  const body = h("div",{class:"guide-body"});
  const intro = h("div",{class:"guide-intro"},title,description,body);
  const back = control("Back",()=>go(index-1),{class:"ghost",id:"guide-back"});
  const next = control("",()=>go(reviewing?steps.length-1:index+1),{id:"guide-next"});
  const footer = h("div",{class:"guide-actions"},back,next);
  const previewTools = pane.nextElementSibling;
  const toSteps = control("Back to editing",()=>{
    title.focus({preventScroll:true});
    pane.scrollIntoView({block:"start"});
  },{class:"guide-link guide-to-editor no-print"});
  previewTools.prepend(toSteps);
  const previewLink=control("Preview",()=>{
    previewTools.focus({preventScroll:true});
    previewTools.scrollIntoView({block:"start"});
  },{class:"guide-link guide-mobile"});
  full.before(previewLink);
  const resumeGuide = control("Guided steps",()=>go(index),{class:"guide-link",id:"guide-return"});
  tabTitle.after(resumeGuide);
  nav.before(header,intro);
  $("editor-tools-review").after(footer);
  const panels = [...pane.querySelectorAll(".editor-tools > .pane-section")];
  const cards = h("div",{class:"guide-templates",role:"group","aria-label":"Template choices"});
  const selectedName = h("span",{class:"guide-choice"});
  const draft = h("div",{class:"guide-draft"},"Editing your current résumé",
    control("Start fresh",()=>$("new-project").click(),{class:"guide-link"}));

  // Render template choices once, from the built-in sample only. No user
  // content or duplicate form fields are placed in the thumbnails.
  for(const id of ["centred","modern","sidebar","folio","executive","minimal"]){
    const t=templates.find(t=>t.id===id);
    if(!t)continue;
    const paper=h("span",{class:"guide-paper","aria-hidden":true,inert:true});
    paper.innerHTML=thumbnail(id);
    cards.append(control([paper,h("span",{class:"guide-name"},t.name)],()=>choose(id),
      {"data-layout":id,"aria-pressed":"false"}));
  }
  const browse = control("All "+templates.length+" templates",()=>$("style-picker").click(),{class:"guide-link",id:"guide-compare"});
  header.hidden=intro.hidden=footer.hidden=true;
  const missing = h("div",{class:"guide-missing"});
  const extras = h("div",{class:"guide-extras"});
  const finish = h("div",{class:"guide-finish"});
  const preview = control("Preview pages",()=>$("preview-pages").click(),{class:"ghost"});
  const downloads = ["Download PDF","Word (.docx)"].map((label,i)=>control(label,undefined,{class:i?"ghost":""}));
  const review = control("Check ATS match",()=>{
    navigation.select("review");
    $("ats-panel").open=true;
    $("ats-job-field").open=!hasJob();
    (hasJob()?$("ats-panel").querySelector("summary"):$("job")).focus();
  },{class:"ghost"});
  const tailor = control("Tailor to a job",()=>$("tailor-draft").click(),{id:"guide-tailor"});
  const checklist=h("div",{class:"guide-list"});
  const exportRow=h("div",{class:"guide-row"},downloads);
  const exportStatus=h("p",{class:"guide-output",role:"status"});
  // Keep the result of a download visible above the fold on a phone.
  for(const [i,kind] of ["pdf","docx"].entries()){
    const origin=$("download-"+kind);
    downloads[i].onclick=async()=>{
      if(origin.disabled)return;
      const button=downloads[i];
      button.disabled=true;
      exportStatus.textContent=i?"Preparing Word file…":"Preparing PDF…";
      try{
        const prior=$("notice").textContent;
        await origin.onclick();
        exportStatus.textContent=i && $("notice").textContent===prior?$("save-status").textContent:$("notice").textContent;
      }finally{button.disabled=false;}
    };
  }
  finish.append(checklist,exportRow,exportStatus,h("div",{class:"guide-row"},preview,
    control("Save project",()=>$("show-projects").click(),{class:"ghost"})),
    h("section",{class:"guide-job"},h("h3",{},"Applying for a specific job?"),
      h("p",{class:"guide-hint"},"Use the job description to tailor this draft or check your match."),
      h("div",{class:"guide-row"},tailor,review)));
  function updateFinish(doc){
    const available = doc.sections.filter(filled);
    const checks = [
      ["contact","Contact details", exists(doc.personal.name) && (exists(doc.personal.email)||exists(doc.personal.phone))],
      ["experience","Experience or projects",available.some(s=>["experience","projects"].includes(s.type))],
      ["education","Education",available.some(s=>s.type==="education")],
      ["skills","Skills",available.some(s=>s.type==="skills")],
      ["summary","Summary",exists(doc.summary)]
    ];
    if(!checks[1][2] && doc.sections.some(s=>s.type==="projects"))checks[1][0]="extras";
    checklist.replaceChildren(...checks.map(([key,label,done])=>control([
      h("span",{},label),h("small",{},done?"Edit":"Add")],()=>go(stepIndex(key),true,true),{"data-ready":String(!!done)})));
    const empty=!available.length && !exists(doc.summary) && !Object.values(doc.personal).some(exists);
    for(const button of [preview,...downloads,review,tailor])button.disabled=empty;
    if(referral){
      if(available.length || exists(doc.summary))finish.append(referral);
      else referral.remove();
    }
    description.textContent=empty?"The preview is still a sample. Add your own details before downloading.":steps[index][3];
  }
  function sync(){
    if(!active)return;
    const doc=current(), key=steps[index][0];
    if(key==="template"){
      const selected=templates.find(t=>t.id===doc.template);
      selectedName.textContent=(selected?.name || "Default")+" selected";
      for(const button of cards.children)button.setAttribute("aria-pressed",String(button.dataset.layout===doc.template));
      draft.hidden=!doc.summary && !doc.sections.some(filled) && !Object.values(doc.personal).some(exists);
    }
    if(key==="finish")updateFinish(doc);
    if(!core.includes(key)&&key!=="extras")return;
    const sections=$("sections");
    let found=false;
    for(const [i,section] of doc.sections.entries()){
      const card=sections.children[i];
      if(!card)continue;
      const show=key==="extras"?!core.includes(section.type):section.type===key;
      card.toggleAttribute("data-guide-hidden",!show);
      if(!show || key==="extras")continue;
      found=true;
      card.querySelector("details").open=true;
      card.toggleAttribute("data-guide-disabled",section.visible===false);
      const addEntry=card.querySelector(".entries > button");
      if(addEntry){
        const what=key==="education"?"qualification":"position";
        addEntry.textContent=section.items.length?"Add another "+what:"Add a "+what;
      }
    }
    if(key==="extras"){
      for(const b of extras.children)b.hidden=b.dataset.type!=="custom" && doc.sections.some(s=>s.type===b.dataset.type);
    }else{
      missing.hidden=found;
    }
  }
  function clearFilter(){
    for(const card of $("sections").children){
      card.removeAttribute("data-guide-hidden");
      card.removeAttribute("data-guide-disabled");
      const button=card.querySelector(".entries > button");
      if(button)button.textContent="Add entry";
    }
    for(const item of panels)item.removeAttribute("data-guide-panel");
  }
  function leave(focus=false){
    if(!active)return;
    active=false;
    studio.removeAttribute("data-guide");
    nav.hidden=false;
    header.hidden=intro.hidden=footer.hidden=true;
    menu.open=false;
    clearFilter();
    const defaultEdit=steps[index][0]==="template";
    selectTab(defaultEdit?"edit":group[steps[index][0]] || "edit",{focus});
    if(defaultEdit)$("contact-panel").open=true;
    if(focus && matchMedia("(max-width:900px)").matches)nav.scrollIntoView({block:"start"});
  }
  navigation.select=(...args)=>{leave();selectTab(...args);};
  function go(to,focus=true,fromReview=false){
    if(to<0||to>=steps.length)return;
    const last=active && steps[index][0];
    index=to;
    reviewing=fromReview;
    active=true;
    remember();
    clearFilter();
    const [key,,heading,hint]=steps[to];
    studio.dataset.guide=key;
    nav.hidden=true;
    header.hidden=intro.hidden=footer.hidden=false;
    menu.open=false;
    count.textContent="Step "+(to+1)+" of "+steps.length;
    Array.from(menu.querySelectorAll("button")).forEach((b,i)=>{
      if(i===to)b.setAttribute("aria-current","step");else b.removeAttribute("aria-current");
      progress.children[i].classList.toggle("reached",i<=to);
    });
    title.textContent=heading;
    description.textContent=hint;
    body.replaceChildren();
    selectTab(group[key] || "edit");
    const content=$(panel[key] || "sections-panel");
    content.toggleAttribute("data-guide-panel",true);
    content.open=key!=="template" && key!=="finish";
    if(key==="template"){
      body.append(draft,cards,h("div",{class:"guide-row guide-browse"},selectedName,browse),
        h("p",{class:"guide-import"},"Already have a CV? ",h("a",{href:"/enhance-cv"},"Open Enhance CV")));
    }else if(key==="extras"){
      extras.replaceChildren(...Object.entries(types).filter(([id])=>!core.includes(id)).map(([id,t])=>
        control("+ "+t.label,()=>add(id),{class:"ghost","data-type":id})));
      body.append(extras);
    }else if(core.includes(key)){
      missing.replaceChildren(control("Add "+steps[to][1].toLowerCase(),()=>add(key),{class:"ghost"}));
      body.append(missing);
    }else if(key==="finish"){
      exportStatus.textContent="";
      body.append(finish);
    }
    back.hidden=!to;
    next.hidden=to===steps.length-1;
    next.textContent=next.hidden?"":reviewing?"Return to review":"Next · "+steps[to+1][1];
    sync();
    if(focus){
      pane.scrollTop=0;
      title.focus({preventScroll:true});
      if(matchMedia("(max-width:900px)").matches && (last || pane.getBoundingClientRect().top<0))pane.scrollIntoView({block:"start"});
    }
  }
  header.addEventListener("keydown",event=>{
    if(event.key==="Escape" && menu.open){menu.open=false;toggle.focus();}
  });
  document.addEventListener("click",event=>{if(menu.open&&!menu.contains(event.target))menu.open=false;});
  let previous=0;
  try { if (stateKey) previous=Math.max(0,stepIndex(sessionStorage.getItem(stateKey))); } catch {}
  return {sync,open:()=>go(previous,false),reset:()=>go(0)};
}
