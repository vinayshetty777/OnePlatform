import {searchablePdf} from "/cv-assets/unicode-pdf.mjs";
import {paginate} from "/cv-assets/cv-pages.js";
const pdfLibraries=new Map();
function loadPdfLibrary(name){
  if(!pdfLibraries.has(name)){
    const loaded=new Promise((resolve,reject)=>{
      const script=document.createElement("script");
      script.src="/cv-assets/"+name+".js";
      script.onload=resolve;
      script.onerror=()=>reject(Error("Could not load the PDF tools. Try again."));
      document.head.append(script);
    }).catch(error=>{pdfLibraries.delete(name);throw error;});
    pdfLibraries.set(name,loaded);
  }
  return pdfLibraries.get(name);
}
export async function downloadDocumentPdf(markup,paper,title){
  const frame=document.createElement("iframe");
  frame.className="length-measure";frame.setAttribute("aria-hidden","true");document.body.append(frame);
  try{
    await Promise.all([loadPdfLibrary("jspdf"),loadPdfLibrary("pdf-lib"),loadPdfLibrary("html2canvas"),paginate(frame,markup,paper,title)]);
    const pdf=new window.jspdf.jsPDF({unit:"pt",format:paper==="letter"?"letter":"a4",compress:true});
    const textPages=[];
    const pages=[...frame.contentDocument.querySelectorAll(".pagedjs_page")];
    const w=pdf.internal.pageSize.getWidth(),height=pdf.internal.pageSize.getHeight();
    for(const [index,page] of pages.entries()){
      if(index)pdf.addPage();
      const bounds=page.getBoundingClientRect(),scale=w/bounds.width;
      const canvas=await window.html2canvas(page,{backgroundColor:"#ffffff",scale:2,logging:false});
      pdf.addImage(canvas,"PNG",0,0,w,height);
      canvas.width=0;
      const lines=[];textPages.push(lines);
      const walker=frame.contentDocument.createTreeWalker(page,NodeFilter.SHOW_TEXT);
      const range=frame.contentDocument.createRange();
      const rows=new Map();
      const graphemes=new Intl.Segmenter(undefined,{granularity:"grapheme"});
      while(walker.nextNode()){
        const node=walker.currentNode;
        if(!node.textContent.trim())continue;
        const style=frame.contentWindow.getComputedStyle(node.parentElement);
        const size=parseFloat(style.fontSize)*scale;
        for(const {segment,index} of graphemes.segment(node.textContent)){
          range.setStart(node,index);range.setEnd(node,index+segment.length);
          const box=range.getBoundingClientRect();
          if(!box.width || !box.height)continue;
          const baseline=Math.round((box.bottom-bounds.top)*scale/3)*3;
          const row=rows.get(baseline) || {text:"",left:Infinity,right:-Infinity,edge:null,size};
          const distance=style.direction==="rtl"?row.edge-box.right:box.left-row.edge;
          if(row.edge!==null && distance>size/scale*.18 && !/\s$/.test(row.text) && !/^\s/.test(segment))row.text+=" ";
          row.text+=segment;
          row.left=Math.min(row.left,box.left);row.right=Math.max(row.right,box.right);
          row.edge=style.direction==="rtl"?box.left:box.right;
          rows.set(baseline,row);
        }
      }
      for(const [baseline,row] of [...rows].sort(([a],[b])=>a-b)){
        const text=row.text.replace(/\s+/gu," ").trim();
        if(text)lines.push({text,x:(row.left-bounds.left)*scale,y:height-baseline,width:(row.right-row.left)*scale,size:row.size});
      }
      for(const link of page.querySelectorAll("a[href]")){
        const box=link.getBoundingClientRect();
        pdf.link((box.left-bounds.left)*scale,(box.top-bounds.top)*scale,box.width*scale,box.height*scale,{url:link.href});
      }
    }
    const bytes=await searchablePdf(window.PDFLib,pdf.output("arraybuffer"),textPages);
    const href=URL.createObjectURL(new Blob([bytes],{type:"application/pdf"}));
    const link=document.createElement("a");link.href=href;link.download=title+".pdf";
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(href),30000);
  }finally{frame.remove();}
}
