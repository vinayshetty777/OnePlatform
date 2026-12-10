import {extractCvText} from "/cv-assets/studio-ui.js";
import {renderResumeHtml} from "/cv-assets/studio-core.js";
const form=document.querySelector("#preview-build");
const status=document.querySelector("#preview-message");
function show(doc){
  if(!doc)return;
  form.hidden=true;
  document.querySelector("#free-result").innerHTML=renderResumeHtml(doc);
  document.querySelector("#preview-upgrade").hidden=false;
  status.textContent="Your tailored preview is saved.";
}
form.onsubmit=async event=>{
  event.preventDefault();
  const button=form.querySelector("button");
  button.disabled=true;
  try{
    status.textContent="Building your preview…";
    const cvText=await extractCvText(form.querySelector("input[type=file]").files[0]);
    const response=await fetch("/api/resume-preview",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({cvText,url:form.elements.url.value,jobText:form.elements.job.value.trim()})});
    const result=await response.json();
    if(!response.ok)throw Error(result.error);
    show(result.document);
  }catch(error){status.textContent=error.message;}finally{button.disabled=false;}
};
fetch("/api/resume-preview").then(r=>r.ok?r.json():{}).then(result=>show(result.document)).catch(()=>{});
