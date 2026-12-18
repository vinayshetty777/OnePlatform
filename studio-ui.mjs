// Shared browser helpers for the Resume builder and Cover letter editor:
// local cache with timestamps, account sync, and drag-to-reorder.
// Served as /cv-assets/studio-ui.js.
import {cleanCvText,cvLinkLabel,privateCvLink,resumeHeaderLinks,sectionHeadingKey,setResumeHeaderLinks} from "./studio-core.mjs";

// Keep this outside the résumé sheet, live status messages and exported documents.
export function createResumeReferral(storageKey){
  if(!storageKey)return null;
  const key="studio:resume-referral-dismissed:"+storageKey;
  const panel=document.createElement("aside");
  panel.className="resume-referral no-print";
  panel.setAttribute("aria-label","Referral reward");
  try{panel.hidden=localStorage.getItem(key)==="1";}catch{}
  const copy=document.createElement("div");
  copy.textContent="Earn one free month of Pro when 7 new friends sign up with your link and verify their email. Once per account. ";
  const link=document.createElement("a");
  link.href="/profile#referrals";
  link.target="_blank";
  link.rel="noopener noreferrer";
  link.textContent="Get my referral link ↗";
  link.setAttribute("aria-label","Get my referral link (opens in a new tab)");
  const dismiss=document.createElement("button");
  dismiss.type="button";
  dismiss.textContent="×";
  dismiss.setAttribute("aria-label","Dismiss referral offer");
  dismiss.onclick=()=>{
    panel.hidden=true;
    try{localStorage.setItem(key,"1");}catch{}
  };
  copy.append(link);
  panel.append(copy,dismiss);
  return panel;
}

// The editor uses the same canonical ordered list as the sheet and exports.
export function headerLinksEditor(personal,{h,button,input,onChange}){
  const panel=h("fieldset",{class:"header-links"},h("legend",{},"Header links"));
  const body=h("div",{}),status=h("p",{class:"hint",role:"status"});
  const label=input("",()=>{},{placeholder:"Portfolio"});
  const url=input("",()=>{},{placeholder:"https://"});
  const add=button("Add header link",()=>{
    const value=url.value.trim();
    if(!cvLinkLabel(value) || privateCvLink(value)){status.textContent="Enter a public website address.";return;}
    const links=resumeHeaderLinks(personal);
    if(links.some(link=>link.href===resumeHeaderLinks({links:value})[0]?.href)){
      status.textContent="This link is already in the header.";return;
    }
    const items=[...links,{url:value,label:label.value}];
    save(items);url.value="";label.value="";
  });
  const save=(items,redraw=true)=>{
    setResumeHeaderLinks(personal,items);
    status.textContent="";
    if(redraw)draw();
    onChange();
  };
  function draw(){
    const links=resumeHeaderLinks(personal);
    add.disabled=links.length>=4;
    url.disabled=label.disabled=add.disabled;
    body.replaceChildren(...links.map((link,index)=>h("div",{class:"header-link-row"},
      h("a",{href:link.href,rel:"noopener noreferrer",target:"_blank"},link.label),
      h("label",{},"Label",input(link.label,value=>{
        const current=resumeHeaderLinks(personal);
        current[index].label=value;save(current,false);
      },{maxlength:80,onchange:()=>draw()})),
      moveButton(links,index,-1),moveButton(links,index,1),
      button("Remove link "+(index+1),()=>save(links.filter((_,i)=>i!==index))))));
  }
  function moveButton(links,index,delta){
    const target=index+delta;
    const move=button("Move link "+(index+1)+(delta<0?" up":" down"),()=>{
      const next=[...links];[next[index],next[target]]=[next[target],next[index]];save(next);
    });
    move.disabled=target<0 || target>=links.length;
    return move;
  }
  panel.append(body,h("label",{},"New link URL",url),h("label",{},"New link label",label),add,status);
  draw();
  return panel;
}
// ---------- Local cache ----------

export function readLocal(key) {
  if(!key)return null;
  try {
    const raw = JSON.parse(localStorage.getItem(key));
    if (!raw) return null;
    // Older saves stored the document directly, without a timestamp.
    if (raw.doc && typeof raw.updatedAt === "number") return raw;
    return {doc: raw, updatedAt: 0};
  } catch {
    return null;
  }
}

export function writeLocal(key, doc, updatedAt) {
  if(!key)return false;
  try {
    localStorage.setItem(key, JSON.stringify({doc, updatedAt}));
    return true;
  } catch {
    return false;
  }
}

// ---------- Account sync ----------

// Returns {document, updatedAt}, or null when the server cannot be reached (for example the local preview).
const projectQuery=new URLSearchParams(location.search);
if(location.pathname==="/cover-letter" && !location.search){
  try{
    const account=await document.querySelector(".op-header")?.accountReady;
    if(account?.storageKey){
      const response=await fetch("/api/studio/resume?coverProject=1",{headers:{"X-Workspace-Account":account.storageKey}});
      const name=response.ok && (await response.json()).name;
      if(name){
        projectQuery.set("project",name);projectQuery.set("workspace","1");projectQuery.set("from","resume");
        history.replaceState(history.state,"",location.pathname+"?"+projectQuery+location.hash);
      }
    }
  }catch{ /* The standalone editor can still open when project sync is unavailable. */ }
}
export const applicationProject=projectQuery.get("workspace")==="1" ? projectQuery.get("project") || "" : "";
export const fromJobSearch=Boolean(applicationProject && projectQuery.get("from")==="jobs");
function documentUrl(kind){
  return applicationProject && ["cover","prep"].includes(kind)
    ? "/api/application?"+new URLSearchParams({project:applicationProject,kind})
    : "/api/studio/"+kind;
}
if(applicationProject){
  const back=document.createElement("a");
  back.href="/application?"+new URLSearchParams({project:applicationProject});
  back.textContent="Back to application";
  const files=document.querySelector("#files-panel, #letter-files");
  if(files)files.append(back);
  else document.querySelector("main")?.prepend(back);
}
export async function fetchRemote(kind) {
  try {
    const response = await fetch(documentUrl(kind), {headers: {Accept: "application/json"}});
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

export async function pushRemote(kind, document, account="") {
  const response = await fetch(documentUrl(kind), {
    method: "PUT",
    headers: {"Content-Type": "application/json",...(account?{"X-Workspace-Account":account}:{})},
    body: JSON.stringify({document}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(data.error || "Could not save to your account.");
  return data;
}

// Chooses the newer of the local cache and the account copy, and returns the document to show.
export async function loadDocument(kind, localKey, migrate, fallback) {
  const local = readLocal(localKey);
  const remote = await fetchRemote(kind);
  if (remote?.document && remote.updatedAt > (local?.updatedAt || 0)) {
    const doc = migrate(remote.document);
    writeLocal(localKey, doc, remote.updatedAt);
    return {doc, updatedAt: remote.updatedAt, synced: true};
  }
  if (local) {
    return {doc: migrate(local.doc), updatedAt: local.updatedAt, synced: Boolean(remote), needsPush: Boolean(remote) && local.updatedAt > 0};
  }
  return {doc: fallback(), updatedAt: 0, synced: Boolean(remote)};
}

// Debounced saver: writes the local cache immediately and pushes to the account after a pause.
export function createSaver(kind, localKey, onStatus, account="") {
  let timer, latest, cached, revision=0, pending=Promise.resolve(true);
  function flush() {
    clearTimeout(timer);
    if(!latest)return pending;
    const snapshot=structuredClone(latest), version=revision;
    latest=null;
    pending=pending.then(async()=>{
      try{
        const result=await pushRemote(kind,snapshot,account);
        if(version===revision){
          writeLocal(localKey,snapshot,result.updatedAt);
          onStatus("Saved to your account " + new Date().toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"}));
        }
        return true;
      }catch(error){
        if(version===revision){
          latest=snapshot;
          onStatus(cached?"Saved in this browser. "+error.message:"Could not save.",{retryable:true});
        }
        return false;
      }
    });
    return pending;
  }
  function save(doc) {
    latest=doc;
    revision++;
    cached=writeLocal(localKey,doc,Date.now());
    clearTimeout(timer);
    onStatus(cached ? "Saving…" : "Could not save in this browser. Export a JSON copy.");
    timer=setTimeout(flush,1200);
  }
  save.flush=flush;
  save.cancel=()=>{clearTimeout(timer);latest=null;revision++;};
  return save;
}

// ---------- Drag to reorder ----------

let activeDrag = null;

// Makes a card reorderable by dragging its handle. `source()` returns {group, index} at render time.
// Cards only accept drops from the same group, so sections and entries cannot be mixed up.
export function makeReorderable(card, handle, source, onMove) {
  handle.addEventListener("mousedown", () => { card.draggable = true; });
  // dragstart and dragend bubble, so ignore events that began inside a nested card.
  card.addEventListener("dragstart", event => {
    if (event.target !== card) return;
    const current = source();
    activeDrag = current;
    event.dataTransfer.setData("text/plain", "studio-reorder");
    event.dataTransfer.effectAllowed = "move";
    card.classList.add("dragging");
  });
  card.addEventListener("dragend", event => {
    if (event.target !== card) return;
    card.draggable = false;
    card.classList.remove("dragging");
    activeDrag = null;
  });
  card.addEventListener("dragover", event => {
    if (activeDrag && activeDrag.group === source().group) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
    }
  });
  card.addEventListener("drop", event => {
    if (!activeDrag || activeDrag.group !== source().group) return;
    event.preventDefault();
    event.stopPropagation();
    const from = activeDrag.index;
    const to = source().index;
    activeDrag = null;
    if (from !== to) onMove(from, to);
  });
}

export function moveInList(list, from, to) {
  const [item] = list.splice(from, 1);
  list.splice(to, 0, item);
}

// ---------- Page fitting ----------

// Usable height of one printed page in CSS pixels: paper height minus the 15 mm top and bottom margins.
// A 2 % allowance keeps a line from being cut at a page break.
export const CONTENT_PX = {
  a4: (297 - 30) * 96 / 25.4 * 0.98,
  letter: (279.4 - 30) * 96 / 25.4 * 0.98,
};

// Candidate font sizes and line heights, from the user's settings downwards.
function fitLadder(size, leading,minimum) {
  size=Math.max(size,minimum);
  const sizes = [size, 10.5, 10, 9.5, 9].filter((s, i, all) => s >= minimum && s <= size && all.indexOf(s) === i);
  const leadings = [leading, 1.3, 1.25, 1.2].filter((l, i, all) => l <= leading + 1e-9 && all.indexOf(l) === i);
  const ladder = [];
  for (const l of leadings) for (const s of sizes) ladder.push({size: s, leading: l});
  return ladder;
}

// A saved two-page break is a starting point. Use the actual typeset height
// after the font, paper, badge allowance and mobile scale are known. Work on
// the rendered copy so moving an entry never changes its project or edit ID.
function fillFirstResumePage(sheet,limit,scale) {
  const parts=sheet.querySelectorAll(":scope > .doc");
  if(parts.length!==2 || !parts[1].classList.contains("resume-continuation"))return;
  const [first,second]=parts;
  const height=el=>el.getBoundingClientRect().height/scale;
  const start=height(first), total=start+height(second);
  // Keep a deliberate two-page choice for short documents. Avoid stranding
  // a handful of lines on page two when pulling content forward.
  if(total<=limit || start>=limit*.94)return;
  const minTail=Math.min(limit*.32,total*.24);
  const fits=()=>height(first)<=limit && height(second)>=minTail;
  for(const block of [...second.querySelectorAll("section")]){
    const from=block.parentElement;
    const to=from===second?first:first.querySelector(".cols > "+from.localName);
    if(!to)break;
    const next=block.nextSibling;
    to.append(block);
    if(fits())continue;
    from.insertBefore(block,next);
    // Keep headings with the first entry. Never cut through a job, project,
    // qualification or its bullets to satisfy a numeric fill target.
    const entries=[...block.querySelectorAll(":scope > .entry, :scope > .fent, :scope > .fproj")];
    if(entries.length<2)break;
    const prefix=block.cloneNode(false);
    const title=block.querySelector(":scope > h2");
    if(title)prefix.append(title);
    to.append(prefix);
    let moved=0;
    for(const entry of entries.slice(0,-1)){
      prefix.append(entry);
      if(!fits()){block.prepend(entry);break;}
      moved++;
    }
    if(!moved){
      if(title)block.prepend(title);
      prefix.remove();
    }
    break;
  }
}

// Renders each candidate into the sheet, measures the real height and returns the first that fits the target.
// Returns the last candidate tried with fits:false when nothing fits.
// minPages (for example 1.5 for a 2-page target): when the content fits at the user's settings but fills less
// than this, slightly larger type and spacing are tried, and the fullest version that still fits is used.
export function fitToPages({sheet, render, settings, target, paper, minPages = 0, heightFraction = 1}) {
  const printableHeight = CONTENT_PX[paper === "letter" ? "letter" : "a4"] * heightFraction;
  // Allow for headings and their following lines moving together in the printed resume.
  const limit = target > 1 ? printableHeight * 0.95 : printableHeight;
  // On small screens the sheet is scaled down to fit (a CSS transform); measure at its real, unscaled size.
  // Read the applied scale itself: comparing widths would turn sub-pixel rounding into a false scale.
  const scale = Number((/scale\(([\d.]+)\)/.exec(sheet.style.transform) || [])[1]) || 1;
  const measure = candidate => {
    sheet.innerHTML = render(candidate);
    const badge=sheet.querySelector(".certificate-footer");
    const bodyLimit=badge ? limit-10*96/25.4 : limit;
    const heights = Array.from(sheet.querySelectorAll(".doc"), doc => doc.getBoundingClientRect().height / scale -
      (doc.contains(badge) && badge && getComputedStyle(badge).position!=="absolute" ? badge.getBoundingClientRect().height/scale : 0));
    const height = heights.reduce((total,h) => total+h, 0);
    const pages = Math.max(1, heights.reduce((total,h) => total + Math.max(1, Math.ceil(h / bodyLimit)), 0));
    return {...candidate, pages, height, limit:bodyLimit, fill: height / bodyLimit, fits: pages <= target};
  };
  const base = {size: Number(settings.size), leading: Number(settings.leading)};
  let result = null;
  // Only automatic dimensions may be adjusted to fit a page. An explicit
  // choice also takes precedence over a market's default minimum size.
  for (const candidate of fitLadder(base.size,base.leading,settings.sizeSelected?0:Number(settings.minSize)||0)) {
    if(settings.sizeSelected && candidate.size!==base.size)continue;
    if(settings.leadingSelected && candidate.leading!==base.leading)continue;
    result = measure(candidate);
    if (result.fits) break;
  }
  if (result.fits && minPages && result.fill < minPages && result.size === base.size && result.leading === base.leading) {
    const growth = [];
    for (const extraLeading of settings.leadingSelected?[0]:[0, 0.07, 0.14]) {
      for (const extraSize of settings.sizeSelected?[0]:[0, 0.4, 0.9]) {
        if (extraLeading || extraSize) {
          growth.push({size: +(base.size + extraSize).toFixed(2), leading: +(base.leading + extraLeading).toFixed(2),
            amount: extraSize / 0.9 + extraLeading / 0.14});
        }
      }
    }
    growth.sort((a, b) => a.amount - b.amount);
    for (const {size, leading} of growth) {
      const grown = measure({size, leading});
      if (grown.fits && grown.fill > result.fill) result = {...grown, grown: true};
    }
  }
  sheet.innerHTML = render({size: result.size, leading: result.leading});
  // Whole entries have a measured end, so the extra 5% reserve for a heading
  // moving to the next page is unnecessary. Keep print margins and badges.
  if(target===2)fillFirstResumePage(sheet,result.limit+(printableHeight-limit),scale);
  return result;
}

// Sets the printed page size to match the chosen paper, so the browser does not print Letter content on A4.
export function applyPrintSize(paper) {
  let style = document.getElementById("print-size");
  if (!style) {
    style = document.createElement("style");
    style.id = "print-size";
    document.head.append(style);
  }
  style.textContent = "@page { size: " + (paper === "letter" ? "letter" : "A4") + "; margin: 0; }";
}

// ---------- CV file import ----------

// Joins PDF text items into lines using their positions: a single space for a normal word gap, three spaces for
// a column gap (such as right-aligned dates), and nothing between runs that touch (bold and regular text in one
// sentence). Lone page numbers are dropped.
// Two-column CVs (a sidebar, or Canva-style layouts) often store their text line by line across both columns, so
// reading in file order mixes the columns. This finds a vertical gutter: a band in the middle of the page that almost
// no text crosses, with real text on both sides. If there is one, the page is read as the lines that cross it (the
// header with the name), then the left column, then the right column, each from top to bottom. One-column pages are
// read as before.
const knownPdfHeading=value=>!sectionHeadingKey(value).startsWith("custom:");

// Some PDFs draw one glyph at a time. PDF.js inserts a space for every tracking
// gap, losing the real spaces in company names, headings and job titles.
// Restore only unambiguous exact character matches from the same font on this page.
const trackedRun=value=>/(?:^|\s)(?:[\p{L}\p{N}]\s+){3}[\p{L}\p{N}](?:\s|$)/u.test(value);
export function restorePdfSpacing(items,ops,OPS){
  const key=(font,text)=>font+"|"+text.normalize("NFKC").replace(/\s/gu,"");
  const targets=new Set(items.filter(item=>item.str && trackedRun(item.str)).map(item=>key(item.fontName,item.str)));
  const matches=new Map();
  let font="",run="";
  const flush=()=>{
    const text=run.replace(/\s+/gu," ").trim(),id=key(font,text);
    if(targets.has(id) && !trackedRun(text))matches.set(id,matches.has(id) && matches.get(id)!==text?null:text);
    run="";
  };
  for(let i=0;i<ops.fnArray.length;i++){
    const op=ops.fnArray[i],args=ops.argsArray[i];
    if(op===OPS.showText){
      for(const glyph of args?.[0] || [])if(glyph?.unicode)run+=glyph.unicode;
    }else if(op===OPS.setFont){flush();font=args[0];}
    else if(op===OPS.endText || op===OPS.beginText || op===OPS.setTextMatrix ||
      op===OPS.nextLine || (op===OPS.moveText && args?.[1]))flush();
  }
  flush();
  return items.map(item=>{
    const fixed=item.str && trackedRun(item.str) && matches.get(key(item.fontName,item.str));
    return fixed?{...item,str:fixed}:item;
  });
}
export function columnOrderedText(items, width) {
  const words = items.filter(it => (it.str || "").trim());
  if(!width)return joinPdfItems(items);
  for(const row of pdfRows(words)){
    const headings=row.items.filter(item=>knownPdfHeading(item.str));
    if(headings.length<2)continue;
    const x=headings[1].transform[4], prior=headings[0].transform[4]+headings[0].width;
    if(x-prior<width*0.2)continue;
    const cut=x-Math.min(16,(x-prior)/2);
    const columns=[words.filter(item=>item.transform[4]<cut),words.filter(item=>item.transform[4]>=cut)];
    return columns.map(joinPdfItems).join("\n\n");
  }
  if(words.length<20)return joinPdfItems(items);
  const bins = 100, cover = new Array(bins).fill(0);
  const span = it => [Math.max(0, Math.floor(it.transform[4] / width * bins)), Math.min(bins - 1, Math.floor((it.transform[4] + (it.width || 0)) / width * bins))];
  for (const it of words) { const [a, b] = span(it); for (let k = a; k <= b; k++) cover[k]++; }
  // The widest run of nearly empty bins between 18% and 75% of the page width.
  const allowed = Math.max(2, Math.round(words.length * 0.04));
  let best = null;
  for (let k = 18, start = -1; k <= 75; k++) {
    if (cover[k] <= allowed) { if (start < 0) start = k; }
    if ((cover[k] > allowed || k === 75) && start >= 0) {
      const end = cover[k] > allowed ? k - 1 : k;
      if (!best || end - start > best.end - best.start) best = {start, end};
      start = -1;
    }
  }
  if (!best || best.end - best.start < 2) return joinPdfItems(items);
  const cut = (best.start + best.end + 1) / 2 / bins * width;
  const crosses = it => it.transform[4] < cut && it.transform[4] + (it.width || 0) > cut;
  const left = words.filter(it => !crosses(it) && it.transform[4] + (it.width || 0) <= cut);
  const right = words.filter(it => !crosses(it) && it.transform[4] >= cut);
  const full = words.filter(crosses);
  const chars = list => list.reduce((s, it) => s + it.str.trim().length, 0);
  const total = chars(words);
  // Both sides need real text; a column of right-aligned dates is not a second column.
  const leftLines = new Set(left.map(it => Math.round(it.transform[5]))).size, rightLines = new Set(right.map(it => Math.round(it.transform[5]))).size;
  if (chars(left) < total * 0.15 || chars(right) < total * 0.15 || leftLines < 6 || rightLines < 6) return joinPdfItems(items);
  const dateOnly = right.filter(it => /^\s*(?:\d{1,2}[\/.])?(?:19|20)\d{2}\b|present|heute/i.test(it.str)).length;
  if (dateOnly > right.length * 0.4) return joinPdfItems(items);
  // Header lines above both columns come first; anything crossing the gutter further down stays in reading order.
  const top = Math.max(...words.map(it => it.transform[5]));
  const firstColumnLine = Math.max(...[...left, ...right].map(it => it.transform[5]), -Infinity);
  const header = full.filter(it => it.transform[5] >= firstColumnLine - 1 || it.transform[5] > top - 120);
  const rest = full.filter(it => !header.includes(it));
  return [header, left, [...right, ...rest]].filter(list => list.length).map(list => joinPdfItems(list)).join("\n\n");
}

function pdfRows(items) {
  // PDF drawing order can put every bullet and colon before or after the document.
  // Reconstruct baselines inside each column before inferring spaces and paragraphs.
  const rows = [];
  for (const item of items.filter(it => it.str?.trim()).sort((a,b) => b.transform[5]-a.transform[5])) {
    const y = item.transform[5], size = item.height || Math.hypot(...item.transform.slice(2,4)) || 10;
    let row = rows.at(-1);
    if (!row || row.y-y > Math.min(3, size * 0.35)) {
      row = {y, size, items:[]};
      rows.push(row);
    }
    row.items.push(item);
  }
  for (const row of rows) {
    let line = "", end = null;
    for (const item of row.items.sort((a,b) => a.transform[4]-b.transform[4])) {
      const gap = item.transform[4] - end;
      if (end !== null && gap > row.size * 0.9) line += "   ";
      else if (end !== null && gap > row.size * 0.16 && !/\s$/.test(line)) line += " ";
      line += item.str+(item.cvLinks?.length?"   "+item.cvLinks.join("   "):"");
      end = item.transform[4] + item.width;
    }
    row.text=line.trim();
  }
  return rows;
}
// PDF bullet markers can be vector graphics with no text. Repeated indentation
// below short labels still identifies the hierarchy inside an employment block.
function joinPdfItems(items) {
  const rows=pdfRows(items),output=[];
  const x=row=>row.items[0].transform[4];
  const heading=row=>[row.text,...row.items.map(item=>item.str)].map(sectionHeadingKey)
    .find(key=>!key.startsWith("custom:"));
  for(let i=0;i<rows.length;i++){
    const row=rows[i];
    const gap=i && rows[i-1].y-row.y>row.size*1.9;
    output.push((gap?"\n":"")+row.text);
    if(heading(row)!=="experience")continue;
    const groups=[];
    let j=i+1;
    for(;j<rows.length && !heading(rows[j]);j++){
      const label=rows[j],next=rows[j+1];
      if(!next || heading(next) || !/^[\p{L}\p{M}][\p{L}\p{M} ,’'&()/+-]{1,65}:?$/u.test(label.text) ||
        label.text.split(/\s+/).length>9 || /^[-•▪●–*]/u.test(next.text) ||
        x(next)-x(label)<label.size*.7 || x(next)-x(label)>label.size*4 ||
        label.y-next.y>label.size*1.95 || next.text.length<22)continue;
      let end=j+1,body=next.text;
      while(end+1<rows.length){
        const part=rows[end+1];
        if(Math.abs(x(part)-x(next))>2 || heading(part) || /^[-•▪●–*]/u.test(part.text) ||
          rows[end].y-part.y>part.size*1.9 || /[.!?。！？]$/u.test(body))break;
        body+=" "+part.text;end++;
      }
      groups.push({j,end,body});
    }
    for(const group of groups){
      const label=rows[group.j];
      if(!groups.some(other=>other!==group && Math.abs(x(rows[other.j])-x(label))<3 &&
        Math.abs(x(rows[other.j+1])-x(rows[group.j+1]))<3))continue;
      label.text=label.text.replace(/:?$/u,":");
      rows[group.j+1].text="• "+group.body;
      for(let k=group.j+2;k<=group.end;k++)rows[k].text="";
    }
    for(let k=i+1;k<j;k++){
      if(rows[k].text)output.push((rows[k-1].y-rows[k].y>rows[k].size*1.9?"\n":"")+rows[k].text);
    }
    i=j-1;
  }
  return output.join("\n");
}

function positionedLinks(items,annotations){
  const words=items.map(item=>({...item}));
  let omitted=false;
  for(const annotation of annotations){
    const target=annotation.unsafeUrl || annotation.url;
    if(annotation.subtype!=="Link" || !/^https?:\/\/\S+$/i.test(target || ""))continue;
    const rect=annotation.rect;
    const hits=Array.isArray(rect)?words.filter(item=>{
      if(!item.transform || !item.str?.trim())return false;
      const [, , , , x,y]=item.transform;
      return x<rect[2]+1 && x+(item.width || 0)>rect[0]-1 && y<=rect[3]+2 && y+(item.height || 8)>=rect[1]-1;
    }):[];
    const anchor=hits.sort((a,b)=>a.transform[4]-b.transform[4])[0];
    for(const item of hits){
      if(/^(?:in|\p{L}|[\p{P}\p{S}]+)$/iu.test(item.str.trim()))item.str="";
    }
    if(privateCvLink(target)){omitted=true;continue;}
    if(!anchor){
      if(Array.isArray(rect) && rect.length===4 && rect.every(Number.isFinite)){
        const height=Math.min(13,Math.max(7,rect[3]-rect[1]));
        words.push({str:target,transform:[height,0,0,height,rect[0],rect[1]+2],width:rect[2]-rect[0],height});
      }
      continue;
    }
    if(hits.some(item=>item.str.includes(target.replace(/^https?:\/\//i,""))))continue;
    if(!anchor.str.trim())anchor.str=" ";
    anchor.cvLinks=[...(anchor.cvLinks || []),target];
  }
  return {words:words.map(item=>!item.str?.trim() && item.cvLinks?.length?{...item,str:item.cvLinks.join("   "),cvLinks:[]}:item),omitted};
}

const printedLanguageLevel=/^(?:(?:CEFR\s*)?[ABC]\s*[12]\b|native\b|mother tongue\b|muttersprache\b|fluent\b|professional\b|basic\b|intermediate\b|advanced\b|proficient\b|IELTS\b|TOEFL\b|Goethe\b|TestDaF\b|DELF\b)/iu;
function pairPdfLanguageRows(items){
  const baselines=pdfRows(items);
  const omit=new Set();
  for(const [index,row] of baselines.entries()){
    const heading=row.items.find(item=>/^(?:l\s*)?anguages?$|^sprachen$|^sprachkenntnisse$/i.test(item.str?.trim()));
    if(!heading && !/^(?:l\s*)?anguages?$|^sprachen$|^sprachkenntnisse$/i.test(row.text))continue;
    const x=(heading || row.items[0]).transform[4];
    // Pull level runs back into the corresponding language row before a layout
    // gutter can split the cells into separate document columns.
    for(const below of baselines.slice(index+1,index+13)){
      const near=below.items.filter(item=>item.transform[4]>=x-6 && item.transform[4]<x+190);
      if(!near.length)continue;
      const first=near[0];
      if(knownPdfHeading(first.str.trim()) || row.y-below.y>155)break;
      if(first.transform[4]>x+24 || !/^[\p{L}\p{M}][\p{L}\p{M} ,/&-]{1,60}$/u.test(first.str.trim()))continue;
      const at=near.findIndex((item,i)=>i>0 && printedLanguageLevel.test(
        item.str.trim()+((near[i+1]?.str || "").trim().match(/^[12]$/)?.[0] || "")));
      if(at<1)continue;
      const level=[];
      let end=near[at].transform[4];
      for(const token of near.slice(at)){
        if(level.length && token.transform[4]-end>18)break;
        level.push(token);end=token.transform[4]+token.width;
      }
      const label=joinPdfItems(near.slice(0,at)).replace(/\s{2,}/g," ");
      const proficiency=joinPdfItems(level).replace(/\b([ABC])\s+([12])\b/gi,"$1$2").replace(/\s{2,}/g," ");
      first.str=label+" – "+proficiency;
      for(const item of [...near.slice(1,at),...level])omit.add(item);
    }
  }
  return items.filter(item=>!omit.has(item));
}

export function pdfPageText(items, view, contacts, annotations=[], firstPage=true) {
  const [left,bottom,right,top]=view;
  const {words,omitted}=positionedLinks(items,annotations);
  const margin=bottom+Math.min(54,(top-bottom)*0.075);
  const moved=new Set();
  for (const row of pdfRows(words.filter(it=>it.transform && it.transform[5]<=margin))) {
    if (row.text.length>220 || /powered by|enhancv\.com\/resume|references?|referenzen/i.test(row.text)) continue;
    if (!/[\w.+-]+@[\w-]+\.[\w.-]+|^\s*(?:(?:tel|phone|mobil)\.?\s*:\s*)?\+\d[\d ().-]{7,}\d\s*$/i.test(row.text)) continue;
    contacts.add(row.text);
    for (const item of row.items) moved.add(item);
  }
  const header=[];
  const baselines=pdfRows(words.filter(it=>!moved.has(it)));
  const section=baselines.findIndex(row=>row.items.some(item=>knownPdfHeading(item.str)) ||
    knownPdfHeading(row.text) || /^(?:l\s*)?anguages?$/i.test(row.text));
  if(firstPage && section>0){
    for(const row of baselines.slice(0,section)){
      const lead=row.items[0], rest=row.items.slice(1);
      const headline=rest.map(item=>item.str.trim()).join(" ").replace(/\s+/g," ").trim();
      const larger=lead.height>(rest.find(item=>item.str.trim())?.height || lead.height)*1.18;
      if(larger && /@|https?:|(?:phone|mobile|address|email)\s*:/iu.test(headline) &&
         /^[\p{L}\p{M} ’'-]{3,75}$/u.test(lead.str.trim())){
        header.unshift(lead.str.trim());
        header.push(joinPdfItems(rest));
      }else if(larger && /^[\p{L}\p{M} ’'-]{3,70}$/u.test(lead.str.trim()) &&
         /\b(?:engineer|tester|developer|analyst|manager|designer|specialist|consultant)\b/i.test(headline)){
        header.push(lead.str.trim(),headline.replace(/\s+[-–—]\s+/g," "));
      }else header.push(row.text);
      row.items.forEach(item=>moved.add(item));
    }
  }
  const body=pairPdfLanguageRows(words.filter(it=>!moved.has(it)));
  return [...header,columnOrderedText(body,right-left),...(omitted?["[Private document link omitted]"]:[])].filter(Boolean).join("\n");
}
// Recognize five equally spaced dots with a dark prefix and a pale suffix. Preserve
// the source's numeric scale. A graphic does not establish a CEFR level.
export function printedRating(pixels, width, x0, y0, x1) {
  for (let y=y0-3;y<=y0+3;y++) {
    const runs=[];
    let start=-1,min=255;
    for (let x=x0;x<=x1;x++) {
      const i=4*(y*width+x);
      const shade=(pixels[i]+pixels[i+1]+pixels[i+2])/3;
      if (shade<242 && x<x1) {
        if (start<0) start=x;
        min=Math.min(min,shade);
      } else if (start>=0) {
        runs.push({x:start,width:x-start,shade:min});
        start=-1;min=255;
      } else if (runs.length && x-runs.at(-1).x-runs.at(-1).width>16) break;
    }
    if (runs.length!==5 || runs[0].x-x0>32) continue;
    const first=runs[0],step=runs[1].x-first.x;
    if (first.width<5 || first.width>15 || step<first.width+2 || step>first.width*2.7 ||
        runs.some((r,i)=>Math.abs(r.width-first.width)>2 || Math.abs(r.x-first.x-i*step)>2)) continue;
    const filled=runs.filter(r=>r.shade<110).length;
    if (filled && runs.every((r,i)=>i<filled?r.shade<110:r.shade>=180)) return filled+"/5";
  }
  return "";
}
async function readLanguageScales(page, items) {
  const heading=items.find(it=>/^(?:languages?|sprachen|sprachkenntnisse)$/i.test(it.str?.trim()));
  if (!heading || page.rotate) return items;
  const top=heading.transform[5];
  const labels=items.filter(it=>it.transform && top-it.transform[5]>4 && top-it.transform[5]<72 &&
    /^\p{L}{2,23}$/u.test(it.str?.trim()));
  if (!labels.length) return items;
  // Two pixels per PDF point, restricted to the strip directly below Languages.
  const viewport=page.getViewport({scale:2});
  if (viewport.width>2400) return items;
  const canvas=document.createElement("canvas");
  canvas.width=Math.ceil(viewport.width);
  const [,yTop]=viewport.convertToViewportPoint(0,top);
  const offset=Math.max(0,Math.floor(yTop));
  canvas.height=Math.min(160,Math.max(0,Math.ceil(viewport.height)-offset));
  if (!canvas.height) return items;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  if (!ctx) return items;
  try {
    await page.render({canvasContext:ctx,canvas,viewport,transform:[1,0,0,1,0,-offset]}).promise;
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
    const ratings=new Map();
    for (const label of labels) {
      const [x,y]=viewport.convertToViewportPoint(label.transform[4]+label.width,label.transform[5]+label.height*0.3);
      const left=Math.max(0,Math.ceil(x)+1), mid=Math.round(y-offset);
      if(mid<3 || mid>=canvas.height-3) continue;
      const rating=printedRating(pixels,canvas.width,left,mid,Math.min(canvas.width-1,left+160));
      if (rating) ratings.set(label,rating);
    }
    return items.map(it=>ratings.has(it)?{...it,str:it.str.trim()+" ("+ratings.get(it)+")"}:it);
  } finally { canvas.width=canvas.height=0; }
}
// Reads text from a PDF, DOCX or TXT CV in the browser. The file never leaves the device.

// Keep source photos in the browser. A missing or ambiguous header image never blocks text import.
export function showPortraitThumbnail(image,portrait){
  const valid=/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(portrait || "");
  image.hidden=!valid;
  if(valid)image.src=portrait;else image.removeAttribute("src");
}

function portraitThumbnail(image, x, y, width, height, inferred) {
  const size=Math.min(width,height), canvas=document.createElement("canvas");
  canvas.width=canvas.height=192;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  ctx.fillStyle="white";ctx.fillRect(0,0,192,192);
  ctx.drawImage(image,x+(width-size)/2,y+(height-size)/2,size,size,0,0,192,192);
  if(inferred){
    // Flat monochrome marks and contact icons are common in the same part of a résumé.
    const pixels=ctx.getImageData(0,0,192,192).data, tones=new Set();
    for(let i=0;i<pixels.length;i+=28)tones.add(Math.round((.299*pixels[i]+.587*pixels[i+1]+.114*pixels[i+2])/4));
    if(tones.size<18)return "";
  }
  return canvas.toDataURL("image/jpeg",.82);
}

function docxPortraitCandidates(xml,relationships,header){
  const found=[];
  const paragraphs=[...xml.getElementsByTagNameNS("*","p")].slice(0,header?16:12);
  for(const p of paragraphs)for(const drawing of p.getElementsByTagNameNS("*","drawing")){
    const property=drawing.getElementsByTagNameNS("*","docPr")[0];
    const label=["name","descr","title"].map(k=>property?.getAttribute(k)||"").join(" ");
    if(/logo|icon|symbol|banner/i.test(label))continue;
    const named=/portrait|headshot|profile|photo|foto|bewerbungsbild/i.test(label);
    const extent=drawing.getElementsByTagNameNS("*","extent")[0];
    const w=Number(extent?.getAttribute("cx"))/12700,h=Number(extent?.getAttribute("cy"))/12700;
    if(!named && !(w>=34 && h>=34 && w<=190 && h<=220 && w/h>.58 && w/h<1.6))continue;
    const blip=drawing.getElementsByTagNameNS("*","blip")[0];
    const id=blip?.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","embed");
    const rel=[...relationships.getElementsByTagNameNS("*","Relationship")].find(r=>r.getAttribute("Id")===id && r.getAttribute("Type")?.endsWith("/image") && r.getAttribute("TargetMode")!=="External");
    const target=rel?.getAttribute("Target")?.replace(/^\/word\//,"");
    if(target && /^media\/[\w. -]+\.(?:png|jpe?g|webp)$/i.test(target))found.push({path:"word/"+target,named});
  }
  return found;
}

async function pdfPortrait(page,pdfjs){
  const view=page.getViewport({scale:1}), ops=await page.getOperatorList(), stack=[], rects=new Map();
  let matrix=new DOMMatrix(view.transform);
  for(let i=0;i<ops.fnArray.length;i++){
    const fn=ops.fnArray[i], args=ops.argsArray[i];
    if(fn===pdfjs.OPS.save)stack.push(matrix);
    else if(fn===pdfjs.OPS.restore)matrix=stack.pop()||matrix;
    else if(fn===pdfjs.OPS.transform)matrix=matrix.multiply(new DOMMatrix(args));
    else if(fn===pdfjs.OPS.paintImageXObject || fn===pdfjs.OPS.paintInlineImageXObject){
      const points=[[0,0],[1,0],[0,1],[1,1]].map(([x,y])=>matrix.transformPoint({x,y}));
      const x=Math.min(...points.map(p=>p.x)),y=Math.min(...points.map(p=>p.y));
      const w=Math.max(...points.map(p=>p.x))-x,h=Math.max(...points.map(p=>p.y))-y;
      if(x>=-1 && y>=-1 && y<view.height*.27 && x+w<=view.width+1 && w>=34 && w<=view.width*.32 && h>=34 && h<=view.height*.28 && w/h>.58 && w/h<1.6)
        rects.set([x,y,w,h].map(Math.round).join(","),{x,y,w,h});
    }
  }
  if(rects.size!==1)return "";
  const {x,y,w,h}=[...rects.values()][0], scale=192/Math.min(w,h);
  const canvas=document.createElement("canvas");
  canvas.width=Math.ceil(w*scale);canvas.height=Math.ceil(h*scale);
  await page.render({canvas,canvasContext:canvas.getContext("2d"),viewport:page.getViewport({scale}),transform:[1,0,0,1,-x*scale,-y*scale]}).promise;
  return portraitThumbnail(canvas,0,0,canvas.width,canvas.height,true);
}

export async function extractCvDocument(file,options={}){
  let portrait="",pages;
  const text=await extractCvText(file,{...options,onPortrait:value=>{portrait=value;},onPages:value=>{pages=value;}});
  return {text,portrait,pages};
}

export async function extractCvText(file,{allowScan=false,onPortrait,onPages}={}) {
  if (!file || !file.size || file.size > 5 * 1024 * 1024) throw Error("Choose a non-empty file up to 5 MB.");
  if (/\.txt$/i.test(file.name)) return cleanCvText(await file.text());
  if (/\.docx$/i.test(file.name)) {
    const {unzipSync, strFromU8} = await import("/cv-assets/zip.js");
    const bytes=new Uint8Array(await file.arrayBuffer()), photos=[];
    const archive = unzipSync(bytes, {
      filter: entry => (/^word\/(?:document|header\d*|footer\d*)\.xml$/.test(entry.name) || /^word\/_rels\/(?:document|header\d*|footer\d*)\.xml\.rels$/.test(entry.name)) && entry.originalSize <= 2 * 1024 * 1024,
    });
    const data = archive["word/document.xml"];
    if (!data) throw Error("This DOCX has no readable document text.");
    const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    const relNs = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const lines=[],seenMargin=new Set();
    const parts=Object.keys(archive).filter(name=>/^word\/(?:header\d*|footer\d*)\.xml$/.test(name));
    for(const name of [...parts.filter(n=>n.includes("/header")),"word/document.xml",...parts.filter(n=>n.includes("/footer"))]){
      const xml=new DOMParser().parseFromString(strFromU8(archive[name]),"application/xml");
      const rel=archive[name.replace("word/","word/_rels/")+".rels"];
      const relationships=rel?new DOMParser().parseFromString(strFromU8(rel),"application/xml"):null;
      const targets=new Map(Array.from(relationships?.getElementsByTagNameNS("*","Relationship") || [])
        .filter(r=>r.getAttribute("Type")?.endsWith("/hyperlink") && r.getAttribute("TargetMode")==="External")
        .map(r=>[r.getAttribute("Id"),r.getAttribute("Target")]));
      for(const p of xml.getElementsByTagNameNS(ns,"p")){
        const line=Array.from(p.getElementsByTagNameNS(ns,"t"),n=>n.textContent).join("");
        if(name!=="word/document.xml"){
          if(!line.trim() || /^(?:(?:page|seite)\s*)?\d+(?:\s*(?:of|von|\/)\s*\d+)?$/i.test(line.trim()) || seenMargin.has(line.trim()))continue;
          seenMargin.add(line.trim());
        }
        const linked=Array.from(p.getElementsByTagNameNS(ns,"hyperlink"),link=>targets.get(link.getAttributeNS(relNs,"id")))
          .filter(target=>/^https?:\/\/\S+$/i.test(target || "") && !line.includes(target));
        lines.push([line,...linked].filter(Boolean).join("   "));
      }
      if(onPortrait && relationships && !name.includes("/footer"))photos.push(...docxPortraitCandidates(xml,relationships,name.includes("/header")));
    }
    if(onPortrait && photos.length){
      const choices=photos.some(c=>c.named)?photos.filter(c=>c.named):photos;
      if(new Set(choices.map(c=>c.path)).size===1)try{
        const {path,named}=choices[0];
        const image=unzipSync(bytes,{filter:e=>e.name===path && e.originalSize<=4*1024*1024})[path];
        if(image){
          const bitmap=await createImageBitmap(new Blob([image]),{resizeWidth:256});
          try{onPortrait(portraitThumbnail(bitmap,0,0,bitmap.width,bitmap.height,!named));}finally{bitmap.close();}
        }
      }catch{ /* Keep the résumé text when the browser cannot decode an embedded image. */ }
    }
    return cleanCvText(lines.join("\n"));
  }
  if (/\.pdf$/i.test(file.name)) {
    const pdfjs = await import("/cv-assets/pdf.js");
    pdfjs.GlobalWorkerOptions.workerSrc = "/cv-assets/pdf-worker.js";
    const task = pdfjs.getDocument({data: await file.arrayBuffer(), isEvalSupported: false, useWasm: false});
    try {
      const pdf = await task.promise;
      if (pdf.numPages > 4) throw Error("Choose a PDF with up to 4 pages.");
      onPages?.(pdf.numPages);
      const pages = [], contacts = new Set();
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        let {items} = await page.getTextContent();
        if(items.some(item=>item.str && trackedRun(item.str))){
          try{items=restorePdfSpacing(items,await page.getOperatorList(),pdfjs.OPS);}catch{/* Use the positioned text when glyph metadata is unavailable. */}
        }
        if(i===1 && onPortrait)onPortrait(await pdfPortrait(page,pdfjs).catch(()=>""));
        if(!allowScan && !items.some(it=>/[\p{L}]/u.test(it.str||""))){
          const ops=await page.getOperatorList();
          if(ops.fnArray.some(fn=>fn===pdfjs.OPS.paintImageXObject || fn===pdfjs.OPS.paintInlineImageXObject))
            throw Error("Page "+i+" contains an image without readable text. Upload a searchable PDF or paste the full résumé.");
        }
        const annotations=await page.getAnnotations();
        // Rendering a graphic is optional when the PDF's text layer is readable.
        const rated=await readLanguageScales(page,items).catch(()=>items);
        pages.push(pdfPageText(rated,page.view,contacts,annotations,i===1));
      }
      return cleanCvText([...contacts,...pages].join("\n"));
    } finally {
      await task.destroy();
    }
  }
  throw Error("Choose a PDF, DOCX or TXT file.");
}

// ---------- Small screens ----------
// The A4 or Letter sheet is wider than a phone. Each sheet is scaled down to fit its container (fitToPages measures
// at the real size). A button below the editor takes readers to the stacked preview.
function scaleSheet(wrap) {
  const sheet = wrap.querySelector(".sheet");
  if (!sheet || !sheet.offsetWidth || !wrap.clientWidth) return;
  let scale = Math.min(1, wrap.clientWidth / sheet.offsetWidth);
  const picker=wrap.closest(".preview-pane")?.querySelector("#resume-zoom");
  if(picker && matchMedia("(max-width:640px)").matches && picker.value==="read"){
    scale=1;wrap.style.overflow="auto";
  }
  const pane = wrap.closest("[data-page-preview]");
  if (pane) {
    const zoom = pane.querySelector("#preview-size").value;
    if (zoom === "auto" && (sheet.classList.contains("no-print") || sheet.id === "sample-letter")) {
      scale = Math.min(scale, 220 / sheet.offsetWidth, innerHeight * 0.38 / sheet.offsetHeight);
    }
    if (zoom === "actual") scale = 1;
    if (zoom === "page") {
      const nav = document.querySelector(".op-header")?.offsetHeight || 0;
      const sample = pane.querySelector("#sample-panel");
      let controls = wrap.getBoundingClientRect().top - pane.getBoundingClientRect().top;
      if (sample.open && !sample.contains(wrap)) controls -= sample.offsetHeight;
      const available = Math.max(100, window.innerHeight - nav - controls - 20);
      scale = Math.min(scale, available / sheet.offsetHeight);
    }
    wrap.style.setProperty("--sheet-offset", Math.max(0,(wrap.clientWidth - sheet.offsetWidth * scale) / 2) + "px");
  }
  sheet.style.transformOrigin = wrap.getBoundingClientRect().width < sheet.offsetWidth ? "top left" : "";
  sheet.style.transform = scale < 1 ? "scale(" + scale.toFixed(4) + ")" : "";
  wrap.style.height = scale < 1 ? Math.ceil(sheet.offsetHeight * scale) + "px" : "";
  wrap.style.overflow = scale < 1 ? "hidden" : picker?"auto":"";
}
if (typeof ResizeObserver === "function" && typeof document !== "undefined") {
  document.querySelector("#resume-zoom")?.addEventListener("change",()=>document.querySelectorAll(".sheet-wrap").forEach(scaleSheet));
  const pendingWraps = new Set();
  let resizeFrame = 0;
  const observer = new ResizeObserver(entries => {
    for (const {target} of entries) {
      const wrap = target.closest(".sheet-wrap");
      if (wrap) pendingWraps.add(wrap);
    }
    if (!resizeFrame) resizeFrame = requestAnimationFrame(() => {
      resizeFrame = 0;
      for (const wrap of pendingWraps) scaleSheet(wrap);
      pendingWraps.clear();
    });
  });
  const watch = () => document.querySelectorAll(".sheet-wrap").forEach(wrap => {
    observer.observe(wrap);
    wrap.querySelectorAll(".sheet").forEach(sheet => observer.observe(sheet));
  });
  const pane = document.querySelector("[data-page-preview]");
  if (pane) {
    const resize = () => pane.querySelectorAll(".sheet-wrap").forEach(scaleSheet);
    const picker=pane.querySelector("#preview-size");
    const phone=matchMedia("(max-width:640px)");
    const phoneOption=new Option("Auto · compact sample","auto");
    const setDefault=()=>{
      if(phone.matches){picker.prepend(phoneOption);picker.value="auto";}
      else {phoneOption.remove();picker.value="actual";}
      resize();
    };
    setDefault();
    phone.addEventListener("change",setDefault);
    picker.addEventListener("change", resize);
    new MutationObserver(resize).observe(pane.querySelector("#sheet"),{attributes:true,attributeFilter:["class"]});
    window.addEventListener("resize", resize);
    const controls = new ResizeObserver(resize);
    for (const el of [document.querySelector(".op-header"), ...pane.querySelectorAll(".toolbar, #page-meta, #sample-panel > summary")]) {
      if (el) controls.observe(el);
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watch); else watch();
  const jump = () => {
    const editor = document.querySelector(".editor-pane");
    const preview = document.querySelector(".preview-pane");
    if (!editor || !preview || document.querySelector(".mobile-jump")) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "mobile-jump no-print";
    button.textContent="See preview";
    preview.tabIndex=-1;
    button.onclick=()=>{
      preview.focus({preventScroll:true});
      preview.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth",block:"start"});
    };
    editor.append(button);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", jump); else jump();
}


export function editorNavigation(nav,groups,h){
  const pane=nav.parentElement, $=id=>document.getElementById(id);
  const tabs=[...nav.querySelectorAll('[role="tab"]')];
  const panels=new Map();
  function select(key,{focus=false,fromTabs=false}={}) {
    const panel=panels.get(key);
    if (!panel) return;
    for (const [id,group] of panels) {
      const selected=id===key, tab=$("editor-tab-"+id);
      group.hidden=!selected;
      tab.tabIndex=selected?0:-1;
      tab.setAttribute("aria-selected",String(selected));
      if (selected && focus) tab.focus();
    }
    pane.scrollTop=0;
    if (fromTabs && matchMedia("(max-width:900px)").matches &&
        pane.getBoundingClientRect().top < nav.getBoundingClientRect().top-2) pane.scrollIntoView({block:"start"});
  }
  for (const [key,tools] of Object.entries(groups)) {
    const tab=$("editor-tab-"+key);
    const panel=h("div",{role:"tabpanel",id:"editor-tools-"+key,"aria-labelledby":tab.id,class:"editor-tools"});
    panels.set(key,panel);
    for (const [id,label,description] of tools) {
      const tool=$(id), summary=tool.querySelector("summary");
      summary.replaceChildren(h("span",{},label),h("small",{},description));
      tool.name="enhance-tools-"+key;
      panel.append(tool);
    }
    pane.insertBefore(panel,pane.querySelector(":scope > .mobile-jump"));
    tab.onclick=()=>select(key,{fromTabs:true});
  }
  nav.querySelector('[role="tablist"]').onkeydown=event=>{
    const i=tabs.indexOf(event.target);
    if (i<0) return;
    const to={ArrowLeft:(i+tabs.length-1)%tabs.length,ArrowRight:(i+1)%tabs.length,Home:0,End:tabs.length-1}[event.key];
    if (to===undefined) return;
    event.preventDefault();
    select(tabs[to].id.slice("editor-tab-".length),{focus:true,fromTabs:true});
  };
  pane.classList.add("enhance-editor");
  select("setup");nav.hidden=false;
  return {select};
}
