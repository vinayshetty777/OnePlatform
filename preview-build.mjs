import {extractCvDocument} from "/cv-assets/studio-ui.js";
import {readCvUpload} from "/cv-assets/cv-upload-ui.mjs";
import {renderResumeHtml} from "/cv-assets/studio-core.js";
import {paginate} from "/cv-assets/cv-pages.js";
const form=document.querySelector("#preview-build");
const status=document.querySelector("#preview-message");
const input=form.querySelector("input[type=file]");
let reading=null;
input.onchange=()=>{
  reading=readCvUpload(input,input.files[0],extractCvDocument);
  reading.catch(()=>{}); // The shared dropzone reports the parse failure.
};
// The résumé template rules live in studio.css. paginate() copies them into the page frame,
// so the sheet is loaded with media="not all": readable, but never applied to this page.
let templateStyles=null;
function loadTemplateStyles(){
  templateStyles??=new Promise((resolve,reject)=>{
    const link=document.createElement("link");
    link.rel="stylesheet";link.href="/cv-assets/studio.css";link.media="not all";
    link.onload=resolve;link.onerror=()=>reject(Error("Could not load the résumé template."));
    document.head.append(link);
  });
  return templateStyles;
}
// Shrink the pages to the column width, as a PDF viewer does, and grow the frame to show every page.
function fitFrame(frame){
  const doc=frame.contentDocument, page=doc?.querySelector(".pagedjs_page");
  if(!page)return;
  doc.body.style.zoom="";
  const scale=Math.min(1,frame.clientWidth/(page.offsetWidth+28));
  doc.body.style.zoom=String(scale);
  // Measure the pages, not the document: the document is never shorter than the frame itself.
  frame.style.height=Math.ceil(doc.body.getBoundingClientRect().bottom)+"px";
}
async function show(doc){
  if(!doc)return;
  form.hidden=true;
  const result=document.querySelector("#free-result");
  document.querySelector("#preview-upgrade").hidden=false;
  status.textContent="Preparing your résumé pages…";
  const markup=renderResumeHtml(doc);
  const frame=document.createElement("iframe");
  frame.className="free-result-pages";
  frame.title="Tailored résumé pages";
  result.replaceChildren(frame);
  result.classList.add("paged");
  try{
    await loadTemplateStyles();
    const {pages}=await paginate(frame,markup,doc.settings?.paper,(doc.personal?.name||"Résumé")+" - Resume");
    fitFrame(frame);
    let width=frame.clientWidth;
    new ResizeObserver(()=>{if(frame.clientWidth!==width){width=frame.clientWidth;fitFrame(frame);}}).observe(result);
    status.textContent="Your tailored preview is saved. "+pages+(pages===1?" page":" pages")+", "+(doc.settings?.paper==="letter"?"US Letter":"A4")+".";
  }catch(error){
    // Fall back to the formatted résumé on this page if the page preview cannot load.
    result.classList.remove("paged");
    result.innerHTML=markup;
    status.textContent="Your tailored preview is saved.";
  }
}
form.onsubmit=async event=>{
  event.preventDefault();
  const button=form.querySelector("button[type=submit]");
  button.disabled=true;
  try{
    status.textContent="Building your preview…";
    const {text:cvText}=await (reading || readCvUpload(input,input.files[0],extractCvDocument));
    const response=await fetch("/api/resume-preview",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({cvText,url:form.elements.url.value,jobText:form.elements.job.value.trim()})});
    const result=await response.json();
    if(!response.ok)throw Error(result.error);
    show(result.document);
  }catch(error){status.textContent=error.message;}finally{button.disabled=false;}
};
fetch("/api/resume-preview").then(r=>r.ok?r.json():{}).then(result=>show(result.document)).catch(()=>{});
