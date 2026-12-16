const pdfLibraries=new Map();
export function loadPdfLibrary(name){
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

// Let the browser paint the paginated document in one pass. Drawing individual
// words with fillText loses kerning, ligatures, justification and font fallbacks.
async function paintPage(page,scale,nativeSize=false){
  const doc=page.ownerDocument;
  const {width,height}=page.getBoundingClientRect();
  const canvas=document.createElement("canvas");
  canvas.width=Math.round(width*scale);
  canvas.height=Math.round(height*scale);
  const namespace="http://www.w3.org/2000/svg";
  const svg=document.createElementNS(namespace,"svg");
  // Some mobile engines scale the SVG viewport but leave the HTML at 1x.
  // Keep the viewport and foreignObject in the same pixel coordinate system.
  const rasterWidth=nativeSize?width:canvas.width,rasterHeight=nativeSize?height:canvas.height;
  svg.setAttribute("width",rasterWidth);
  svg.setAttribute("height",rasterHeight);
  const content=document.createElementNS(namespace,"foreignObject");
  content.setAttribute("width",rasterWidth);
  content.setAttribute("height",rasterHeight);
  const wrapper=document.createElement("div");
  wrapper.lang=doc.documentElement.lang;
  const styles=document.createElement("style");
  // Include Paged.js's generated rules, pseudo-elements and split-page styles.
  styles.textContent=[...doc.styleSheets].flatMap(sheet=>[...sheet.cssRules].map(rule=>rule.cssText)).join("\n")+
    "\n.pagedjs_page{margin:0!important;box-shadow:none!important;background:white}";
  const pages=page.parentElement.cloneNode(false);
  pages.append(page.cloneNode(true));
  wrapper.append(styles,pages);
  wrapper.style.cssText="position:relative;background:white;color:#1f2937;font-family:Arial,sans-serif;"+
    "width:"+width+"px;height:"+height+"px;transform-origin:0 0;"+
    "transform:scale("+rasterWidth/width+","+rasterHeight/height+")";
  // A nonempty image can still be a tiny page in the top-left corner. Check
  // a registration mark in the empty print margin, independent of CV length.
  const mark=document.createElement("div");
  mark.style.cssText="position:absolute;right:2px;bottom:2px;width:6px;height:6px;background:#000";
  wrapper.append(mark);
  content.append(wrapper);
  svg.append(content);
  const image=new Image();
  image.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(new XMLSerializer().serializeToString(svg));
  await image.decode();
  const ctx=canvas.getContext("2d",{alpha:false});
  ctx.fillStyle="#fff";
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  const offset=Math.round(5*scale);
  const pixel=ctx.getImageData(canvas.width-offset,canvas.height-offset,1,1).data;
  if(pixel[0]>64 || pixel[1]>64 || pixel[2]>64){
    canvas.width=0;
    if(!nativeSize)return paintPage(page,scale,true);
    throw Error("Incomplete PDF page capture.");
  }
  ctx.fillRect(canvas.width-offset*2,canvas.height-offset*2,offset*2,offset*2);
  return verifiedPage(canvas);
}

function verifiedPage(canvas){
  // Some engines decode SVG but omit foreignObject, or block canvas readback.
  // Read a small thumbnail so a white page never replaces a visible document.
  const probe=document.createElement("canvas");
  probe.width=120;probe.height=160;
  const sample=probe.getContext("2d");
  sample.fillStyle="white";
  sample.fillRect(0,0,probe.width,probe.height);
  sample.drawImage(canvas,0,0,probe.width,probe.height);
  const pixels=sample.getImageData(0,0,probe.width,probe.height).data;
  if(!pixels.some(value=>value<250)){
    canvas.width=0;
    throw Error("The browser could not paint the PDF page.");
  }
  return canvas;
}

export async function capturePdfPage(page,{scale=2}={}){
  try{
    return await paintPage(page,scale);
  }catch{
    await loadPdfLibrary("html2canvas");
    return verifiedPage(await window.html2canvas(page,{backgroundColor:"#ffffff",scale,logging:false}));
  }
}

export function documentStyles(doc){
  return [...doc.styleSheets].filter(s=>s.href?.endsWith("/studio.css")).flatMap(sheet =>
    [...sheet.cssRules].filter(rule => rule.selectorText && /(?:\.doc\b|\.fmt\b|\.tpl-|\.cover\b|\.ref-|^:root|^\*|^a$|^\[hidden\])/.test(rule.selectorText)).map(r=>r.cssText)).join("\n");
}

export async function paginate(frame, markup, paper, title, css = documentStyles(document)) {
  const loaded = new Promise(resolve => frame.addEventListener("load", resolve, {once:true}));
  frame.srcdoc = '<!doctype html><html><head><meta charset="utf-8"><style>html{-webkit-text-size-adjust:none;text-size-adjust:none}</style></head><body></body></html>';
  await loaded;
  const doc = frame.contentDocument;
  doc.title = title;
  const asset = doc.createElement("script");
  asset.src = "/cv-assets/paged.js";
  await new Promise((resolve,reject) => { asset.onload=resolve; asset.onerror=()=>reject(Error("Could not load the page preview.")); doc.head.append(asset); });
  const source = doc.createElement("article");
  source.innerHTML = markup;
  const certificateFooter=source.querySelector(".certificate-footer");
  certificateFooter?.remove();
  const language=source.querySelector(".doc[lang]")?.lang;
  if (language) doc.documentElement.lang=language;
  // Paged.js treats an inline-styled container without an explicit display value as
  // undisplayed when resolving breaks between siblings. Both résumé parts are blocks.
  for (const part of source.querySelectorAll(":scope > .doc.resume, :scope > .doc.fmt")) part.style.display = "block";
  const pageCss = css + "\n@page {size:"+(paper==="letter"?"letter":"A4")+";margin:15mm 15mm "+(certificateFooter?"25mm":"15mm")+"} body{margin:0;color:#1f2937;font-family:Arial,sans-serif} .doc{overflow-wrap:anywhere} .tpl-executive .rh{margin:0 0 .6em;padding:4mm 4mm 3mm} li{orphans:2;widows:2}";
  const preview = new frame.contentWindow.PagedModule.Previewer();
  await preview.preview(source,[{"/resume-print.css":pageCss}],doc.body);
  for (const page of preview.chunker.pages) page.removeListeners();
  const style = doc.createElement("style");
  style.textContent="@media screen{body{background:#e8edea;padding:14px}.pagedjs_page{background:white;margin:0 auto 16px;box-shadow:0 1px 5px #a5b0aa}} @media print{html,body,.pagedjs_page,.pagedjs_sheet{background:white!important}body{padding:0} .pagedjs_page{margin:0!important;box-shadow:none}}";
  doc.head.append(style);
  if(certificateFooter){
    for(const box of doc.querySelectorAll(".pagedjs_pagebox")){
      const footer=certificateFooter.cloneNode(true);
      footer.style.cssText="position:absolute;bottom:5mm;right:15mm;display:flex;gap:2mm";
      for(const img of footer.querySelectorAll("img"))img.style.cssText="width:26mm;height:15mm;object-fit:contain";
      box.append(footer);
    }
  }
  await doc.fonts.ready;
  await Promise.all([...doc.images].map(img=>img.decode()));
  // A stale forced break or a print engine's spacer page must not become
  // a blank sheet in either the preview or the downloaded PDF. Footer
  // badges alone aren't document content.
  const pages=[];
  for(const page of doc.querySelectorAll(".pagedjs_page")){
    const body=page.querySelector(".pagedjs_page_content");
    if(!body)throw Error("The page layout could not be verified.");
    if(!body.textContent.trim() && !body.querySelector("img,svg,canvas"))page.remove();
    else pages.push(page);
  }
  if(!pages.length)throw Error("Add some document content before exporting.");
  const warnings=[];
  for(const [index,page] of pages.entries()){
    const content=page.querySelector(".pagedjs_page_content");
    const visible=[...content.querySelectorAll("h1,h2,h3,p,li,.fptitle,.ftitle,.row,.fdesc")].filter(el=>el.getBoundingClientRect().height);
    if (!visible.length || index===pages.length-1) continue;
    const last=visible.at(-1), gap=content.getBoundingClientRect().bottom-Math.max(...visible.map(el=>el.getBoundingClientRect().bottom));
    if(last.matches("h1,h2,h3,.ftitle,.fptitle")) warnings.push("Page "+(index+1)+" ends with a heading.");
    if(gap>content.clientHeight*0.25) warnings.push("Page "+(index+1)+" has over a quarter page of space below the text.");
  }
  return {pages:pages.length,warnings};
}

