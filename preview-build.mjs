import {extractCvDocument} from "/cv-assets/studio-ui.js";
import {readCvUpload} from "/cv-assets/cv-upload-ui.mjs";
import {renderResumeHtml} from "/cv-assets/studio-core.js";
const form=document.querySelector("#preview-build");
const status=document.querySelector("#preview-message");
const input=form.querySelector("input[type=file]");
let reading=null;
input.onchange=()=>{
  reading=readCvUpload(input,input.files[0],extractCvDocument);
  reading.catch(()=>{}); // The shared dropzone reports the parse failure.
};
function show(doc){
  if(!doc)return;
  form.hidden=true;
  document.querySelector("#free-result").innerHTML=renderResumeHtml(doc);
  document.querySelector("#preview-upgrade").hidden=false;
  status.textContent="Your tailored preview is saved.";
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
