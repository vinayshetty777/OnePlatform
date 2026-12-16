import {draftFetch,workspaceFetch} from "/cv-assets/draft-client.mjs";
import {readCvUpload} from "/cv-assets/cv-upload-ui.mjs";
import {paginate} from "/cv-assets/cv-pages.js";
import {downloadDocumentPdf} from "/cv-assets/document-download.mjs";
import {documentLanguage,bindLanguagePicker} from "./document-language.mjs";
import {
  coverDocx, cleanCoverTitle, coverReference, coverBlocks, coverTitleContext, coverSubjectLine, coverPageFraction, COVER_TEMPLATES, emptyCover, migrateCover, migrateResume, parseCv, renderCoverHtml,
  resumeText, keywordMatch, postingCompany, postingAddress, cvContactLocation, senderHeadline, RESUME_FONTS,
} from "/cv-assets/studio-core.js";
import {showPortraitThumbnail,editorNavigation,applicationProject,fromJobSearch,loadDocument, createSaver, makeReorderable, moveInList, readLocal, extractCvDocument, applyPrintSize} from "/cv-assets/studio-ui.js";

import {POSTING_LIMIT,projectPosting} from "./posting-context.mjs";
const $ = id => document.getElementById(id);
const letterLanguage=bindLanguagePicker($("letter-language"));
const coverAccount=await document.querySelector(".op-header")?.accountReady;

function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key === "value" || key === "checked") node[key] = value;
    else if (value === true) node.setAttribute(key, "");
    else node.setAttribute(key, value);
  }
  for (const child of children.flat()) {
    if (child === undefined || child === null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

const input = (value, onChange, extra = {}) =>
  h("input", {type: "text", value: value || "", oninput: e => onChange(e.target.value), ...extra});
const area = (value, onChange, rows = 3) =>
  h("textarea", {rows, value: value || "", oninput: e => onChange(e.target.value)});
const button = (label, onClick, className = "ghost", extra = {}) =>
  h("button", {type: "button", class: className, onclick: onClick, ...extra}, label);
const handle = title => h("span", {class: "handle", title: title + " (drag to reorder)", "aria-hidden": "true"}, "⋮⋮");

const editorNav=editorNavigation($("enhance-editor-nav"),{
  setup:[
    ["letter-style","Template and style","Choose a layout, portrait and paper size"],
    ["letter-draft","Résumé and job posting","Choose a length and generate your letter"]
  ],
  edit:[
    ["letter-details","Letter details","Contact information, subject and sign-off"],
    ["letter-body","Letter body","Edit, move or remove individual paragraphs"]
  ],
  review:[
    ["letter-checks","Letter checks","Check the content before sending"],
    ["letter-files","Files and backups","Download text or manage a backup"]
  ]
},h);
$("edit-letter").onclick=()=>{
  editorNav.select("edit");
  $("letter-body").open=true;
  $("letter-body").querySelector("summary").focus();
};

// ---------- Startup: local cache and account copy ----------

let sourcePortrait, linkedResumeRevision="";
let storageKey = "";
try {
  const account = await document.querySelector(".op-header")?.accountReady;
  if (account) storageKey = account.storageKey || "";
} catch {}
const linkedFromResume=new URLSearchParams(location.search).get("from")==="resume" && Boolean(applicationProject);
if(storageKey && !location.search){
  const recent=await fetch("/api/application?latest-cover=1",{headers:{"X-Workspace-Account":storageKey}}).then(r=>r.ok?r.json():null).catch(()=>null);
  if(recent?.name)location.replace("/cover-letter?"+new URLSearchParams({project:recent.name,workspace:"1",from:"resume"}));
}
const localKey = storageKey && "studio:cover:" + storageKey+(applicationProject?"|"+applicationProject:"");
const resumeLocalKey = storageKey && "studio:resume:" + storageKey;
let coverFit = {fits: true};

const saver = createSaver("cover", localKey, (text,{retryable=false}={}) => {
  $("save-status").textContent=text;
  $("retry-save").hidden=!retryable;
},storageKey);
let generatedSaveFailed=false;
$("retry-save").onclick=async()=>{
  $("retry-save").disabled=true;
  try{
    if(await saver.flush() && generatedSaveFailed){
      draftStatus("Your cover letter is ready and saved to your account.");
      generatedSaveFailed=false;
    }
  }finally{$("retry-save").disabled=false;}
};
let cover, restoredWorkspaceCover;
{
  const loaded = await loadDocument("cover", localKey, migrateCover, emptyCover);
  cover = loaded.doc;
  restoredWorkspaceCover=Boolean(applicationProject && loaded.updatedAt);
  if (loaded.needsPush) saver(cover);
  if (!loaded.synced) $("save-status").textContent = "Saved in this browser. Sign in to sync across devices.";
}

// The resume saved in the Resume builder. Read from the local cache, which the builder keeps up to date.
function savedResume() {
  const local = readLocal(resumeLocalKey);
  if (!local) return null;
  try {
    return migrateResume(local.doc);
  } catch {
    return null;
  }
}

function refresh({structure = false} = {}) {
  saver(cover);
  renderPreview();
  renderChecks();
  if (structure) renderBody();
}

// ---------- Preview and checks ----------

function sampleForLength(mode) {
  const opening = "At Northbridge Market you are trying to understand why customers abandon a basket they have already filled. That was the question behind my last checkout project, and it is why I am applying for the Product Analyst position.";
  const evidence = [
    "At a small online retailer, I joined checkout events to support tickets. On mobile, a sharp drop appeared at the point where customers first saw the delivery fee. Reading the tickets helped me distinguish confusion about the price from a technical problem with the payment form.",
    "Before sharing that finding, I traced several orders through the raw events. A page refresh could record the same visit twice, so I rebuilt the funnel around sessions and checked the totals against completed orders.",
    "I worked with a designer to test showing the delivery fee on the basket page. We agreed on the primary measure before the test began and wrote down which customers should be included. That made it easier to explain the result when the first week's numbers arrived.",
    "The most difficult part was interpreting the smaller customer groups. A busy weekend changed the mix of returning shoppers. I showed the team the separate trends and explained where the sample was still too small to support a decision.",
    "For the weekly review I built a report that let colleagues move from the overall conversion figure to individual checkout steps. I wrote a short definition beside each measure so people could compare the same figures after I handed it over.",
    "A support colleague later spotted a cluster of tickets about gift cards. We followed one purchase together and discovered that the error message disappeared when the customer changed payment method. That conversation gave the team a much clearer starting point for the next experiment.",
    "I like working close enough to a product to see what the numbers leave out. Talking to the people answering customer questions changed which events I looked at and helped me write recommendations that a designer or engineer could actually test.",
    "I would bring that habit to your first checkout review. I would start by asking how the team defines a successful visit, read a handful of recent tickets, and follow a real basket from its first item through payment before proposing another dashboard."
  ];
  const close = "I would welcome the chance to walk you through the checkout report and hear which customer question your team wants to answer next. Thank you for considering my application.";
  const paragraphs = mode === "half" ? [opening, evidence[0] + " " + evidence[1], close] :
    [opening,...evidence.slice(0, mode === "three-quarter" ? 5 : 8),close];
  return {...emptyCover(),sender:{name:"Alex Morgan",phone:"+1 202 555 0146",email:"alex@example.com",location:"Berlin",links:"https://linkedin.com/in/example https://github.com/example"},
    job:{role:"Product Analyst"},recipient:{company:"Northbridge Market",address:"Berlin"},subject:"Application for Product Analyst",greeting:"Dear Northbridge team,",paragraphs:coverBlocks(paragraphs,coverReference(mode).blocks)};
}

const letterMeasure=h("div",{class:"length-measure sheet no-print","aria-hidden":"true"});
document.body.append(letterMeasure);

// Measure from the top of the printed sheet to the end of the signature.
const verifiedPrint=new WeakMap();
function fitLetter(letter,sheet=letterMeasure) {
  const paper = letter.settings.paper === "letter" ? "letter" : "a4";
  sheet.classList.toggle("letter",paper==="letter");
  const height = paper === "letter" ? 279.4 : 297;
  const fraction=coverPageFraction(letter.settings.lengthMode);
  // Reserve one line for differences in wrapping between the CSS sheet,
  // the browser print frame and the paginated PDF. The signature cannot split.
  const lineMm=(Number(letter.settings.size)||10.4)*(Number(letter.settings.leading)||1.3654)*25.4/72;
  const limit=(Math.min(height*fraction,height-16-lineMm)-15)*96/25.4;
  const markup=renderCoverHtml(letter);
  sheet.innerHTML=markup;
  const doc = sheet.querySelector(".doc");
  const measured = doc.offsetHeight;
  const fit = {size:Number(letter.settings.size), leading:Number(letter.settings.leading), height:measured, limit,
    fill:measured/limit, fits:measured <= limit};
  fit.onTarget = fit.fits && measured >= limit - 18;
  // Trust the actual page once we have measured it. A change to the text,
  // typography, paper or selected length invalidates the measurement.
  const verified=verifiedPrint.get(letter);
  if(verified?.paper===paper && verified.fraction===fraction && verified.markup===markup){
    fit.fits=verified.pages===1 && verified.signature<=fraction+.015;
    fit.onTarget=fit.fits && verified.signature>=(fraction===1 ? .91:fraction-.025);
  }
  return fit;
}

const autoSize=settings=>settings.autoSize ?? Number(settings.size)===10.4;

// A verified full letter can inherit 12 pt type and spacing chosen for a
// different header. Refit the layout only, keeping the saved text and the
// user's original settings when they switch back to another template.
function pairedLetterLayout(letter) {
  if(!COVER_TEMPLATES.find(t=>t.id===letter.template)?.ats ||
     !autoSize(letter.settings) || !letter.paragraphs.some(p=>p.trim()))return letter;
  const first=fitLetter(letter);
  if(first.fits)return letter;
  const start=Number(letter.settings.size)||10.4;
  const leading=letter.fitLeading || Number(letter.settings.leading) || 1.3654;
  const min=letter.settings.leadingSelected?leading:Math.min(1.22,leading);
  for(const size of [...new Set([start,11.5,11,10.5,10.4])]){
    if(size>start)continue;
    const candidate={...letter,settings:{...letter.settings,size},fitLeading:min};
    if(!fitLetter(candidate).fits)continue;
    let low=min,high=leading;
    for(let i=0;i<7;i++){
      const mid=(low+high)/2;
      if(fitLetter({...candidate,fitLeading:mid}).fits)low=mid;
      else high=mid;
    }
    return {...candidate,fitLeading:low};
  }
  return letter;
}

// Keep every verified sentence. Check the actual paper before spending
// another write + review round on a difference in line wrapping.
async function fitVerifiedText(letter){
  const automatic=autoSize(letter.settings);
  const sizes=automatic?[10.4,10.5,11,11.5,12]:[Number(letter.settings.size)];
  const base=Number(letter.settings.leading)||1.3654;
  const originalSettings=letter.settings,originalLeading=letter.fitLeading;
  let best;
  for(const size of sizes){
    const settings={...originalSettings,size,autoSize:automatic};
    let low=letter.settings.leadingSelected?base:Math.min(base,1.22);
    let high=letter.settings.leadingSelected?base:Math.max(base,1.7);
    // Measure both ends first. Only search within a range that can fit.
    const measure=leading=>fitLetter({...letter,settings,fitLeading:leading});
    if(!measure(low).fits)break;
    if(measure(high).fill<.94)continue;
    for(let i=0;i<6 && high>low;i++){
      const leading=(low+high)/2,fit=measure(leading);
      if(fit.fits)low=leading;else high=leading;
    }
    const fit=measure(low);
    const penalty=Math.abs(1-fit.fill)*5+Math.abs(low-base);
    if(!best || penalty<best.penalty)best={settings,leading:low,penalty};
  }
  if(!best)return false;
  letter.settings=best.settings;
  letter.fitLeading=best.leading;
  await checkSignaturePage(letter);
  if(fitLetter(letter).onTarget)return true;
  letter.settings=originalSettings;
  letter.fitLeading=originalLeading;
  verifiedPrint.delete(letter);
  return false;
}

function fitGeneratedBody(letter,reference) {
  const initial=fitLetter(letter);
  if(initial.fits && initial.limit-initial.height<=3 && letter.paragraphs.length===reference.blocks)return false;
  const segmenter=new Intl.Segmenter(letter.language,{granularity:"sentence"});
  const split=p=>Array.from(segmenter.segment(p),s=>s.segment.trim()).filter(Boolean);
  if(letter.paragraphs.length!==reference.blocks)return false;
  // Keep the approved paragraph boundaries. Only if the measured revision
  // still overflows, trim whole sentences from the longest paragraph first.
  // Protect each opening and the final invitation.
  const groups=letter.paragraphs.map(split);
  if(groups.some(group=>!group.length))return false;
  let best=initial.fits?{blocks:letter.paragraphs,fit:initial}:null;
  if(!best){
    const cuts=[];
    const lengths=groups.map(group=>group.join(" ").length);
    const remaining=groups.map(group=>group.length);
    for(;;){
      let slot=-1;
      for(let i=0;i<groups.length;i++){
        if(remaining[i]>1 && (slot<0 || lengths[i]>lengths[slot]))slot=i;
      }
      if(slot<0)break;
      const index=slot===groups.length-1?groups[slot].length-remaining[slot]:remaining[slot]-1;
      lengths[slot]-=groups[slot][index].length+1;
      remaining[slot]--;
      cuts.push(slot);
    }
    let low=1,high=cuts.length;
    while(low<=high){
      const count=Math.floor((low+high)/2);
      const keep=groups.map(group=>group.length);
      for(let i=0;i<count;i++)keep[cuts[i]]--;
      const blocks=groups.map((group,i)=>(i===groups.length-1?group.slice(-keep[i]):group.slice(0,keep[i])).join(" "));
      const fit=fitLetter({...letter,paragraphs:blocks});
      if(fit.fits){best={blocks,fit};high=count-1;}
      else low=count+1;
    }
  }
  if(!best || best.blocks.length!==reference.blocks)return false;
  letter.paragraphs=best.blocks;
  // Reconcile sub-paragraph differences with a small typographic adjustment.
  // The signature follows actual text. No spacer is inserted.
  if(!letter.settings.leadingSelected && best.fit.limit-best.fit.height>3){
    const base=Number(letter.settings.leading)||1.3654;
    let low=base,high=base+.34;
    for(let step=0;step<7;step++){
      const leading=(low+high)/2;
      const fit=fitLetter({...letter,fitLeading:leading});
      if(fit.fits){
        low=leading;letter.fitLeading=leading;
        if(fit.limit-fit.height<=2)break;
      }else high=leading;
    }
  }
}

// Use the same pagination engine as Download PDF for generated letters.
// Font rounding and different line breaks can move an intact signature to page two.
async function checkSignaturePage(letter) {
  const approx=fitLetter(letter);
  if(!approx.fits || approx.fill<.84)return;
  const fraction=coverPageFraction(letter.settings.lengthMode);
  const target=fraction===1 ? .94 : fraction;
  const frame=h("iframe",{class:"length-measure no-print","aria-hidden":"true",tabindex:"-1"});
  document.body.append(frame);
  try{
    const original=letter.fitLeading || Number(letter.settings.leading) || 1.3654;
    const paper=letter.settings.paper==="letter"?"letter":"a4";
    let leading=original, min=Math.min(original,1.2), max=Math.max(original,1.72), best;
    // Search a small interval around the chosen spacing. Retain the best
    // complete page even if the next trial causes an extra line to wrap.
    for(let attempt=0;attempt<(letter.settings.leadingSelected?1:4);attempt++){
      const markup=renderCoverHtml(letter,{leading});
      const {pages}=await paginate(frame,markup,paper,"Cover letter");
      const page=frame.contentDocument.querySelector(".pagedjs_page");
      const bounds=page?.getBoundingClientRect();
      const closing=page?.querySelector(".closing")?.getBoundingClientRect();
      if(!bounds?.height)return;
      if(pages>1 || !closing){
        max=leading;
        leading=Math.max(min,leading-.045);
      }else{
        const signature=(closing.bottom-bounds.top)/bounds.height;
        if(!best || Math.abs(signature-target)<Math.abs(best.signature-target))best={leading,signature};
        if(Math.abs(signature-target)<=.009)break;
        if(signature<target)min=leading;else max=leading;
        const change=(target-signature)*leading/Math.max(.18,target-.26);
        leading=Math.max(min,Math.min(max,leading+change));
      }
      if(max-min<.006)break;
      if(leading===max && max<original)leading=(max+min)/2;
    }
    if(best && !letter.settings.leadingSelected)letter.fitLeading=best.leading;
    verifiedPrint.set(letter,{markup:renderCoverHtml(letter),paper,fraction,pages:best?1:2,signature:best?.signature||0});
  } catch {
    // The verified letter remains editable if the print library is offline.
  } finally {frame.remove();}
}

function renderPreview() {
  const sample = $("sample-letter");
  sample.className = "sheet" + (cover.settings.paper === "letter" ? " letter" : "");
  sample.innerHTML = renderCoverHtml({...sampleForLength(cover.settings.lengthMode), template:cover.template, settings:{...cover.settings,portrait:""}});
  const sheet = $("sheet");
  sheet.className = "sheet" + (cover.settings.paper === "letter" ? " letter" : "");
  const showingSample = !cover.paragraphs.some(paragraph=>paragraph.trim());
  const preview = showingSample ? {...sampleForLength(cover.settings.lengthMode), template:cover.template, settings:cover.settings} : cover;
  sheet.classList.toggle("no-print", showingSample);
  $("sample-panel").hidden = showingSample;
  const paper = cover.settings.paper === "letter" ? "letter" : "a4";
  const fitted=showingSample?preview:pairedLetterLayout(preview);
  const fit = fitLetter(fitted,sheet);
  if(!showingSample && autoSize(cover.settings))$("size").options[0].textContent="Auto · "+fit.size+" pt";
  coverFit = fit;
  const paperName = paper === "letter" ? "US Letter" : "A4";
  $("page-meta").textContent = showingSample ? "Sample cover letter in your selected template. Write or generate a letter to see yours here." : fit.onTarget
    ? "Fits the "+(100*coverPageFraction(cover.settings.lengthMode)+"% page")+" target on " + paperName + (fit.size !== Number(cover.settings.size) ? " at " + fit.size + " pt to make it fit." : ". Use the print dialog to save a PDF.")
    : fit.fits ? "Below the " + Math.round(100 * coverPageFraction(cover.settings.lengthMode)) + "% target. Add another relevant example to fill the selected length."
    : "Too long for the selected length on " + paperName + ". Shorten the letter. Printing is paused until it fits.";
  applyPrintSize(paper);
  if(cover.draftSource==="starter" && !showingSample)$("page-meta").textContent="Starter letter for your review. "+$("page-meta").textContent;
  if(cover.draftSource==="assisted" && !showingSample)$("page-meta").textContent="Includes additional suggested wording for your review. "+$("page-meta").textContent;
  $("print").disabled = showingSample || !fit.fits;
}

function coverChecks() {
  const paragraphs = cover.paragraphs.map(p => p.trim()).filter(Boolean);
  const text = [cover.greeting, ...paragraphs, cover.closing].join("\n");
  const words = paragraphs.join(" ").split(/\s+/).filter(Boolean).length;
  const company = cover.recipient.company.trim();
  const role = cover.job.role.trim();
  const match = cover.job.role && $("job").value.trim() ? keywordMatch(text, $("job").value) : null;
  const groups = [
    ["Letter", [
      [!!cover.sender.name.trim(), "Your name in the header", "Add your name to the header."],
      [/@/.test(cover.sender.email), "Email address present", "Add an email address."],
      [paragraphs.length === coverReference(cover.settings.lengthMode).blocks, "Paragraphs match the reference layout", "Use " + coverReference(cover.settings.lengthMode).blocks + " paragraphs for this length."],
      [coverFit.onTarget, "Fills the selected page length", $("page-meta").textContent],
      [!!cover.greeting.trim() && !!cover.closing.trim(), "Greeting and sign-off present", "Add a greeting and a closing line."],
    ]],
    ["Targeting", [
      [!!company, "Company named", "Add the company you are applying to."],
      [!!role, "Role named", "Add the job title you are applying for."],
      [!company || text.includes(company), "Company named in the body", "Mention the company in the body text."],
      [!/\[(company|name|role|firmenname)\]|lorem ipsum|dear \[/i.test(text), "No placeholder text", "Replace placeholders with real details."],
    ]],
  ];
  if (match) groups.push(["Job match", [[match.percent >= 50, "Keyword coverage " + match.percent + "%",
    "Consider these terms if they reflect your experience: " + match.missing.slice(0, 6).join(", ") + "."]]]);
  const all = groups.flatMap(([, items]) => items);
  return {groups, score: Math.round(all.filter(([ok]) => ok).length / all.length * 100)};
}

function renderChecks() {
  const {groups, score} = coverChecks();
  $("checks").replaceChildren(
    h("p", {}, h("span", {class: "score"}, score + "%"), " of checks passed"),
    ...groups.map(([label, items]) => h("details", {class: "check-group"},
      h("summary", {}, label + " · " + items.filter(([ok]) => ok).length + " of " + items.length),
      h("ul", {class: "check-list"}, ...items.map(([ok, pass, review]) => h("li", {},
        h("span", {class: ok ? "pass" : "review"}, ok ? "Pass " : "Review "), ok ? pass : review))),
    )),
  );
}

// ---------- Template and style ----------

let comparing;
function letterExample(id) {
  const started=cover.paragraphs.some(paragraph=>paragraph.trim());
  return {...(started?cover:sampleForLength(cover.settings.lengthMode)),template:id,settings:cover.settings};
}
function compare(id) {
  comparing=id;
  $("layout-paper").innerHTML=renderCoverHtml(pairedLetterLayout(letterExample(id)));
  $("layout-name").textContent=COVER_TEMPLATES.find(t=>t.id===id).name;
  for(const card of $("gallery").children)card.setAttribute("aria-pressed",String(card.value===id));
}
function populatePicker() {
  const choices=COVER_TEMPLATES.filter(t=>$("letter-filter").value==="all" || ($("letter-filter").value==="ats"?t.ats:t.portrait));
  $("gallery").replaceChildren(...choices.map(t=>{
    const mini=h("span",{class:"layout-mini",inert:true,"aria-hidden":"true"});
    mini.innerHTML=renderCoverHtml(letterExample(t.id));
    return h("button",{type:"button",value:t.id,...(t.ats?{title:t.note}:{}),onclick:()=>compare(t.id)},mini,t.name);
  }));
  compare(choices.some(t=>t.id===comparing)?comparing:choices[0].id);
}
$("choose-letter").onclick=$("style-picker").onclick=()=>{
  comparing=cover.template;$("letter-filter").value="all";populatePicker();$("layout-dialog").showModal();
  $("gallery").querySelector('[aria-pressed="true"]')?.scrollIntoView({block:"nearest",inline:"nearest"});
};
$("letter-filter").onchange=populatePicker;
$("close-layout").onclick=()=>$("layout-dialog").close();
$("use-layout").onclick=()=>{cover.template=comparing;renderGallery();refresh();$("layout-dialog").close();};
function renderGallery() {
  $("choose-letter").textContent="Compare templates · "+COVER_TEMPLATES.find(t=>t.id===cover.template).name;
  $("letter-length").value=cover.settings.lengthMode || "full";
  letterLanguage.set(cover.settings.language || "en");
  const portrait=sourcePortrait ?? cover.settings.portrait;
  showPortraitThumbnail($("photo-thumb"),portrait);
  $("clear-image").disabled=!portrait;
  $("photo-side").value=cover.settings.portraitSide || "left";$("photo-shape").value=cover.settings.portraitShape || "round";
}
$("letter-length").onchange=e=>{cover.settings.lengthMode=e.target.value;refresh();};
$("letter-language").onchange=e=>{if(e.target.value!=="other"){cover.settings.language=e.target.value;saver(cover);}};
$("photo-side").onchange=e=>{cover.settings.portraitSide=e.target.value;refresh();};
$("photo-shape").onchange=e=>{cover.settings.portraitShape=e.target.value;refresh();};
$("clear-image").onclick=()=>{sourcePortrait="";delete cover.settings.portrait;$("letter-image").value="";renderGallery();refresh();};
$("letter-image").onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  try {
    if(file.size>8*1024*1024)throw Error("Choose a photo under 8 MB.");
    const image=await createImageBitmap(file),size=Math.min(image.width,image.height);
    const canvas=document.createElement("canvas");canvas.width=canvas.height=144;
    canvas.getContext("2d").drawImage(image,(image.width-size)/2,(image.height-size)/2,size,size,0,0,144,144);
    image.close();cover.settings.portrait=canvas.toDataURL("image/jpeg",.76);sourcePortrait=cover.settings.portrait;renderGallery();refresh();
  } catch(error){draftStatus(error.message);}
};
function bindStyle() {
  const font=$("letter-font");
  if(font.options.length===1)for(const face of RESUME_FONTS)font.add(new Option(face,face));
  font.value=cover.settings.font || "";
  font.onchange=()=>{cover.settings.font=font.value;refresh();};
  $("accent").value = cover.settings.accent;
  $("paper").value = cover.settings.paper;
  $("size").value = autoSize(cover.settings)?"auto":String(cover.settings.size);
  $("size").options[0].textContent=autoSize(cover.settings) && cover.paragraphs.some(p=>p.trim())
    ?"Auto · "+cover.settings.size+" pt":"Auto · 10.4–12 pt";
  if($("leading").options[0].value!=="auto")$("leading").prepend(new Option("Auto","auto"));
  $("leading").value = cover.settings.leadingSelected?String(cover.settings.leading):"auto";
  $("accent").oninput = e => { cover.settings.accent = e.target.value; cover.settings.accentSelected=true; refresh(); };
  $("paper").onchange = e => { cover.settings.paper = e.target.value; refresh(); };
  $("size").onchange = e => {
    cover.settings.autoSize=e.target.value==="auto";
    cover.settings.size=cover.settings.autoSize?10.4:Number(e.target.value);
    delete cover.fitLeading;
    $("size").options[0].textContent="Auto · 10.4–12 pt";
    refresh();
  };
  $("leading").onchange = e => {
    delete cover.fitLeading;
    cover.settings.leadingSelected=e.target.value!=="auto";
    cover.settings.leading=cover.settings.leadingSelected?Number(e.target.value):1.3654;
    refresh();
  };
}

// ---------- Details ----------

let rolePosting="", companyPosting="", manualAddressJob=cover.recipient.addressManual?cover.sourceJob:"",linkedProfile;
function renderDetails() {
  const field = (label, value, onChange, type = "text") => h("label", {}, label, input(value, onChange, {type}));
  const subjectField=input(coverSubjectLine(cover), v=>{cover.subject=v;cover.subjectManual=true;refresh();});
  $("details").replaceChildren(
    field("Your name", cover.sender.name, v => { cover.sender.name = v; refresh(); }),
    field("Your professional headline", cover.sender.headline || "", v => { cover.sender.headline = v; refresh(); }),
    field("Email", cover.sender.email, v => { cover.sender.email = v; refresh(); }, "email"),
    field("Phone", cover.sender.phone, v => { cover.sender.phone = v; refresh(); }),
    field("Profile links", cover.sender.links || "", v => { cover.sender.links = v; refresh(); }),
    field("Your location", cover.sender.location, v => { cover.sender.location = v; refresh(); }),
    field("Date", cover.date, v => { cover.date = v; refresh(); }, "date"),
    field("Hiring manager or team (optional)", cover.recipient.name, v => { cover.recipient.name = v; refresh(); }),
    field("Company", cover.recipient.company, v => { cover.recipient.company = v; companyPosting=jobText(); refresh(); }),
    field("Company address (optional)", cover.recipient.address, v => { cover.recipient.address = v; cover.recipient.addressManual=true; manualAddressJob=jobText(); refresh(); }),
    field("Job title you are applying for", cover.job.role, v => {
      cover.job.role = v; rolePosting=jobText(); $("draft-role").value=v;
      if(!cover.subjectManual){
        cover.subject=coverSubjectLine({...cover,subject:"",subjectManual:false});
        subjectField.value=cover.subject;
      }
      refresh();
    }),
    h("label", {}, "Subject line (optional)", subjectField),
    field("Greeting", cover.greeting, v => { cover.greeting = v; refresh(); }),
    field("Closing", cover.closing, v => { cover.closing = v; refresh(); }),
  );
}

// ---------- Body paragraphs ----------

function renderBody() {
  const active=$("body").querySelector("details[open] textarea")?.value;
  const paragraphs = cover.paragraphs;
  $("edit-letter").hidden=!paragraphs.some(p=>p.trim());
  $("body").replaceChildren(
    ...paragraphs.map((text, index) => {
      const paragraphHandle = handle("Paragraph");
      const hint=h("small",{},text.slice(0,68));
      const feedback=h("small",{role:"status"});
      const fields=h("div",{class:"outline-fields"},
        area(text,value=>{paragraphs[index]=value;hint.textContent=value.slice(0,68);refresh();},4),
        h("div", {class: "row-actions"},
          button("Enhance this block",async e=>{
            const control=e.currentTarget,original=paragraphs[index],snapshot=JSON.stringify(paragraphs);
            const profile=$("cv-text").value.trim()||cover.sourceCv,job=jobText()||cover.sourceJob,language=cover.language||"en";
            if(!original.trim()||!profile||!job){feedback.textContent="Add the résumé, posting and paragraph first.";return;}
            control.disabled=true;feedback.textContent="Revising this paragraph…";
            try{
              const r=await draftFetch("/api/draft",{method:"POST",headers:{"Content-Type":"application/json","X-Workspace-Account":storageKey},body:JSON.stringify({kind:"cover_block",profile,job,language,block:original})});
              const data=await r.json();if(!r.ok || !data.text)throw Error(data.error||"Could not revise this paragraph.");
              if(!control.isConnected || cover.paragraphs!==paragraphs || JSON.stringify(paragraphs)!==snapshot || ($("cv-text").value.trim()||cover.sourceCv)!==profile || (jobText()||cover.sourceJob)!==job)return;
              paragraphs[index]=data.text;fields.querySelector("textarea").value=data.text;hint.textContent=data.text.slice(0,68);refresh();
              feedback.textContent=data.text===original?"Reviewed. The current wording was retained.":"Paragraph updated.";
            }catch(error){feedback.textContent=error.message;}finally{control.disabled=false;}
          },"ghost"),feedback,
          button("Up", () => { moveInList(paragraphs, index, index - 1); refresh({structure: true}); }, "ghost", {disabled: index === 0}),
          button("Down", () => { moveInList(paragraphs, index, index + 1); refresh({structure: true}); }, "ghost", {disabled: index === paragraphs.length - 1}),
          button("Remove", () => { paragraphs.splice(index, 1); refresh({structure: true}); }, "danger", {disabled: paragraphs.length <= 1}),
        ),
      );
      const fold=h("details",{class:"outline-item",name:"letter-paragraphs"},
        h("summary",{},paragraphHandle,h("span",{class:"outline-caption"},h("strong",{},"Paragraph "+(index+1)),hint)),fields);
      if(text===active)fold.open=true;
      const card=h("div",{class:"card"},fold);
      makeReorderable(card, paragraphHandle, () => ({group: "paragraphs", index}),
        (from, to) => { moveInList(paragraphs, from, to); refresh({structure: true}); });
      return card;
    }),
    h("div", {class: "toolbar"}, button("Add paragraph", () => {
      if (paragraphs.length >= 12) return;
      paragraphs.push("");
      refresh({structure: true});
      const fold=$("body").querySelectorAll(".outline-item")[paragraphs.length-1];
      fold.open=true;fold.querySelector("textarea").focus();
    }, "ghost")),
  );
}

// ---------- Drafting ----------

$("cv-text").addEventListener("paste",e=>{
  const field=e.currentTarget;
  if(field.selectionStart===0 && field.selectionEnd===field.value.length)sourcePortrait="";
});
$("cv-text").addEventListener("input",()=>{if(!$("cv-text").value.trim())sourcePortrait="";});
const draftStatus = text => { $("draft-status").textContent = text; };

// Show verified text while a page-length revision is pending. Keep the saved
// document unchanged and prevent exporting a different version to the one shown.
function previewDuringRevision(candidate){
  const sheet=$("sheet");
  const controls=["download-pdf","download-docx","download-txt","export-json"].map($);
  const disabled=controls.map(el=>el.disabled);
  fitLetter(candidate,sheet);
  sheet.classList.add("no-print");
  $("page-meta").textContent="Verified draft · Adjusting the page length…";
  $("print").disabled=true;
  controls.forEach(el=>{el.disabled=true;});
  return ()=>controls.forEach((el,i)=>{el.disabled=disabled[i];});
}
const jobText = () => $("job").value.trim();
function refreshTitleHint(listing=""){
  const {role}=coverTitleContext(jobText(),listing);
  $("draft-role").value="";
  $("draft-role").placeholder=role || "Use the posting title";
  return role;
}

$("use-saved").onclick = () => {
  const resume = savedResume();
  if (!resume) return draftStatus("No saved résumé found. Upload a file or paste the text.");
  sourcePortrait=resume.settings.portrait || "";renderGallery();
  $("cv-text").value = resumeText(resume).trim() || resume.sourceCv || "";
  linkedProfile={text:$("cv-text").value,personal:resume.personal};
  draftStatus("Saved résumé loaded.");
};

$("cv-file").onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  $("generate").disabled = true;
  $("cv-file").disabled = true;
  try {
    const document=await readCvUpload(event.target,file,extractCvDocument);
    $("cv-text").value=document.text;
    sourcePortrait=document.portrait;renderGallery();
    draftStatus($("cv-text").value.trim() ? (sourcePortrait?"Résumé and profile photo loaded.":"Résumé loaded.") : "No readable text found. Paste your résumé below.");
  } catch (error) {
    $("cv-text").value = "";
    draftStatus(error.message);
  } finally {
    event.target.value = "";
    $("cv-file").disabled = $("generate").disabled = false;
  }
};

let importedUrl = "";
let readingPosting = false;
async function readPosting(link) {
  if (readingPosting) return false;
  readingPosting = true;
  $("fetch-job").disabled = true;
  const status = $("job-link-status");
  status.textContent = "Reading the posting…";
  const previous = jobText();
  try {
    const response = await fetch("/api/job-text", {method:"POST", headers:{"Content-Type":"application/json",...(storageKey?{"X-Workspace-Account":storageKey}:{})}, body:JSON.stringify({url:link,project:applicationProject})});
    const result = await response.json();
    if (!response.ok || !result.text?.trim()) throw Error(result.error || "Could not read the posting. Paste its description below.");
    if ($("job-url").value.trim() !== link || jobText() !== previous) {
      status.textContent = "The input changed. Use Get description to read the current link.";
      return false;
    }
    cover.recipient.company = result.company || postingCompany(result.text);
    manualAddressJob="";
    cover.recipient.addressManual=false;
    cover.recipient.address=postingAddress(result.text,cover.recipient.company);
    $("job").value = result.text.trim().slice(0,POSTING_LIMIT);
    cover.job.role=refreshTitleHint(result.title);
    cover.subjectManual=false;
    cover.subject=coverSubjectLine({...cover,subject:""});
    companyPosting=rolePosting=jobText();
    importedUrl = link;
    renderDetails();
    refresh();
    status.textContent = result.truncated?"Imported the first 24,000 characters. Review the requirements against the employer posting.":"Description added. You can edit it below.";
    return true;
  } catch (error) {
    status.textContent = error.message || "Could not read the posting. Paste its description below.";
    return false;
  } finally {
    readingPosting = false;
    $("fetch-job").disabled = false;
  }
}
$("fetch-job").onclick = () => {
  const link = $("job-url").value.trim();
  if (link) return readPosting(link);
  $("job-link-status").textContent = "Enter a job posting link.";
  $("job-url").focus();
};

$("generate").onclick = async () => {
  const profile = $("cv-text").value.trim();
  if (profile.length < 100) return draftStatus("Upload or paste your résumé first.");
  if (readingPosting) return draftStatus("Wait for the posting to finish loading.");
  if (/^https?:\/\/\S+$/i.test(jobText())) $("job-url").value = jobText();
  const link = $("job-url").value.trim();
  if (link && (link !== importedUrl || !jobText() || jobText() === link) && !await readPosting(link)) {
    return draftStatus("Clear the link to use a pasted description, or try another posting.");
  }
  const job = jobText();
  if (profile.length < 100 || job.length < 10) return draftStatus("Add your résumé and the job description first.");
  $("generate").disabled = $("cv-file").disabled = true;
  $("verified-letter-paragraphs")?.remove();
  draftStatus("Matching your résumé to the job and drafting your letter…");
  let restoreExports;
  try {
    const resume = parseCv(profile);
    if(linkedProfile?.text===profile)resume.personal={...linkedProfile.personal};
    resume.personal.location=cvContactLocation(resume.personal.location);
    const mode=cover.settings.lengthMode || "full", requested=letterLanguage.read();
    const template=cover.template, reference=coverReference(mode), paper=cover.settings.paper || "a4";
    const originalRole=cover.job.role, originalCompany=cover.recipient.company;
    const originalStyle=JSON.stringify(cover.settings);
    const roleOverride=cleanCoverTitle($("draft-role").value.trim()),companyOverride=$("draft-company").value.trim();
    const belongs=(value,lastPosting)=>value && (lastPosting===job || job.toLowerCase().includes(value.toLowerCase()));
    const submittedRole=coverTitleContext(job,rolePosting===job?originalRole:"",roleOverride).role;
    const submittedCompany=belongs(originalCompany,companyPosting)?originalCompany:postingCompany(job);
    const requestDraft=async (targetWords,resize,role=submittedRole)=>{
      const response=await draftFetch("/api/draft",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({kind:"cover_letter",profile,job,role,roleOverride,company:companyOverride||submittedCompany,language:requested,country:coverAccount?.country,recipientName:cover.recipient.name,lengthMode:mode,format:template,paper,targetWords,fitPage:true,resize})});
      const data=await response.json();
      if(data.source==="retry" || data.source==="starter")return {starter:true,data};
      if(!response.ok)throw Error(data.error || "Could not load your draft.");
      if(!documentLanguage(data.language) || (requested!=="original" && data.language!==requested) ||
          data.validated!==true || typeof data.cover_letter!=="string" || !data.cover_letter.trim())
        throw Error("The letter service returned an incomplete response. Your current letter is saved.");
      const frame=Object.fromEntries(["subject","greeting","closing"].map(key=>[key,data[key]]));
      if (!["en","de"].includes(data.language) && !Object.values(frame).every(value=>typeof value==="string" && value.trim()))
        throw Error("The letter service returned an incomplete translation. Please try again.");
      const verifiedRole=coverTitleContext(job,data.role || submittedRole,roleOverride).role;
      return {frame,role:verifiedRole,company:data.company??submittedCompany,language:data.language,starter:data.validated!==true,
        paragraphs:data.cover_letter.trim().split(/\n+/).map(cleanCoverTitle).filter(Boolean)};
    };
    const draft=await requestDraft(reference.words);
    if(draft.starter){
      $("generate").textContent="Retry AI draft";
      if(!cover.paragraphs.some(p=>p.trim()) && draft.data?.greeting){
        cover={...cover,language:draft.data.language,greeting:draft.data.greeting,closing:draft.data.closing,subject:draft.data.subject||"",sender:{...cover.sender,...resume.personal}};
        renderDetails();renderPreview();
      }
      const verified=draft.data?.verifiedParagraphs;
      if(Array.isArray(verified) && verified.length){
        const preview=document.createElement("details");
        preview.id="verified-letter-paragraphs";
        const title=document.createElement("summary");
        title.textContent="Verified paragraphs";
        preview.append(title);
        for(const text of verified){
          const paragraph=document.createElement("p");
          paragraph.textContent=text;
          preview.append(paragraph);
        }
        $("draft-status").after(preview);
      }
      if(draft.data?.failedChecks?.includes("provider_unavailable")){
        const local=["localhost","127.0.0.1"].includes(location.hostname);
        return draftStatus(local
          ? "AI drafting is off in this local preview. Restart the preview with AI configured, then retry. Your résumé and job details are still here."
          : "Letter drafting is temporarily unavailable. Your résumé and job details are still here. Please retry in a moment.");
      }
      return draftStatus("The AI could not verify a complete letter. "+(verified?.length
        ?"You can read the verified paragraphs below. Retry to finish your letter."
        :"Your résumé and job details are still here. Please retry."));
    }
    $("generate").textContent="Generate letter";
    const {role,company}=draft;
    const de=draft.language==="de", sameLanguage=(cover.language||"en")===draft.language;
    const sameTarget=originalCompany===company && originalRole===role;
    const keepSubject=sameTarget && sameLanguage && cover.sourceJob===job && cover.subjectManual===true;
    const candidate={...cover,sourceCv:profile,sourceJob:job,postingUrl:$("job-url").value.trim(),fitLeading:null,language:draft.language,draftSource:draft.starter?"starter":"model",job:{role},recipient:sameTarget?{...cover.recipient,company}:{...emptyCover().recipient,company},
      settings:{...cover.settings,marketCountry:coverAccount?.country,...(sourcePortrait!==undefined?{portrait:sourcePortrait}:{})},paragraphs:draft.paragraphs,
      subjectManual:keepSubject,subject:keepSubject?cover.subject:draft.frame.subject || "",
      greeting:sameTarget && sameLanguage && cover.greeting && !["Dear Hiring Manager,","Sehr geehrte Damen und Herren,"].includes(cover.greeting)?cover.greeting:draft.frame.greeting || (de?"Sehr geehrte Damen und Herren,":"Dear Hiring Manager,"),
      closing:sameLanguage && cover.closing && !["Kind regards,","Mit freundlichen Grüßen"].includes(cover.closing)?cover.closing:draft.frame.closing || (de?"Mit freundlichen Grüßen":"Kind regards,"),
      sender:{...cover.sender}};
    // Measure each new draft from the template default, independent of how
    // much space the previous letter needed.
    if(autoSize(candidate.settings))Object.assign(candidate.settings,{size:10.4,autoSize:true});
    candidate.subject=coverSubjectLine(candidate);
    if(linkedResumeRevision)candidate.resumeRevision=linkedResumeRevision;
    candidate.recipient.addressManual=manualAddressJob===job && originalCompany===company;
    candidate.recipient.address=candidate.recipient.addressManual ? cover.recipient.address : postingAddress(job,company);
    const sameSender=resume.personal.name && resume.personal.name===cover.sender.name;
    for(const key of ["name","headline","email","phone","links"])candidate.sender[key]=resume.personal[key] || (sameSender?cover.sender[key]:"") || "";
    candidate.sender.location=resume.personal.location;
    const inputsChanged=()=>$("cv-text").value.trim()!==profile || jobText()!==job || cover.job.role!==originalRole ||
       cover.recipient.company!==originalCompany || cleanCoverTitle($("draft-role").value.trim())!==roleOverride ||
       $("draft-company").value.trim()!==companyOverride || $("letter-language").value!==requested ||
       JSON.stringify(cover.settings)!==originalStyle || cover.template!==template;
    candidate.paragraphs=coverBlocks(candidate.paragraphs,reference.blocks,candidate.language);
    let fit=fitLetter(candidate);
    let fitted=!fit.onTarget && candidate.paragraphs.length===reference.blocks && await fitVerifiedText(candidate);
    // One size adjustment for a reviewed letter. A temporary outage during resizing must preserve the first result.
    if(!draft.starter && !fit.onTarget && !fitted){
      const header=fitLetter({...candidate,paragraphs:[]}).height;
      const words=Array.from(new Intl.Segmenter(draft.language,{granularity:"word"}).segment(candidate.paragraphs.join(" "))).filter(word=>word.isWordLike).length;
      const targetWords=Math.max(80,Math.min(650,Math.round(words*(fit.limit-header-10)/Math.max(1,fit.height-header))));
      // Size the revision against the actual, verified body. A short draft can
      // need a second pass even when our measured target equals the original request.
      if(Math.abs(targetWords-words)>12 && !inputsChanged()){
        try {
          draftStatus("Adjusting the verified letter to fit your selected layout…");
          restoreExports=previewDuringRevision(candidate);
          const second=await requestDraft(targetWords,
            {direction:fit.fits?"expand":"shorten",previousBody:candidate.paragraphs.join("\n\n")},role);
          if(!second.starter && second.language===draft.language && second.role===role){
            // The revised body may exceed the page by just one line. Try
            // complete sentences first, preserving the opening and closing.
            const revision={...candidate,paragraphs:coverBlocks(second.paragraphs,reference.blocks,candidate.language)};
            let resized=fitLetter(revision);
            if(!resized.onTarget && await fitVerifiedText(revision)){
              Object.assign(candidate,revision);
              const verification=verifiedPrint.get(revision);
              if(verification)verifiedPrint.set(candidate,verification);
              fitted=true;
            }else if(!resized.fits){
              fitGeneratedBody(revision,reference);
              resized=fitLetter(revision);
            }
            if(!fitted && ((!fit.fits && resized.height<fit.height) || (resized.fits && Math.abs(1-resized.fill)<Math.abs(1-fit.fill)))){
              candidate.paragraphs=revision.paragraphs;fit=resized;
            }
          }
        } catch { /* Keep the reviewed draft. */ }
      }
    }
    if(!fitted){
      fitGeneratedBody(candidate,reference);
      await checkSignaturePage(candidate);
    }
    if(inputsChanged()){
      renderPreview();return draftStatus("Your inputs changed. Generate again using the updated details.");
    }
    companyPosting=rolePosting=job;
    $("draft-role").placeholder=role || "Use the posting title";
    cover = candidate;
    $("sample-panel").open = false;
    rebuildAll();
    generatedSaveFailed=!await saver.flush();
    if(generatedSaveFailed)return draftStatus("Your letter is ready. Reconnect and choose Retry save beside the preview.");
    draftStatus("Your letter is ready and was checked against your résumé and the posting."+(!coverFit.onTarget?" See the preview for the page-length check.":""));
  } catch(error){$("generate").textContent="Retry AI draft";renderPreview();draftStatus(error.message || "Letter generation failed. Please retry.");} finally {
    restoreExports?.();
    $("generate").disabled = $("cv-file").disabled = false;
  }
};

// ---------- Import, export, reset ----------

$("export-json").onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(cover, null, 2)], {type: "application/json"}));
  const link = h("a", {href: url, download: "cover-letter-" + (cover.job.role || "draft").toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".json"});
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  $("io-status").textContent = "Exported JSON.";
};

$("import-json").onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 2 * 1024 * 1024) throw Error("Choose a JSON file under 2 MB.");
    cover = migrateCover(JSON.parse(await file.text()));
    sourcePortrait=undefined;
    $("io-status").textContent = "Imported.";
    rebuildAll();
  } catch (error) {
    $("io-status").textContent = error.message || "Could not import that file.";
  } finally {
    event.target.value = "";
  }
};

$("download-pdf").onclick=async()=>{
  const button=$("download-pdf");button.disabled=true;
  try{
    renderPreview();
    await downloadDocumentPdf($("sheet").innerHTML,cover.settings.paper,(cover.sender.name || "Applicant")+" - Cover letter");
  }catch(error){draftStatus("PDF download failed. "+error.message);}
  finally{button.disabled=false;}
};
$("download-docx").onclick=()=>{
  const href=URL.createObjectURL(new Blob([coverDocx(cover)],{type:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"}));
  const link=h("a",{href,download:"Cover letter.docx"});
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(href),30000);
};
$("download-txt").onclick = () => {
  const lines = [cover.sender.name, [cover.sender.email, cover.sender.phone, cover.sender.location].filter(Boolean).join(" | "), "",
    cover.date, "", ...[cover.recipient.name, cover.recipient.company, cover.recipient.address].filter(Boolean), "",
    coverSubjectLine(cover), cover.greeting, "", ...cover.paragraphs.map(p => p.trim()).filter(Boolean).join("\n\n").split("\n"), "",
    cover.closing, cover.sender.name];
  const url = URL.createObjectURL(new Blob([lines.filter((l, i, a) => l || a[i - 1] !== "").join("\n") + "\n"],
    {type: "text/plain;charset=utf-8"}));
  const link = h("a", {href: url, download: "cover-letter.txt"});
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

$("reset").onclick = () => {
  if (!confirm("Start over? This clears the cover letter saved for your account.")) return;
  sourcePortrait=undefined;
  $("cv-text").value="";
  cover = emptyCover();
  $("job-url").value = importedUrl = "";
  $("job-link-status").textContent = "";
  $("job").value = "";
  refreshTitleHint();
  rebuildAll();
};

$("print").onclick = () => window.print();
$("job").oninput = () => {refreshTitleHint(); renderChecks();};

function rebuildAll(save=true) {
  renderGallery();
  bindStyle();
  renderDetails();
  renderBody();
  if(save)refresh();else {renderPreview();renderChecks();}
}

if(new URLSearchParams(location.search).has("standalone") && !applicationProject){
  $("job").value=cover.sourceJob || "";
  $("job-url").value=cover.postingUrl || "";
  $("cv-text").value=cover.sourceCv || "";
}
$("sample-panel").open = false;
rebuildAll(false);

async function loadLetterProjects() {
  const response = await workspaceFetch("/api/resume-projects");
  if (!response.ok) return;
  const {projects} = await response.json();
  for (const {name} of projects) $("letter-project").add(new Option(name,name));
  $("project-source").hidden = !projects.length;
}

// Prefill the source from a résumé project. Drafting starts only from the Generate button.
async function openFromProject() {
  await loadLetterProjects();
  const params = new URLSearchParams(location.search);
  const name = params.get("project");
  if (!name || ![...$("letter-project").options].some(option => option.value === name)) {
    if (name) draftStatus("The project “" + name + "” was not found. Choose one below.");
    return;
  }
  $("letter-project").value = name;
  await loadProject(name);
  params.delete("generate");
  if(applicationProject)history.replaceState(null,"",location.pathname+"?"+params);
  else history.replaceState(null,"",location.pathname);
}
openFromProject().catch(() => {});

async function loadProject(name) {
  $("letter-project").disabled = true;
  try {
    const response = await workspaceFetch("/api/resume-projects?"+new URLSearchParams({name}),{headers:storageKey?{"X-Workspace-Account":storageKey}:{}});
    if (!response.ok) throw Error();
    const project = await response.json();
    const posting=projectPosting(project);
    const doc = migrateResume(project.document);
    const saved=restoredWorkspaceCover && name===applicationProject ? cover : null;
    const builtText=resumeText(doc).trim(), builtJob=doc.builtFor || project.job || posting.description;
    const revision=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify([builtText,builtJob])));
    linkedResumeRevision=Array.from(new Uint8Array(revision),b=>b.toString(16).padStart(2,"0")).join("");
    const useLatest=linkedFromResume && saved?.resumeRevision!==linkedResumeRevision;
    $("job-url").value = (!useLatest && saved?.postingUrl) || posting.url;
    $("job-link-status").textContent = "";
    const useBuilt=Boolean(builtText && (linkedFromResume || doc.builtFor && !fromJobSearch));
    $("cv-text").value = (useLatest && builtText) || saved?.sourceCv || (useBuilt && builtText) || project.cv || doc.sourceCv || builtText;
    const headline=senderHeadline(doc,posting.title);
    if(useBuilt && $("cv-text").value===builtText)linkedProfile={text:builtText,personal:{...doc.personal,headline}};
    $("job").value = (useLatest && builtJob) || saved?.sourceJob || (fromJobSearch?posting.description:project.job || posting.description);
    importedUrl=$("job").value ? $("job-url").value : "";
    companyPosting=rolePosting=jobText();
    refreshTitleHint(posting.title);
    if(applicationProject){
      const panel=$("letter-draft");
      panel.open=true;
      if(fromJobSearch){
        editorNav.select("setup");
        panel.querySelector("summary small").textContent=[posting.title,posting.company].filter(Boolean).join(" · ");
      }
      if(!$("job").value && $("job-url").value)await readPosting($("job-url").value);
    }
    if(saved?.paragraphs?.some(p=>p.trim()) && (!linkedFromResume || (saved.sourceCv===$("cv-text").value && saved.sourceJob===jobText()))){
      renderDetails();renderChecks();return true;
    }
    sourcePortrait=doc.settings.portrait || "";renderGallery();
    cover.job.role = refreshTitleHint(posting.title);
    cover.sender.headline=headline;
    const company = postingCompany(jobText()) || posting.company;
    if (cover.recipient.company !== company) {
      cover.recipient = {...emptyCover().recipient,company};
      cover.greeting = emptyCover().greeting;
    }
    cover.recipient.address=postingAddress(jobText(),company);
    cover.recipient.addressManual=false; manualAddressJob="";
    if(!saved?.paragraphs?.some(p=>p.trim())){
      cover.subjectManual=false;
      cover.subject=coverSubjectLine({...cover,subject:""});
    }
    renderDetails();
    refresh();
    renderChecks();
    draftStatus("Résumé and posting loaded from “" + name + "”. Review them before generating.");
    return true;
  } catch {
    draftStatus("Could not load this project. Try again.");
    return false;
  } finally {
    $("letter-project").disabled = false;
  }
}
$("letter-project").onchange = async event => {
  if(event.target.value)location.assign("/cover-letter?"+new URLSearchParams({project:event.target.value,workspace:"1"}));
};

const incomingPosting = new URLSearchParams(location.search).get("posting");
if (/^posting-[a-f0-9-]{36}$/.test(incomingPosting || "")) {
  const raw = sessionStorage.getItem(incomingPosting);
  const posting=raw && JSON.parse(raw);
  if (storageKey && posting?.account==="desk-applications:"+storageKey) {
    $("job-url").value = posting.url || "";
    $("job").value = (posting.description || "").trim().slice(0,POSTING_LIMIT);
    companyPosting=rolePosting=jobText();
    importedUrl = $("job").value ? $("job-url").value : "";
    cover.job.role = refreshTitleHint(posting.title);
    cover.recipient = {...emptyCover().recipient, company:posting.company || ""};
    cover.greeting = emptyCover().greeting;
    cover.subjectManual=false;
    cover.subject=coverSubjectLine({...cover,subject:""});
    renderDetails();
    $("job-url").closest("details").open = true;
    if (!$("job").value && posting.url) readPosting(posting.url);
    sessionStorage.removeItem(incomingPosting);
    history.replaceState(null,"",location.pathname);
  }
}
