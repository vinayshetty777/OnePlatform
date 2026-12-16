import {searchablePdf} from "/cv-assets/unicode-pdf.mjs";
import {paginate,loadPdfLibrary,capturePdfPage} from "/cv-assets/cv-pages.js";
// The standard serif layouts need only text, rules and bullets. Use the
// browser's final line breaks and word boxes, including on continuation pages.
// Keep the browser renderer for other scripts, custom fonts, photos and artwork.
async function typesetPages(pages,paper){
  const {PDFDocument,PDFString,StandardFonts}=window.PDFLib;
  if(!pages.every(page=>page.querySelector(".fmt-centred,.fmt-split") &&
      !page.querySelector("img,svg,.selected-font,.selected-accent,[dir=rtl]")))return;
  const doc=await PDFDocument.create();
  const fonts=await Promise.all([StandardFonts.TimesRoman,StandardFonts.TimesRomanBold,
    StandardFonts.TimesRomanItalic,StandardFonts.TimesRomanBoldItalic].map(name=>doc.embedFont(name)));
  const supported=new Set(fonts[0].getCharacterSet());
  const metrics=document.createElement("canvas").getContext("2d");
  const [width,height]=paper==="letter"?[612,792]:[595.28,841.89];
  for(const sheet of pages){
    const bounds=sheet.getBoundingClientRect(),sx=width/bounds.width,sy=height/bounds.height;
    const target=doc.addPage([width,height]),ops=[];
    const names=fonts.map(font=>target.node.newFontDictionary(font.name,font.ref).toString());
    const left=x=>(x-bounds.x)*sx,top=y=>height-(y-bounds.y)*sy;
    const number=n=>Number(n.toFixed(3));
    const rule=(x,y,w,stroke,color)=>ops.push(color+" rg "+[x,y,w,stroke].map(number).join(" ")+" re f");
    const source=sheet.ownerDocument,win=source.defaultView;
    const range=source.createRange(),walker=source.createTreeWalker(sheet,NodeFilter.SHOW_TEXT);
    const marked=new Set();
    while(walker.nextNode()){
      const node=walker.currentNode,el=node.parentElement;
      if(!node.data.trim() || !el.closest(".fmt"))continue;
      const style=win.getComputedStyle(el);
      if(!/^"?Times New Roman"?($|,)/i.test(style.fontFamily))return;
      const pixels=parseFloat(style.fontSize),size=number(pixels*sy);
      const index=(Number(style.fontWeight)>=600?1:0)+(style.fontStyle==="italic"?2:0);
      const font=fonts[index],color=style.color.match(/\d+/g).slice(0,3).map(n=>number(n/255)).join(" ");
      metrics.font=style.fontStyle+" "+style.fontWeight+" "+pixels+"px "+style.fontFamily;
      const m=metrics.measureText("Hg");
      if(!Number.isFinite(m.fontBoundingBoxAscent))return;
      const baseline=(m.fontBoundingBoxAscent-m.fontBoundingBoxDescent)/2;
      const item=el.closest("li");
      const underline=el.closest("a,.fptitle");
      for(const token of node.data.matchAll(/\S+/gu)){
        let start=token.index;
        const end=start+token[0].length;
        while(start<end){
          range.setStart(node,start);range.setEnd(node,end);
          let box=range.getBoundingClientRect(),stop=end;
          // Very long URLs and identifiers can wrap inside a single word.
          if(range.getClientRects().length>1){
            stop=start+1;
            range.setEnd(node,stop);
            box=range.getBoundingClientRect();
            while(stop<end){
              range.setEnd(node,stop+1);
              if(range.getClientRects().length>1)break;
              box=range.getBoundingClientRect();stop++;
            }
          }
          let text=node.data.slice(start,stop);start=stop;
          if(!box.width || !box.height)continue;
          if(style.textTransform==="uppercase")text=text.toUpperCase();
          if([...text].some(c=>!supported.has(c.codePointAt(0))))return;
          const natural=[...text].reduce((n,c)=>n+font.widthOfTextAtSize(c,size),0);
          const x=left(box.left),y=top(box.top+box.height/2+baseline),w=box.width*sx;
          if(!natural || w/natural<.55 || w/natural>1.85)return;
          if(item && !marked.has(item)){
            marked.add(item);
            const before=win.getComputedStyle(item,"::before");
            if(before.content.includes("•")){
              const bx=left(item.getBoundingClientRect().left+parseFloat(before.left));
              target.drawCircle({x:bx+size*.17,y:y+size*.32,size:size*.11});
            }
          }
          ops.push("BT "+color+" rg "+names[index]+" "+size+" Tf "+number(w/natural*100)+" Tz "+
            number(x)+" "+number(y)+" Td "+font.encodeText(text).toString()+" Tj ET");
          if(underline)rule(x,y-size*.19,w,size*.065,color);
        }
      }
    }
    if(!ops.length)return;
    for(const element of sheet.querySelectorAll(".frule,h2")){
      const r=element.getBoundingClientRect();
      rule(left(r.left),top(element.matches(".frule")?r.top:r.bottom),r.width*sx,.65,".6 .6 .6");
    }
    for(const link of sheet.querySelectorAll("a[href]")){
      if(!/^(https?:|mailto:|tel:)/i.test(link.href))continue;
      for(const box of link.getClientRects()){
        const annotation=doc.context.obj({Type:"Annot",Subtype:"Link",Border:[0,0,0],
          Rect:[left(box.left),top(box.bottom),left(box.right),top(box.top)],
          A:{Type:"Action",S:"URI",URI:PDFString.of(link.href)}});
        target.node.addAnnot(doc.context.register(annotation));
      }
    }
    target.node.addContentStream(doc.context.register(doc.context.flateStream(ops.join("\n"))));
  }
  return doc.save();
}

function savePdf(bytes,title){
  const href=URL.createObjectURL(new Blob([bytes],{type:"application/pdf"}));
  const link=document.createElement("a");link.href=href;link.download=title+".pdf";
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(href),30000);
}
export async function requireProExport(){
  const response=await fetch("/api/plan",{cache:"no-store"});
  if(!response.ok || (await response.json()).plan!=="pro")
    throw Error("Downloads require an active Pro pass. Sign in or renew your pass to download.");
}
// Feed lossless RGB directly into a PDF image stream. Small strips keep
// memory bounded on phones and avoid decoding and re-encoding a 14 MP PNG.
async function compressPage(canvas){
  const {width,height}=canvas,ctx=canvas.getContext("2d");
  const stream=new ReadableStream({
    start(){this.row=0;},
    pull(controller){
      const count=Math.min(64,height-this.row);
      const {data}=ctx.getImageData(0,this.row,width,count);
      const rgb=new Uint8Array(width*count*3);
      for(let i=0,j=0;i<data.length;i+=4){
        rgb[j++]=data[i];rgb[j++]=data[i+1];rgb[j++]=data[i+2];
      }
      controller.enqueue(rgb);
      this.row+=count;
      if(this.row===height)controller.close();
    }
  });
  const compressed=stream.pipeThrough(new CompressionStream("deflate"));
  const bytes=new Uint8Array(await new Response(compressed).arrayBuffer());
  return {width,height,bytes};
}

export async function downloadDocumentPdf(markup,paper,title){
  await requireProExport();
  const frame=document.createElement("iframe");
  frame.className="length-measure";frame.setAttribute("aria-hidden","true");document.body.append(frame);
  try{
    await Promise.all([loadPdfLibrary("pdf-lib"),paginate(frame,markup,paper,title)]);
    const pages=[...frame.contentDocument.querySelectorAll(".pagedjs_page")];
    if(!pages.length)throw Error("No pages were generated.");
    const vector=await typesetPages(pages,paper).catch(()=>null);
    if(vector)return savePdf(vector,title);
    await loadPdfLibrary("jspdf");
    const pdf=new window.jspdf.jsPDF({unit:"pt",format:paper==="letter"?"letter":"a4",compress:true});
    const textPages=[],images=[];
    const w=pdf.internal.pageSize.getWidth(),height=pdf.internal.pageSize.getHeight();
    for(const [index,page] of pages.entries()){
      if(index)pdf.addPage();
      const bounds=page.getBoundingClientRect(),scale=w/bounds.width;
      if(page.querySelector(".ats-pair")){
        // A4 at 4x is 14.3 megapixels (384 dpi). Keep a 288 dpi fallback.
        for(const scale of [4,3]){
          let canvas;
          try{
            canvas=await capturePdfPage(page,{scale});
            if(typeof CompressionStream==="function" && scale===4)images[index]=await compressPage(canvas);
            else pdf.addImage(canvas,"PNG",0,0,w,height);
            break;
          }catch(error){if(scale===3)throw error;}
          finally{if(canvas)canvas.width=0;}
        }
      }else{
        const canvas=await capturePdfPage(page,{scale:3});
        pdf.addImage(canvas,"PNG",0,0,w,height);
        canvas.width=0;
      }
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
    const bytes=await searchablePdf(window.PDFLib,pdf.output("arraybuffer"),textPages,images);
    savePdf(bytes,title);
  }finally{frame.remove();}
}
