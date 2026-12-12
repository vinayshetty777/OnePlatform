import {extractCvDocument,fitToPages} from "/cv-assets/studio-ui.js";
import {readCvUpload} from "/cv-assets/cv-upload-ui.mjs";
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
const heading=form.parentElement.querySelector("h1");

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
async function show(preview){
  if(!preview || rendering)return;
  rendering=true;
  form.hidden=retry.hidden=result.hidden=true;
  heading.textContent="Your tailored résumé";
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
    status.textContent="Saved to your account. Pro unlocks the watermark-free PDF and Word files.";
    result.hidden=false;
    byId("preview-upgrade").hidden=false;
  }catch{
    fail();
  }finally{rendering=false;}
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
    await show(result.preview);
    heading.scrollIntoView({block:"start"});
  }catch(error){status.textContent=error.message;}finally{button.disabled=false;}
};
fetch("/api/resume-preview").then(r=>r.ok?r.json():{}).then(result=>show(result.preview)).catch(()=>{});
