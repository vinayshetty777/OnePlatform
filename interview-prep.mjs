import {draftFetch,workspaceFetch} from "/cv-assets/draft-client.mjs";
import {readCvUpload} from "/cv-assets/cv-upload-ui.mjs";
import {studioControls,reading,rehearsalTimer} from "/cv-assets/prep-studio.js";
import {setupChat} from "/cv-assets/prep-chat.js";
import {POSTING_LIMIT,projectPosting} from "./posting-context.mjs";
import {practiceCases,levels,interviewLevel} from "/cv-assets/prep-library.js";
import {validGuide} from "/cv-assets/interview-contract.mjs";
import {generatedText} from "./generated-text.mjs";
import {applicationProject,loadDocument,createSaver,pushRemote,extractCvDocument} from "/cv-assets/studio-ui.js";
import {sources,answerFor,starAnswer} from "/cv-assets/interview-answers.mjs";
import {detectDomain, keywordMatch, keywordTokens, migrateResume, parseCv, postingCompany, postingTerms, postingTitle, resumeText} from "/cv-assets/studio-core.js";

const $ = id => document.getElementById(id);
let postingProject=applicationProject, ownerKey="";
let chatProject="",syncChat=()=>{};
const syncSetup=studioControls(),resetClock=rehearsalTimer();
const scenario = {
  data_analytics:["A dashboard metric falls suddenly. How would you distinguish a real change from a measurement issue?","Define the denominator, inspect the event stream and segment the change.","What result would make you change your recommendation?"],
  data_engineering:["A daily pipeline is late and downstream totals disagree. How would you recover it?","Trace one record from source to output. Discuss grain, checkpoints and safe replay.","How would you prove the backfill did not duplicate records?"],
  software:["A release slows down a critical user journey. How would you diagnose it and decide whether to roll back?","Describe your first signal, a controlled comparison and a safe rollout.","What would you monitor after the fix?"],
  ml_ai:["A model performs well offline but users report poor results. What would you investigate?","Compare training and serving data, define failure slices and choose an online measure.","When would a simpler baseline be preferable?"],
  product:["Activation drops after onboarding changes. How would you decide what to ship next?","Define activation, segment users, examine qualitative evidence and choose an experiment.","What guardrail would make you stop the experiment?"],
  finance:["Two reports disagree on the same financial figure. How would you reconcile them?","Check timing, scope and source transactions; document the adjustment and its approval.","Which control would prevent a repeat?"],
  marketing:["Campaign reach increases but qualified conversions fall. What would you change first?","Separate audience mix, creative and attribution. Specify a test and success metric.","What would you do with half the budget?"],
  sales:["A promising opportunity stalls before a buying decision. How would you qualify the next step?","Map decision makers, confirm the business problem and agree a concrete next action.","What signal would tell you to stop pursuing it?"],
  operations:["A recurring bottleneck delays delivery. How would you identify the constraint?","Map the handoffs, measure queues and trial one change with an owner.","How would you know the delay had not just moved downstream?"],
  healthcare:["A handoff repeatedly loses important information. How would you improve the process?","Map responsibilities, protect patient confidentiality and involve the appropriate supervisor.","How would you check whether the handoff is more reliable?"],
  design:["People abandon a form before they finish. How would you find out why and test an improvement?","Outline a research question, a low-cost prototype and an accessibility check.","Which observation would change the design?"],
  people:["A team struggles to fill a role while candidates drop out late. How would you diagnose the problem?","Compare funnel stages, gather candidate feedback and review the criteria with the hiring manager.","What would make the process both fairer and easier to complete?"],
  service:["A customer returns with a problem that two previous contacts did not resolve. What would you do?","Acknowledge the history, establish the facts and agree on an owner and follow-up.","When would you escalate, and what would you document?"],
  education:["A group has very different starting levels. How would you teach a new concept and check understanding?","Describe an initial assessment, one adaptation and a way to check learning.","What would you change if half the group was still struggling?"],
  general:["You inherit a priority task with an unclear brief and a tight deadline. How do you proceed?","Clarify the outcome, identify dependencies and agree what can be delivered first.","Which assumption would you verify before committing?"]
};
let key="", guide=null, draft={}, index=0, busy=false, importedLink="", archive=[];
const status = text => { $("status").textContent=text; };
function lock(value) {
  busy=value;
  for(const id of ["track-grid","featured-roles","session-list"])$(id).inert=value;
  $("guide").inert=value;
  $("clear-practice").disabled=value;
  for(const id of ["source","resume-file","resume","link","read","jd","role","employer","level","build-guide"]) $(id).disabled=value;
}
async function request(path, options) {
  const response=await (path==="/api/draft"?draftFetch:workspaceFetch)(path,options);
  const data=await response.json().catch(()=>({}));
  if(!response.ok) throw Error(data.error || "Could not load this item. Try again.");
  return data;
}
function materials(){return {resume:$("resume").value.trim(),job:$("jd").value.trim(),role:$("role").value.trim(),company:$("employer").value.trim(),level:$("level").value,link:$("link").value.trim()};}
function fill(data){
  chatProject="";
  $("resume").value=String(data.resume || "").slice(0,30000);
  $("jd").value=String(data.job || "").slice(0,POSTING_LIMIT);
  $("role").value=String(data.role || "").slice(0,140);
  $("employer").value=String(data.company||"").slice(0,140);
  $("level").value=levels.includes(data.level)?data.level:"Mid-career";
  $("link").value=/^https?:\/\//i.test(data.link||"")?String(data.link):"";
  importedLink=$("jd").value?$("link").value:"";
  syncSetup();syncChat();
}
async function loadSource(value){
  chatProject="";syncChat();
  if(!value) return;
  const current=value==="current";
  const item=await request(current?"/api/studio/resume":"/api/resume-projects?"+new URLSearchParams({name:value.slice(2)}));
  if(!item.document) throw Error("No saved résumé here yet. Paste your experience or use a job description.");
  const doc=migrateResume(item.document);
  const hasContent=doc.personal.name || doc.summary || doc.sections.some(s=>s.items?.length || s.text?.trim());
  const resume=hasContent?resumeText(doc):"";
  if(!item.workspace && !doc.personal.name && !doc.summary && !doc.sections.some(s=>s.items?.length || s.text?.trim())) throw Error("This résumé is empty. Choose another or paste your experience.");
  if(current){
    $("resume").value=resume.slice(0,30000);
    if(!$("role").value && !$("jd").value) $("role").value=doc.personal.headline || "";
  }else {
    const posting=projectPosting(item);
    fill({resume:resume || item.cv,job:posting.description,role:posting.title || doc.personal.headline,company:posting.company,
      link:posting.url,level:posting.seniority?interviewLevel(posting.seniority,posting.title):undefined});
  }
  chatProject=current?"":value.slice(2);
  syncSetup();syncChat();
  status("Résumé loaded. Review the materials and build your guide.");
}
async function readPosting(){
  const url=$("link").value.trim();
  if(!url) throw Error("Enter a public job posting link first.");
  const result=await request("/api/job-text",{method:"POST",headers:{"Content-Type":"application/json",...(ownerKey?{"X-Workspace-Account":ownerKey}:{})},body:JSON.stringify({url,project:postingProject})});
  if(!result.text?.trim()) throw Error("No description was found. Paste the posting below.");
  $("jd").value=result.text.trim().slice(0,POSTING_LIMIT);
  $("role").value=postingTitle(result.text,result.title) || "";
  if(!$("employer").value.trim())$("employer").value=result.company || postingCompany(result.text) || "";
  chatProject="";syncSetup();syncChat();importedLink=url;status(result.truncated?"Imported the first 24,000 characters. Review the requirements against the employer posting.":"Description loaded. You can edit it before practicing.");
}
function excerpts(text,terms) {
  const rows=text.split(/\n+|(?<=[.!?])\s+/).map(s=>s.trim().replace(/^[\s•*-]+/,""))
    .filter(s=>s.length>=25 && !/@|https?:\/\/|cookie policy|equal opportunity|privacy policy/i.test(s));
  return [...new Set(rows)].map(line=>{
    const tokens=new Set(keywordTokens(line));
    return {line,score:terms.filter(t=>tokens.has(t)).length};
  }).sort((a,b)=>b.score-a.score).map(row=>row.line.slice(0,360));
}
function makeGuide(data){
  const {resume,job}=data;
  const role=data.role || postingTitle(job) || (resume && parseCv(resume).personal.headline) || "Your interview";
  const roleCases = [[/design(er)?|user research|ux research/i,"design"],[/product (manager|analyst|owner)/i,"product"],[/recruit|talent acquisition|human resources|hr business/i,"people"],[/customer service|customer success|support specialist/i,"service"],[/teacher|educator|instructor/i,"education"]];
  const category=roleCases.find(([pattern])=>pattern.test(role))?.[1] || detectDomain(role+" "+role+" "+(job || resume)).id;
  const [technical,approach,probe]=scenario[category] || scenario.general;
  const requirements=excerpts(job,postingTerms(job)).slice(0,3);
  const examples=excerpts(resume,postingTerms(job || role)).slice(0,3);
  const first=requirements[0];
  const questions=[
    ["Introduction","Walk me through the experience you would bring to this role.","Give a 60-second introduction: your current focus, one relevant example and why this role is next.","Which part of your experience is most directly transferable?",examples[0]],
    ["Role fit",first?"How would you approach this part of the posting?":"Which responsibility are you best prepared to own?",first || "Choose a responsibility from your last project and explain its relevance.","What would you need to learn in your first month?",examples[0]],
    ["Role exercise",technical,approach,probe,""],
    ["Evidence","Tell me about a time you took ownership of a result that mattered to someone else.","Describe who depended on the outcome, what you owned and the decision you made.","How did you verify that your work made a difference?",examples[1] || examples[0]],
    ["Collaboration","Describe a disagreement about priorities. How did you reach a decision?",requirements[1] || "Choose a real trade-off involving another person. Explain their position fairly.","What would the other person say you could have done better?",examples[2]],
    ["Reflection","Tell me about a decision that did not work out as planned.","Explain what you knew at the time, the first warning sign and what you changed.","What would you do differently with the same constraints?",""],
    ["Your questions","What would you like to learn about this team?","Ask how success is measured, what makes the first 90 days challenging, and who you would work with.",first?"Which detail in the posting deserves clarification?":"What would help you decide whether this role is a good fit?",""]
  ];
  const drills = [
    [/\bsql\b|postgres/i,"SQL","Two tables look correct separately but their join inflates revenue. How would you find the error?","State the grain and keys on each side, inspect cardinality, then reconcile totals against the source.","Which test would catch this before publishing?"],
    [/a\/b|experiments?\b/i,"Experiment design","A test increases clicks but leaves revenue flat. What would you recommend?","Explain the hypothesis, primary metric, guardrails and uncertainty before deciding.","How would a change in audience mix affect the result?"],
    [/project management|stakeholder management/i,"Project delivery","A dependency slips two weeks before launch. What would you do in the first day?","Map the critical path and compare scope, timing and staffing options with the owner.","What would you communicate to the teams affected?"],
    [/forecast|budget/i,"Planning","Actuals are materially below forecast. How would you explain the variance?","Separate volume, timing and rate effects. Revisit assumptions and quantify uncertainty.","Which input would you check first and why?"],
    [/python|javascript|typescript/i,"Implementation","How would you make a recurring processing task reliable when one input is malformed?","Describe validation, failure isolation and how you would retry safely.","Which edge cases would go into the first test suite?"],
    [/customer service|customer support/i,"Service recovery","Two urgent customer requests compete for your time. How would you prioritize them?","Consider impact, urgency, escalation routes and how you will keep both customers informed.","What would you document for the next person on shift?"]
  ];
  for (const [pattern,label,prompt,cue,follow] of drills.filter(d=>d[0].test(job || resume)).slice(0,2)) {
    const example=examples.find(line=>pattern.test(line));
    questions.splice(3,0,[label,prompt,cue,follow,example]);
  }
  const coverage = resume && job ? keywordMatch(resume,job) : null;
  return {role,company:data.company || postingCompany(job),requirements,examples,questions,coverage,source:sources(resume,job)};
}
function lines(id,title,items,empty){
  const heading=document.createElement("h3");heading.textContent=title;
  const list=document.createElement("ul");
  for(const text of items.length?items:[empty]){const li=document.createElement("li");li.textContent=text;list.append(li);}
  $(id).append(heading,list);
}
const review=["I answered the question directly.","I explained my own reasoning or contribution.","I included an outcome, a check, or a specific next step."];
function notes(){return draft.notes[index] ||= {answer:"",checks:[]};}
let workspaceSaver;
function save(){
  if(workspaceSaver){workspaceSaver(draft);return;}
  if(!key){$("saved").textContent="Practice is available for this visit.";return;}
  try{localStorage.setItem(key,JSON.stringify(draft));$("saved").textContent="Practice saved on this device.";}
  catch{$("saved").textContent="Device storage is unavailable. Keep a copy of your notes.";}
}
function sessionId(d){return d?.sessionId || JSON.stringify(d?.data);}
function stash(previous){
  if(!key || workspaceSaver || !previous?.data)return;
  archive=[previous,...archive.filter(x=>sessionId(x)!==sessionId(previous))].slice(0,4);
  try{localStorage.setItem(key+":archive",JSON.stringify(archive));}catch{}
}
function renderShelf(){
  const entries=archive.filter(x=>x?.data && sessionId(x)!==sessionId(draft));
  $("previous-sessions").hidden=!entries.length;
  $("session-list").replaceChildren(...entries.map(entry=>{
    const b=document.createElement("button");b.type="button";
    b.textContent=[entry.data.role || postingTitle(entry.data.job) || "Saved interview",entry.data.company,entry.data.level].filter(Boolean).join(" · ");
    b.onclick=()=>{stash(draft);draft=structuredClone(entry);fill(draft.data);render();save();location.hash="practice";};
    return b;
  }));
}
function progress(){
  const done=guide.questions.filter((q,i)=>draft.notes[i]?.answer?.trim() && draft.notes[i]?.checks?.length===review.length).length;
  $("meter").max=guide.questions.length; $("meter").value=done;
  $("progress").textContent=done+" of "+guide.questions.length+" answers written and self-reviewed.";
}
function standardAnswer(item){
  const [round,prompt,cue,follow]=item;
  const quotesPosting=round==="Role fit" && guide.requirements.includes(cue);
  $("posting-excerpt").hidden=!quotesPosting;
  $("posting-excerpt").textContent=quotesPosting ? cue : "";
  $("cue").textContent=quotesPosting ? "Describe your first step and a similar problem you have worked on." : cue;$("follow").textContent="Follow-up: "+follow;
  const modelApproach=generatedText(item[6]);
  if(modelApproach){
    $("example").hidden=false;$("sample-heading").textContent="Example approach";
    $("star").hidden=true;$("spoken").hidden=false;$("spoken").textContent=modelApproach;
    $("coach").textContent="";$("citations").hidden=true;return modelApproach;
  }
  $("citations").hidden=false;
  const answer=answerFor(guide.questions[index],guide.source,guide.role);
  const star=starAnswer(guide.questions[index],answer.fact);
  const startingNotes=star ? star.map(s=>s.label+": "+generatedText(s.text)).join("\n\n") : answer.spoken;
  $("sample-heading").textContent=star?.length ? "Sample STAR answer" : "Sample answer";
  $("example").hidden=!startingNotes;
  $("star").replaceChildren();
  for(const part of star || []){
    const term=document.createElement("dt"),detail=document.createElement("dd");
    term.textContent=part.label;
    detail.textContent=generatedText(part.text);
    $("star").append(term,detail);
  }
  $("star").hidden=!star;
  $("spoken").hidden=Boolean(star);
  $("spoken").textContent=answer.spoken || "Your résumé doesn’t yet give a specific example for this question.";
  $("coach").textContent=star && !star.length ? "Add an example to your experience notes about this question, including what you did and what happened. Then rebuild your guide." : star ? "" : answer.tip;
  $("job-source").textContent=answer.requirement ? "Posting: “"+answer.requirement+"”" : "No posting excerpt available.";
  $("resume-source").textContent=answer.fact ? "Résumé"+(answer.fact.context?" · "+answer.fact.context:"")+": “"+answer.fact.line+"”" : "No supporting résumé example selected.";
  if(star?.length && guide.questions[index][5]) $("resume-source").textContent=star.filter(s=>s.text).map(s=>s.label+": “"+s.text+"”").join(" · ") || "Add a real incident from your experience.";
  return startingNotes;
}
function question(){
  resetClock();$("citations").hidden=false;
  const item=guide.questions[index];
  const generated=!Array.isArray(item);
  const title=generated ? item.question : item[1];
  $("question-index").value=String(index);
  $("round").textContent=`Question ${index+1} of ${guide.questions.length}`+(generated?"":" · "+item[0]);
  $("prompt").textContent=generatedText(title);
  syncChat();
  for(const id of ["guidance","example","citations","self-review"]) $(id).open=false;
  $("guidance").hidden=generated;
  let startingNotes;
  if(generated){
    $("posting-excerpt").hidden=true;
    $("example").hidden=false;
    $("sample-heading").textContent="Sample answer in my own voice";
    $("star").hidden=true;
    $("spoken").hidden=false;
    $("spoken").textContent=generatedText(item.answer);
    $("resume-source").textContent=item.resumeEvidence ? "Résumé: “"+item.resumeEvidence+"”" : "Hypothetical approach to a role requirement.";
    $("job-source").textContent="Job description: “"+item.jobEvidence+"”";
    startingNotes=$("spoken").textContent;
  }else{
    startingNotes=standardAnswer(item);
  }
  $("use-answer").hidden=!startingNotes;
  $("use-answer").disabled=Boolean(notes().answer.trim());
  $("use-answer").onclick=()=>{if(notes().answer.trim())return;$("answer").value=startingNotes;$("answer").dispatchEvent(new Event("input"));$("answer").focus();};
  $("answer").value=notes().answer;$("checks").replaceChildren();
  review.forEach((text,i)=>{
    const label=document.createElement("label"),box=document.createElement("input");label.className="check";
    box.type="checkbox";box.checked=notes().checks.includes(i);
    box.onchange=()=>{notes().checks=notes().checks.filter(v=>v!==i);if(box.checked)notes().checks.push(i);progress();save();};
    label.append(box," "+text);$("checks").append(label);
  });
  $("prev").disabled=index===0;$("next").disabled=index===guide.questions.length-1;progress();
}
function render(){
  // Older saved sessions may carry internal routing metadata.
  delete draft.model;
  guide=makeGuide(draft.data);
  if(draft.version===2) guide.questions=draft.aiQuestions;
  else if(draft.studio){
    const original=guide.questions;
    const cases=practiceCases(guide.role,guide.company,draft.data.level,guide.requirements[0]);
    const drills=original.filter(q=>!["Introduction","Role fit","Role exercise","Evidence","Collaboration","Reflection","Your questions"].includes(q[0]));
    guide.questions=[cases[0],cases[1],...drills.slice(0,1),original[0],original.find(q=>q[0]==="Evidence"),
      cases[2],original.find(q=>q[0]==="Collaboration"),cases[3],original.find(q=>q[0]==="Reflection"),original.at(-1)];
  }else if(draft.aiQuestions?.length) guide.questions.push(...draft.aiQuestions);
  reading("session-reading",guide.role,guide.company);renderShelf();
  index=Math.min(draft.index || 0,guide.questions.length-1);
  $("resume-practice").hidden=false;$("heading").textContent=guide.role;
  $("context").textContent=[guide.company,draft.data.level,guide.questions.length+" practice questions",draft.aiQuestions?.length && "Tailored to your application"].filter(Boolean).join(" · ");
  $("brief").replaceChildren();lines("brief","Priorities from the posting",guide.requirements,"Add the job description to see specific responsibilities here.");
  lines("brief","Examples to prepare",guide.examples,"Add your résumé or project notes to connect your answers to real work.");
  if(guide.coverage?.missing.length) {
    lines("brief","Terms to look up before the interview",[
      guide.coverage.missing.slice(0,5).join(", "),
      "These terms appear in the posting and were not found in your résumé. For an unfamiliar term, prepare a question or describe a related experience honestly."
    ]);
  }
  $("plan").replaceChildren();
  for(const text of ["Before: pick two requirements and pair each with a concrete example. Check the employer’s own description of its product or service.","Rehearse: give your introduction aloud, work through the role exercise, then practice the follow-up without reading your notes.","During: clarify assumptions, outline your approach, and pause for the interviewer’s questions. Ask how the team defines success.","After: record what you were asked, note one answer to improve, and follow up on any information you promised."]){
    const li=document.createElement("li");li.textContent=text;$("plan").append(li);
  }
  $("question-index").replaceChildren(...guide.questions.map((q,i)=>new Option((i+1)+". "+(Array.isArray(q) ? q[0] : q.question),String(i))));
  question();
}
async function act(fn){
  if(busy)return;
  lock(true);try{await fn();}catch(e){status(e.message || "Please try again.");}finally{lock(false);}
}
$("resume-file").onchange=e=>act(async()=>{
  const file=e.target.files[0];if(!file)return;
  try {
    status("Reading résumé…");
    const text=(await readCvUpload(e.target,file,extractCvDocument)).text.trim();
    if(text.length<25)throw Error("Too little readable text. Paste the résumé text below.");
    $("resume").value=text.slice(0,30000);$("source").value="";
    chatProject="";syncChat();
    syncSetup();status(text.length>30000?"Loaded the first 30,000 characters. Review the text before building.":"Résumé loaded. Review the text, then build your guide.");
  }finally{$("resume-file").value="";}
});
$("read").onclick=()=>act(readPosting);
$("source").onchange=()=>act(()=>loadSource($("source").value));
$("target-form").onsubmit=event=>{event.preventDefault();act(async()=>{
  if($("link").value.trim() && $("link").value.trim()!==importedLink)await readPosting();
  const data=materials();
  if(data.role.length<2 && Math.max(data.resume.length,data.job.length)<25)throw Error("Enter a role, add a posting or load your résumé to start.");
  const same=JSON.stringify(data)===JSON.stringify(draft.data);
  if(!same && workspaceSaver && Object.values(draft.notes||{}).some(n=>n.answer || n.checks?.length) &&
      !confirm("Replace the practice notes in this application with a new session?"))return;
  const next=same?structuredClone(draft):{sessionId:crypto.randomUUID(),studio:true,data,index:0,notes:{}};
  let message="Your practice session is ready.";
  if(data.resume.length>=25 && data.job.length>=25 && next.version!==2){
    status("Writing questions from your résumé and posting…");
    try{
      const result=await request("/api/draft",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({kind:"interview",profile:data.resume,job:data.job,role:data.role,company:data.company,level:data.level})});
      if(result.version!==2 || !validGuide({questions:result.questions},data.resume,data.job))throw Error("Incomplete interview guide.");
      if(same && Object.values(next.notes).some(n=>n.answer || n.checks?.length) && !confirm("Replace your current questions and notes with tailored questions?"))return;
      Object.assign(next,{notes:{},version:2,aiQuestions:result.questions,index:0});
      message="Your questions are ready. Each sample answer includes its supporting evidence.";
    }catch(error){message="Role practice is ready. Tailored answers are unavailable. "+error.message;}
  }
  if(!same)stash(draft);
  draft=next;render();save();status("");$("practice-status").textContent=message;location.hash="practice";
});};
function go(i){index=i;draft.index=i;question();save();$("prompt").focus();}
$("question-index").onchange=e=>go(Number(e.target.value));
$("prev").onclick=()=>go(index-1);$("next").onclick=()=>go(index+1);
$("answer").oninput=e=>{notes().answer=e.target.value;$("use-answer").disabled=Boolean(e.target.value.trim());progress();save();};

await act(async()=>{
  const account=await document.querySelector(".op-header")?.accountReady;
  ownerKey=account?.storageKey || "";
  if(account?.storageKey)key="interview-practice:"+account.storageKey;
  if(key && !applicationProject)try{const saved=JSON.parse(localStorage.getItem(key+":archive")||"[]");if(Array.isArray(saved))archive=saved.filter(x=>x?.data && x?.notes).slice(0,4);}catch{}
  if(applicationProject && key){
    key+="|"+applicationProject;
    const stored=await loadDocument("prep",key,x=>x,()=>null);
    workspaceSaver=createSaver("prep",key,text=>{$("saved").textContent=text;});
    if(stored.doc?.data && stored.doc?.notes){draft=stored.doc;fill(draft.data);chatProject=applicationProject;render();}
  }else if(key)try{
    const previous=JSON.parse(localStorage.getItem(key));
    if(previous?.data && previous.notes){draft=previous;fill(draft.data);render();}
  }catch{draft={};guide=null;}
  renderShelf();
  const params=new URLSearchParams(location.search);
  const fromSearch=params.has("listing") || params.has("role");
  if(fromSearch && !(guide && location.hash==="#practice")){
    const token=params.get("listing");
    let selected;
    if(account?.storageKey && token)try{
      const recent=JSON.parse(localStorage.getItem("prep-postings:desk-applications:"+account.storageKey)||"[]");
      selected=recent.find(p=>p.token===token && p.expires>Date.now());
    }catch{}
    if(selected){
      const level=interviewLevel(selected.level,selected.title);
      let posting={title:selected.title,company:selected.company,description:selected.job,url:selected.link};
      try{
        const headers={"Content-Type":"application/json","X-Workspace-Account":ownerKey};
        postingProject=selected.project || (await request("/api/application",{method:"POST",headers,body:JSON.stringify({...posting,location:selected.location,source:selected.source,seniority:selected.level})})).project;
        const project=await request("/api/resume-projects?"+new URLSearchParams({name:postingProject}),{headers});
        posting=projectPosting(project);
      }catch{ /* The search result remains available if account storage is temporarily offline. */ }
      fill({role:posting.title,company:posting.company,job:posting.description,link:posting.url,level});
      chatProject=postingProject || "";
      if(/^\/(?:germany|india|us|[a-z]{2})(?:\?|$)/.test(selected.back || ""))$("back-jobs").href=selected.back;
      status(posting.description?"Posting loaded from your search.":"Role loaded. You can practise now or read the employer posting.");
    }else{
      fill({role:params.get("role"),company:params.get("company")});
      if(token)status("The saved posting expired. You can practise by role or return to Job Search for the description.");
    }
  }
  if(params.get("from")==="resume" && key){
    $("materials-input").open=true;
    const handoff="interview-handoff:"+account.storageKey;
    const raw=sessionStorage.getItem(handoff);
    if(raw){fill(JSON.parse(raw));sessionStorage.removeItem(handoff);status("Your current résumé is ready. Review the materials and build your guide.");}
  }
  const projects=await request("/api/resume-projects");
  for(const p of projects.projects || [])if(!p.auto_apply)$("source").add(new Option(p.name,"p:"+p.name));
  if(params.has("project")){
    $("materials-input").open=true;
    const id="p:"+params.get("project");
    if(!Array.from($("source").options).some(o=>o.value===id))throw Error("That saved project could not be found.");
    $("source").value=id;
    if(!applicationProject || !draft.data)await loadSource(id);
    if(applicationProject)return;
    params.delete("project");
    history.replaceState(null,"",location.pathname+(params.size?"?"+params:""));
  }
});

syncChat=setupChat(ownerKey,()=>{
  const active=guide && location.hash==="#practice";
  const {role,company,resume,job}=active?draft.data:materials();
  return {role,company,resume,job,project:chatProject,practice:active?$("prompt").textContent.slice(0,1000):""};
});
$("target-form").addEventListener("input",e=>{
  if(["role","employer","resume","jd","link"].includes(e.target.id)){
    chatProject="";syncChat();
  }
});
function showView(focus=false){
  const practice=Boolean(guide && location.hash==="#practice");
  if(!guide && location.hash==="#practice") history.replaceState(null,"",location.pathname+location.search);
  resetClock();$("materials").hidden=practice;
  $("setup-banner").hidden=practice;
  $("practice-view").hidden=!practice;
  syncChat();
  if(focus){
    $(practice?"heading":"materials-heading").focus({preventScroll:true});
    window.scrollTo(0,0);
  }
}
window.addEventListener("hashchange",()=>showView(true));
showView();

$("clear-practice").onclick=async()=>{
  if(!confirm("Clear this guide, its source text and your practice notes from this device?"))return;
  try { if(workspaceSaver){workspaceSaver.cancel();await pushRemote("prep",null);} if(key)localStorage.removeItem(key); } catch { status("Could not clear the saved guide on this device.");return; }
  archive=archive.filter(x=>sessionId(x)!==sessionId(draft));
  if(key && !workspaceSaver)try{localStorage.setItem(key+":archive",JSON.stringify(archive));}catch{}
  guide=null;draft={};index=0;fill({});renderShelf();$("source").value="";$("resume-practice").hidden=true;$("practice-status").textContent="";location.hash="materials";
  $("answer").value="";status("Practice cleared.");
};
