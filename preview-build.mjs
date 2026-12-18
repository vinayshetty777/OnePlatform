import {createResumeReferral,extractCvDocument,fitToPages} from "/cv-assets/studio-ui.js";
import {takeAtsInput} from "/cv-assets/ats-handoff.js";
import {readCvUpload,showCvUpload} from "/cv-assets/cv-upload-ui.mjs";
import {RESUME_TEMPLATES} from "/cv-assets/studio-core.js";
import {capturePdfPage,documentStyles,loadPdfLibrary,paginate} from "/cv-assets/cv-pages.js";
const form=document.querySelector("#preview-build");
const status=document.querySelector("#preview-message");
const input=form.querySelector("input[type=file]");
let reading=null;
input.onchange=()=>{
  reading=readCvUpload(input,input.files[0],extractCvDocument);
  reading.catch(()=>{}); // The shared dropzone reports the parse failure.
};
const byId=id=>document.getElementById(id);
const result=byId("free-result");
const view=byId("preview-viewport");
const retry=byId("preview-retry");
const limit=byId("preview-limit");
const heading=form.parentElement.querySelector("h1");
const initial=byId("preview-template"),change=byId("preview-change-template");
const link=byId("preview-url"),job=byId("preview-job"),read=byId("preview-fetch");
const note=byId("preview-import-status"),build=form.querySelector("button[type=submit]");
let imported=null;
function normalizeLink(){
  const value=link.value.trim();
  if(/^[\w-]+(?:\.[\w-]+)+\//.test(value))link.value="https://"+value;
}
link.onchange=normalizeLink;
job.addEventListener("input",()=>{
  if(!job.value.trim()){
    imported=null;
    note.textContent="";
  }
});
link.oninput=()=>{
  note.textContent="";
  if(!link.value.trim())imported=null;
  else if(imported && link.value.trim()!==imported.url)
    note.textContent="The link changed. Fetch the new description or clear the link to keep the current text.";
};
link.onkeydown=event=>{
  if(event.key==="Enter"){event.preventDefault();read.click();}
};
async function fetchDescription(){
  normalizeLink();
  const url=link.value.trim();
  if(!url || !link.validity.valid){
    note.textContent="Enter a public job link or paste the description below.";
    link.focus();
    return false;
  }
  link.readOnly=job.readOnly=read.disabled=build.disabled=true;
  read.textContent="Fetching…";
  note.textContent="Reading the job posting…";
  status.textContent="";
  try{
    const response=await fetch("/api/ats-job-text",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({url}),signal:AbortSignal.timeout(20000)});
    const data=await response.json();
    if(!response.ok || !data.text?.trim()){
      note.textContent=data.error || "Couldn’t read this link. Paste the description below.";
      return false;
    }
    job.value=data.text.trim();
    job.scrollTop=0;
    imported={url,company:data.company};
    note.textContent=data.truncated?"Imported the first part of this long posting. Review the text below.":
      "Description imported. You can edit it before building.";
    return true;
  }catch{
    note.textContent="Couldn’t read this link. Try again or paste the description below.";
    return false;
  }finally{
    link.readOnly=job.readOnly=read.disabled=build.disabled=false;
    read.textContent="Fetch description";
  }
}
read.onclick=fetchDescription;
for(const {name,id} of RESUME_TEMPLATES){
  initial.add(new Option(name,id));
  change.add(new Option(name,id));
}
let displayed,activePdf;
change.onchange=async()=>{
  if(rendering || change.disabled)return;
  change.disabled=true;
  try{
    const response=await fetch("/api/resume-preview?layout=1",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({template:change.value})});
    if(!response.ok)throw Error();
    await show((await response.json()).preview);
  }catch{
    change.value=displayed;
    status.textContent="Couldn’t change your template. Try again.";
  }finally{change.disabled=false;}
};

// Measure at print width with the editor stylesheet isolated from the marketing page.
async function layout(frame,{markup,settings}){
  const loaded=new Promise(resolve=>frame.onload=resolve);
  frame.srcdoc='<html><head><link rel="stylesheet" href="/cv-assets/studio.css"></head><body><article class="sheet"></article></body></html>';
  document.body.append(frame);
  await loaded;
  frame.onload=null;
  const doc=frame.contentDocument,css=documentStyles(doc);
  if(!css)throw Error("Missing print styles");
  const sheet=doc.querySelector(".sheet"),paper=settings.paper;
  sheet.classList.toggle("letter",paper==="letter");
  const template=doc.createElement("template");
  template.innerHTML=markup;
  const blocks=template.content.querySelectorAll(".doc");
  const target=settings.pages===1?1:2;
  fitToPages({sheet,settings,paper,target,minPages:target===2?1.5:0.8,
    render:({size,leading})=>{
      for(const block of blocks){
        block.style.fontSize=size+"pt";
        block.style.lineHeight=leading;
      }
      return template.innerHTML;
    }});
  await paginate(frame,sheet.innerHTML,paper,"Résumé preview",css);
}

// The free PDF only contains marked page images. Never create a URL or open
// the browser PDF viewer, which exposes save/print even with its toolbar hidden.
async function previewPdf(preview){
  const frame=document.createElement("iframe");
  frame.className="preview-measure";
  frame.setAttribute("aria-hidden","true");
  frame.tabIndex=-1;
  try{
    await Promise.all([loadPdfLibrary("jspdf"),layout(frame,preview)]);
    const pdf=new window.jspdf.jsPDF({unit:"pt",format:preview.settings.paper==="letter"?"letter":"a4",compress:true});
    const pages=frame.contentDocument.querySelectorAll(".pagedjs_page");
    if(!pages.length)throw Error("No pages");
    const text=[];
    for(const [index,page] of pages.entries()){
      text.push(page.innerText);
      const canvas=await capturePdfPage(page);
      const ctx=canvas.getContext("2d");
      // Place the watermark in output pixels, independent of the capture scale.
      ctx.setTransform(1,0,0,1,canvas.width/2,canvas.height/2);
      ctx.rotate(-Math.PI/6);
      ctx.textAlign="center";
      ctx.font="600 "+Math.round(canvas.width*.055)+"px Arial";
      ctx.fillStyle="rgba(40,40,40,.085)";
      ctx.fillText("One Platform  /  Preview",0,0);
      if(index)pdf.addPage();
      pdf.addImage(canvas,"PNG",0,0,pdf.internal.pageSize.getWidth(),pdf.internal.pageSize.getHeight());
      canvas.width=0;
    }
    return {data:pdf.output("arraybuffer"),text};
  }finally{frame.remove();}
}

let rendering=false;
async function show(preview,existing=false){
  if(!preview || rendering)return;
  rendering=true;
  change.value=displayed=preview.settings.template;
  activePdf?.destroy();
  activePdf=null;
  form.hidden=retry.hidden=result.hidden=true;
  if(existing)limit.hidden=false;
  heading.textContent=limit.hidden?"Your tailored résumé":"Your saved résumé preview";
  form.closest(".free-preview-layout").classList.add("has-preview");
  status.textContent="Preparing your PDF preview…";
  let task;
  const fail=()=>{
    task?.destroy();
    result.hidden=true;
    view.replaceChildren();
    status.textContent="Your résumé is saved. The PDF preview couldn’t load.";
    retry.hidden=false;
    retry.onclick=()=>show(preview);
  };
  try{
    const [pdfjs,{data,text}]=await Promise.all([import("/cv-assets/pdf.js"),previewPdf(preview)]);
    pdfjs.GlobalWorkerOptions.workerSrc="/cv-assets/pdf-worker.js";
    task=pdfjs.getDocument({data,isEvalSupported:false,useWasm:false});
    const pdf=await task.promise;
    let current=0;
    const prev=byId("preview-prev"),next=byId("preview-next"),zoom=byId("preview-zoom");
    async function paint(number){
      prev.disabled=next.disabled=true;
      const page=await pdf.getPage(number);
      const viewport=page.getViewport({scale:8/3});
      const canvas=document.createElement("canvas");
      canvas.width=Math.ceil(viewport.width);
      canvas.height=Math.ceil(viewport.height);
      canvas.setAttribute("role","img");
      canvas.setAttribute("aria-label",text[number-1]);
      await page.render({canvasContext:canvas.getContext("2d"),viewport}).promise;
      page.cleanup();
      view.replaceChildren(canvas);
      view.scrollLeft=0;
      current=number;
      byId("preview-count").textContent="Page "+current+" of "+pdf.numPages;
      prev.disabled=current===1;
      next.disabled=current===pdf.numPages;
    }
    prev.onclick=()=>paint(current-1).catch(fail);
    next.onclick=()=>paint(current+1).catch(fail);
    zoom.onchange=()=>view.style.setProperty("--zoom",zoom.value+"%");
    zoom.onchange();
    view.oncontextmenu=event=>event.preventDefault();
    await paint(1);
    activePdf=task;
    status.textContent=limit.hidden?"Saved to your account. Pro unlocks the watermark-free PDF and Word files.":"";
    result.hidden=false;
    byId("preview-upgrade").hidden=false;
    // A saved preview, a template change or a retry must not repeat the offer.
    if(limit.hidden && !result.querySelector(".resume-referral")){
      document.querySelector(".op-header")?.accountReady?.then(account=>{
        const referral=createResumeReferral(account?.storageKey);
        if(referral)result.append(referral);
      });
    }
  }catch{
    fail();
  }finally{rendering=false;}
}
form.onsubmit=async event=>{
  event.preventDefault();
  if(build.matches(":disabled"))return;
  if(link.value && imported && imported.url!==link.value.trim() && job.value.trim()){
    note.textContent="Fetch the new description or clear the link to use the current text.";
    read.focus();
    return;
  }
  if(link.value && !job.value.trim() && !await fetchDescription())return;
  const fields=form.querySelectorAll("fieldset");
  fields.forEach(field=>field.disabled=true);
  try{
    status.textContent="Building your preview…";
    const {text:cvText}=await (reading || readCvUpload(input,input.files[0],extractCvDocument));
    const response=await fetch("/api/resume-preview",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({cvText,template:initial.value,jobText:job.value.trim(),company:imported?.company})});
    const result=await response.json();
    const used=response.status===409 && result.code==="free_preview_used" && result.preview;
    if(!response.ok && !used)throw Error(result.error);
    await show(result.preview,Boolean(used));
    heading.scrollIntoView({block:"start"});
  }catch(error){status.textContent=error.message;}finally{fields.forEach(field=>field.disabled=false);}
};
async function loadPreview(){
  try{
    const response=await fetch("/api/resume-preview",{cache:"no-store",signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw Error();
    const data=await response.json();
    const source=new URLSearchParams(location.search).get("from");
    const fromCheck=source==="ats" || source==="jobs";
    const account=fromCheck && await document.querySelector(".op-header")?.accountReady;
    const checked=fromCheck && takeAtsInput(account?.storageKey);
    if(data.preview)return show(data.preview,true);
    if(checked){
      input.required=false;
      reading=Promise.resolve({text:checked.text});
      showCvUpload(input,checked.name || "Checked résumé",source==="jobs"?"Ready from AI Job Search":"Ready from ATS Check");
      job.value=checked.job;
      if(checked.url && checked.job){
        link.value=checked.url;imported={url:checked.url};
      }
      note.textContent=checked.job?"Review the description before building.":"Add a job description or fetch a link to build your preview.";
    }
    status.textContent="";
  }catch{
    status.textContent="Couldn’t check your saved preview. If you already built one, we’ll show it when you submit.";
  }
  form.hidden=false;
}
loadPreview();
