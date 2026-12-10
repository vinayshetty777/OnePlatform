import {bindLanguagePicker} from "./document-language.mjs";
import {certificateUrl,supportedIssuer,readCertificateImage} from "./certificate-images.mjs";
import {takeAtsInput} from "/cv-assets/ats-handoff.js";
import {projectPosting} from "./posting-context.mjs";
import {enhanceDocument,atsTargetRewrites,sectionJobContext,sectionUnits,sectionBatches,sectionGuidance,reviewSectionEdits,rules as sectionRules} from "/cv-assets/section-agent.js";
import {importReview, reviewChanges, evidenceLines, translateDoc} from "/cv-assets/cv-review.js";
import {paginate} from "/cv-assets/cv-pages.js";
import {
  SECTION_TYPES, RESUME_TEMPLATES, RESUME_FONTS, COMPETENCY_FORMATS, emptyResume, migrateResume, newItem, newSection, sectionHeadingKey, importLines, detectDomain,
  renderResumeHtml, resumeChecks, resumeText, localSummary, improveBullet, plainResumeForDownload, buildResume, postingTerms,
  CAP_LEVELS, detailResume, compactResume, recordLengthChanges, restoreLengthChanges, FORMAT_TEMPLATES, parseCv, postingTitle, keywordCoverage, atsReport, displayedAtsReport, isAgentTuned, markAgentTuned, atsFixes, planAtsTarget, atsTargetDistance, rememberAtsWording, atsManualSuggestions, retargetResume, bulletsMissingNumbers, addResult, resumeDocx,
} from "/cv-assets/studio-core.js";
import {showPortraitThumbnail,editorNavigation,applicationProject,fromJobSearch,loadDocument, createSaver, makeReorderable, moveInList, fitToPages, applyPrintSize, extractCvDocument} from "/cv-assets/studio-ui.js";

const $ = id => document.getElementById(id);
const enhanceMode = location.pathname.replace(/\/+$/, "").toLowerCase() === "/enhance-cv";
// Reopening a saved project restores its inputs and selected editor tab asynchronously.
// Wait for that specific restore before accepting an upload or switching tabs.
const restoringStudio = (new URLSearchParams(location.search).get("project") ||
  (!location.search && history.state?.resumeProject)) ? document.querySelector("main.studio") : null;
if(restoringStudio){
  restoringStudio.inert=true;
  restoringStudio.setAttribute("aria-busy","true");
}
const editorNav = setupEditorNavigation();
const outputLanguage=bindLanguagePicker($("output-language"));
const applyLanguage=h("button",{type:"button",class:"ghost",hidden:true},"Translate current résumé");
$("output-language").parentElement.append(applyLanguage);
function updateLanguageAction() {
  applyLanguage.hidden=!$("output-language").value || isBlank(resume);
}
$("output-language").addEventListener("change",updateLanguageAction);
applyLanguage.onclick=async()=>{
  const status=$("build-status");
  applyLanguage.disabled=true;
  try {
    const language=outputLanguage.read();
    const before=JSON.stringify(resume), project=activeProject;
    const translated=structuredClone(resume);
    status.textContent="Translating your résumé…";
    await translateDoc(translated,language,askAi);
    if (JSON.stringify(resume)!==before || activeProject!==project || $("output-language").value!==language)
      throw Error("Your résumé or language changed. Translate again to use the latest edits.");
    resume=translated;
    rebuildAll();
    status.textContent="Translation applied to your résumé and print preview.";
  } catch(error) { status.textContent=error.message; }
  finally { applyLanguage.disabled=false; }
};
// UI-only state. Reordering the same object keeps its editor open across redraws.
const disclosureFor = new WeakMap();

const exampleResume = emptyResume();
Object.assign(exampleResume.personal, {name:"Alex Morgan", headline:"Product Analyst",
  email:"alex@example.com", location:"Berlin, Germany"});
exampleResume.summary = "Product analyst specialising in online retail. Uses SQL, customer interviews and controlled experiments to explain where shoppers drop out and help product teams decide what to change.";
const [work, education, skills] = exampleResume.sections;
work.items = [
  {title:"Product Analyst", company:"Northbridge Market", location:"Berlin", start:"Jul 2023", end:"Present",
    bullets:[
      "Matched checkout events to 320 support tickets and found that mobile shoppers first saw delivery fees on the payment screen.",
      "Tested an earlier fee estimate with the checkout team. Across 24,000 sessions, completed purchases rose from 41% to 44% of baskets.",
      "Built a weekly SQL report that separates new and returning buyers so the team can spot changes in either group.",
    ].join("\n")},
  {title:"Junior Data Analyst", company:"Linden Parcel", location:"Hamburg", start:"Oct 2022", end:"Jun 2023",
    bullets:[
      "Combined dispatch scans and delivery timestamps to trace missed delivery windows to two depot handoffs.",
      "Replaced four weekly spreadsheets with a shared Power BI report, cutting preparation time from three hours to 30 minutes.",
    ].join("\n")},
];
const projects = newSection("projects");
projects.items = [
  {kind:"Personal project", role:"Product analytics", name:"Subscription retention explorer", link:"SQL | Python | Streamlit",
    description:"Built an interactive cohort report from a synthetic subscription dataset to compare retention by plan and signup month.",
    bullets:"Excluded trial accounts from paid cohorts and tested month-end cancellations against hand-calculated totals."},
  {kind:"Research project", role:"Data analyst", name:"Where bike-share stations run empty", link:"Python | pandas | GeoPandas",
    description:"Mapped hourly station availability using public bike-share snapshots to identify neighbourhoods underserved during the morning commute.",
    bullets:"Compared weekday and weekend patterns and flagged missing observations separately from empty stations."},
];
education.items = [{degree:"B.Sc. in Statistics", school:"Hanseatic College", location:"Hamburg", start:"2019", end:"2022",
  details:"Thesis: Estimating daily bicycle demand from weather and calendar effects."}];
skills.text = "SQL, Python, pandas, Power BI, Git, A/B testing, cohort analysis, event tracking";
const languages = newSection("languages");
languages.items = [{name:"English",level:"Fluent"},{name:"German",level:"B2"}];
exampleResume.sections = [work,projects,education,skills,languages];
function showSample(visible) {
  $("resume-example").hidden = !visible;
  if (!visible) $("resume-example").open = false;
}

let imported, reviewBase, reviewResult, uploadPortrait, pendingUpload;
function displayExample() {
  const own = !$("resume-example").hidden && $("cv-text").value.trim().length >= 80 && $("build-source").value === "cv" && imported;
  const source = own ? imported.get() : exampleResume;
  $("resume-example").querySelector("summary").textContent = own ? "Your CV in this template" : "Sample résumé";
  $("example-sheet").innerHTML = renderResumeHtml({...source,template:$("example-layout").value,settings:{...source.settings,font:resume.settings.font,
    competencyFormat:resume.settings.competencyFormat,...(own && uploadPortrait!==undefined?{portrait:uploadPortrait}:{})}});
}
// The gallery, sample and build form all select the layout of the same draft.
function syncLayoutControls() {
  $("example-layout").value = resume.template;
  $("build-layout").value = resume.layoutChoice || "auto";
  $("view-layout").textContent = "Choose template · " + (resume.layoutChoice && resume.layoutChoice !== "auto" ? RESUME_TEMPLATES.find(t => t.id === resume.template)?.name : "Automatic");
  const portrait=uploadPortrait ?? resume.settings.portrait;
  showPortraitThumbnail($("photo-thumb"),portrait);
  $("portrait-shape").value = resume.settings.portraitShape || (resume.template === "studio" ? "round" : "square");
  $("portrait-side").value = resume.settings.portraitSide || "left";
  $("remove-portrait").disabled = !portrait;
  displayExample();
}

function selectLayout(choice) {
  resume.layoutChoice = choice;
  if (choice !== "auto") {
    const format = FORMAT_TEMPLATES.has(choice);
    if (format !== FORMAT_TEMPLATES.has(resume.template)) {
      resume.settings.size = format ? 9.6 : 10.5;
      resume.settings.leading = format ? 1.3 : 1.35;
      bindStyle();
    }
    resume.template = choice;
  }
  syncLayoutControls();

  refresh();
}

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
const area = (value, onChange, rows = 3, extra = {}) =>
  h("textarea", {rows, value: value || "", oninput: e => onChange(e.target.value), ...extra});
const button = (label, onClick, className = "ghost", extra = {}) =>
  h("button", {type: "button", class: className, onclick: onClick, ...extra}, label);
const handle = title => h("span", {class: "handle", title: title + " (drag to reorder)", "aria-hidden": "true"}, "⋮⋮");

imported = importReview({$,h,button,input,area,onChange:()=>{displayExample();showDetectedTitle();}});
function markEntries(doc) {
  for (const section of doc.sections) for (const item of section.items || []) item.reviewId ||= crypto.randomUUID();
  return doc;
}

function renderChanges() {
  $("change-review").hidden = !reviewBase && !projectExtras?.highlights?.length;
  if (!reviewBase) {
    $("change-list").replaceChildren(...(projectExtras?.highlights || []).map(x=>h("section",{},h("h4",{},x.label),h("small",{},"Original"),h("blockquote",{},x.original),h("small",{},"Tailored"),h("blockquote",{},x.proposed),h("p",{},x.requirement),h("p",{},x.evidence))));
    return;
  }
  const apply = change => {
    const before = structuredClone(resume);
    change();
    if (!measureDoc(resume).fits) {
      resume = before;
      $("build-status").textContent = "This change exceeds the target length. Shorten another entry or increase the page target.";
    }
    rebuildAll();
  };
  $("change-list").replaceChildren(...reviewChanges(reviewBase,reviewResult,resume,{h,button,apply,job:jobText(),onHighlights:items=>{projectExtras.highlights=items;}}));
}
// ---------- Startup: local cache and account copy ----------

let storageKey = "";
try {
  const account = await document.querySelector(".op-header")?.accountReady;
  if (account) storageKey = account.storageKey || "";
} catch {}
const localKey = storageKey && "studio:resume:" + storageKey;
let measured = 1;
// The saved résumé project that edits are auto-saved into: set when a build or tailoring creates a project,
// or when the user opens or saves one; cleared by "New project".
let activeProject = "";
function selectProject(name){
  activeProject=name;
  history.replaceState({...history.state,resumeProject:name,owner:storageKey},"");
}
// Fields of the open project that this page does not edit (for example an Auto-apply application record and its
// tracker status). They are written back unchanged, so editing a résumé never removes them.
let projectExtras = {};
const builderFields = ["posting","document", "cv", "job", "title", "layout", "pages", "matchJob", "status", "appliedOn"];
let projectTimer;

const saver = createSaver("resume", localKey, text => { $("save-status").textContent = text; },storageKey);
let resume;
{
  const loaded = await loadDocument("resume", localKey, migrateResume, emptyResume);
  resume = loaded.doc;
  if(enhanceMode && !location.search && loaded.synced){
    const response=await fetch("/api/resume-preview").catch(()=>null);
    if(response?.ok){
      const {document}=await response.json();
      if(document){
        const preview=migrateResume(document);
        if(!resume.sampleSeen && !resume.summary && !Object.values(resume.personal).some(Boolean) && !resume.sections.some(section=>section.text || section.items?.length)){
          resume=preview;saver(resume);
        }else{
          const button=h("button",{type:"button",class:"ghost"},"Download my free preview as PDF");
          $("download-pdf").after(button);
          button.onclick=()=>downloadPdf(preview,button);
        }
      }
    }
  }
  $("build-pages").value = resume.lengthChoice || "auto";
  const hasContent = Boolean(resume.summary || Object.values(resume.personal).some(Boolean) ||
    resume.sections.some(section => section.text || section.items?.length));
  showSample(!resume.sampleSeen && !hasContent);
  resume.sampleSeen = true;
  if (loaded.needsPush) saver(resume);
  if (!loaded.synced) $("save-status").textContent = "Saved in this browser. Sign in to sync across devices.";
  if (resume.atsJob) {
    $("job").value = resume.atsJob;
    if (!$("build-job").value.trim()) $("build-job").value = resume.atsJob;
  }
}

// The job description for checks and the ATS score: the one in the build panel (the only job box on the page), then
// the one saved with the resume at its last build.
function jobText() {
  return $("build-job").value.trim() || $("job").value.trim() || String(resume.atsJob || "").trim();
}

// The candidate's original CV, used as evidence for ATS fixes: the build panel, or the copy saved at the last build.
function sourceCv() {
  return $("cv-text").value.trim() || String(resume.sourceCv || "").trim();
}

// Called after any change. Updates the preview and checks; the editor is rebuilt only for structural changes.
// Saving is immediate. Fitting the page re-measures the whole résumé, so while typing it runs at most every 400 ms
// and once more when typing pauses; structural changes (adding, removing or reordering entries) redraw at once.
let refreshTimer = 0;
let lastRefresh = 0;
function runRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = 0;
  lastRefresh = performance.now();
  renderPreview();
  renderChecks();
  renderMatch();
  scheduleAts();
  scheduleProjectSave();
}
function refresh({structure = false} = {}) {
  saver(resume);
  if (structure) {
    runRefresh();
    renderSections();
    return;
  }
  // Only typing in a text field is deferred; clicks, choices and colour changes redraw at once.
  const field = document.activeElement;
  const typing = field && (field.tagName === "TEXTAREA" ||
    (field.tagName === "INPUT" && !["radio", "checkbox", "color", "range", "date", "file"].includes(field.type)));
  if (!typing) return runRefresh();
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(runRefresh, performance.now() - lastRefresh > 400 ? 0 : 160);
}

// ---------- Preview ----------

// An empty résumé never shows a blank page: the preview shows the sample résumé in the chosen template and
// settings until the user adds anything. Printing and Word export wait for the user's own content.
const isBlank = doc => !(doc.summary || Object.values(doc.personal).some(Boolean) ||
  doc.sections.some(section => section.text?.trim() || section.items?.length));
function renderPreview() {
  updateLanguageAction();
  const sheet = $("sheet");
  const paper = resume.settings.paper === "letter" ? "letter" : "a4";
  if (isBlank(resume)) {
    sheet.className = "sheet sample-sheet" + (paper === "letter" ? " letter" : "");
    sheet.innerHTML = renderResumeHtml({...exampleResume, template: resume.template, settings: {...resume.settings}});
    measured = 1;
    $("page-meta").textContent = "This is a sample résumé in the " + (RESUME_TEMPLATES.find(t => t.id === resume.template)?.name || "selected") +
      " template. Type your details on the left, or build from your CV, and your résumé replaces it.";
    applyPrintSize(paper);
    $("print").disabled = true;
    return;
  }
  const target = resume.settings.pages === 1 ? 1 : 2;
  sheet.className = "sheet" + (paper === "letter" ? " letter" : "");
  // A 2-page resume should fill at least 1.5 pages; a 1-page resume most of its page.
  const fit = fitToPages({sheet, paper, target, settings: resume.settings, minPages: target === 2 ? 1.5 : 0.8,
    render: overrides => renderResumeHtml(resume, overrides)});
  sheet.innerHTML = renderResumeHtml(resume, {size: fit.size, leading: fit.leading});
  measured = fit.pages;
  const pageName = target === 1 ? "1 page" : "2 pages";
  const paperName = paper === "letter" ? "US Letter" : "A4";
  const reduced = fit.size !== Number(resume.settings.size) || fit.leading !== Number(resume.settings.leading);
  if (fit.fits) {
    const filled = " (fills " + fit.fill.toFixed(1) + " of " + target + (target === 1 ? " page)" : " pages)");
    const note = fit.grown ? ", with type and spacing enlarged slightly to fill the space."
      : reduced ? " at " + fit.size + " pt with line height " + fit.leading + " to make it fit. Shorten the content to keep your original settings."
      : ". Use the print dialog to save a PDF.";
    const short = target === 2 && fit.fill < 1.2
      ? " There is room for more detail. Add a project outcome or an example from your work to use the space." : "";
    $("page-meta").textContent = "Fits " + pageName + " on " + paperName + filled + note + short;
  } else {
    const linePx = fit.size * fit.leading * 96 / 72;
    const lines = Math.ceil((fit.height - fit.limit * target) / linePx);
    $("page-meta").textContent = "Too long for " + pageName + " on " + paperName + ": about " + lines +
      " lines over. Shorten the content to print. Printing is paused until it fits.";
  }
  applyPrintSize(paper);
  $("print").disabled = !fit.fits;
}

// ---------- Template gallery and style ----------

const portraitExamples = {
  folio:["left","round"], ledger:["right","round"], studio:["left","square"], axis:["right","square"]
};
function samplePortrait() {
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=96;
  const ctx=canvas.getContext("2d");
  ctx.fillStyle="#dbe9e2";ctx.fillRect(0,0,96,96);
  ctx.fillStyle="#466d60";ctx.beginPath();ctx.arc(48,34,17,0,2*Math.PI);ctx.fill();
  ctx.beginPath();ctx.ellipse(48,95,34,39,0,0,2*Math.PI);ctx.fill();
  return canvas.toDataURL("image/jpeg");
}
const placeholderPortrait=samplePortrait();
let previewId, previewSource;
function previewDoc(id) {
  const settings = {...resume.settings};
  if(previewSource!==resume && previewSource!==exampleResume && uploadPortrait!==undefined)settings.portrait=uploadPortrait;
  if (FORMAT_TEMPLATES.has(id) !== FORMAT_TEMPLATES.has(resume.template)) {
    settings.size = FORMAT_TEMPLATES.has(id) ? 9.6 : 10.5;
    settings.leading = FORMAT_TEMPLATES.has(id) ? 1.3 : 1.35;
  }
  if (previewSource === exampleResume && portraitExamples[id] && !settings.portrait) {
    const [side,shape] = portraitExamples[id];
    settings.portrait = placeholderPortrait;
    settings.portraitSide ||= side;
    settings.portraitShape ||= shape;
  }
  return {...previewSource,settings,template:id};
}
function compareLayout(id) {
  previewId=id;
  const doc=previewDoc(id);
  const target=Number($("build-pages").value) || Number(doc.settings.pages) || 2;
  const measure=$("layout-measure");
  measure.classList.toggle("letter",doc.settings.paper==="letter");
  const fit=fitToPages({sheet:measure,paper:doc.settings.paper,target,settings:doc.settings,
    render:overrides=>renderResumeHtml(doc,overrides)});
  $("layout-paper").innerHTML=renderResumeHtml(doc,{size:fit.size,leading:fit.leading});
  $("layout-name").textContent=RESUME_TEMPLATES.find(t=>t.id===id).name;
  $("layout-fit").textContent=(previewSource===exampleResume?"Sample résumé":"Your résumé")+
    (fit.fits?" · Fits the ":" · Exceeds the ")+target+"-page target (estimated).";
  for (const card of $("gallery").children) card.setAttribute("aria-pressed",String(card.value===id));
}
function renderPicker() {
  const templates=RESUME_TEMPLATES.filter(t=>$("template-filter").value==="all" || t.portrait);
  $("gallery").replaceChildren(...templates.map(t=>{
    const mini=h("span",{class:"layout-mini","aria-hidden":"true",inert:true});
    mini.innerHTML=renderResumeHtml(previewDoc(t.id));
    return h("button",{type:"button",value:t.id,onclick:()=>compareLayout(t.id)},mini,t.name);
  }));
  compareLayout(templates.some(t=>t.id===previewId)?previewId:templates[0].id);
}
function openPicker() {
  previewSource=!$("resume-example").hidden && $("build-source").value==="cv" && $("cv-text").value.trim().length>=80 ?
    imported.get() : isBlank(resume)?exampleResume:resume;
  previewId=resume.template;
  $("template-filter").value="all";
  $("layout-dialog").showModal();
  renderPicker();
}
$("view-layout").onclick=$("style-picker").onclick=openPicker;
$("template-filter").onchange=renderPicker;
$("use-layout").onclick=()=>{selectLayout(previewId);$("layout-dialog").close();};
$("auto-layout").onclick=()=>{selectLayout("auto");$("layout-dialog").close();};
$("close-layout").onclick=()=>$("layout-dialog").close();
$("portrait-shape").onchange = e => {resume.settings.portraitShape=e.target.value;refresh();};
$("portrait-side").onchange = e => {resume.settings.portraitSide=e.target.value;refresh();};
$("remove-portrait").onclick = () => {uploadPortrait="";delete resume.settings.portrait;displayExample();$("portrait-file").value="";syncLayoutControls();refresh();};
$("portrait-file").onchange = async e => {
  const file=e.target.files[0];
  if (!file) return;
  try {
    if (file.size>8*1024*1024) throw Error("Choose a photo under 8 MB.");
    const bitmap=await createImageBitmap(file);
    const crop=Math.min(bitmap.width,bitmap.height);
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=144;
    canvas.getContext("2d").drawImage(bitmap,(bitmap.width-crop)/2,(bitmap.height-crop)/2,crop,crop,0,0,144,144);
    bitmap.close();
    resume.settings.portrait=canvas.toDataURL("image/jpeg",0.76);
    uploadPortrait=resume.settings.portrait;displayExample();
    syncLayoutControls();refresh();
    $("portrait-status").textContent="Photo added.";
  } catch(error) { $("portrait-status").textContent=error.message || "Choose another photo."; }
};
function bindStyle() {
  const font = $("resume-font");
  if (font.options.length === 1) for (const face of RESUME_FONTS) font.add(new Option(face,face));
  font.value = resume.settings.font || "";
  font.onchange = () => { resume.settings.font = font.value; displayExample(); refresh(); };
  $("accent").value = resume.settings.accent;
  $("paper").value = resume.settings.paper;
  $("size").value = String(resume.settings.size);
  $("leading").value = String(resume.settings.leading);
  $("accent").oninput = e => { resume.settings.accent = e.target.value; refresh(); };
  $("paper").onchange = e => { resume.settings.paper = e.target.value; refresh(); };
  $("size").onchange = e => { resume.settings.size = Number(e.target.value); refresh(); };
  $("leading").onchange = e => { resume.settings.leading = Number(e.target.value); refresh(); };
  $("pages").value = String(resume.settings.pages === 1 ? 1 : 2);
  $("pages").onchange = e => {
    resume.settings.pages = Number(e.target.value);
    $("build-pages").value = e.target.value;
    delete resume.pageBreakBefore;
    refresh();
  };
}

// ---------- Contact and summary ----------

const personalFields = [
  ["name", "Full name"], ["headline", "Headline, for example Data Analyst"], ["email", "Email"],
  ["phone", "Phone"], ["location", "Location"], ["links", "Links, for example LinkedIn or portfolio"],
];

// Keep field locations in the editor. The model can only refer to a numbered line.
function sectionSnapshot(type,section,focus,entry,onlyField){
  const items=entry?[entry]:type==="summary"?[resume]:type==="headline"?[resume.personal]:section.items || [section];
  const refs=sectionUnits(type,items).filter(row=>!onlyField || row.field===onlyField);
  const units=refs.map(({field,source,context},id)=>({id,field,source,context}));
  const layout=RESUME_TEMPLATES.find(t=>t.id===resume.template);
  const placement=resume.template==="sidebar" && ["skills","languages","certifications"].includes(type)?"side column":"main column";
  const payload={kind:"section",type,heading:section?.title || (type==="summary"?"Summary":"Headline"),
    alignment:[layout?.name,layout?.note,placement].filter(Boolean).join(" · "),job:sectionJobContext(jobText()),focus,
    documentContext:[resume.personal.headline,...resume.sections.filter(s=>s.visible!==false).map(s=>s.title)].filter(Boolean).join(" | ").slice(0,800),units};
  return {refs,payload};
}
async function getSectionChanges(initial,stillCurrent,status){
  const {type}=initial.payload;
  const edits=[],outcomes=new Set();
  let copyEdits=0,unavailable=false;
  const rows=initial.payload.units.filter(u=>u.source.length<=16000);
  const skipped=rows.length!==initial.refs.length?" Split paragraphs longer than 16,000 characters to review those too.":"";
  for(const batch of sectionBatches(rows)){
    status.textContent="Reviewing lines "+(batch[0].id+1)+"–"+(batch.at(-1).id+1)+" of "+initial.refs.length+"…";
    const input={...initial.payload,units:batch.map((unit,id)=>({...unit,id}))};
    let result;
    try {result=await askAi(input);}
    catch(error){
      if(error.status && error.status!==429 && error.status<500)throw error;
      if(!stillCurrent())throw Error("Your inputs changed. Generate a fresh suggestion.");
      unavailable=true;
      if(!edits.length)throw Error(error.status===429?error.message:"This review was interrupted. Your work is saved in the editor. Try Enhance again.");
      break;
    }
    if(!stillCurrent())throw Error("Your inputs changed. Generate a fresh suggestion.");
    const checked=reviewSectionEdits(input,{edits:result.edits});
    for(const edit of checked.edits){
      if(result.localIds?.includes(edit.id))copyEdits++;
      edits.push({...edit,id:batch[edit.id].id});
    }
    outcomes.add(result.outcome);
    unavailable ||= result.unavailable===true;
  }
  if(!edits.length){
    const reason=unavailable?"AI was unavailable.":outcomes.has("unverified")?"The proposed rewrites could not be verified against this section.":outcomes.has("formatted")?"The entries already follow a consistent format.":rows.length?"Both phrasings matched the original.":"";
    const detail=initial.refs.length?reason:"Add some content first.";
    const next=rows.length && !unavailable && !outcomes.has("formatted") && !outcomes.has("unverified")
      ? "Try another editing goal, or add a detail to the line you want to expand." : sectionGuidance[type];
    return {edits,message:[detail,next,skipped.trim()].filter(Boolean).join(" ")};
  }
  const note=(unavailable?"AI was unavailable for part of this review. ":"")+
    (copyEdits?"Includes wording or formatting cleaned up directly from your text. ":"")+skipped.trim();
  return {edits,copyEdits,note:note.trim()};
}
function applySectionChanges(initial,{edits,copyEdits}){
  for(const edit of edits){
    const {item,field,index}=initial.refs[edit.id],lines=item[field].split(/\r?\n/);
    lines[index]=edit.text;item[field]=lines.join("\n");
  }
  if(edits.length>copyEdits)markAgentTuned(resume,initial.payload.job);
  rebuildAll();
  saver.flush();
  scheduleProjectSave(true);
  $("notice").textContent=initial.payload.heading+" updated.";
}
function sectionEditor(type,section=null){
  const panel=h("div",{class:"section-agent"});
  const status=h("p",{class:"status",role:"status"}),review=h("div",{class:"section-proposals"});
  const intent=h("select",{"aria-label":"Editing goal"},
    ...[["auto","Choose for me"],["concision","Shorten"],["clarity","Clarify"],["relevance","Match the posting"]].map(([value,label])=>h("option",{value},label)));
  const snapshot=()=>sectionSnapshot(type,section,intent.value);
  const generate=button("Enhance "+(type==="headline"?"headline":type==="summary"?"summary":"section"),async()=>{
    const initial=snapshot(),doc=resume;
    review.replaceChildren();
    generate.disabled=true;
    const stillCurrent=()=>panel.isConnected && resume===doc && JSON.stringify(snapshot().payload)===JSON.stringify(initial.payload);
    try{
      const changes=await getSectionChanges(initial,stillCurrent,status),{edits}=changes;
      if(!edits.length){status.textContent=changes.message;return;}
      for(const edit of edits){
        const unit=initial.payload.units[edit.id];
        review.append(h("div",{class:"card"},h("strong",{},[unit.context,unit.field].filter(Boolean).join(" · ")),
          h("p",{},edit.text),h("details",{},h("summary",{},"Compare with original"),h("p",{},unit.source))));
      }
      review.append(button("Apply "+(edits.length===1?"1 change":edits.length+" changes")+" to résumé",()=>{
        if(!stillCurrent()){review.replaceChildren();status.textContent="Your inputs changed. Generate again.";return;}
        applySectionChanges(initial,changes);
      },"solid"),button("Discard",()=>{review.replaceChildren();status.textContent="Original wording kept."; }));
      status.textContent=((edits.length===1?"1 change is":edits.length+" changes are")+" ready to apply. "+changes.note).trim();
    }catch(error){status.textContent=error.message;}finally{generate.disabled=false;}
  });
  const limits=Object.entries(sectionRules[type]).map(([field,[n]])=>field+" around "+n+" words or fewer").join(", ");
  panel.append(h("label",{},"Editing goal ",intent),generate,h("details",{},h("summary",{},"Length targets"),h("small",{class:"hint"},limits+". Longer source lines can use more space to preserve their facts.")),status,review);
  return h("details",{class:"editor-assistant"},h("summary",{},"AI wording suggestions"),panel);
}
function renderPersonal() {
  $("personal").replaceChildren(...personalFields.map(([key, label]) => h("label", {},
    label, input(resume.personal[key], value => { resume.personal[key] = value; refresh(); },
      {autocomplete: key === "email" ? "email" : "off"}))),sectionEditor("headline"));
}

function renderSummary() {
  const status = h("p", {class: "status", role: "status"});
  const writeLocal = () => {
    resume.summary = localSummary(resume, jobText());
    status.textContent = "Draft summary added. Edit it to match your experience.";
    refresh();
    renderSummary();
  };
  $("summary").replaceChildren(
    sectionEditor("summary"),
    area(resume.summary, value => { resume.summary = value; refresh(); }, 4, {placeholder: "A two or three sentence summary of your strongest experience"}),
    h("div", {class: "toolbar"},
      button("Write from my resume", writeLocal, "ghost"),
      button("Write with AI", () => runAi(status, async () => {
        const tunedDoc=resume, tunedJob=jobText(), previous=resume.summary;
        const data = await askAi({kind: "summary", profile: resumeText(resume), job: tunedJob || "General professional role"});
        if(resume!==tunedDoc || resume.summary!==previous)return;
        resume.summary = data.summary;
        if(data.summary.trim()!==previous.trim())markAgentTuned(resume,tunedJob);
        $("notice").textContent = ["AI summary added. Review every sentence.", ...(data.warnings || [])].join(" ");
        refresh();
        renderSummary();
      }), "ghost"),
    ),
    status,
  );
}

// ---------- Sections ----------

function moveItem(list, index, offset) {
  const target = index + offset;
  if (target < 0 || target >= list.length) return;
  moveInList(list, index, target);
}

function renderItemFields(section, item) {
  return SECTION_TYPES[section.type].fields.map(([key, label, kind]) => {
    const onChange = value => { item[key] = value; if(section.type==="certifications" && key==="name")renderCertificates(); refresh(); };
    return h("label", {"data-field":key}, label, kind === "bullets" || kind === "text" ? area(item[key], onChange, kind === "text" ? 2 : 3) : input(item[key], onChange));
  });
}

function renderCertificates() {
  const section=resume.sections.find(s=>s.type==="certifications"), items=section?.items || [];
  draw($("certificate-options"),$("certificate-status"),false);
  const inline=$("entry-certificate-options");
  if(inline)draw(inline,$("entry-certificate-status"),true);
  function draw(container,status,inline){
  const place=h("select",{},h("option",{value:"header"},"Top right of first page"),h("option",{value:"footer"},"Bottom right of every page"));
  const defaultPlace=resume.settings.certificatePlacement || (items.some(i=>i.badge?.image) || !inline?"footer":"header");
  place.value=defaultPlace;
  place.onchange=()=>{resume.settings.certificatePlacement=place.value;renderCertificates();refresh();};
  const choices=items.filter(item=>item.name.trim()).map(item=>{
    const show=h("input",{type:"checkbox",checked:item.badge?.shown===true});
    const file=h("input",{type:"file",accept:"image/png,image/jpeg,image/webp"});
    const existingLink=[item.link,item.issuer,item.name].filter(Boolean).join(" ").match(/https:\/\/[^\s<>"]+/i)?.[0];
    const link=h("input",{type:"url",placeholder:"https://…",value:item.badge?.url||existingLink||""});
    const thumb=item.badge?.image ? h("img",{src:item.badge.image,alt:"",class:"certificate-thumb"}) : null;
    const load=button("Get image from website",()=>attach(null,inline),"ghost");
    const live=()=>file.isConnected && resume.sections.includes(section) && section.items.includes(item);
    async function attach(upload,display) {
      if(file.disabled)return;
      file.disabled=link.disabled=show.disabled=load.disabled=true;
      status.textContent="Reading certificate image…";
      try{
        let blob=upload;
        if(!blob){
          const url=certificateUrl(link.value);
          if(supportedIssuer(url)){
            const response=await fetch("/api/certificate-image",{method:"POST",body:url.href});
            if(!response.ok)throw Error("The issuer image could not be read. Use a direct image link or upload your file.");
            blob=await response.blob();
          }else blob=await readCertificateImage(url.href);
        }
        const image=await certificateThumbnail(blob);
        if(!live())return;
        if(!item.badge?.image && items.filter(i=>i.badge?.image).length>=3)throw Error("Remove an attached image before adding a fourth.");
        item.badge={image,url:upload?"":link.value,shown:display || item.badge?.shown===true};
        resume.settings.certificatePlacement??=place.value;
        status.textContent=item.badge.shown?"Image added to your résumé.":"Image ready. Select it to show it on your résumé.";
        renderCertificates();refresh();
      }catch(error){if(live())status.textContent=error instanceof TypeError?"The website did not share its image. Upload the image file instead.":error.message;}
      finally{if(live()){file.disabled=link.disabled=show.disabled=load.disabled=false;file.value="";show.checked=item.badge?.shown===true;}}
    }
    file.onchange=()=>{if(file.files[0])attach(file.files[0],inline);};
    show.onchange=()=>{
      if(show.checked && !item.badge?.image){
        if(link.value.trim())attach(null,true);
        else {show.checked=false;status.textContent="Upload an image or enter the issuer link for "+item.name+".";link.focus();}
        return;
      }
      if(item.badge){item.badge.shown=show.checked;renderCertificates();refresh();}
    };
    const remove=item.badge?.image && button("Remove image",()=>{delete item.badge;status.textContent="Image removed.";renderCertificates();refresh();},"ghost");
    return h("div",{class:"certificate-choice"},h("label",{class:"certificate-toggle"},show,thumb,item.name),
      h("label",{},"Issuer page or image link",link),load,h("label",{},"Upload image",file),remove);
  });
  container.replaceChildren(h("label",{},"Badge placement",place),...(section?.visible===false?[h("p",{class:"hint"},"Show the Certifications section to include its images.")]:
    choices.length?choices:[h("p",{class:"hint"},"Add a named certification to choose its image.")]));
  }
}

async function certificateThumbnail(blob) {
  if(!["image/jpeg","image/png","image/webp"].includes(blob.type) || !blob.size || blob.size>4*1024*1024)
    throw Error("Choose a PNG, JPEG or WebP image up to 4 MB.");
  const bitmap=await createImageBitmap(blob);
  try{
    const canvas=document.createElement("canvas");
    for(const width of [312,208,156]){
      canvas.width=width;canvas.height=Math.round(width*15/26);
      const ctx=canvas.getContext("2d"),scale=Math.min(canvas.width/bitmap.width,canvas.height/bitmap.height);
      const w=bitmap.width*scale,h=bitmap.height*scale;
      ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(bitmap,(canvas.width-w)/2,(canvas.height-h)/2,w,h);
      const data=canvas.toDataURL("image/jpeg",.76);
      if(data.length<=12000)return data;
    }
    throw Error("Choose a smaller image of the certificate or badge.");
  }finally{bitmap.close();}
}

$("manage-certificates").onclick=()=>{
  editorNav.select("edit");$("sections-panel").open=true;
  $("new-type").value="certifications";$("add-section").click();
};

function renderItemBlock(section) {
  const sectionItems = section.items;
  const wrapper = h("div", {class: "entries"});
  sectionItems.forEach((item, itemIndex) => {
    const status = h("p", {class: "status", role: "status"});
    const bulletsField = SECTION_TYPES[section.type].fields.find(([, , kind]) => kind === "bullets");
    const bulletActions = bulletsField ? [
      button("Improve bullets", () => {
        const lines = item[bulletsField[0]].split(/\r?\n/).map(s => s.trim()).filter(Boolean);
        item[bulletsField[0]] = lines.map(line => improveBullet(line).text).join("\n");
        refresh({structure: true});
      }, "ghost"),
      button("Improve with AI", async event=>{
        const control=event.currentTarget,doc=resume;
        const snapshot=()=>sectionSnapshot(section.type,section,jobText()?"relevance":"clarity",item,bulletsField[0]);
        const initial=snapshot();
        const stillCurrent=()=>control.isConnected && resume===doc && JSON.stringify(snapshot().payload)===JSON.stringify(initial.payload);
        control.disabled=true;
        try{
          const changes=await getSectionChanges(initial,stillCurrent,status);
          if(!changes.edits.length){status.textContent=changes.message;return;}
          if(!stillCurrent())throw Error("Your inputs changed. Generate a fresh suggestion.");
          applySectionChanges(initial,changes);
          $("notice").textContent+=" "+changes.note;
        }catch(error){status.textContent=error.message;}finally{control.disabled=false;}
      }, "ghost"),
    ] : [];
    const entryHandle = handle("Entry");
    const card = h("div", {class: "card"},
      h("div", {class: "card-head"}, entryHandle,
        h("strong", {}, (section.type === "experience" ? item.title || item.school || "Entry" : item.name || item.school || item.title || "Entry") + ""),
        h("span", {class: "hint"}, "Entry " + (itemIndex + 1))),
      h("div",{class:"entry-form"},...renderItemFields(section,item)),
      h("div", {class: "row-actions"},
        ...bulletActions,
        button("Up", () => { moveItem(sectionItems, itemIndex, -1); refresh({structure: true}); }, "ghost", {disabled: itemIndex === 0}),
        button("Down", () => { moveItem(sectionItems, itemIndex, 1); refresh({structure: true}); }, "ghost", {disabled: itemIndex === sectionItems.length - 1}),
        button("Remove entry", () => { sectionItems.splice(itemIndex, 1); refresh({structure: true}); }, "danger"),
      ),
      status,
    );
    {
      const entryName = () => item.title || item.name || item.degree || item.school || "Untitled entry";
      foldCard(card,item,"entry-"+section.id,entryHandle,entryName,()=>item.company || item.school || item.issuer || "");
    }
    makeReorderable(card, entryHandle, () => ({group: "entries:" + section.id, index: itemIndex}),
      (from, to) => { moveInList(sectionItems, from, to); refresh({structure: true}); });
    wrapper.append(card);
  });
  wrapper.append(button("Add entry", () => {
    const item = newItem(section.type);
    sectionItems.push(item);
    refresh({structure: true});
    openNewCard(item);
  }, "ghost"));
  return wrapper;
}

// Keep native disclosure and keyboard behaviour. Only the handle and identifying
// text belong in the summary, so editing, hiding and moving an item stay separate.
function foldCard(card, model, group, grip, titleOf, hintOf) {
  const previous = disclosureFor.get(model);
  const title = h("strong",{}), hint = h("small",{});
  const summary = h("summary",{},grip,h("span",{class:"outline-caption"},title,hint));
  const head=card.firstElementChild;
  const visibility=head.querySelector("label");
  const fields=h("div",{class:"outline-fields"});
  if (visibility) fields.append(visibility);
  fields.append(...Array.from(card.children).slice(1));
  const actions=fields.querySelector(":scope > .row-actions");
  if (actions) fields.append(actions);
  const details=h("details",{class:"outline-item",name:"enhance-"+group},summary,fields);
  details.open=previous?.open || false;
  card.replaceChildren(details);
  const sync = () => {
    title.textContent=titleOf();
    hint.textContent=hintOf();
    hint.hidden=!hint.textContent;
  };
  sync();
  fields.addEventListener("input",sync);
  fields.addEventListener("change",sync);
  disclosureFor.set(model,details);
}
function openNewCard(model) {
  const details=disclosureFor.get(model);
  if (!details) return;
  details.open=true;
  details.firstElementChild.focus();
}

function renderSectionCard(section, index, count) {
  const def = SECTION_TYPES[section.type];
  let formatControl;
  if (section.type === "skills") {
    const select = h("select", {"data-competency-format":true},
      Object.entries(COMPETENCY_FORMATS).map(([value,label]) => h("option",{value},label)));
    select.value = resume.settings.competencyFormat || "comma";
    select.onchange = () => {
      resume.settings.competencyFormat = select.value;
      for (const other of document.querySelectorAll("select[data-competency-format]")) other.value = select.value;
      displayExample();
      refresh();
    };
    formatControl = h("label", {}, "Competency format", select);
  }
  const body = def.mode === "items"
    ? renderItemBlock(section)
    : h("label", {}, def.hint, area(section.text, value => { section.text = value; refresh(); }, 4));
  const sectionHandle = handle("Section");
  let originalHeading = section.title;
  const heading = input(section.title, value => {
    const key = sectionHeadingKey(value);
    const conflict = !value.trim() || (key !== section.type && !key.startsWith("custom:")) ||
      resume.sections.some(other=>other!==section && sectionHeadingKey(other.title)===key);
    heading.setCustomValidity(conflict ? "Choose a distinct section heading." : "");
    if (!conflict) { section.title=value; refresh(); }
  });
  heading.onfocus = () => {originalHeading=section.title;};
  heading.onblur = () => {
    if (heading.validity.customError) {
      heading.value=section.title=originalHeading; heading.setCustomValidity(""); refresh({structure:true});
      $("notice").textContent="Each section needs its own heading. The previous heading was kept.";
    }
  };
  const recover = section.hiddenCopies?.length ? button("Include previously hidden content",()=>{
    const copies=section.hiddenCopies;
    delete section.hiddenCopies;
    resume=migrateResume({...resume,sections:[...resume.sections,...copies.map(s=>({...s,visible:section.visible}))]});
    rebuildAll();
    openNewCard(resume.sections.find(s=>s.id===section.id));
  },"ghost") : null;
  const card = h("div", {class: "card", "data-section": section.id},
    h("div", {class: "card-head"},
      sectionHandle,
      h("strong", {}, def.label),
      h("label", {class: "hint", style: "margin:0;font-weight:500"},
        h("input", {type: "checkbox", checked: section.visible, style: "width:auto;margin-right:.3rem",
          onchange: e => { section.visible = e.target.checked; if(section.type==="certifications")renderCertificates();refresh(); }}), "Show in resume")),
    h("label", {}, "Section heading", heading),
    h("div", {class: "row-actions"},
      button("Move up", () => { moveItem(resume.sections, index, -1); refresh({structure: true}); }, "ghost", {disabled: index === 0}),
      button("Move down", () => { moveItem(resume.sections, index, 1); refresh({structure: true}); }, "ghost", {disabled: index === count - 1}),
      button("Remove section", () => {
        if (!confirm("Remove the " + section.title + " section and its entries?")) return;
        resume.sections.splice(index, 1);
        refresh({structure: true});
      }, "danger"),
    ),
    formatControl,section.type==="certifications" && h("div",{},h("strong",{},"Certificate images"),h("div",{id:"entry-certificate-options"}),h("small",{id:"entry-certificate-status",role:"status"})),body,recover,sectionEditor(section.type,section),
  );
  {
    foldCard(card,section,"sections",sectionHandle,()=>section.title || def.label,()=>{
      if (!section.visible) return "Hidden from résumé";
      if (!section.items) return "";
      return section.items.length+" "+(section.items.length===1?"entry":"entries");
    });
  }
  makeReorderable(card, sectionHandle, () => ({group: "sections", index}),
    (from, to) => { moveInList(resume.sections, from, to); refresh({structure: true}); });
  return card;
}

$("arrange").onclick = () => {
  const panel = $("sections").closest("details");
  editorNav?.select("edit");
  panel.open = true;
  panel.querySelector("summary").focus();
  panel.scrollIntoView({block:"start"});
};

let detailChanges = [];
function changeDetail(expand) {
  const source = expand ? parseCv($("cv-text").value) : null;
  const changes = [];
  const clean = text => text.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ");
  for (const section of resume.sections.filter(s => s.visible && ["projects","experience"].includes(s.type))) {
    const originals = source?.sections.filter(s => s.type === section.type).flatMap(s => s.items) || [];
    const key = item => section.type === "projects" ? clean(item.name) : [item.company,item.title,item.start].map(clean).join("|");
    for (const item of section.items) {
      const lines = item.bullets.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
      if (expand) {
        const matches = originals.filter(other => key(other) === key(item));
        if (matches.length !== 1) continue;
        const known = new Set(lines.map(clean));
        const extra = matches[0].bullets.split(/\r?\n/).find(line => line.trim() && !known.has(clean(line)));
        if (!extra) continue;
        lines.push(extra.trim());
      } else {
        if (lines.length < 2) continue;
        lines.pop();
      }
      const after = lines.join("\n");
      changes.push({item,before:item.bullets,after});
      item.bullets = after;
    }
  }
  if (changes.length) {
    detailChanges = changes;
    $("undo-detail").hidden = false;
    refresh({structure:true});
  }
  $("notice").textContent = changes.length
    ? (expand ? "Added a source bullet to " : "Removed the last bullet from ") + changes.length + " entries."
    : expand ? "No extra matching bullets found. Upload or paste your original CV, or edit the entry directly."
    : "Each visible entry already has one bullet or fewer.";
}
$("expand-content").onclick = () => changeDetail(true);
$("reduce-content").onclick = () => changeDetail(false);
$("undo-detail").onclick = () => {
  const current = new Set(resume.sections.flatMap(section => section.items || []));
  for (const {item,before,after} of detailChanges) {
    if (current.has(item) && item.bullets === after) item.bullets = before;
  }
  detailChanges = [];
  $("undo-detail").hidden = true;
  refresh({structure:true});
  $("notice").textContent = "Restored entries that had no later edits.";
};

function renderSections() {
  const active=document.activeElement?.closest("#sections .outline-item");
  const focused=active && resume.sections.flatMap(s=>[s,...(s.items||[])]).find(model=>disclosureFor.get(model)===active);
  $("sections").replaceChildren(...resume.sections.map((section, index) =>
    renderSectionCard(section, index, resume.sections.length)));
  renderCertificates();
  if (focused) disclosureFor.get(focused)?.firstElementChild.focus({preventScroll:true});
  const select = $("new-type");
  if (!select.options.length) {
    for (const [type, def] of Object.entries(SECTION_TYPES)) select.append(h("option", {value: type}, def.label));
  }
  select.onchange=()=>{
    $("add-section").textContent=select.value!=="custom" && resume.sections.some(s=>s.type===select.value) ? "Edit section" : "Add section";
  };
  select.onchange();
}

// ---------- Job match ----------

// The user chooses where each confirmed keyword belongs, including for a résumé without a posting.
function renderMatch() {
  const description = jobText();
  const report = description ? atsReport(resume, description, {sourceCv: sourceCv()}) : null;
  $("match-evidence").replaceChildren(...evidenceLines(resume,report,sourceCv()).map(([term,line]) =>
    h("section",{},h("strong",{},term),h("blockquote",{},line))));
  if (!report || !report.keywords.length) {
    $("match").textContent = description ? "No usable keywords found in this posting." : "Paste a job description to see which keywords your résumé already covers.";
  }else{
    const found = report.keywords.filter(k => k.inResume).map(k => k.term);
    $("match").textContent = "Job keywords in your résumé: " + found.length + " of " + report.keywords.length +
      (found.length ? " (" + found.join(", ") + ")." : ".");
  }
  const missing = (report?.missing || []).slice(0,12).map(k=>k.term);
  const projects=resume.sections.filter(s=>s.visible && s.type==="projects").flatMap(s=>s.items).filter(i=>i.name);
  const destination=h("select",{"aria-label":"Keyword destination"},new Option("Summary","summary"),
    ...projects.map((item,index)=>new Option(item.name,String(index))));
  const entry=h("input",{maxlength:220,placeholder:"Keyword or a short sentence","aria-label":"Keyword or supporting sentence"});
  const add=term=>{
    term=term.trim();
    if(!term)return;
    const project=projects[Number(destination.value)];
    const target=project || resume, field=project?"description":"summary";
    if(!(target[field]||"").toLocaleLowerCase().includes(term.toLocaleLowerCase()))
      target[field]=[target[field]?.trim(),term].filter(Boolean).join("\n");
    refresh({structure:true});
  };
  $("missing").replaceChildren(h("label",{},"Add to ",destination),
    h("span",{class:"hint"},"Choose a project only if you used the skill there. Add a sentence in your own words or select a keyword."),
    entry,button("Add to résumé",()=>add(entry.value)),...missing.map(term=>button("+ "+term,()=>add(term))));
}

// ---------- Checks ----------

function renderChecks() {
  const {groups, score} = resumeChecks(resume, jobText(), measured);
  $("checks").replaceChildren(
    h("p", {}, h("span", {class: "score"}, score + "%"), " of checks passed"),
    ...groups.map(([label, items]) => h("details", {class: "check-group"},
      h("summary", {}, label + " · " + items.filter(([ok]) => ok).length + " of " + items.length),
      h("ul", {class: "check-list"}, ...items.map(([ok, pass, review]) => h("li", {},
        h("span", {class: ok ? "pass" : "review"}, ok ? "Pass " : "Review "), ok ? pass : review))),
    )),
  );
}

// ---------- ATS check ----------

let atsBefore = null;
// The bullets last listed under "Add numbers", so the list only redraws when they change.
let numbersKey = "";
// The active project before the last undoable change, so undo also returns auto-saving to that project.
let atsBeforeProject = null;
let atsTimer;
let optimizingTarget=false;
const atsTarget = () => Math.min(100, Math.max(50, Math.round(Number(resume.settings.atsTarget) || 85)));
const validTarget = value => /^\d{2,3}$/.test(value) && Number(value)>=50 && Number(value)<=100;
const atsOptions = () => ({sourceCv: sourceCv(), allowHeadline: $("ats-headline").checked});

// Measures a candidate document in the real layout, so a fix is kept only if the page target still holds.
function measureDoc(doc) {
  const paper = doc.settings.paper === "letter" ? "letter" : "a4";
  const sheet=h("div",{class:"length-measure sheet"+(paper==="letter"?" letter":""),"aria-hidden":"true"});
  document.body.append(sheet);
  try{
    return fitToPages({sheet,paper,target:doc.settings.pages===1?1:2,settings:doc.settings,render:overrides=>renderResumeHtml(doc,overrides)});
  }finally{sheet.remove();}
}

// Typing re-scores after a short pause instead of on every keystroke.
function scheduleAts() {
  clearTimeout(atsTimer);
  atsTimer = setTimeout(renderAts, 250);
}

function renderAts() {
  renderNumbers();
  clearTimeout(atsTimer);
  const target = atsTarget();
  const job = jobText();
  $("ats-target").value = String(target);
  if ($("ats-exact").getAttribute("aria-invalid") !== "true") $("ats-exact").value = String(target);
  $("ats-target-value").textContent = target + "%";
  const report = displayedAtsReport(resume, job, {sourceCv: sourceCv(), measuredPages: measured});
  const reached = report.score >= target;
  $("ats-score").replaceChildren(
    h("div", {class: "ats-number " + (reached ? "ok" : "short")}, report.score + "%"),
    h("div", {class: "ats-meter", role: "img", "aria-label": "ATS score " + report.score + " percent, target " + target + " percent"},
      h("span", {class: "ats-fill" + (reached ? " ok" : ""), style: "width:" + report.score + "%"}),
      h("span", {class: "ats-mark", style: "left:" + target + "%", title: "Your target: " + target + "%"})),
    h("p", {class: "ats-verdict"}, isAgentTuned(resume,job) ? "Agent-tuned for this posting · full calculated estimate." : "Before agent tuning, the displayed estimate is reduced by 10 points (minimum 0)."),
    h("p", {class: "ats-verdict"}, !report.hasJob ? "Add a job description for the full score, including job keywords and title."
      : report.score===target ? "Your résumé matches your " + target + "% target."
      : Math.abs(target-report.score) + " points " + (reached?"above":"below") + " your " + target + "% target."),
  );
  $("ats-breakdown").replaceChildren(h("ul", {class: "ats-cats"}, ...report.categories
    .filter(c => report.hasJob || !c.needsJob)
    .map(c => h("li", {},
      h("span", {class: "ats-cat-name"}, c.label),
      h("span", {class: "ats-cat-points"}, c.id==="keywords" && !report.keywords.length ? "Unscored" : Math.round(c.weight * c.score) + " / " + c.weight),
      h("span", {class: "ats-cat-bar", "aria-hidden": "true"}, h("span", {style: "width:" + Math.round(c.score * 100) + "%"})),
      h("span", {class: "ats-cat-detail"}, c.detail)))));
  const options = atsFixes(resume, job, atsOptions())
    .map(fix => {
      const next = fix.apply(resume);
      if (next && isAgentTuned(resume,job)) markAgentTuned(next,job);
      return next ? {fix, score: displayedAtsReport(next, job, {sourceCv: sourceCv(), measuredPages: measured}).score} : null;
    })
    .filter(option => option && option.score > report.score).sort((a, b) => b.score - a.score);
  $("ats-terms").textContent = report.hasJob && !report.keywords.length ? "Paste the posting’s responsibilities and qualifications to compare job requirements." : report.hasJob ? [
    "Found in résumé: " + (report.keywords.filter(k => k.inResume).map(k => k.term).join(", ") || "none"),
    "Missing from résumé: " + (report.missing.map(k => k.term).join(", ") || "none")
  ].join("\n") : "";
  const manual = report.hasJob ? atsManualSuggestions(resume, job, {sourceCv: sourceCv()}).filter(item=>!item.terms) : [];
  $("ats-fixes").replaceChildren(
    options.length ? h("h3", {class: "ats-h"}, "Fixes using your own CV") : "",
    ...options.map(option => h("div", {class: "ats-fix"}, h("span", {}, option.fix.label),
      button("Apply +" + (option.score - report.score), () => applyAtsFix(option.fix), "ghost"))),
    manual.length ? h("h3", {class: "ats-h"}, "Needs your input") : "",
    ...manual.map(item => h("div", {class: "ats-fix manual"}, h("span", {}, item.text),
      h("span", {class: "ats-points"}, "up to +" + item.points))),
  );
  const optimize=$("ats-optimize");
  optimize.disabled = optimizingTarget || !validTarget($("ats-exact").value) || !report.hasJob || isBlank(resume);
  optimize.textContent = optimizingTarget ? "Optimizing…" : "Optimize to "+target+"%";
  optimize.title = !report.hasJob ? "Add the job description first." :
    isBlank(resume) ? "Build or enter your résumé first." : "Choose evidence-backed edits for this score and page length.";
}

// Show the fields users will actually read in the current revision, including individual project and job entries.
function visibleAtsFields(doc){
  const values=new Map();
  function add(key,label,value){if(typeof value==="string" && value.trim())values.set(key,{label,value:value.trim()});}
  for(const [key,value] of Object.entries(doc.personal))add("contact/"+key,"Contact · "+key,value);
  add("summary","Summary",doc.summary);
  for(const section of doc.sections.filter(s=>s.visible)){
    const id=section.id;
    add(id+"/title","Section heading",section.title);
    add(id+"/text",section.title,section.text);
    for(const [i,item] of (section.items || []).entries()){
      const label=item.title || item.name || item.degree || section.title;
      for(const field of SECTION_TYPES[section.type].fields || []){
        const key=field[0];
        add(id+"/"+i+"/"+key,section.title+" · "+label,item[key]);
      }
    }
  }
  add("layout","Template",doc.template);
  return values;
}

function applyOptimizedResume(next){
  const previous=resume;
  atsBefore=previous;atsBeforeProject=activeProject;
  reviewBase=structuredClone(previous);reviewResult=structuredClone(next);
  resume=next;resume.sampleSeen=true;
  showSample(false);
  $("ats-undo").hidden=false;
  rebuildAll();
  renderPreview();
  const before=visibleAtsFields(previous),after=visibleAtsFields(next),changes=[];
  for(const key of new Set([...before.keys(),...after.keys()])){
    const old=before.get(key),updated=after.get(key);
    if(old?.value===updated?.value)continue;
    changes.push(h("div",{class:"ats-revision"},h("strong",{},(updated||old).label),
      h("div",{},h("small",{},"Before"),h("p",{},old?.value || "Empty")),
      h("div",{},h("small",{},"Now in your résumé"),h("p",{},updated?.value || "Removed"))));
  }
  $("ats-applied-fields").replaceChildren(...changes);
  $("ats-applied").hidden=!changes.length;
  $("ats-applied").querySelector("details").open=Boolean(changes.length);
  $("ats-applied-count").textContent=changes.length+" résumé "+(changes.length===1?"change":"changes");
  scheduleProjectSave(true);
}
$("ats-view-resume").onclick=()=>openPagePreview();

function applyAtsFix(fix) {
  const next = fix.apply(resume);
  if (!next) return;
  if (isAgentTuned(resume,jobText())) markAgentTuned(next,jobText());
  const fit = measureDoc(next);
  if (!fit.fits) {
    renderPreview();
    $("ats-status").textContent = "That change would run over your page target, so it was not applied.";
    return;
  }
  rememberAtsWording(resume,next,jobText(),sourceCv());
  applyOptimizedResume(next);
  $("ats-status").textContent = "Applied: " + fix.label + ".";
}

function chooseAtsTarget(event) {
  const value=event.target.value, exact=$("ats-exact");
  if (!validTarget(value)) {
    exact.setAttribute("aria-invalid","true");
    $("ats-optimize").disabled=true;
    $("ats-applied").hidden=true;
    $("ats-status").textContent="Enter a whole percentage from 50 to 100.";
    return;
  }
  exact.removeAttribute("aria-invalid");
  resume.settings.atsTarget = Number(value);
  $("ats-status").textContent="Choose Optimize to apply the selected target to your résumé.";
  $("ats-applied").hidden=true;
  saver(resume);
  scheduleProjectSave();
  renderAts();
}
$("ats-target").oninput = $("ats-exact").oninput = chooseAtsTarget;
$("ats-headline").onchange = renderAts;

// Evaluate the actual score and page fit before committing a single undoable revision.
$("ats-optimize").onclick = async () => {
  if (optimizingTarget) return;
  const job = jobText();
  const cv = sourceCv();
  const entered=$("ats-exact").value;
  if (!validTarget(entered)) return;
  const target = Number(entered);
  resume.settings.atsTarget=target;
  const original=resume, snapshot=JSON.stringify(resume), project=activeProject;
  const headline=$("ats-headline").checked;
  const status=$("ats-status"), paper=resume.settings.paper==="letter"?"letter":"a4";
  const sheet=h("div",{class:"length-measure sheet"+(paper==="letter"?" letter":""),"aria-hidden":"true"});
  const options={target,sourceCv:cv,allowHeadline:headline,measuredPages:measured,measure:doc=>
    fitToPages({sheet,paper,target:doc.settings.pages,minPages:doc.settings.pages===2?1.5:0.8,settings:doc.settings,render:overrides=>renderResumeHtml(doc,overrides)})};
  const report=displayedAtsReport(original,job,{sourceCv:cv,measuredPages:measured});
  if (!report.hasJob || isBlank(original)) return;
  const current=()=>resume===original && activeProject===project && validTarget($("ats-exact").value) &&
    Number($("ats-exact").value)===target && atsTarget()===target && jobText()===job &&
    sourceCv()===cv && $("ats-headline").checked===headline && JSON.stringify(resume)===snapshot;
  optimizingTarget=true;
  $("ats-optimize").disabled=true;
  $("ats-optimize").textContent="Optimizing…";
  status.textContent="Checking edits against your "+target+"% target and page length…";
  document.body.append(sheet);
  try {
    await new Promise(resolve=>setTimeout(resolve,0));
    if (!current()) {status.textContent="Your inputs changed. Run optimization for the current target.";return;}
    let result=planAtsTarget(original,job,options);
    let aiUnavailable=false;
    status.textContent="Reviewing résumé wording in every visible section for your "+target+"% target…";
    try {
      const fixes=await atsTargetRewrites(result.doc,job,target,report,request=>{
        if(!current())throw Error("Inputs changed");
        return askAi(request);
      },{allowHeadline:headline});
      if(fixes.length && current()){
        const accept=(candidate,labels)=>{
          markAgentTuned(candidate,job);
          const fit=options.measure(candidate);
          if(!fit.fits)return false;
          const score=displayedAtsReport(candidate,job,{sourceCv:cv,measuredPages:fit.pages}).score;
          const comparable=isAgentTuned(result.doc,job) ? result.score :
            atsReport(result.doc,job,{sourceCv:cv,measuredPages:result.pages}).score;
          if(atsTargetDistance(score,target)>atsTargetDistance(comparable,target))return false;
          result={doc:candidate,pages:fit.pages,score,applied:[...result.applied,...labels]};
          return true;
        };
        const combined=fixes.reduce((doc,fix)=>fix.apply(doc)||doc,result.doc);
        if(combined!==result.doc && !accept(combined,fixes.map(f=>f.label))){
          for(const fix of fixes){const doc=fix.apply(result.doc);if(doc)accept(doc,[fix.label]);}
        }
      }
    } catch { aiUnavailable=true; }
    if (!current()) {status.textContent="Your inputs changed. Run optimization for the current target.";return;}
    if (result.applied.length) {
      result.doc.settings.atsTarget=target;
      applyOptimizedResume(result.doc);
    }
    const actual=displayedAtsReport(resume,job,{sourceCv:cv,measuredPages:measured}).score;
    const gap=target-actual;
    const before=visibleAtsFields(original),after=visibleAtsFields(resume),blocks=new Set();
    for(const key of new Set([...before.keys(),...after.keys()])){
      if(before.get(key)?.value===after.get(key)?.value)continue;
      const id=key.split("/")[0];
      blocks.add(id==="contact"?"Header":id==="summary"?"Summary":id==="layout"?"Layout":
        (resume.sections.find(s=>s.id===id)||original.sections.find(s=>s.id===id))?.title || "Section");
    }
    const reviewAdjustment=!isAgentTuned(original,job) && isAgentTuned(resume,job)
      ? atsReport(original,job,{sourceCv:cv,measuredPages:options.measuredPages}).score-report.score : 0;
    status.textContent=(blocks.size?"Résumé tuned for your ":"Résumé checked against your ")+target+"% target. Measured ATS match: "+actual+"%."+
      (gap===0?" Target reached exactly.":"")+
      (blocks.size?" Modified blocks: "+[...blocks].join(", ")+".":" No blocks changed.")+
      (reviewAdjustment ? " The score change includes removal of the "+reviewAdjustment+"-point pre-review adjustment." : "")+
      (aiUnavailable?" The AI review was unavailable for this run.":"");
  } catch {
    status.textContent="The optimizer could not finish checking this résumé. Please try again.";
  } finally {sheet.remove();optimizingTarget=false;renderAts();}
};

$("ats-undo").onclick = () => {
  if (!atsBefore) return;
  const createdProject = activeProject !== atsBeforeProject ? activeProject : "";
  clearTimeout(projectTimer);
  if (atsBeforeProject !== null) selectProject(atsBeforeProject);
  resume = atsBefore;
  reviewBase=reviewResult=null;
  atsBefore = null;
  atsBeforeProject = null;
  $("ats-undo").hidden = true;
  $("project-name").value = activeProject;
  $("ats-status").textContent = "Last change undone." +
    (createdProject ? " The project “" + createdProject + "” stays saved; open it from My résumé projects." : "");
  rebuildAll();
  scheduleProjectSave(true);
};

// ---------- AI ----------

async function askAi(body) {
  const response = await fetch("/api/draft", {
    method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(Error(data.error || "The AI request failed."),{status:response.status});
  return data;
}

async function runAi(status, task) {
  status.textContent = "Working…";
  try {
    if (resumeText(resume).length < 20) throw Error("Add some resume details first.");
    await task();
  } catch (error) {
    status.textContent = error.message;
  }
}

// ---------- AI rewrite with review ----------
// Suggests job-tailored rewrites for experience and project bullets. Each suggestion is shown as a before and after
// and changes the résumé only when accepted. An accepted rewrite that would push the résumé past its page target is
// not applied. The server keeps a bullet as written when the AI version adds numbers or content not in the original.

let aiProposals = [];

function aiEntryLabel(section, item) {
  return [item.title || item.name, item.company || item.org || item.subtitle].filter(Boolean).join(" · ") || section.title;
}

function fitsPageTarget() {
  const paper = resume.settings.paper === "letter" ? "letter" : "a4";
  return fitToPages({sheet: $("sheet"), paper, target: resume.settings.pages || 1, settings: resume.settings,
    render: overrides => renderResumeHtml(resume, overrides)}).fits;
}

// Replaces one bullet line in an entry, matching by text so edits and reordering since the suggestion are respected.
function swapBullet(proposal, from, to) {
  const item = resume.sections[proposal.si]?.items?.[proposal.ii];
  if (!item) return false;
  const lines = item.bullets.split(/\r?\n/);
  const index = lines.findIndex(line => line.trim() === from);
  if (index < 0) return false;
  lines[index] = to;
  item.bullets = lines.join("\n");
  return true;
}

function decideProposal(proposal, accept) {
  if (accept && proposal.state !== "accepted") {
    if (!swapBullet(proposal, proposal.before, proposal.after)) { proposal.state = "stale"; return; }
    if (!fitsPageTarget()) {
      swapBullet(proposal, proposal.after, proposal.before);
      proposal.state = "too-long";
      return;
    }
    proposal.previousTuning=resume.agentTunedKey;
    markAgentTuned(resume,proposal.job);
    proposal.state = "accepted";
  } else if (!accept) {
    if (proposal.state === "accepted" && swapBullet(proposal, proposal.after, proposal.before)) resume.agentTunedKey=proposal.previousTuning;
    proposal.state = "rejected";
  }
}

function renderAiReview() {
  const pending = aiProposals.filter(p => p.state === "pending").length;
  $("ai-accept-all").hidden = $("ai-reject-all").hidden = !pending;
  const notes = {accepted: "Accepted", rejected: "Kept the original", stale: "The original bullet was edited since; not applied",
    "too-long": "Not applied: it would push the résumé past " + (resume.settings.pages || 1) + (resume.settings.pages === 2 ? " pages" : " page")};
  $("ai-review").replaceChildren(...aiProposals.map(proposal => h("article", {class: "ai-change " + proposal.state},
    h("p", {class: "ai-where"}, proposal.where),
    h("p", {class: "ai-before"}, h("span", {class: "ai-tag"}, "Before"), proposal.before),
    h("p", {class: "ai-after"}, h("span", {class: "ai-tag"}, "After"), proposal.after),
    proposal.state === "pending"
      ? h("div", {class: "toolbar"},
          h("button", {type: "button", onclick: () => { decideProposal(proposal, true); afterDecision(); }}, "Accept"),
          h("button", {type: "button", class: "ghost", onclick: () => { decideProposal(proposal, false); afterDecision(); }}, "Keep original"))
      : h("p", {class: "ai-note"}, notes[proposal.state] || "",
          proposal.state === "accepted"
            ? h("button", {type: "button", class: "link", onclick: () => { decideProposal(proposal, false); afterDecision(); }}, "Undo")
            : proposal.state === "rejected"
              ? h("button", {type: "button", class: "link", onclick: () => { decideProposal(proposal, true); afterDecision(); }}, "Use the rewrite")
              : ""))));
}

function afterDecision() {
  refresh({structure: true});
  renderAiReview();
  const accepted = aiProposals.filter(p => p.state === "accepted").length;
  const pending = aiProposals.filter(p => p.state === "pending").length;
  $("ai-rewrite-status").textContent = accepted + " of " + aiProposals.length + " rewrites accepted" +
    (pending ? ", " + pending + " to review." : ".");
}

$("ai-accept-all").onclick = () => { for (const p of aiProposals) if (p.state === "pending") decideProposal(p, true); afterDecision(); };
$("ai-reject-all").onclick = () => { for (const p of aiProposals) if (p.state === "pending") decideProposal(p, false); afterDecision(); };

$("ai-rewrite").onclick = async () => {
  const status = $("ai-rewrite-status");
  const job = jobText();
  if (job.length < 40) { status.textContent = "Add the job description first."; return; }
  const entries = [];
  resume.sections.forEach((section, si) => {
    if (section.visible === false || (section.type !== "experience" && section.type !== "projects")) return;
    section.items.forEach((item, ii) => {
      // Bullets over 300 characters are left out; the AI request accepts up to 15 bullets per entry.
      const lines = item.bullets.split(/\r?\n/).map(line => line.trim()).filter(line => line && line.length <= 300).slice(0, 15);
      if (lines.length) entries.push({si, ii, lines, where: aiEntryLabel(section, item)});
    });
  });
  if (!entries.length) { status.textContent = "No experience or project bullets to rewrite."; return; }
  $("ai-rewrite").disabled = true;
  aiProposals = [];
  renderAiReview();
  const warnings = new Set();
  let failed = "";
  let kept = 0;
  for (const [n, entry] of entries.entries()) {
    status.textContent = "Rewriting " + entry.where + " (" + (n + 1) + " of " + entries.length + ")…";
    try {
      const data = await askAi({kind: "bullets", profile: resumeText(resume), job, bullets: entry.lines, keywords: postingTerms(job)});
      kept += data.kept || 0;
      data.bullets.forEach((after, index) => {
        if (after && after.trim() !== entry.lines[index]) {
          aiProposals.push({job,si: entry.si, ii: entry.ii, where: entry.where, before: entry.lines[index], after: after.trim(), state: "pending"});
        }
      });
      for (const warning of data.warnings || []) if (!/kept as written/.test(warning)) warnings.add(warning);
      renderAiReview();
    } catch (error) {
      failed = error.message;
      break;
    }
  }
  $("ai-rewrite").disabled = false;
  renderAiReview();
  status.textContent = (aiProposals.length
      ? aiProposals.length + (aiProposals.length === 1 ? " rewrite" : " rewrites") + " to review below."
      : "No rewrites suggested: your bullets already read well for this job.") +
    (kept ? " " + kept + (kept === 1 ? " bullet was" : " bullets were") + " left out because the AI version added details that are not in your résumé." : "") +
    (failed ? " Stopped early: " + failed : "") + (warnings.size ? " " + [...warnings].join(" ") : "");
};

// ---------- Add numbers to bullets ----------
// Lists bullets without a number, each with a question that fits it. An answer is joined to the bullet when added,
// unless the résumé would then exceed its page target.

function renderNumbers() {
  const missing = bulletsMissingNumbers(resume);
  const key = JSON.stringify([missing.map(m => m.line), resume.settings.pages]);
  if (key === numbersKey) return;
  numbersKey = key;
  const total = resume.sections.filter(s => s.visible !== false && (s.type === "experience" || s.type === "projects"))
    .flatMap(s => s.items.flatMap(i => String(i.bullets || "").split(/\r?\n/).filter(l => l.trim()))).length;
  $("numbers-status").textContent = !total ? "Add experience or project bullets first."
    : !missing.length ? "Every bullet already has a number."
    : (total - missing.length) + " of " + total + " bullets have numbers. Aim for at least a third.";
  $("numbers-list").replaceChildren(...missing.slice(0, 8).map(entry => {
    const input = h("input", {type: "text", maxlength: "120", placeholder: entry.question.split(" For example: ")[1] || "",
      "aria-label": "Result for: " + entry.line});
    const note = h("p", {class: "ai-note"});
    const add = () => {
      const value = input.value.trim();
      if (!value) { input.focus(); return; }
      const item = resume.sections[entry.si]?.items?.[entry.ii];
      const lines = String(item?.bullets || "").split(/\r?\n/);
      const index = lines.findIndex(line => line.trim() === entry.line);
      if (index < 0) { note.textContent = "This bullet was edited since; refresh the list."; return; }
      const original = item.bullets;
      lines[index] = addResult(entry.line, value);
      item.bullets = lines.join("\n");
      if (!fitsPageTarget()) {
        item.bullets = original;
        note.textContent = "Not added: it would push the résumé past " + (resume.settings.pages || 1) +
          (resume.settings.pages === 2 ? " pages" : " page") + ". Shorten the answer.";
        renderPreview();
        return;
      }
      refresh({structure: true});
      $("numbers-status").textContent = "Added to: " + lines[index];
      renderNumbers();
    };
    input.addEventListener("keydown", event => { if (event.key === "Enter") { event.preventDefault(); add(); } });
    return h("article", {class: "ai-change pending"},
      h("p", {class: "ai-where"}, entry.where),
      h("p", {}, entry.line),
      h("label", {class: "numbers-question"}, entry.question.split(" For example: ")[0], input),
      h("div", {class: "toolbar"}, h("button", {type: "button", onclick: add}, "Add to bullet")),
      note);
  }));
}

// ---------- Import, export, reset ----------

$("export-json").onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(resume, null, 2)], {type: "application/json"}));
  const link = h("a", {href: url, download: "resume-" + (resume.personal.name || "draft").toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".json"});
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  $("io-status").textContent = "Exported JSON.";
};

$("import-json").onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 2 * 1024 * 1024) throw Error("Choose a JSON file under 2 MB.");
    resume = migrateResume(JSON.parse(await file.text()));
    uploadPortrait=undefined;reviewBase=reviewResult=null;
    resume.sampleSeen = true;
    showSample(false);
    $("io-status").textContent = "Imported. Review the sections and checks.";
    rebuildAll();
  } catch (error) {
    $("io-status").textContent = error.message || "Could not import that file.";
  } finally {
    event.target.value = "";
  }
};

$("download-txt").onclick = () => {
  const url = URL.createObjectURL(new Blob([plainResumeForDownload(resume)], {type: "text/plain;charset=utf-8"}));
  const link = h("a", {href: url, download: "resume.txt"});
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

$("reset").onclick = $("new-project").onclick = () => {
  projectExtras = {};
  if (!confirm("Start a new project? This replaces your working draft. Named projects stay saved.")) return;
  selectProject("");
  clearTimeout(projectTimer);
  $("app-status").value = $("app-date").value = "";
  resume = emptyResume();
  resume.sampleSeen = true;
  for (const id of ["project-name","cv-text","build-name","build-title","build-job","job-url","job","notice","build-status","project-status","job-link-status"]) {
    const field = $(id);
    if ("value" in field) field.value = ""; else field.textContent = "";
  }
  reviewBase = null; uploadPortrait=undefined; imported.reset(); outputLanguage.set("");
  $("build-job").oninput();
  $("build-layout").value = $("build-pages").value = "auto";
  $("build-ai").checked = true;
  $("example-layout").value = "centred";
  $("open-posting").hidden = $("undo-detail").hidden = true;
  detailChanges = [];

  displayExample();
  showSample(true);
  rebuildAll();
  editorNav?.select("setup");
};

// The page title becomes the suggested PDF file name, for example "Jane Doe - Resume".
// Word download: a single-column document with real headings and bullets, for applications that ask for .docx.
$("download-docx").onclick = () => {
  if (isBlank(resume)) { $("save-status").textContent = "Add your details first: the page shows a sample résumé until then."; return; }
  const blob = new Blob([resumeDocx(resume)], {type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"});
  const base = [resume.personal.name, resume.personal.headline].filter(Boolean).join(" ").toLowerCase()
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "resume";
  const url = URL.createObjectURL(blob);
  const link = h("a", {href: url, download: base + ".docx"});
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  $("save-status").textContent = "Word file downloaded: " + base + ".docx";
};

$("print").onclick = () => {
  openPagePreview();
};
let previewGeneration = 0;
async function openPagePreview() {
  if (isBlank(resume)) { $("notice").textContent = "Add résumé details before previewing pages."; return; }
  renderPreview();
  const generation=++previewGeneration;
  $("page-dialog").showModal();
  $("preview-print").disabled=true;
  $("preview-count").textContent="Preparing pages…";
  try {
    const result=await paginate($("preview-frame"),$("sheet").innerHTML,resume.settings.paper,(resume.personal.name || "Résumé")+" - Resume");
    if (generation!==previewGeneration) return;
    const tooLong=result.pages>resume.settings.pages;
    $("preview-count").textContent=result.pages+(result.pages===1?" page":" pages")+" · "+(resume.settings.paper==="letter"?"US Letter":"A4")+
      (tooLong?" · Exceeds target. Shorten the résumé before printing.":"") + " " + result.warnings.join(" ");
    $("preview-print").disabled=tooLong;
  } catch(error) {
    if(generation===previewGeneration) $("preview-count").textContent="Could not preview pages. "+error.message;
  }
}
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
$("download-pdf").onclick=()=>downloadPdf(resume,$("download-pdf"));
async function downloadPdf(documentToExport,button){
  if(isBlank(documentToExport)){ $("notice").textContent="Add résumé details before downloading.";return; }
  button.disabled=true;
  const frame=document.createElement("iframe");
  frame.className="length-measure";
  frame.setAttribute("aria-hidden","true");
  document.body.append(frame);
  try{
    $("notice").textContent="Preparing PDF…";
    const current=documentToExport===resume;
    if(current)renderPreview();
    const markup=current?$("sheet").innerHTML:renderResumeHtml(documentToExport);
    await Promise.all([loadPdfLibrary("jspdf"),loadPdfLibrary("html2canvas"),paginate(frame,markup,documentToExport.settings.paper,"Résumé")]);
    const pdf=new window.jspdf.jsPDF({unit:"pt",format:documentToExport.settings.paper==="letter"?"letter":"a4",compress:true});
    const pages=[...frame.contentDocument.querySelectorAll(".pagedjs_page")];
    const w=pdf.internal.pageSize.getWidth(),height=pdf.internal.pageSize.getHeight();
    for(const [index,page] of pages.entries()){
      if(index)pdf.addPage();
      const bounds=page.getBoundingClientRect(),scale=w/bounds.width;
      const canvas=await window.html2canvas(page,{backgroundColor:"#ffffff",scale:2,logging:false});
      pdf.addImage(canvas,"PNG",0,0,w,height);
      canvas.width=0;
      const walker=frame.contentDocument.createTreeWalker(page,NodeFilter.SHOW_TEXT);
      const range=frame.contentDocument.createRange();
      while(walker.nextNode()){
        const node=walker.currentNode,text=node.textContent.trim();
        if(!text)continue;
        range.selectNodeContents(node);
        const box=range.getBoundingClientRect();
        if(!box.width || !box.height)continue;
        pdf.setFontSize(parseFloat(frame.contentWindow.getComputedStyle(node.parentElement).fontSize)*scale);
        // ActualText carries the original Unicode into the searchable PDF layer.
        const utf16=text.split("").map(c=>c.charCodeAt(0).toString(16).padStart(4,"0")).join("");
        pdf.internal.write("/Span << /ActualText <FEFF"+utf16+"> >> BDC");
        pdf.text(text,(box.left-bounds.left)*scale,(box.top-bounds.top)*scale,{baseline:"top",renderingMode:"invisible"});
        pdf.internal.write("EMC");
      }
      for(const link of page.querySelectorAll("a[href]")){
        const box=link.getBoundingClientRect();
        pdf.link((box.left-bounds.left)*scale,(box.top-bounds.top)*scale,box.width*scale,box.height*scale,{url:link.href});
      }
    }
    pdf.save((documentToExport.personal.name || "Résumé")+" - Resume.pdf");
    $("notice").textContent="PDF ready.";
  }catch(error){$("notice").textContent="PDF download failed. "+error.message;}
  finally{frame.remove();button.disabled=false;}
};
$("preview-pages").onclick=openPagePreview;
$("preview-print").onclick=()=>$("preview-frame").contentWindow.print();
$("preview-close").onclick=()=>$("page-dialog").close();
$("page-dialog").onclose=()=>{previewGeneration++;};
$("cv-file").onchange = event => {pendingUpload=readCvFile(event).finally(()=>{pendingUpload=null;});};
function mapImport(text,job){
  if(!$("build-ai").checked || text.length>24000)return "";
  const choice=$("build-layout").value,template=choice==="auto"?detectDomain(job).template:choice;
  return imported.mapTemplate(text,template,()=>{
    $("build-status").textContent="Matching the uploaded lines to the selected template…";
    return askAi({kind:"resume_import",lines:importLines(text),template});
  });
}
async function readCvFile(event) {
  const input = event.target, file = input.files[0];
  if (!file) return;
  const status = $("build-status");
  input.disabled = true;
  status.textContent = "Reading your CV…";
  try {
    const document=await extractCvDocument(file);
    const text=document.text.trim();
    if (!text) throw Error("No selectable text found. Paste your CV text instead.");
    uploadPortrait=document.portrait;
    $("cv-text").value = text;
    $("build-name").value="";
    imported.reset(true);syncLayoutControls(); showSample(true); displayExample();
    showSourceMatch();showDetectedTitle();
    const mapping=await mapImport(text,$("build-job").value);
    if($("cv-text").value.trim()!==text)return;
    status.textContent = text.length > 24000 ? "Full CV imported. Trim the text below to 24,000 characters before building." : (uploadPortrait?"CV and profile photo imported. ":"CV imported. ")+"Check the text, then add the job description.";
    status.textContent+=mapping;
  } catch (error) {
    status.textContent = error.message || "Could not read that file. Paste your CV text instead.";
  } finally {
    input.value = "";
    input.disabled = false;
  }
}

function showSourceMatch() {
  const cv = $("cv-text").value.trim(), jd = $("build-job").value.trim();
  const match = cv && jd.length >= 40 && keywordCoverage(cv, jd, {sourceCv: cv});
  $("source-match").textContent = match ? "Posting terms already in your CV: " + match.matched.length + " of " +
    (match.matched.length + match.missing.length) + "." +
    (match.missing.length ? " Review before building: " + match.missing.slice(0,5).join(", ") + "." : "") : "";
}
$("cv-text").addEventListener("paste",e=>{
  const field=e.currentTarget;
  if(field.selectionStart===0 && field.selectionEnd===field.value.length)uploadPortrait="";
});
$("cv-text").addEventListener("input",()=>{
  $("build-name").value="";
  if(!$("cv-text").value.trim())uploadPortrait="";
  imported.reset();
  showSourceMatch();showDetectedTitle();
  if ($("cv-text").value.trim().length>=80) showSample(true);
  displayExample();
});

// Shows the job title that will become the headline, before building, so a wrong one can be corrected first.
function showDetectedTitle() {
  const box = $("detected-title");
  const job = $("build-job").value.trim();
  const typed = $("build-title").value.trim();
  const found = $("build-job").dataset.importedTitle || postingTitle(job);
  const cv=$("cv-text").value.trim()?imported?.get():null;
  const name=cv?.personal.name || "";
  $("build-name").placeholder=name || "Enter the name to print";
  $("import-names").replaceChildren(...(name?[new Option(name,name)]:[]));
  const titles=new Set([found,cv?.personal.headline,...(cv?.sections||[]).filter(s=>s.type==="experience").flatMap(s=>s.items.map(i=>i.title))].filter(Boolean));
  $("import-titles").replaceChildren(...Array.from(titles,t=>new Option(t,t)));
  box.hidden = job.length < 40;
  box.classList.toggle("missing", !typed && !found);
  box.replaceChildren();
  const strong = document.createElement("strong");
  if (typed) {
    strong.textContent = typed;
    box.append("Headline: ", strong, " (your target job title).");
  } else if (found) {
    strong.textContent = found;
    box.append("Job title found: ", strong, ". It becomes your headline. Wrong? Type the right one in “Target job title”.");
  } else {
    box.append("No job title found in this description. Type it in “Target job title” so your headline matches the job.");
  }
}
$("build-title").addEventListener("input", showDetectedTitle);
$("build-job").oninput = () => {
  showSourceMatch();
  delete $("build-job").dataset.importedTitle;
  $("build-title").placeholder = postingTitle($("build-job").value) || "Optional title override";
  showDetectedTitle();
  // The ATS check follows the job description as it is typed.
  $("job").value = $("build-job").value;
  $("job").oninput();
};

$("fetch-job").onclick = async () => {
  const status = $("job-link-status");
  $("open-posting").hidden = true;
  const link = $("job-url").value.trim();
  if (!link) { status.textContent = "Enter a job link first."; return; }
  $("fetch-job").disabled = true;
  status.textContent = "Reading the job page…";
  const previous = $("build-job").value;
  try {
    const response = await fetch("/api/job-text", {
      method: "POST", headers: {"Content-Type":"application/json",...(storageKey?{"X-Workspace-Account":storageKey}:{})}, body: JSON.stringify({url:link,project:applicationProject}),
    });
    const data = await response.json().catch(() => ({}));
    if ($("job-url").value.trim() !== link || $("build-job").value !== previous) {
      status.textContent = "The input changed. Use Get description to read the current link.";
      return;
    }
    if (data.openPosting && new URL(data.openPosting).protocol === "https:") {
      $("open-posting").href = data.openPosting;
      $("open-posting").hidden = false;
    }
    if (!response.ok) throw Error(data.error || "Could not read that page. Paste the job description instead.");
    $("build-job").value = data.text;
    // Runs the usual updates (ATS check, title hint), then keeps the title the job page itself names.
    $("build-job").oninput();
    $("build-job").dataset.importedTitle = postingTitle(data.text,data.title);
    $("build-title").placeholder = $("build-job").dataset.importedTitle || "Optional title override";
    showDetectedTitle();
    const found = [$("build-job").dataset.importedTitle, data.company && "at " + data.company, data.location && "(" + data.location + ")"]
      .filter(Boolean).join(" ");
    status.textContent = (found ? "Found: " + found + ". " : "") + (data.truncated?"Imported the first 24,000 characters. Review the requirements against the employer posting.":"Job description added from the link. Check it before building.");
  } catch (error) {
    status.textContent = error.message;
  } finally {
    $("fetch-job").disabled = false;
  }
};

// Select the section boundary closest to the middle of the rendered content. The
// sidebar's columns can overlap vertically, so use section heights in reading order.
function balancedSection(doc, sheet) {
  const sections = doc.sections.filter(s => s.visible && (s.items?.length || s.text?.trim()));
  const heights = new Map();
  for (const section of sheet.querySelectorAll(".doc section")) {
    const title = section.querySelector("h2")?.textContent;
    if (!heights.has(title)) heights.set(title, []);
    heights.get(title).push(section.getBoundingClientRect().height);
  }
  const weights = sections.map(s => heights.get(s.title)?.shift() || 0);
  let before = sheet.querySelector(".doc header")?.getBoundingClientRect().height || 0;
  if (doc.summary) before += sheet.querySelector(".doc section")?.getBoundingClientRect().height || 0;
  const total = weights.reduce((sum,h) => sum+h, before);
  let best = null, distance = Infinity;
  for (const [index, section] of sections.entries()) {
    const delta = Math.abs(before - total / 2);
    if ((index || doc.summary.trim()) && weights[index] > 0 && delta < distance) {
      best = section.id;
      distance = delta;
    }
    before += weights[index];
  }
  return best;
}

async function fitBuildLength(full, job, choice) {
  const sheet = document.createElement("div");
  const frame = document.createElement("iframe");
  for (const node of [sheet, frame]) {
    node.className = "length-measure";
    node.setAttribute("aria-hidden", "true");
    node.inert = true;
  }
  sheet.classList.add("sheet");
  sheet.classList.toggle("letter", full.settings.paper === "letter");
  document.body.append(sheet, frame);
  function measure(doc) {
    return fitToPages({sheet, paper:doc.settings.paper, target:doc.settings.pages, settings:doc.settings,
      minPages:doc.settings.pages === 2 ? 1.5 : 0.8, render:overrides => renderResumeHtml(doc, overrides)});
  }
  try {
    delete full.pageBreakBefore;
    if (choice === "2") detailResume(full);
    if (choice === "auto" && full.settings.pages === 1 && !measure(full).fits) full.settings.pages = 2;
    const target = full.settings.pages;
    let lastMarkup = "";
    for (let level = -1; level <= CAP_LEVELS[target].length; level++) {
      const doc = level < 0 ? full : compactResume(full, sectionJobContext(job), level);
      let fit = measure(doc);
      if (!fit.fits) continue;
      if (choice === "2" && fit.pages === 1) {
        const cut = balancedSection(doc, sheet);
        if (cut) {
          doc.pageBreakBefore = cut;
          fit = measure(doc);
          if (!fit.fits) { delete doc.pageBreakBefore; fit = measure(doc); }
        }
      }
      const markup = sheet.innerHTML;
      if (markup === lastMarkup) continue;
      lastMarkup = markup;
      const printed = await paginate(frame, markup, doc.settings.paper, "Résumé");
      if (printed.pages > target) {
        // A section break or a keep-with-next rule can move text onto another page.
        if (doc.pageBreakBefore) {
          delete doc.pageBreakBefore;
          measure(doc);
          const natural = await paginate(frame, sheet.innerHTML, doc.settings.paper, "Résumé");
          if (natural.pages > target) continue;
          printed.pages = natural.pages;
        } else if (choice === "auto" && target === 1) {
          full.settings.pages = 2;
          return await fitBuildLength(full, job, choice);
        } else continue;
      }
      if (choice === "2" && printed.pages === 1) {
        if (!doc.pageBreakBefore) {
          const cut = balancedSection(doc, sheet);
          if (cut) {
            doc.pageBreakBefore = cut;
            measure(doc);
            const balanced = await paginate(frame, sheet.innerHTML, doc.settings.paper, "Résumé");
            if (balanced.pages === 2) printed.pages = 2;
            else delete doc.pageBreakBefore;
          }
        }
        if (printed.pages !== 2)
          throw Error("There is only one printable block. Add another experience, project or education entry to make a two-page résumé.");
      }
      if (level >= 0) doc.lengthChanges = recordLengthChanges(full, doc);
      doc.lengthChoice = choice;
      return {doc, pages:printed.pages, shortened:Boolean(doc.lengthChanges?.length)};
    }
    throw Error("The selected content still exceeds " + target + (target === 1 ? " page." : " pages.") +
      " Open Review imported sections to shorten a long entry or unpin a project, then rebuild.");
  } finally { sheet.remove(); frame.remove(); }
}

async function enhanceBuild(doc, job, status, choice) {
  if (!$("build-ai").checked) return "";
  const result=await enhanceDocument(doc,job,askAi,(heading,completed,total)=>{
    const bar=$('build-progress');bar.hidden=false;bar.max=total;bar.value=completed;
    status.textContent="Enhancing "+heading+"…";
  },choice);
  Object.assign(doc,result.document);
  if(result.aiChanged)markAgentTuned(doc,job);
  return "Reviewed "+result.checked+" lines and applied "+result.changed+" evidence-checked edits." +
    (result.busyMessage?" "+result.busyMessage+" Remaining sections kept their wording.":"")+
    (result.unavailable?" AI was unavailable for part of the review.":"")+
    (result.skipped?" Split "+result.skipped+" oversized paragraphs to review them too.":"")+
    (result.keptOriginal ? " Original wording was kept where a suggestion failed the evidence or length checks." : "");
}

$("build").onclick = async () => {
  const main=document.querySelector("main.studio");
  $("build").disabled=true;
  main.inert=true;
  main.setAttribute("aria-busy","true");
  try {
    if(!$("build-job").value.trim() && $("job-url").value.trim())await $("fetch-job").onclick();
    await buildFromSource();
  } catch (error) {
    renderPreview();
    $("build-status").textContent = error.message || "Could not build this résumé.";
  } finally {
    main.inert=false;
    main.removeAttribute("aria-busy");
    $("build").disabled=false;
    $("build-progress").hidden=true;
  }
};

async function buildFromSource() {
  const status = $("build-status");
  if ($("build-source").value !== "cv") return tailorExisting(status);
  if(pendingUpload)await pendingUpload;
  const cvText = $("cv-text").value.trim();
  const jobText = $("build-job").value.trim();
  if (cvText.length > 24000) { status.textContent = "Your CV exceeds 24,000 characters. Remove " + (cvText.length - 24000).toLocaleString() + " characters from the CV text and build again."; return; }
  if (cvText.length < 80) { status.textContent = "Add your CV first: upload a file or paste at least a few lines."; return; }
  if (jobText.length < 40) { status.textContent = "Add the job description: paste it or get it from a job link."; return; }
  // No confirmation: Undo restores the previous résumé, and a saved project keeps its own copy.
  const previous = JSON.parse(JSON.stringify(resume));
  const previousProject = activeProject;
  const sameJob = sameJobText(resume.builtFor, jobText);
  // Keep every reviewed entry and measure the final wording against the page target.
  const choice = $("build-pages").value;
  const selectedLayout=$("build-layout").value;
  const mapping=await mapImport(cvText,jobText);
  if(cvText!==$("cv-text").value.trim() || jobText!==$("build-job").value.trim() || selectedLayout!==$("build-layout").value)throw Error("Your inputs changed. Build again to use the current résumé, posting and template.");
  const reviewed = imported.get();
  const original=JSON.stringify(reviewed);
  const selectedName=$("build-name").value.trim(),selectedTitle=$("build-title").value.trim();
  const built = buildResume({cvText, reviewedCv:reviewed, jobText, targetTitle:selectedTitle, jobTitle: $("build-job").dataset.importedTitle || "",
      preserveAll:true, pages: choice === "auto" ? undefined : Number(choice)});
  let candidate = {...built.doc, settings: {...resume.settings, pages: built.pages, size: built.doc.settings.size, leading: built.doc.settings.leading}};
  if(previous.sourceCv===cvText){
    const identity=i=>JSON.stringify([i.name,i.issuer,i.date]);
    const prior=new Map(previous.sections.filter(s=>s.type==="certifications").flatMap(s=>s.items)
      .filter(i=>i.badge?.image).map(i=>[identity(i),i.badge]));
    for(const cert of candidate.sections.filter(s=>s.type==="certifications").flatMap(s=>s.items)){
      if(prior.has(identity(cert)))cert.badge={...prior.get(identity(cert))};
    }
  }
  if(selectedName)candidate.personal.name=selectedName;
  if(uploadPortrait!==undefined)candidate.settings.portrait=uploadPortrait;
  candidate.layoutChoice = $("build-layout").value;
  if ($("build-layout").value !== "auto") candidate.template = $("build-layout").value;
  const language=outputLanguage.read();
  const aiSummary = await enhanceBuild(candidate, jobText, status, choice);
  const tunedBeforeTranslation=isAgentTuned(candidate,jobText);
  await translateDoc(candidate,language,askAi);
  status.textContent = "Fitting the résumé and checking its printed pages…";
  const length = await fitBuildLength(candidate, jobText, choice);
  candidate = length.doc;
  if (tunedBeforeTranslation) markAgentTuned(candidate, jobText);
  if (selectedName!==$("build-name").value.trim() || selectedTitle!==$("build-title").value.trim() || selectedLayout!==$("build-layout").value || language !== $("output-language").value || choice !== $("build-pages").value || cvText !== $("cv-text").value.trim() || jobText !== $("build-job").value.trim() || JSON.stringify(imported.get()) !== original)
    throw Error("Your inputs changed during generation. Build again to apply the new choices.");
  if (!$("output-language").value && !$("build-title").value.trim() && reviewed)
    rememberAtsWording(reviewed,candidate,jobText,cvText,{headlineOnly:true});
  reviewBase=structuredClone(reviewed); reviewResult=structuredClone(candidate);
  clearTimeout(projectTimer);
  selectProject("");
  resume = candidate;
  // Keep the job and the original CV with the resume, so the ATS check can score and fix it after a reload.
  resume.atsJob = jobText;
  // The job this résumé was built for. Unlike atsJob it does not follow the job box as a new description is typed.
  resume.builtFor = jobText;
  resume.sourceCv = cvText;
  $("job").value = jobText;
  resume.sampleSeen = true;
  showSample(false);
  rebuildAll();

  const layoutName = {centred: "Centred (A)", left: "Left-aligned (B)", split: "Split header (C)"}[candidate.template] || RESUME_TEMPLATES.find(t => t.id === candidate.template)?.name;
  let summary = "Detected " + built.domain.label.toLowerCase() + ". Built a " + length.pages + "-page resume in the " +
    layoutName + " layout. ATS score " + displayedAtsReport(resume, jobText, {sourceCv: cvText, measuredPages: measured}).score +
    "%, with " + (keywordCoverage(resumeText(resume),jobText,{resume,sourceCv:cvText})?.percent ?? built.coverage) + "% of the job's keywords.";
  if (length.shortened) summary += " Lower-priority detail was condensed. The full source is saved with this project.";
  if (aiSummary) summary += " " + aiSummary;
  const missing=keywordCoverage(resumeText(resume),jobText,{resume,sourceCv:cvText})?.missing || [];
  if(missing.length)summary+=" Missing posting keywords (add only if accurate): "+missing.join(", ")+".";
  $("change-review").open=true;
  summary+=mapping;
  atsBefore = previous;
  atsBeforeProject = previousProject;
  $("ats-undo").hidden = false;
  // A résumé built for a job description becomes a project for that job. Rebuilding for the same job updates the
  // open project instead of adding a numbered copy.
  const saved = await saveForJob(resume.personal.headline || "Résumé", sameJob ? previousProject : "");
  if(saved.name)await saver.flush();
  if(enhanceMode && saved.name){
    status.textContent="Résumé saved. Preparing your project cover letter…";
    const name=saved.name;
    coverInProgress=fetch("/api/application?"+new URLSearchParams({project:name,action:"generate-cover"}),{method:"POST",headers:{"X-Workspace-Account":storageKey}})
      .then(async r=>{if(!r.ok)return false;const result=await r.json();return !!(result.saved||result.preserved);}).catch(()=>false);
    const ready=await coverInProgress;
    if(activeProject!==name)return;
    if(ready)summary+=" Your project cover letter is ready.";
    else summary+=" Open Cover Letter to generate or retry your project letter.";
  }
  status.textContent = summary + (saved.name ? (saved.updated ? " Updated project “" : " Saved as project “") + saved.name +
    "” with this job description." : "") + " Undo is in the ATS check. " + $("page-meta").textContent;
}

$("add-section").onclick = () => {
  const type = $("new-type").value;
  const existing=type!=="custom" && resume.sections.find(s=>s.type===type);
  if (existing) {openNewCard(existing);return;}
  let title=SECTION_TYPES[type].label;
  for(let n=2;resume.sections.some(s=>sectionHeadingKey(s.title)===sectionHeadingKey(title));n++) title=SECTION_TYPES[type].label+" "+n;
  const section=newSection(type,title);
  resume.sections.push(section);
  refresh({structure: true});
  openNewCard(section);
};

$("job").oninput = event => {
  // Typed in the ATS box (Resume builder page): copy it to the build panel's box, the one jobText() reads first.
  if (event) $("build-job").value = $("job").value;
  resume.atsJob = $("job").value;
  saver(resume);
  renderPreview();
  renderChecks();
  renderMatch();
  scheduleAts();
};

// Two tabs share this page. /enhance-cv is the tailoring view: the "Build from my CV and a job" flow comes first
// and the editing panels stay collapsed until a resume is built. /resume-builder is the manual editor, with the
// build panel collapsed.
const buildPanel = $("build").closest("details");

function setupEditorNavigation() {
  const nav=$("enhance-editor-nav"), pane=nav.parentElement;
  const groups={
    setup:[
      ["manual","Template and style","Template, font, type size and page settings"],
      ["build-panel","CV and job posting","Upload your résumé and tailor it to a role"]
    ],
    edit:[
      ["contact-panel","Contact details","Name, headline and links"],
      ["summary-panel","Professional summary","Edit your introduction"],
      ["sections-panel","Résumé sections","Edit entries, reorder blocks and control visibility"]
    ],
    review:[
      ["ats-panel","ATS match","Job keywords and suggested edits"],
      ["checks-panel","Résumé checks","Review content and formatting"],
      ["files-panel","Files and backups","Plain text download and JSON import or export"]
    ]
  };
  const controls=editorNavigation(nav,groups,h);
  const build=$("build-panel");
  const layout=$("view-layout");
  build.querySelector("summary").after(layout);
  const preferences=h("div",{class:"build-preferences"});
  layout.after(preferences);
  for (const id of ["build-pages","output-language"]) {
    const label=build.querySelector('label[for="'+id+'"]');
    preferences.append(h("div",{},label,$(id)));
  }
  preferences.after($("length-hint"));
  build.querySelector('label[for="build-pages"]').textContent="Page length";
  $("cv-text").rows=4;
  $("build-job").rows=4;
  build.querySelector("#portrait-controls + .hint").hidden=true;
  $("style-picker").after($("portrait-controls"));
  if(enhanceMode){
    const extra=h("details",{class:"review-fold"},h("summary",{},"Build options"));
    layout.before(extra);
    for(const node of [layout,preferences,$("length-hint"),build.querySelector('label[for="build-source"]'),$("build-source"),$("build-source-hint"),build.querySelector('label[for="build-title"]'),$("build-title")])extra.append(node);
    $("build").parentElement.after(extra);
  }
  if(!enhanceMode){
    const start=h("button",{type:"button",class:"ghost"},"Write my résumé");
    $("editor-tools-setup").prepend(start);
    start.onclick=()=>{
      controls.select("edit");$("contact-panel").open=true;
      $("contact-panel").querySelector("input").focus();
    };
  }

  const ats=$("ats-panel");
  const breakdown=h("details",{class:"review-fold"},h("summary",{},"Score breakdown and keywords"));
  $("ats-breakdown").before(breakdown);
  breakdown.append($("ats-breakdown"),$("ats-terms"),$("ats-fixes"),$("match-evidence").closest("details"),$("match"),$("missing"));
  for (const section of ats.querySelectorAll(".ai-rewrite")) {
    const title=section.querySelector("h3");
    const fold=h("details",{class:"review-fold"},h("summary",{},title.textContent));
    section.before(fold);
    fold.append(section);
    title.classList.add("editor-sr-only");
  }

  $("edit-built-resume").onclick=()=>$("arrange").click();
  return controls;
}

for (const link of document.querySelectorAll(".tabs a")) {
  if (link.getAttribute("href") === (enhanceMode ? "/enhance-cv" : "/resume-builder")) link.setAttribute("aria-current", "page");
  else link.removeAttribute("aria-current");
}
if (enhanceMode) {
  document.title = "Enhance CV | One Platform";
  buildPanel.open=true;
  // The job description is entered in the build panel just above the ATS check, so the ATS box is not repeated.
  $("ats-job-field").hidden = true;
  $("ats-panel").querySelector(".hint").textContent = "One Platform estimates the match using keywords, job title, standard sections, contact details and layout, achievement bullets, and length.";
} else {
  buildPanel.open = false;
  if(!location.search){editorNav.select("edit");$("contact-panel").open=true;}
}



function rebuildAll() {
  const cuts=$("length-cuts");
  cuts.replaceChildren();
  if(resume.lengthChanges?.length){
    cuts.append(h("h3",{},"Cut for length"));
    for(const change of resume.lengthChanges){
      const section=resume.sections.find(s=>s.id===change.section);
      const text=change.omitted?Object.values(change.omitted).filter(v=>typeof v==="string" && v!==change.omitted.reviewId).join(" · "):change.full;
      const restore=h("button",{type:"button"},"Restore");
      restore.onclick=()=>{
        const others=resume.lengthChanges.filter(c=>c!==change);
        resume.lengthChanges=[change];
        restoreLengthChanges(resume);
        resume.lengthChanges=others;
        rebuildAll();
        refresh({structure:true});
      };
      cuts.append(h("section",{},h("strong",{},section?.title || "Summary"),h("p",{},text),restore));
    }
  }
  $("ats-status").textContent="";
  $("ats-exact").removeAttribute("aria-invalid");
  $("ats-applied").hidden=true;
  $("edit-built-resume").hidden=isBlank(resume);
  renderChanges();
  syncLayoutControls();

  bindStyle();
  renderPersonal();
  renderSummary();
  renderSections();
  refresh();
  renderAts();
}

rebuildAll();

const pendingProjectWrites=new Map();
async function projectRequest(name,options={}) {
  const url = "/api/resume-projects" + (name ? "?" + new URLSearchParams({name}) : "");
  const request=async()=>{
    const response=await fetch(url,{...options,headers:{...options.headers,...(storageKey?{"X-Workspace-Account":storageKey}:{})}});
    const data=await response.json();
    if(!response.ok)throw Error(data.error || "Could not access your projects.");
    return data;
  };
  const pending=pendingProjectWrites.get(name);
  const next=pending?pending.then(request,request):request();
  if(!name || !options.method || options.method==="GET")return next;
  pendingProjectWrites.set(name,next);
  try{return await next;}
  finally{if(pendingProjectWrites.get(name)===next)pendingProjectWrites.delete(name);}
}
async function loadProjectList(selected,signal) {
  if ($("history-panel").open) loadVersions();
  const {projects} = await projectRequest(undefined,{signal});
  const when = time => time ? new Date(Number(time)).toLocaleDateString(undefined, {day: "numeric", month: "short"}) : "";
  const day = iso => iso ? new Date(iso + "T00:00").toLocaleDateString(undefined, {day: "numeric", month: "short"}) : "";
  $("project-list").replaceChildren(...projects.map(({name, updated_at, status, applied_on}) =>
    new Option(name + (status ? " · " + (appStatusLabels[status] || status) + (applied_on ? " " + day(applied_on) : "")
      : updated_at ? " · saved " + when(updated_at) : ""), name)));
  if (selected) $("project-list").value = selected;
  else if (activeProject && projects.some(p => p.name === activeProject)) $("project-list").value = activeProject;
  $("open-project").disabled = $("delete-project").disabled = !projects.length;
  // Saved projects can also be the starting point for a new job in the build panel.
  const chosen = $("build-source").value;
  $("build-source-projects").replaceChildren(...projects.map(({name}) => new Option(name, "project:" + name)));
  $("build-source-projects").hidden = !projects.length;
  if ([...$("build-source").options].some(option => option.value === chosen)) $("build-source").value = chosen;
}

// ---------- Start from an existing résumé ----------

function showBuildSource() {
  const source = $("build-source").value;
  const fromCv = source === "cv";
  $("cv-inputs").hidden = !fromCv;
  $("build").textContent = fromCv ? "Build resume" : "Tailor this résumé to the job";
  $("build-source-hint").textContent = fromCv ? "Builds a new résumé from your CV for this job."
    : source === "current" ? "Keeps your current résumé and its edits, and tailors it to the job description below."
    : "Opens “" + source.slice("project:".length) + "” and tailors a copy to the job description below. The saved project is not changed until you save.";
}
$("build-source").onchange = showBuildSource;

async function tailorExisting(status) {
  const source = $("build-source").value;
  const jobText = $("build-job").value.trim();
  if (jobText.length < 40) { status.textContent = "Add the new job description: paste it or get it from a job link."; return; }
  let base = resume;
  let cv = String(resume.sourceCv || "");
  let label = "your current résumé";
  if (source === "current") {
    const hasContent = resume.sections.some(section => section.items?.length || section.text?.trim()) || resume.summary.trim();
    if (!hasContent) { status.textContent = "Your current résumé is empty. Choose “My CV” and upload your CV instead."; return; }
  } else {
    // No confirmation: tailoring never overwrites anything. The result is saved as a new project, the source project
    // stays as it is, and Undo returns to the previous draft.
    const name = source.slice("project:".length);
    try {
      const data = await projectRequest(name);
      base = migrateResume(data.document);
      cv = data.cv || base.sourceCv || "";
      label = "“" + name + "”";
    } catch (error) {
      status.textContent = error.message;
      return;
    }
  }
  const typedTitle = $("build-title").value.trim();
  const detectedTitle = typedTitle || $("build-job").dataset.importedTitle || postingTitle(jobText);
  const before = displayedAtsReport(base, jobText, {sourceCv: cv}).score;
  const choice = $("build-pages").value;
  base = restoreLengthChanges(markEntries(structuredClone(base)));
  let tailored = retargetResume(base, jobText, {sourceCv: cv, targetTitle: $("build-title").value.trim(),
    jobTitle: $("build-job").dataset.importedTitle || ""});
  tailored.settings.font = resume.settings.font;
  tailored.settings.competencyFormat = resume.settings.competencyFormat;
  tailored.layoutChoice = $("build-layout").value;
  if ($("build-layout").value !== "auto") tailored.template = $("build-layout").value;
  if (choice !== "auto") tailored.settings.pages = Number(choice);
  const language=outputLanguage.read();
  const aiSummary = await enhanceBuild(tailored, jobText, status, choice);
  const tunedBeforeTranslation=isAgentTuned(tailored,jobText);
  await translateDoc(tailored,language,askAi);
  status.textContent = "Fitting the résumé and checking its printed pages…";
  const length = await fitBuildLength(tailored, jobText, choice);
  if (language !== $("output-language").value || choice !== $("build-pages").value || source !== $("build-source").value || jobText !== $("build-job").value.trim())
    throw Error("Your inputs changed during generation. Build again to apply the new choices.");
  tailored = length.doc;
  if (!$("output-language").value && !typedTitle) rememberAtsWording(base,tailored,jobText,cv,{headlineOnly:true});
  if (tunedBeforeTranslation) markAgentTuned(tailored, jobText);
  atsBeforeProject = activeProject;
  clearTimeout(projectTimer);
  selectProject("");
  atsBefore = JSON.parse(JSON.stringify(resume));
  reviewBase=base; reviewResult=structuredClone(tailored);
  resume = tailored;
  if (cv) $("cv-text").value = cv;
  $("job").value = jobText;
  $("ats-undo").hidden = false;
  resume.sampleSeen = true;
  showSample(false);
  rebuildAll();

  const after = displayedAtsReport(resume, jobText, {sourceCv: cv, measuredPages: measured}).score;
  // The tailored résumé becomes a new project for this job; the résumé it started from is left as it was.
  const sameJob = source === "current" && sameJobText(base.builtFor, jobText);
  const result = await saveForJob(resume.personal.headline || "Tailored résumé", sameJob ? atsBeforeProject : "");
  const saved = result.name;
  if(saved)await saver.flush();
  status.textContent = (detectedTitle ? "" : "No job title was found in this description, so the headline is your own (“" +
      (resume.personal.headline || "none") + "”) and the project is named after it. Type the title in “Target job title” and tailor again to use it. ") +
    "Tailored " + label + " to this job: headline set to “" + (resume.personal.headline || "unchanged") +
    "”, bullets and skills reordered by relevance" + (/^i am\b/i.test(resume.summary) ? ", summary opening updated" : "") +
    ". ATS score for this job: " + before + "% → " + after + "%. " +
    (saved && result.updated ? "Updated project “" + saved + "”, which is already for this job. "
      : saved ? "Saved as a new project “" + saved + "” with this job description; " + label + " is unchanged. "
      : "It could not be saved as a project automatically; use Save project. ") +
    (aiSummary ? aiSummary + " " : "") + "Use “Optimize to my target” in the ATS check for more. " + $("page-meta").textContent;
}
const projectStatus = message => { $("project-status").textContent = message; };

// What a project stores: the résumé, the CV it came from and the job description it was tailored to.
function projectPayload() {
  return {...projectExtras, status: $("app-status").value, appliedOn: $("app-date").value, document: resume, cv: $("cv-text").value || String(resume.sourceCv || ""),
    job: jobText() || String(resume.builtFor || ""), title: $("build-title").value,
    layout: $("build-layout").value, pages: $("build-pages").value, matchJob: $("job").value};
}

// A name not used by another saved project: the job title, then "(2)", "(3)" and so on.
function uniqueProjectName(base) {
  const taken = new Set([...$("project-list").options].map(option => option.value));
  const name = String(base || "Résumé project").replace(/\s+/g, " ").trim().slice(0, 190);
  if (!taken.has(name)) return name;
  for (let n = 2; ; n++) if (!taken.has(name + " (" + n + ")")) return name + " (" + n + ")";
}

// Saves the working résumé as a new project and makes it the active one. Returns its name, or "" if saving failed.
async function saveNewProject(base) {
  clearTimeout(projectTimer);
  try {
    await loadProjectList();
    const name = uniqueProjectName(base);
    projectExtras = reviewBase ? {highlights:projectExtras.highlights || []} : {};
    $("app-status").value = $("app-date").value = "";
    await projectRequest(name, {method: "PUT", headers: {"Content-Type": "application/json"}, body: JSON.stringify(projectPayload())});
    selectProject(name);
    $("project-name").value = name;
    await loadProjectList(name);
    projectStatus("Saved as project “" + name + "”. Changes are saved to it automatically.");
    return name;
  } catch (error) {
    projectStatus("Could not save a project: " + error.message);
    return "";
  }
}

const sameJobText = (a, b) => String(a || "").replace(/\s+/g, " ").trim() === String(b || "").replace(/\s+/g, " ").trim() && !!String(b || "").trim();

// Saves into an existing project for the same job when one is given, otherwise as a new project.
async function saveForJob(base, existing) {
  function remember(name){
    if(name){resume.coverProjectName=name;saver(resume);}
    return name;
  }
  if(applicationProject && (atsBeforeProject===applicationProject || existing===applicationProject))existing=applicationProject;
  if (existing) {
    clearTimeout(projectTimer);
    try {
      await projectRequest(existing, {method: "PUT", headers: {"Content-Type": "application/json"}, body: JSON.stringify(projectPayload())});
      selectProject(existing);
      $("project-name").value = existing;
      await loadProjectList(existing);
      projectStatus("Updated project “" + existing + "”. Changes are saved to it automatically.");
      return {name: remember(existing), updated: true};
    } catch (error) {
      projectStatus("Could not update project “" + existing + "”: " + error.message);
      return {name: "", updated: false};
    }
  }
  return {name: remember(await saveNewProject(base)), updated: false};
}

// Edits to the active project are saved to it a moment after the last change.
function scheduleProjectSave(immediate=false) {
  if (!activeProject) return;
  clearTimeout(projectTimer);
  const name = activeProject;
  const write=async () => {
    if (name !== activeProject) return;
    const body=JSON.stringify(projectPayload());
    try {
      await projectRequest(name, {method: "PUT", headers: {"Content-Type": "application/json"}, body,keepalive:immediate && new Blob([body]).size<60000});
      projectStatus("Changes saved to project “" + name + "”.");
    } catch (error) {
      projectStatus("Could not save to project “" + name + "”: " + error.message);
    }
  };
  if(immediate)return write();
  projectTimer=setTimeout(write,1500);
}
$("save-project").onclick = async () => {
  const name = $("project-name").value.trim();
  if (!name) { $("project-name").focus(); return projectStatus("Enter a name for this project."); }
  if ([...$("project-list").options].some(o => o.value === name) && !confirm("Update the saved project “"+name+"”?")) return;
  $("save-project").disabled = true;
  try {
    await projectRequest(name,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(projectPayload())});
    await loadProjectList(name);
    selectProject(name);
    projectStatus("Project saved to your account. Further changes are saved to it automatically.");
  } catch(error) { projectStatus(error.message); }
  finally { $("save-project").disabled = false; }
};
// Opens the cover letter page with this project's résumé and job description and writes the letter. The project is
// saved first, so the letter uses the latest edits.
$("prep-from-resume").onclick = async () => {
  if(applicationProject && activeProject){
    try {
      clearTimeout(projectTimer);
      await projectRequest(activeProject,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(projectPayload())});
      location.assign("/jobs/prep?"+new URLSearchParams({project:activeProject,workspace:"1"}));
    } catch(error){projectStatus("Could not save your edits: "+error.message);}
    return;
  }
  const data = {resume:isBlank(resume) ? "" : resumeText(resume), job:jobText(), role:resume.personal.headline || ""};
  try {
    if (!storageKey) throw Error();
    sessionStorage.setItem("interview-handoff:" + storageKey, JSON.stringify(data));
    location.assign("/jobs/prep?from=resume");
  } catch {
    location.assign(activeProject ? "/jobs/prep?" + new URLSearchParams({project:activeProject}) : "/jobs/prep");
  }
};

let coverInProgress;
async function openProjectCover(generate) {
  if(coverInProgress)await coverInProgress;
  if (!jobText()) return projectStatus("Add the job description first, then write the cover letter.");
  let name = activeProject;
  clearTimeout(projectTimer);
  try {
    if (name) await projectRequest(name, {method: "PUT", headers: {"Content-Type": "application/json"}, body: JSON.stringify(projectPayload())});
    else name = await saveNewProject(resume.personal.headline || "Résumé");
  } catch (error) {
    return projectStatus("Could not save the project first: " + error.message);
  }
  if (!name) return;
  location.href = "/cover-letter?" + new URLSearchParams({project:name,workspace:"1",from:"resume",...(generate?{generate:"1"}:{})});
}
$("cover-from-project").onclick=()=>openProjectCover(!applicationProject);
document.querySelector('.op-header a[href="/cover-letter"]')?.addEventListener("click",event=>{
  if(event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !activeProject || !resume.builtFor)return;
  event.preventDefault();
  openProjectCover(false);
});

// ---------- Application tracker ----------
// Each project is one application. Its status and applied-on date are saved with the project and shown in the list.
const appStatusLabels = {applied: "Applied", interview: "Interview", offer: "Offer", rejected: "Rejected"};
async function saveTracker() {
  if (!activeProject) {
    projectStatus("Save this résumé as a project first; the status is kept with the project.");
    return;
  }
  clearTimeout(projectTimer);
  try {
    await projectRequest(activeProject, {method: "PUT", headers: {"Content-Type": "application/json"}, body: JSON.stringify({...projectPayload(), status: $("app-status").value, appliedOn: $("app-date").value})});
    await loadProjectList(activeProject);
    const status = $("app-status").value;
    projectStatus(status ? "Marked “" + activeProject + "” as " + appStatusLabels[status].toLowerCase() + "." : "Status cleared.");
  } catch (error) { projectStatus(error.message); }
}
$("app-status").onchange = () => {
  if ($("app-status").value && !$("app-date").value) $("app-date").value = new Date().toLocaleDateString("en-CA");
  if (!$("app-status").value) $("app-date").value = "";
  saveTracker();
};
$("app-date").onchange = saveTracker;

$("delete-project").onclick = async () => {
  const name = $("project-list").value;
  if (!name || !confirm("Delete the project “" + name + "”? This cannot be undone.")) return;
  try {
    await projectRequest(name, {method: "DELETE"});
    if (activeProject === name) {
      clearTimeout(projectTimer);
      selectProject("");
      $("project-name").value = "";
    }
    await loadProjectList();
    projectStatus("Deleted “" + name + "”." + (activeProject ? "" : " Your working draft is kept; save it as a project to keep it."));
  } catch (error) { projectStatus(error.message); }
};

$("rename-project").onclick = async () => {
  const from = activeProject;
  const to = $("project-name").value.trim();
  if (!from) return projectStatus("Open or save a project first.");
  if (!to || to === from) { $("project-name").focus(); return projectStatus("Type the new name in Project name, then choose Rename."); }
  if ([...$("project-list").options].some(o => o.value === to)) return projectStatus("A project called “" + to + "” already exists.");
  clearTimeout(projectTimer);
  try {
    await projectRequest(from, {method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(projectPayload())});
    const result=await fetch("/api/resume-projects?"+new URLSearchParams({name:from,rename:to}),{method:"PUT"});
    if(!result.ok) throw Error((await result.json()).error);
    if(resume.coverProjectName===from){resume.coverProjectName=to;saver(resume);await saver.flush();}
    selectProject(to);
    await loadProjectList(to);
    projectStatus("Renamed “" + from + "” to “" + to + "”.");
  } catch (error) { projectStatus(error.message); }
};

$("open-project").onclick = async (event, skipConfirm = false, signal) => {
  const name = $("project-list").value;
  if (!name || (!skipConfirm && !confirm("Replace the current working draft with “"+name+"”?"))) return;
  if(applicationProject && name!==applicationProject){
    location.assign(location.pathname+"?"+new URLSearchParams({project:name,workspace:"1"}));
    return;
  }
  try {
    const data = await projectRequest(name,{signal});
    projectExtras = Object.fromEntries(Object.entries(data).filter(([field]) => !builderFields.includes(field)));
    reviewBase=null; uploadPortrait=undefined; outputLanguage.set("");
    resume = migrateResume(data.document);
    if(resume.builtFor)resume.coverProjectName=name;
    selectProject(name);
    $("app-status").value = appStatusLabels[data.status] ? data.status : "";
    $("app-date").value = /^\d{4}-\d{2}-\d{2}$/.test(data.appliedOn || "") ? data.appliedOn : "";
    $("project-name").value = name;
    $("cv-text").value = data.cv; $("build-name").value=resume.personal.name || ""; imported.reset();
    const posting=projectPosting(data);
    $("job-url").value=posting.url;
    $("build-title").value = fromJobSearch?posting.title:data.title || posting.title;
    $("build-job").value = fromJobSearch?posting.description:data.job || posting.description;
    $("build-job").oninput();
    resume.layoutChoice = data.layout || resume.layoutChoice || "auto";
    $("build-pages").value = data.pages || "auto";
    $("job").value = fromJobSearch?posting.description:data.matchJob || $("build-job").value;
    resume.sampleSeen = true;
    showSample(fromJobSearch && !resume.builtFor && isBlank(resume));
    detailChanges = [];
    $("undo-detail").hidden = true;
    rebuildAll();
  
    projectStatus("Project opened.");
    if(applicationProject===name && (fromJobSearch || !resume.builtFor)){
      editorNav?.select("setup");
      const panel=$("build-panel");
      panel.open=true;
      if(fromJobSearch)panel.querySelector("summary small").textContent=[posting.title,posting.company].filter(Boolean).join(" · ");
      if(!$("build-job").value && posting.url)$("fetch-job").click();
    }else editorNav?.select("edit");
  } catch(error) { projectStatus(error.message); }
};
async function loadVersions() {
  const name=activeProject;
  const list=$("version-list");
  list.replaceChildren();
  if (!name) { list.textContent="Open a saved project to view its versions."; return; }
  const versionsUrl=id=>"/api/resume-projects?"+new URLSearchParams({name,history:id});
  try {
    const response=await fetch(versionsUrl(""));
    if(!response.ok) throw Error("Could not load versions.");
    const {versions}=await response.json();
    if(name!==activeProject) return;
    async function restore(id) {
      if(name!==activeProject || !confirm("Restore this version as the working résumé?")) return;
      try {
        const response=await fetch(versionsUrl(id));
        if(!response.ok) throw Error("Could not load this version.");
        const data=await response.json();
        if(name!==activeProject) return;
        const restored=migrateResume(data.document);
        await projectRequest(name,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({...projectPayload(),document:restored})});
        if(name!==activeProject) return;
        reviewBase=null;resume=restored;rebuildAll();await loadVersions();projectStatus("Restored the selected version.");
      } catch(error){projectStatus(error.message);}
    }
    list.append(h("p",{},"Current draft"+(versions.length?" · Up to 30 previous saves":" · No earlier saves")));
    if(resume.sourceCv) list.append(h("details",{},h("summary",{},"Original CV text"),h("blockquote",{},resume.sourceCv)));
    for(const version of versions) list.append(button("Restore "+new Date(version.saved_at).toLocaleString(),()=>restore(version.id)));
  } catch(error){ if(name===activeProject) list.textContent=error.message; }
}
$("history-panel").ontoggle=()=>{if($("history-panel").open) loadVersions();};
// /enhance-cv?project=<name> (for example from Auto-apply's "Edit résumé") opens that project straight away.
const restoreSignal=restoringStudio ? AbortSignal.timeout(20000) : undefined;
loadProjectList(undefined,restoreSignal).then(() => {
  const wanted = new URLSearchParams(location.search).get("project") || (!location.search && storageKey && history.state?.owner===storageKey && history.state.resumeProject);
  if (!wanted) return;
  if(!applicationProject)history.replaceState(null, "", location.pathname);
  if (![...$("project-list").options].some(option => option.value === wanted)) return projectStatus("The project “" + wanted + "” was not found.");
  $("project-list").value = wanted;
  return $("open-project").onclick(null, true, restoreSignal);
}).catch(error => projectStatus(error.message)).finally(()=>{
  if(restoringStudio){
    restoringStudio.inert=false;
    restoringStudio.removeAttribute("aria-busy");
  }
});

showDetectedTitle();

const acceptsAtsInput = enhanceMode && (!location.search || new URLSearchParams(location.search).get("from") === "ats");
const incomingPosting = new URLSearchParams(location.search).get("posting");
if (/^posting-[a-f0-9-]{36}$/.test(incomingPosting || "")) {
  const raw = sessionStorage.getItem(incomingPosting);
  const posting=raw && JSON.parse(raw);
  if (storageKey && posting?.account==="desk-applications:"+storageKey) {
    $("build-job").value = posting.description?.trim() || "";
    $("build-job").oninput();
    $("build-title").value = posting.title || "";
    $("job-url").value = posting.url || "";
    editorNav?.select("setup");
    $("job-url").closest("details").open = true;
    if (!$("build-job").value && posting.url) $("fetch-job").click();
    sessionStorage.removeItem(incomingPosting);
    history.replaceState(null,"",location.pathname);
  }
}

// A Pro upgrade can return to the bare Enhance CV URL in the same tab.
if (acceptsAtsInput) {
  const input = takeAtsInput(storageKey);
  if (input) {
    const unreadable = input.unreadablePages?.length > 0;
    const useCurrent = input.currentResume && resumeText(resume) === input.text;
    $("build-source").value = useCurrent ? "current" : "cv";
    if (!useCurrent) {
      uploadPortrait=input.portrait || "";
      $("cv-text").value = unreadable ? "" : input.text;
      $("cv-text").dispatchEvent(new Event("input"));
    }
    $("build-job").value = $("job").value = input.job;
    $("build-title").value = "";
    $("build-title").placeholder = postingTitle(input.job) || "Optional title override";
    $("job-url").value = input.url || "";
    showBuildSource();
    showSourceMatch();
    showDetectedTitle();
    renderAts();
    editorNav?.select("setup");
    buildPanel.open = true;
    $("build-status").textContent = input.job
      ? "Your checked résumé and job posting are ready. Choose a template to continue."
      : "Your checked résumé is ready. Add a job posting to tailor it.";
    if (unreadable || !input.text.trim()) {
      $("build-status").textContent = "The checker could not read the full résumé. Upload a text-based copy or paste the complete résumé here to continue.";
    }
    history.replaceState(null, "", location.pathname);
  }
}
