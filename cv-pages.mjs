export async function paginate(frame, markup, paper, title) {
  const loaded = new Promise(resolve => frame.addEventListener("load", resolve, {once:true}));
  frame.srcdoc = '<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>';
  await loaded;
  const doc = frame.contentDocument;
  doc.title = title;
  const asset = doc.createElement("script");
  asset.src = "/cv-assets/paged.js";
  await new Promise((resolve,reject) => { asset.onload=resolve; asset.onerror=()=>reject(Error("Could not load the page preview.")); doc.head.append(asset); });
  const css = [...document.styleSheets].filter(s=>s.href?.endsWith("/studio.css")).flatMap(sheet =>
    [...sheet.cssRules].filter(rule => rule.selectorText && /(?:\.doc\b|\.fmt\b|\.tpl-|^:root|^\*)/.test(rule.selectorText)).map(r=>r.cssText)).join("\n");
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
  const result = await preview.preview(source,[{"/resume-print.css":pageCss}],doc.body);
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
    await Promise.all([...doc.querySelectorAll(".certificate-footer img")].map(img=>img.decode()));
  }
  const warnings=[];
  for(const [index,page] of [...doc.querySelectorAll(".pagedjs_page")].entries()){
    const content=page.querySelector(".pagedjs_page_content");
    const visible=[...content.querySelectorAll("h1,h2,h3,p,li,.fptitle,.ftitle,.row,.fdesc")].filter(el=>el.getBoundingClientRect().height);
    if (!visible.length || index===result.total-1) continue;
    const last=visible.at(-1), gap=content.getBoundingClientRect().bottom-Math.max(...visible.map(el=>el.getBoundingClientRect().bottom));
    if(last.matches("h1,h2,h3,.ftitle,.fptitle")) warnings.push("Page "+(index+1)+" ends with a heading.");
    if(gap>content.clientHeight*0.25) warnings.push("Page "+(index+1)+" has over a quarter page of space below the text.");
  }
  return {pages:result.total,warnings};
}

