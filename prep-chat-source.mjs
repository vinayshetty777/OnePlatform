import {extractCvText} from "/cv-assets/studio-ui.js";
import {migrateResume,postingTitle,postingCompany,resumeText} from "/cv-assets/studio-core.js";
import {projectPosting,POSTING_LIMIT} from "./posting-context.mjs";

const $=id=>document.getElementById("chat-"+id);
const buttons=()=>document.querySelectorAll("#prep-chat [data-mode]");
const empty=()=>({role:"",company:"",resume:"",job:"",project:"",practice:"",letter:""});

function application(item,row){
  const doc=item.document && migrateResume(item.document);
  const filled=doc && (doc.summary || doc.sections.some(s=>s.items?.length || s.text?.trim()));
  const resume=filled?resumeText(doc):item.cv || doc?.sourceCv || "";
  const posting=projectPosting(item);
  const job=posting.description || doc?.builtFor || "";
  return {...empty(),project:row.project,resume:resume.slice(0,30000),job:job.slice(0,POSTING_LIMIT),
    role:posting.title || postingTitle(job) || row.title,company:posting.company || row.company || postingCompany(job)};
}

export function chatSource(headers,session,changed){
  const picker=$("project"),notice=$("source-status");
  const link=$("job-link"),read=$("read"),job=$("job");
  let importedLink="";
  const pendingLink=()=>Boolean(link.value.trim() && link.value.trim()!==importedLink);
  let mode="session",rows=[],data=empty(),version=0,loading=false,sessionKey="";
  const setNotice=s=>{notice.textContent=s;};
  const get=()=>({...data,role:$("role").value.trim(),company:$("company").value.trim()});
  function resetFields(next){
    data={...empty(),...next};
    $("role").value=(data.role || "").slice(0,140);
    $("company").value=(data.company || "").slice(0,140);
    changed(true);
  }
  function sync(){
    if(mode!=="session")return;
    const value=session(),key=JSON.stringify(value);
    if(key===sessionKey)return;
    sessionKey=key;
    resetFields({...value,role:value.role || postingTitle(value.job),company:value.company || postingCompany(value.job)});
  }
  async function getSaved(url){
    const res=await fetch(url,{headers,cache:"no-store"});
    if(!res.ok)throw Error(res.status===409?"Your account changed. Reload this page.":"Couldn’t load your application. Select it again.");
    return res.json();
  }
  async function loadSaved(list=false){
    const id=++version;
    loading=true;
    resetFields(empty());
    setNotice(list?"Loading applications…":"Loading your materials…");
    try{
      if(list){
        const result=await getSaved("/api/applications");
        if(id!==version)return;
        rows=result.applications;
        picker.replaceChildren(new Option("Select a saved application",""),...rows.map((row,i)=>
          new Option([row.title,row.company,row.status,row.appliedOn].filter(Boolean).join(" · "),String(i))));
        setNotice(rows.length?"":"No applications saved yet. Choose Résumé & JD to start.");
        return;
      }
      const row=rows[picker.value];
      if(!row){setNotice("");return;}
      let selected;
      if(row.project){
        const item=await getSaved("/api/resume-projects?"+new URLSearchParams({name:row.project}));
        if(id!==version)return;
        selected=application(item,row);
      }else{
        const {document:letter,updatedAt}=await getSaved("/api/studio/cover");
        if(id!==version)return;
        if(!letter || updatedAt!==row.updatedAt)throw Error("Your cover letter changed. Refresh the application list.");
        selected={...empty(),role:row.title,company:row.company,job:(letter.sourceJob || "").slice(0,POSTING_LIMIT),
          letter:(letter.paragraphs || []).filter(p=>typeof p==="string").join("\n").slice(0,5000)};
      }
      resetFields(selected);
      setNotice("Application loaded. Choose below whether to include its materials.");
    }catch(error){
      if(id===version){picker.value="";setNotice(error.message);}
    }finally{
      if(id===version){loading=false;changed(false);}
    }
  }
  function select(next){
    version++;mode=next;loading=false;sessionKey="";rows=[];picker.replaceChildren();setNotice("");
    for(const button of buttons())button.setAttribute("aria-pressed",String(button.dataset.mode===mode));
    $("upload").hidden=mode!=="upload";$("saved").hidden=mode!=="saved";
    for(const name of ["cv-file","resume","job"])$(name).value="";
    importedLink=link.value="";read.disabled=true;
    if(mode==="session")sync();
    else if(mode==="saved")loadSaved(true);
    else resetFields(empty());
  }
  for(const button of buttons())button.onclick=()=>{
    if(mode!==button.dataset.mode || mode==="saved")select(button.dataset.mode);
  };
  picker.onchange=()=>loadSaved();
  for(const field of ["role","company"])$(field).oninput=()=>changed(false);
  function updateText(field,posting={}){
    data[field]=$(field).value.trim();
    if(field==="job"){
      const title=postingTitle(data.job,posting.title),company=posting.company || postingCompany(data.job);
      for(const [name,value] of [["role",title],["company",company]]){
        if(posting.text || !$(name).value || $(name).value===data[name])$(name).value=(value || "").slice(0,140);
        data[name]=(value || "").slice(0,140);
      }
    }
    changed(true);
  }
  job.oninput=()=>{
    link.value=importedLink="";read.disabled=true;
    setNotice("");updateText("job");
  };
  link.oninput=()=>{read.disabled=!pendingLink();setNotice("");};
  link.onkeydown=e=>{
    if(e.key==="Enter" && !e.isComposing){e.preventDefault();read.click();}
  };
  read.onclick=async()=>{
    if(loading || !pendingLink())return;
    const url=link.value.trim(),id=++version;
    loading=true;changed(false);setNotice("Reading the job posting…");
    try{
      const res=await fetch("/api/job-text",{method:"POST",headers,body:JSON.stringify({url}),signal:AbortSignal.timeout(20000)});
      const posting=await res.json();
      if(id!==version)return;
      if(!res.ok || !posting.text?.trim()){
        setNotice(res.status===409?"Your account changed. Reload this page.":"Couldn’t read this posting. Check the public link or paste the job description.");
        return;
      }
      importedLink=url;read.disabled=true;
      job.value=posting.text.trim().slice(0,POSTING_LIMIT);
      updateText("job",posting);
      setNotice(posting.truncated?"Imported the first 24,000 characters. Review the description before sending.":"Job description loaded. Review the role and company below.");
    }catch{
      if(id===version)setNotice("Couldn’t read the link. Try again or paste the job description.");
    }finally{
      if(id===version){loading=false;changed(false);}
    }
  };
  {
    const fileInput=$("cv-file"),box=$("resume"),field="resume";
    box.oninput=()=>{fileInput.value="";setNotice("");updateText(field);};
    fileInput.onchange=async()=>{
      const file=fileInput.files[0];
      if(!file)return;
      const id=++version;
      loading=true;
      box.value="";updateText(field);
      setNotice("Reading "+file.name+"…");
      try{
        const text=(await extractCvText(file)).trim();
        if(id!==version)return;
        if(text.length<10)throw Error();
        box.value=text.slice(0,box.maxLength);
        updateText(field);
        setNotice(text.length>box.maxLength?"Only the first "+box.maxLength+" characters fit. Review the text before sending.":"Loaded "+file.name+". Review the details below.");
      }catch{
        if(id===version){
          fileInput.value="";
          setNotice("Couldn’t read this file. Paste the text or use a text-based PDF, DOCX or TXT up to 5 MB.");
        }
      }finally{
        if(id===version){loading=false;changed(false);}
      }
    };
  }
  return {get,sync,pendingLink,reset:()=>select("session"),busy:()=>loading,
    needsSelection:()=>mode==="saved" && !data.project && !data.letter,
    suggestSource:()=>mode==="upload"?$("resume"):mode==="saved"?picker:document.querySelector("#prep-chat [data-mode=saved]")};
}
