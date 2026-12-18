import {draftFetch,workspaceFetch} from "/cv-assets/draft-client.mjs";
import {readCvUpload} from "/cv-assets/cv-upload-ui.mjs";
import {detectLanguage,marketDocumentDefaults} from "/cv-assets/global-language.mjs";
import {bindLanguagePicker} from "./document-language.mjs";
import {certificateUrl,supportedIssuer,readCertificateImage} from "./certificate-images.mjs";
import {takeAtsInput} from "/cv-assets/ats-handoff.js";
import {projectPosting} from "./posting-context.mjs";
import {enhanceDocument,summaryEvidence,createAtsReviewer,atsTargetRewrites,atsKeywordRewrites,sectionJobContext,sectionUnits,sectionBatches,reviewSectionEdits,rules as sectionRules} from "/cv-assets/section-agent.js";
import {importReview, reviewChanges, evidenceLines, translateDoc} from "/cv-assets/cv-review.js";
import {createResumeReferral,headerLinksEditor} from "/cv-assets/studio-ui.js";
import {downloadDocumentPdf,requireProExport} from "/cv-assets/document-download.mjs";
import {paginate} from "/cv-assets/cv-pages.js";
import {
  SECTION_TYPES, RESUME_TEMPLATES, RESUME_FONTS, COMPETENCY_FORMATS, emptyResume, migrateResume, newItem, newSection, sectionHeadingKey, importLines, detectDomain, documentJobTitle,
  renderResumeHtml, resumeChecks, resumeText, localSummary, improveBullet, plainResumeForDownload, buildResume, rankKeywordLines, keywordRetryCandidates, decodeCvEntities,
  CAP_LEVELS, detailResume, compactResume, recordLengthChanges, restoreLengthChanges, FORMAT_TEMPLATES, parseCv, keywordCoverage, originalCase, atsReport, displayedAtsReport, isAgentTuned, markAgentTuned, atsFixes, restoreSelectedAtsTerms, proposeAtsSkills, proposableAtsTerm, atsPhraseLabels, assignedKeywordLines, expandAtsTerm, planAtsTarget, atsTargetDistance, rememberAtsWording, atsMissingEvidence, atsManualSuggestions, retargetResume, bulletsMissingNumbers, addResult, resumeDocx,
} from "/cv-assets/studio-core.js";
import {showPortraitThumbnail,editorNavigation,applicationProject,fromJobSearch,loadDocument, createSaver, makeReorderable, moveInList, fitToPages, applyPrintSize, extractCvDocument} from "/cv-assets/studio-ui.js";

const $ = id => document.getElementById(id);
const enhanceMode = location.pathname.replace(/\/+$/, "").toLowerCase() === "/enhance-cv";
let guide;
const guideModule = enhanceMode ? null : import("/cv-assets/resume-guide.js");
if (!enhanceMode) document.head.append(h("link",{rel:"stylesheet",href:"/cv-assets/resume-guide.css"}));
const defaultSource = enhanceMode ? "cv" : "current";
$("build-source").value=defaultSource;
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

let imported, reviewBase, reviewResult, uploadPortrait, pendingUpload, omittedMarketPhoto=false;
function displayExample() {
  const own = !$("resume-example").hidden && $("cv-text").value.trim().length >= 80 && $("build-source").value === "cv" && imported;
  const source = own ? imported.get() : exampleResume;
  $("resume-example").querySelector("summary").textContent = own ? "Your CV in this template" : "Sample résumé";
  const active=stagedImport || resume;
  const template=$("example-layout").value;
  const settings=layoutSettings({...active.settings},active.template,template);
  if(!own)delete settings.portrait;
  $("example-sheet").innerHTML = renderResumeHtml({...source,template,settings});
}
// The gallery, sample and build form all select the layout of the same draft.
const layoutNameFor=id=>RESUME_TEMPLATES.find(t=>t.id===id)?.name;
function layoutSettings(settings,from,to){
  if(FORMAT_TEMPLATES.has(from)===FORMAT_TEMPLATES.has(to))return settings;
  const format=FORMAT_TEMPLATES.has(to);
  return {...settings,size:settings.sizeSelected?settings.size:format?9.6:10.5,
    leading:settings.leadingSelected?settings.leading:format?1.3:1.35};
}
function syncLayoutControls() {
  const active=stagedImport || resume;
  const choice=active.layoutChoice || "auto";
  $("example-layout").value = active.template;
  $("build-layout").value = choice;
  $("view-layout").textContent = "Choose template · " + (choice==="auto" ? "Automatic" : layoutNameFor(active.template));
  $("preview-layout").textContent = "Template · "+layoutNameFor(active.template);
  if($("built-template"))$("built-template").textContent=layoutNameFor(resume.template);
  const portrait=uploadPortrait ?? active.settings.portrait;
  showPortraitThumbnail($("photo-thumb"),portrait);
  $("portrait-shape").value = active.settings.portraitShape || (active.template === "studio" ? "round" : "square");
  $("portrait-side").value = active.settings.portraitSide || "left";
  $("remove-portrait").disabled = !portrait;
  displayExample();
  guide?.sync();
}

function selectLayout(choice) {
  // A new upload can sit over an open saved project. Change only the upload
  // until Build creates its own project, and keep the import mapping pristine.
  if(stagedImport){
    stageCv(imported.get(),choice);
    syncLayoutControls();
    return;
  }
  resume.layoutChoice = choice;
  if (choice !== "auto") {
    const settings=layoutSettings(resume.settings,resume.template,choice);
    if(settings!==resume.settings){
      resume.settings=settings;
      bindStyle();
    }
    resume.template = choice;
  }
  syncLayoutControls();
  refreshStyle();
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

imported = importReview({$,h,button,input,area,onChange:()=>{
  if(stagedImport && $("build-source").value==="cv"){
    stageCv(imported.get());
  }
  displayExample();showDetectedTitle();
}});
function markEntries(doc) {
  for (const section of doc.sections) for (const item of section.items || []) item.reviewId ||= crypto.randomUUID();
  return doc;
}

function renderChanges() {
  $("change-review").hidden = !reviewBase && !projectExtras?.highlights?.length;
  if (!reviewBase) {
    const current=resumeText(resume).replace(/\s+/gu," ");
    $("change-list").replaceChildren(...(projectExtras?.highlights || []).map(x=>{
      const applied=x.proposed && current.includes(x.proposed.replace(/\s+/gu," "));
      return h("section",{},h("h4",{},x.label),h("small",{},"Original"),h("blockquote",{},x.original),
        h("small",{},applied?"Tailored":"Previous tailored wording"),h("blockquote",applied?{"data-review":"tailored"}:{},x.proposed),h("p",{},x.requirement),h("p",{},x.evidence));
    }));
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

let storageKey = "",accountCountry="";
try {
  const account = await document.querySelector(".op-header")?.accountReady;
  if (account){storageKey=account.storageKey || "";accountCountry=account.country || "";}
} catch {}
const marketProfile=marketDocumentDefaults(accountCountry);
$("build-pages").querySelector('option[value="3"]').hidden=!marketProfile.referees;
for(const [id,flag] of [["market-referees","referees"],["market-work-rights","workRights"],["market-signature","signature"],["market-consent","consent"]]){
  $(id).hidden=!marketProfile[flag];
}
$("market-extras").hidden=![marketProfile.referees,marketProfile.workRights,marketProfile.signature,marketProfile.consent].some(Boolean);
if(["us","gb","au","nz"].includes(accountCountry)){
  document.querySelector('label[for="cv-file"]').textContent="Upload your "+marketProfile.noun+" (PDF, DOCX or TXT, up to 5 MB)";
}
const localKey = storageKey && "studio:resume:" + storageKey;
const referral=createResumeReferral(storageKey);
let measured = 1;
// The sheet, exports and ATS gauge show the same temporary revision. Project
// storage and the source editor continue to own the last applied document.
let keywordPreview=null;
const visibleResume=()=>keywordPreview?.doc || resume;
function clearKeywordPreview(){
  keywordPreview=null;
  $("keyword-preview-bar").hidden=true;
  $("keyword-preview-bar").replaceChildren();
  $("ats-keyword-editor").replaceChildren();
}
function discardKeywordDraft(){
  if(!keywordPreview)return;
  clearKeywordPreview();
  renderPreview();
  renderChecks();
  renderMatch();
  renderAts();
}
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
    const response=await fetch("/api/studio/resume-preview").catch(()=>null);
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
  // An upload waiting in Build options must never supply facts for the manually edited résumé.
  const upload=$("build-source").value==="cv" ? $("cv-text").value.trim() : "";
  return upload || String(resume.sourceCv || "").trim();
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
let stagedImport=null;
function applyStyleChoices(target,source){
  for(const key of ["font","accent","accentSelected","sizeSelected","leadingSelected","competencyFormat",
    "portraitSide","portraitShape","certificatePlacement"]){
    if(source[key]!==undefined)target[key]=source[key];
  }
  for(const key of ["size","leading","paper"]){
    if(source[key+"Selected"]){target[key]=source[key];target[key+"Selected"]=true;}
  }
  return target;
}
function copyCertificateChoices(from,to){
  const certs=doc=>doc.sections.filter(s=>s.type==="certifications").flatMap(s=>s.items || []);
  const identity=i=>JSON.stringify([i.name,i.issuer,i.date]);
  const badges=new Map(certs(from).filter(i=>i.badge?.image).map(i=>[identity(i),i.badge]));
  for(const item of certs(to)){
    const badge=badges.get(identity(item));
    if(badge)item.badge={...badge};
  }
}
function stageCv(source,choice=$("build-layout").value){
  referral?.remove();
  const template=choice==="auto"?source.template:choice;
  const active=stagedImport || resume;
  const settings=applyStyleChoices({...source.settings,portrait:uploadPortrait ?? source.settings.portrait},active.settings);
  if(Number($("build-pages").value))settings.pages=Number($("build-pages").value);
  const next={...structuredClone(source),template,layoutChoice:choice,settings:layoutSettings(settings,source.template,template)};
  if(stagedImport)copyCertificateChoices(stagedImport,next);
  stagedImport=next;
  bindStyle();renderCertificates();
  $("preview-layout").textContent="Template · "+layoutNameFor(template);
  renderPreview();
}
// A replacement upload is previewed before the next build. Its name, paper
// and content must travel together, even when a prior project is still open.
const previewDocument=()=>stagedImport || visibleResume();
function renderPreview() {
  if(keywordPreview && (stagedImport || !keywordPreview.stillCurrent()))clearKeywordPreview();
  const doc=visibleResume();
  if(stagedImport){
    $("sheet").className="sheet"+(stagedImport.settings.paper==="letter"?" letter":"");
    $("sheet").innerHTML=renderResumeHtml(stagedImport);
    $("page-meta").textContent="Uploaded CV · "+layoutNameFor(stagedImport.template);
    return;
  }
  updateLanguageAction();
  const sheet = $("sheet");
  const paper = doc.settings.paper === "letter" ? "letter" : "a4";
  if (isBlank(doc)) {
    referral?.remove();
    sheet.className = "sheet sample-sheet" + (paper === "letter" ? " letter" : "");
    sheet.innerHTML = renderResumeHtml({...exampleResume, template: doc.template, settings: {...doc.settings}});
    measured = 1;
    $("page-meta").textContent = "This is a sample résumé in the " + (RESUME_TEMPLATES.find(t => t.id === doc.template)?.name || "selected") +
      (enhanceMode ? " template. Type your details on the left, or build from your CV, and your résumé replaces it."
        : " template. Your details will replace the sample as you type.");
    applyPrintSize(paper);
    $("print").disabled = true;
    return;
  }
  const target = [1,2,3].includes(doc.settings.pages)?doc.settings.pages:2;
  sheet.className = "sheet" + (paper === "letter" ? " letter" : "");
  // A 2-page resume should fill at least 1.5 pages; a 1-page resume most of its page.
  const fit = fitToPages({sheet, paper, target, settings: doc.settings, minPages: target === 2 ? 1.5 : 0.8,
    render: overrides => renderResumeHtml(doc, overrides)});
  if($("size").options[0].value==="auto")$("size").options[0].textContent="Auto · "+fit.size+" pt";
  if($("leading").options[0].value==="auto")$("leading").options[0].textContent="Auto · "+fit.leading;
  // fitToPages has placed complete entries into the available first-page space.
  if(keywordPreview)keywordPreview.fit=fit;
  else measured = fit.pages;
  if($("built-pages"))$("built-pages").textContent=fit.pages+(fit.pages===1?" page":" pages");
  const pageName = target+(target===1?" page":" pages");
  const paperName = paper === "letter" ? "US Letter" : "A4";
  const reduced = fit.size < Number(doc.settings.size) || fit.leading < Number(doc.settings.leading);
  if (fit.fits) {
    const filled = " (fills " + fit.fill.toFixed(1) + " of " + target + (target === 1 ? " page)" : " pages)");
    const note = fit.grown ? ", with type and spacing enlarged slightly to fill the space."
      : reduced ? " at " + fit.size + " pt with line height " + fit.leading + " to make it fit. Shorten the content to keep your original settings."
      : ".";
    const short = target === 2 && fit.fill < 1.2
      ? " There is room for more detail. Add a project outcome or an example from your work to use the space." : "";
    $("page-meta").textContent = enhanceMode
      ? "Fits " + pageName + " on " + paperName + filled + note + short
      : paperName+" · "+fit.pages+(fit.pages===1?" page":" pages")+(reduced?" · Text adjusted to "+fit.size+" pt":"");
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
  const base=previewSource===exampleResume?resume:previewSource;
  const settings=layoutSettings({...base.settings},base.template,id);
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
  $("layout-paper").innerHTML=measure.innerHTML;
  $("layout-name").textContent=RESUME_TEMPLATES.find(t=>t.id===id).name;
  $("layout-fit").textContent=(previewSource===exampleResume?"Sample résumé":"Your résumé")+
    (fit.fits?" · Fits the ":" · Exceeds the ")+target+"-page target (estimated).";
  for (const card of $("gallery").children) card.setAttribute("aria-pressed",String(card.value===id));
}
function renderPicker() {
  const templates=RESUME_TEMPLATES.filter(t=>$("template-filter").value==="all" || ($("template-filter").value==="ats"?t.ats:t.portrait));
  $("gallery").replaceChildren(...templates.map(t=>{
    const mini=h("span",{class:"layout-mini","aria-hidden":"true",inert:true});
    mini.innerHTML=renderResumeHtml(previewDoc(t.id));
    return h("button",{type:"button",value:t.id,...(t.ats?{title:t.note}:{}),onclick:()=>compareLayout(t.id)},mini,t.name);
  }));
  compareLayout(templates.some(t=>t.id===previewId)?previewId:templates[0].id);
}
function openPicker(selected) {
  previewSource=stagedImport || (isBlank(resume)?exampleResume:visibleResume());
  previewId=typeof selected==="string" ? selected : (stagedImport || resume).template;
  $("template-filter").value="all";
  $("layout-dialog").showModal();
  renderPicker();
  $("gallery").querySelector('[aria-pressed="true"]')?.scrollIntoView({block:"nearest",inline:"nearest"});
}
$("view-layout").onclick=$("style-picker").onclick=$("preview-layout").onclick=openPicker;
$("template-filter").onchange=renderPicker;
$("use-layout").onclick=()=>{selectLayout(previewId);$("layout-dialog").close();};
$("auto-layout").onclick=()=>{selectLayout("auto");$("layout-dialog").close();};
$("close-layout").onclick=()=>$("layout-dialog").close();
$("portrait-shape").onchange = e => {styleDocument().settings.portraitShape=e.target.value;refreshStyle();};
$("portrait-side").onchange = e => {styleDocument().settings.portraitSide=e.target.value;refreshStyle();};
$("remove-portrait").onclick = () => {uploadPortrait="";delete styleDocument().settings.portrait;displayExample();$("portrait-file").value="";syncLayoutControls();refreshStyle();};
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
    styleDocument().settings.portrait=canvas.toDataURL("image/jpeg",0.76);
    uploadPortrait=styleDocument().settings.portrait;displayExample();
    syncLayoutControls();refreshStyle();
    $("portrait-status").textContent="Photo added.";
  } catch(error) { $("portrait-status").textContent=error.message || "Choose another photo."; }
};
function styleDocument(){return stagedImport || resume;}
function refreshStyle(){
  displayExample();
  if(stagedImport){renderPreview();return;}
  // A picker can return focus to a text field. A style change must not
  // enter the typing debounce or leave the next download one edit behind.
  saver(resume);
  runRefresh();
}
function bindStyle() {
  const settings=styleDocument().settings;
  const font=$("resume-font");
  if(font.options.length===1)for(const face of RESUME_FONTS)font.add(new Option(face,face));
  font.value=settings.font || "";
  font.onchange=()=>{styleDocument().settings.font=font.value;refreshStyle();};
  $("accent").value=settings.accent;
  $("paper").value=settings.paper;
  for(const key of ["size","leading"]){
    const select=$(key);
    if(select.options[0].value!=="auto")select.prepend(new Option("Auto","auto"));
    select.value=settings[key+"Selected"]?String(settings[key]):"auto";
    select.onchange=()=>{
      const active=styleDocument(),format=FORMAT_TEMPLATES.has(active.template);
      const automatic=select.value==="auto";
      active.settings[key+"Selected"]=!automatic;
      active.settings[key]=automatic?(key==="size"?(format?9.6:10.5):(format?1.3:1.35)):Number(select.value);
      refreshStyle();
    };
  }
  $("accent").oninput=e=>{
    Object.assign(styleDocument().settings,{accent:e.target.value,accentSelected:true});
    refreshStyle();
  };
  $("paper").onchange=e=>{
    Object.assign(styleDocument().settings,{paper:e.target.value,paperSelected:true});
    refreshStyle();
  };
  const pages=$("pages"),build=$("build-pages");
  if(!build.querySelector('[value="3"]').hidden && !pages.querySelector('[value="3"]'))pages.add(new Option("Up to 3 pages","3"));
  pages.value=String(settings.pages || 2);
  pages.onchange=()=>{build.value=pages.value;build.onchange();};
  build.onchange=()=>{
    const active=styleDocument();
    active.lengthChoice=build.value;
    if(build.value!=="auto"){
      active.settings.pages=Number(build.value);
      pages.value=build.value;
      if(build.value!=="2")delete active.pageBreakBefore;
    }
    refreshStyle();
  };
}

// ---------- Contact and summary ----------

const personalFields = [
  ["name", "Full name"], ["headline", "Headline, for example Data Analyst"], ["email", "Email"],
  ["phone", "Phone"], ["location", "Location"],
];

// Keep field locations in the editor. The model can only refer to a numbered line.
function sectionSnapshot(type,section,focus,entry,onlyField){
  const items=type==="summary"?[resume]:type==="headline"?[resume.personal]:section.items || [section];
  const language=resume.language || resume.sourceLanguage || detectLanguage(resumeText(resume)) || "";
  const refs=sectionUnits(type,items,language).filter(row=>(!entry || row.item===entry) && (!onlyField || row.field===onlyField));
  const units=refs.map(({field,source,context,experienceStyle,roleTense},id)=>({id,field,source,context,experienceStyle,roleTense}));
  const layout=RESUME_TEMPLATES.find(t=>t.id===resume.template);
  const placement=resume.template==="sidebar" && ["skills","languages","certifications"].includes(type)?"side column":"main column";
  // A manual wording request uses only this section. Never use an unrelated
  // saved posting or another section as evidence for a new claim.
  const payload={kind:"section",purpose:"wording",type,heading:section?.title || (type==="summary"?"Summary":"Headline"),
    alignment:[layout?.name,layout?.note,placement].filter(Boolean).join(" · "),
    job:focus==="relevance"?sectionJobContext(jobText()):"",focus,language,units};
  return {refs,payload};
}
async function getSectionChanges(initial,stillCurrent,status){
  const {focus}=initial.payload;
  const edits=[],outcomes=new Set();
  let copyEdits=0,unavailable=false;
  const rows=initial.payload.units.filter(u=>u.source.length<=16000);
  const skipped=rows.length!==initial.refs.length?" Split paragraphs longer than 16,000 characters to review those too.":"";
  for(const batch of sectionBatches(rows)){
    status.textContent="AI is reviewing lines "+(batch[0].id+1)+"–"+(batch.at(-1).id+1)+" of "+initial.refs.length+"…";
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
    const checked=reviewSectionEdits(input,{edits:result.edits},undefined,result.benefits);
    for(const edit of checked.edits){
      if(result.localIds?.includes(edit.id))copyEdits++;
      edits.push({...edit,id:batch[edit.id].id});
    }
    outcomes.add(result.outcome);
    unavailable ||= result.unavailable===true;
  }
  if(!edits.length){
    const message=!rows.length?(skipped.trim() || "Enter the text you want to rewrite."):
      unavailable?"AI didn’t finish. Try Enhance again.":
      outcomes.has("formatted")?"The entries already follow a consistent format.":
      focus==="concision"?"No shorter version kept all the facts. Try Clarify for another phrasing.":
      "No equivalent rewrite passed review. Try Enhance again for a different version.";
    return {edits,message};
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
  const fieldHelp={
    headline:"Enter a headline above. AI can polish the title while keeping your role and seniority.",
    summary:"Write a rough summary below, or use Write with AI to draft one from your résumé.",
    experience:"Add a position and write what you did in Achievements. A rough sentence is enough.",
    projects:"Add a project description or a highlight to rewrite.",
    education:"Enter coursework, research or an achievement in Details.",
    skills:"Enter your skills above. AI can tidy the formatting while keeping the same skills.",
    certifications:"Add a certification name. AI can tidy the formatting while preserving the credential.",
    languages:"Add a language and level. AI can tidy the formatting while preserving the level."
  }[type] || "Add text to this section first.";
  const help=h("p",{class:"hint"});
  const snapshot=()=>sectionSnapshot(type,section,intent.value);
  const posting=area("",value=>{
    $("job").value=value;
    $("job").oninput();
    review.replaceChildren();
    status.textContent="";
  },4,{placeholder:"Paste the job description here"});
  const postingField=h("label",{},"Job description for this résumé",posting);
  function showGoal(){
    if(intent.value!=="relevance"){postingField.remove();return;}
    posting.value=jobText();
    generate.before(postingField);
  }
  intent.addEventListener("change",()=>{
    review.replaceChildren();
    status.textContent="";
    showGoal();
  });
  const generate=button("Enhance "+(type==="headline"?"headline":type==="summary"?"summary":"section"),async()=>{
    const initial=snapshot(),doc=resume;
    review.replaceChildren();
    showScope(initial);
    if(!initial.refs.length){status.textContent="Add text before requesting a rewrite.";return;}
    if(intent.value==="relevance" && !initial.payload.job){
      status.textContent="Paste the posting above to match its wording.";
      posting.focus();
      return;
    }
    generate.disabled=intent.disabled=posting.disabled=true;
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
    }catch(error){status.textContent=error.message;}finally{generate.disabled=intent.disabled=posting.disabled=false;}
  });
  const limits=Object.entries(sectionRules[type]).map(([field,[n]])=>field+" around "+n+" words or fewer").join(", ");
  panel.append(help,h("label",{},"Editing goal ",intent),generate,h("details",{},h("summary",{},"Length targets"),h("small",{class:"hint"},limits+". Longer source lines can use more space to preserve their facts.")),status,review);
  const assistant=h("details",{class:"editor-assistant"},h("summary",{},"AI wording suggestions"),panel);
  function showScope({refs}){
    help.textContent=refs.length?"AI will review "+refs.length+(refs.length===1?" line":" lines")+" in this section. You choose whether to apply the changes.":fieldHelp;
  }
  assistant.addEventListener("toggle",()=>{
    if(!assistant.open)return;
    showScope(snapshot());
    showGoal();
  });
  return assistant;
}
function renderPersonal() {
  $("personal").replaceChildren(...personalFields.map(([key, label]) => h("label", {},
    label, input(resume.personal[key], value => { resume.personal[key] = value; refresh(); },
      {autocomplete: key === "email" ? "email" : "off", ...(key==="headline" && {id:"resume-headline"})}))),headerLinksEditor(resume.personal,{h,button,input,onChange:()=>refresh()}),sectionEditor("headline"));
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
        const data = await askAi({kind: "summary", profile: resumeText(resume), summary:previous,
          language:resume.language || resume.sourceLanguage, job: tunedJob || "General professional role"});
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
  const section=styleDocument().sections.find(s=>s.type==="certifications"), items=section?.items || [];
  draw($("certificate-options"),$("certificate-status"),false);
  const inline=$("entry-certificate-options");
  if(inline)draw(inline,$("entry-certificate-status"),true);
  function draw(container,status,inline){
  const place=h("select",{},h("option",{value:"header"},"Top right of first page"),h("option",{value:"footer"},"Bottom right of every page"));
  const defaultPlace=styleDocument().settings.certificatePlacement || (items.some(i=>i.badge?.image) || !inline?"footer":"header");
  place.value=defaultPlace;
  place.onchange=()=>{styleDocument().settings.certificatePlacement=place.value;renderCertificates();refreshStyle();};
  const choices=items.filter(item=>item.name.trim()).map(item=>{
    const show=h("input",{type:"checkbox",checked:item.badge?.shown===true});
    const file=h("input",{type:"file",accept:"image/png,image/jpeg,image/webp"});
    const existingLink=[item.link,item.issuer,item.name].filter(Boolean).join(" ").match(/https:\/\/[^\s<>"]+/i)?.[0];
    const link=h("input",{type:"url",placeholder:"https://…",value:item.badge?.url||existingLink||""});
    const thumb=item.badge?.image ? h("img",{src:item.badge.image,alt:"",class:"certificate-thumb"}) : null;
    const load=button("Get image from website",()=>attach(null,inline),"ghost");
    const live=()=>file.isConnected && styleDocument().sections.includes(section) && section.items.includes(item);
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
        styleDocument().settings.certificatePlacement??=place.value;
        status.textContent=item.badge.shown?"Image added to your résumé.":"Image ready. Select it to show it on your résumé.";
        renderCertificates();refreshStyle();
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
      if(item.badge){item.badge.shown=show.checked;renderCertificates();refreshStyle();}
    };
    const remove=item.badge?.image && button("Remove image",()=>{delete item.badge;status.textContent="Image removed.";renderCertificates();refreshStyle();},"ghost");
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
  guide?.sync();
}

// ---------- Job match ----------

// Show the wording that already supports job requirements.
function renderMatch() {
  const description = jobText();
  const report = description ? atsReport(visibleResume(), description, {sourceCv: sourceCv()}) : null;
  $("match-evidence").replaceChildren(...evidenceLines(visibleResume(),report,sourceCv()).map(([term,line]) =>
    h("section",{},h("strong",{},term),h("blockquote",{},line))));
  if (!report || !report.keywords.length) {
    $("match").textContent = description ? "No usable keywords found in this posting." : "Paste a job description to see which keywords your résumé already covers.";
  }else{
    const found = report.keywords.filter(k => k.inResume).map(k => k.related ? k.related.toUpperCase()+" (related to "+k.term.toUpperCase()+")" : k.term);
    $("match").textContent = "Job keywords in your résumé: " + found.length + " of " + report.keywords.length +
      (found.length ? " (" + found.join(", ") + ")." : ".");
  }

}

// ---------- Checks ----------

function renderChecks() {
  const {groups, score} = resumeChecks(visibleResume(), jobText(), keywordPreview?.fit.pages ?? measured);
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
let draftingTerms=false;
let suggestingBullets=false;
function reviewMode(reviewer){
  if(!reviewer.stats.local)return "";
  return reviewer.stats.reviewed ? " Some sections used local CV checks." : " Used local CV checks.";
}
function accessMessage(error){
  if(error.status===402)return "Open your Pro pass to continue with the agent.";
  if([401,403,409].includes(error.status))return "Sign in again to continue with this project.";
  return "Review the highlighted requirements and add examples from your CV.";
}
function scoreChange(before,after){
  return before===after ? "Measured match "+after+"%. " : "Before "+before+"% → After "+after+"%. ";
}
function setAtsBusy(){
  const busy=optimizingTarget || draftingTerms || suggestingBullets;
  $("ats-panel").setAttribute("aria-busy",String(busy));
  $("ats-main-actions").hidden=Boolean(keywordPreview);
  $("ats-keywords-title").textContent=keywordPreview?"Keywords in review":"Missing keywords";
  $("ats-keyword-hint").hidden=Boolean(keywordPreview);
  if($("ats-draft")){
    $("ats-draft").hidden=Boolean(keywordPreview);
    $("ats-draft").textContent=draftingTerms && !keywordPreview?"Drafting…":"Draft selected rewrites";
  }
  const editing=busy || Boolean(keywordPreview);
  $("ats-undo").disabled=editing;
  $("ai-rewrite").disabled=editing;
  for(const control of $("ats-panel").querySelectorAll("#ats-fixes button, #ai-review button, #ai-accept-all, #ai-reject-all, #numbers-list button, #numbers-list input"))control.disabled=editing;
  $("ats-optimize").disabled=editing || !validTarget($("ats-exact").value) || jobText().length<40 || isBlank(resume);
  for(const control of $("ats-keywords").querySelectorAll("button,textarea,select")){
    control.disabled=busy || control.id==="ats-draft" && !$("missing").querySelector('[aria-pressed="true"]');
  }
}
async function draftTerms(task){
  if(draftingTerms || optimizingTarget)return;
  discardKeywordDraft();
  draftingTerms=true;
  setAtsBusy();
  try{await task();}
  catch(error){
    discardKeywordDraft();
    $("ats-keyword-editor").replaceChildren();
    $("ats-status").textContent=accessMessage(error);
  }
  finally{draftingTerms=false;setAtsBusy();}
}
const atsTarget = () => Math.min(100, Math.max(50, Math.round(Number(resume.settings.atsTarget) || 85)));
const validTarget = value => /^\d{2,3}$/.test(value) && Number(value)>=50 && Number(value)<=100;
const atsOptions = () => ({sourceCv: sourceCv(), includeAll:true, allowHeadline: $("ats-headline").checked});

// Measures a candidate document in the real layout, so a fix is kept only if the page target still holds.
function measureDoc(doc,{forDownload=false}={}) {
  const paper = doc.settings.paper === "letter" ? "letter" : "a4";
  const sheet=h("div",{class:"length-measure sheet"+(paper==="letter"?" letter":""),"aria-hidden":"true"});
  document.body.append(sheet);
  try{
    const target=doc.settings.pages;
    const fit=fitToPages({sheet,paper,target,settings:doc.settings,minPages:forDownload?(target===2?1.5:0.8):0,
      render:overrides=>renderResumeHtml(doc,overrides)});
    return forDownload?{...fit,markup:sheet.innerHTML}:fit;
  }finally{sheet.remove();}
}

// Typing re-scores after a short pause instead of on every keystroke.
function scheduleAts() {
  clearTimeout(atsTimer);
  atsTimer = setTimeout(renderAts, 250);
}

function renderAts(measuredReport) {
  renderNumbers();
  clearTimeout(atsTimer);
  const target = atsTarget();
  const job = jobText();
  $("ats-target").value = String(target);
  if ($("ats-exact").getAttribute("aria-invalid") !== "true") $("ats-exact").value = String(target);
  $("ats-target-value").textContent = target + "%";
  if(keywordPreview && !keywordPreview.stillCurrent())renderPreview();
  const original=measuredReport ?? displayedAtsReport(resume,job,{sourceCv:sourceCv(),measuredPages:measured});
  const report=keywordPreview?.report ?? original;
  const reached = report.score >= target;
  $("ats-main-actions").querySelector(".hint").textContent=!report.hasJob ?
    (enhanceMode ? "Add a job description in Set up." : "Paste a job description above.") :
    isBlank(resume) ? "Add your résumé first." : "Applies edits immediately.";
  if($("build-match-score"))$("build-match-score").textContent=report.score+"%";
  if($("build-missing")){
    $("build-missing").textContent=report.missing.length?"Missing posting terms: "+report.missing.map(k=>originalCase(k.term,job)).join(", ")+". Add only terms you can support.":"";
    $("build-missing").hidden=!report.missing.length;
  }
  // While comparing a draft, keep the selection attached to the original CV.
  if(!keywordPreview)renderAtsKeywords(original,job);
  $("ats-score").replaceChildren(
    h("div", {class: "ats-number " + (reached ? "ok" : "short")}, report.score + "%"),
    h("div", {class: "ats-meter", role: "img", "aria-label": "ATS score " + report.score + " percent, target " + target + " percent"},
      h("span", {class: "ats-fill" + (reached ? " ok" : ""), style: "width:" + report.score + "%"}),
      h("span", {class: "ats-mark", style: "left:" + target + "%", title: "Your target: " + target + "%"})),
    h("p", {class: "ats-verdict"}, !report.hasJob ? "CV score" : keywordPreview?"Draft match":"Current match"),
  );
  $("ats-breakdown").replaceChildren(h("ul", {class: "ats-cats"}, ...report.categories
    .filter(c => report.hasJob || !c.needsJob)
    .map(c => h("li", {},
      h("span", {class: "ats-cat-name"}, c.label),
      h("span", {class: "ats-cat-points"}, c.id==="keywords" && !report.keywords.length ? "Unscored" : Math.round(c.weight * c.score) + " / " + c.weight),
      h("span", {class: "ats-cat-bar", "aria-hidden": "true"}, h("span", {style: "width:" + Math.round(c.score * 100) + "%"})),
      h("span", {class: "ats-cat-detail"}, c.detail)))));
  const options = keywordPreview ? [] : atsFixes(resume, job, atsOptions())
    .map(fix => {
      const next = fix.apply(resume);
      if (next && isAgentTuned(resume,job)) markAgentTuned(next,job);
      return next ? {fix, score: displayedAtsReport(next, job, {sourceCv: sourceCv(), measuredPages: measured}).score} : null;
    })
    .filter(option => option && option.score > report.score).sort((a, b) => b.score - a.score);
  $("ats-terms").textContent = report.hasJob && !report.keywords.length ? "Paste the posting’s responsibilities and qualifications to compare job requirements." : report.hasJob ? [
    "Found in résumé: " + (report.keywords.filter(k => k.inResume).map(k => k.related ? k.related.toUpperCase()+" (related to "+k.term.toUpperCase()+")" : k.term).join(", ") || "none"),
    "Missing from résumé: " + (report.missing.map(k => k.term).join(", ") || "none")
  ].join("\n") : "";
  const manual = report.hasJob ? atsManualSuggestions(visibleResume(), job, {sourceCv: sourceCv()}).filter(item=>!item.terms) : [];
  $("ats-fixes").replaceChildren(
    options.length ? h("h3", {class: "ats-h"}, "Fixes using your own CV") : "",
    ...options.map(option => h("div", {class: "ats-fix"}, h("span", {}, option.fix.label),
      button("Apply +" + (option.score - report.score), () => applyAtsFix(option.fix), "ghost"))),
    manual.length ? h("h3", {class: "ats-h"}, "Needs your input") : "",
    ...manual.map(item => h("div", {class: "ats-fix manual"}, h("span", {}, item.text),
      h("span", {class: "ats-points"}, "up to +" + item.points))),
  );
  const optimize=$("ats-optimize");
  setAtsBusy();
  optimize.textContent = optimizingTarget ? "Optimizing…" : "Optimize to "+target+"%";
  optimize.title = !report.hasJob ? "Add the job description first." :
    isBlank(resume) ? "Build or enter your résumé first." : "Choose evidence-backed edits for this score and page length.";
}

let atsKeywordListKey="";
function renderAtsKeywords(report,job){
  const words=(report.hasJob ? report.missing : []).map(({term})=>term).filter(term=>term.length<=100);
  const destinations=atsKeywordDestinations(resume);
  // A just-built project gets its name after the first render. Naming it
  // does not change the document. Opening a different project calls rebuildAll.
  const key=JSON.stringify([job,words,resumeText(resume),sourceCv(),destinations.map(d=>d.key)]);
  if(key===atsKeywordListKey)return;
  atsKeywordListKey=key;
  const editor=$("ats-keyword-editor"), selected=new Map();
  $("ats-keywords").hidden=!words.length;
  editor.replaceChildren();
  const placements=h("div",{class:"ats-placements"});
  const draft=button("Draft selected rewrites",()=>draftTerms(()=>openAtsKeywords(new Map(selected),job,report)),"primary",{id:"ats-draft"});
  const count=h("span",{class:"hint","aria-live":"polite"});
  const mode=h("span");
  const placementOptions=h("details",{id:"ats-placement-options"},
    h("summary",{},count,mode),
    h("p",{class:"hint"},"Automatic rewrites matching lines and proposes the other skills for your review. Choose a section to place a term yourself."),
    placements);
  function updatePlacement(){
    const manual=[...selected.values()].filter(Boolean).length;
    mode.textContent=manual ? "Placement · "+manual+" custom" : "Placement · Automatic";
  }
  function updateSelection(){
    discardKeywordDraft();
    editor.replaceChildren();
    for(const [term,chip] of chips)chip.setAttribute("aria-pressed",String(selected.has(term)));
    count.textContent=selected.size+" of "+words.length+" selected";
    $("ats-keyword-actions").hidden=!selected.size;
    if(!selected.size)placementOptions.open=false;
    updatePlacement();
    draft.disabled=optimizingTarget || draftingTerms || !selected.size;
    all.textContent=selected.size===words.length ? "Clear selection" : "Select all";
    placements.replaceChildren(...[...selected].map(([term,value])=>{
      const label=originalCase(term,job);
      const detail=h("small");
      function displayChoice(){
        const entry=destinations.find(d=>d.key===select.value);
        detail.hidden=entry?.itemIndex===undefined;
        detail.textContent=detail.hidden ? "" : atsEntryLabel(entry.item);
      }
      const select=h("select",{"aria-label":"Section for "+label,onchange:()=>{
        selected.set(term,select.value);
        updatePlacement();
        displayChoice();
        discardKeywordDraft();
        editor.replaceChildren();
      }},new Option("Automatic",""),...destinations.map(dest=>new Option(dest.label,dest.key)));
      select.value=value;
      displayChoice();
      return h("label",{"data-term":term},h("span",{},label),select,detail);
    }));
  }
  const examples=new Map(),evidence=new Map(report.missing.map(row=>[row.term,row]));
  for(const term of words){
    const row=evidence.get(term);
    if(!row?.excerpt)continue;
    if(!examples.has(row.excerpt))examples.set(row.excerpt,[]);
    examples.get(row.excerpt).push(originalCase(term,job));
  }
  $("ats-keyword-evidence").hidden=!examples.size;
  $("ats-keyword-lines").replaceChildren(...Array.from(examples,([excerpt,terms])=>
    h("p",{},h("strong",{},terms.join(" · ")),h("span",{},excerpt))));
  const chips=words.map(term=>[term,button(originalCase(term,job),()=>{
    if(selected.has(term))selected.delete(term);else selected.set(term,"");
    updateSelection();
  },"ghost",{"aria-pressed":"false","aria-label":originalCase(term,job),title:evidence.get(term)?.excerpt,
    "data-preferred":evidence.get(term)?.optional?"true":undefined})]);
  const all=$("ats-select-all");
  all.onclick=()=>{
    if(selected.size===words.length)selected.clear();
    else for(const term of words)if(!selected.has(term))selected.set(term,"");
    updateSelection();
  };
  $("missing").replaceChildren(...chips.map(([,chip])=>chip));
  $("ats-keyword-actions").replaceChildren(placementOptions,draft);
  updateSelection();
}

function atsEntryLabel(item){
  return [item.title || item.name || item.degree,item.company || item.school,item.start].filter(Boolean).join(" · ");
}

function atsKeywordDestinations(doc){
  const choices=[{key:"summary",item:doc,type:"summary",heading:"Summary",label:"Summary",field:"summary"}];
  for(const section of doc.sections){
    const {id,type,title}=section;
    if(!section.visible || !["experience","projects","skills","achievements","education","custom"].includes(type))continue;
    const heading=title || SECTION_TYPES[type].label;
    const field=({experience:"bullets",projects:"description",education:"details"})[type] || "text";
    for(const [index,item] of (section.items || [section]).entries()){
      const detail=section.items && atsEntryLabel(item);
      const label=section.items ? heading+" · "+(detail || "Entry "+(index+1)) :
        type==="skills" && !/skills/i.test(heading) ? "Skills · "+heading : heading;
      choices.push({key:id+"/"+index,item,type,heading,label,sectionId:id,itemIndex:section.items?index:undefined,field});
    }
  }
  if(!choices.some(d=>d.type==="skills"))choices.push({key:"new-skills",type:"skills",label:"Skills (new section)"});
  return choices;
}

async function openAtsKeywords(placements,job,report){
  $("ats-status").textContent="";
  $("ats-placement-options").open=false;
  const selected=[...placements.keys()], automatic=selected.filter(term=>!placements.get(term));
  const postingKeywords=report.keywords.map(word=>word.term);
  const reviewer=createAtsReviewer(askAi);
  const revision=()=>JSON.stringify({...resume,settings:{...resume.settings,atsTarget:undefined}});
  const editor=$("ats-keyword-editor"), snapshot=revision(), project=activeProject, cv=sourceCv();
  // Automatic recovery must never divert a manually assigned term to another role.
  let next=structuredClone(resume);
  if(automatic.length)next=restoreSelectedAtsTerms(next,job,cv,automatic);
  const status=h("p",{class:"status",role:"status"}), content=h("div");
  const card=h("div",{class:"ats-keyword-card"},status,content);
  editor.replaceChildren(card);
  const stillCurrent=()=>card.isConnected && project===activeProject && job===jobText() &&
    cv===sourceCv() && snapshot===revision();
  const language=resume.language || resume.sourceLanguage || detectLanguage(resumeText(resume)) || "en";
  const label=term=>originalCase(term,job);
  const stale=()=>{
    discardKeywordDraft();
    content.replaceChildren();
    status.textContent="Your résumé or posting changed. Draft the selected rewrites again.";
  };
  const measuredMatch=doc=>displayedAtsReport(doc,job,{sourceCv:cv,measuredPages:measured});
  const covered=doc=>new Set(measuredMatch(doc).keywords.filter(k=>k.inResume && selected.includes(k.term)).map(k=>k.term));

  function includeEdit(edit,row,allowed){
    const candidate=structuredClone(next);
    const section=candidate.sections.find(s=>s.id===row.sectionId);
    const owner=row.sectionId ? section?.items?.[row.itemIndex] || section : candidate;
    if(!owner)return false;
    const lines=String(owner[row.field]||"").split(/\r?\n/);
    if(lines[row.index]!==row.source)return false;
    lines[row.index]=edit.text;
    owner[row.field]=lines.join("\n");
    const before=measuredMatch(next), after=measuredMatch(candidate);
    const gained=before.missing.filter(k=>after.keywords.some(t=>t.term===k.term && t.inResume));
    if(!gained.length || gained.some(k=>!allowed.includes(k.term)) ||
        before.keywords.some(k=>k.inResume && !after.keywords.some(t=>t.term===k.term && t.inResume)))return false;
    next=candidate;
    return true;
  }

  function showPreview(matched=next,proposed=[]){
    // Show exact placements and keep anything we cannot substantiate out of the draft.
    const before=measuredMatch(resume).score;
    const placed=covered(next);
    const unresolved=selected.filter(term=>!placed.has(term));
    const adjust=()=>{
      discardKeywordDraft();
      const options=$("ats-placement-options");
      options.open=true;
      const row=[...options.querySelectorAll("[data-term]")].find(el=>el.dataset.term===unresolved[0]);
      row?.querySelector("select")?.focus();
      row?.scrollIntoView({block:"nearest"});
    };
    const pending=unresolved.length ? h("p",{class:"hint"},
      placed.size ? "Added "+selected.filter(term=>placed.has(term)).map(label).join(", ")+". " : "",
      "Check these separately before adding them: "+unresolved.map(label).join(", ")+". ",
      button("Review placement",adjust,"ats-link")) : "";
    if(!placed.size){
      status.textContent="Choose a section for skills you’ve used.";
      content.replaceChildren(pending);
      return;
    }
    const preview={doc:next,stillCurrent,proposed};
    keywordPreview=preview;
    renderPreview();
    preview.report=displayedAtsReport(next,job,{sourceCv:cv,measuredPages:preview.fit.pages});
    const included=selected.filter(term=>preview.report.keywords.some(k=>k.term===term && k.inResume));
    const score=preview.report.score;
    const cards=atsRevisionCards(resume,next,"Before","Draft");
    const apply=()=>{
      if(!stillCurrent()){stale();return;}
      if(!measureDoc(next).fits){
        status.textContent="The draft exceeds your page limit. Shorten it or select fewer keywords to fit.";
        return;
      }
      next.settings.atsTarget=atsTarget();
      applyOptimizedResume(next);
      $("ats-status").textContent=scoreChange(before,measuredMatch(resume).score)+"Added "+(included.length===1 ? label(included[0]) : included.length+" keywords")+".";
      $("ats-status").scrollIntoView({block:"nearest"});
    };
    status.replaceChildren(h("strong",{},before+"% → "+score+"%"),h("span",{},included.length+" of "+selected.length+" selected keywords"+reviewMode(reviewer)));
    const review=proposed.length ? h("p",{class:"hint"},
      h("strong",{},"Confirm these skills before applying. "),
      proposed.map(label).join(", ")+". These are suggestions from the posting. Deselect any you haven’t used.")
      : h("p",{class:"hint"},"Apply only if these edits accurately describe your work and skills.");
    const actions=h("div",{class:"toolbar"},
      button(proposed.length?"Confirm and apply all":cards.length===1?"Apply rewrite":"Apply rewrites",apply,"primary"),
      ...(proposed.length && covered(matched).size ? [button("Use CV matches only",()=>{
        if(!stillCurrent())return stale();
        next=matched;
        showPreview();
      },"ats-link")] : []),
      button("Discard draft",discardKeywordDraft),
      button("Preview pages",openPagePreview,"ats-link"));
    content.replaceChildren(pending,review,actions,...cards);
    const bar=$("keyword-preview-bar");
    bar.hidden=false;
    bar.replaceChildren(h("strong",{},"Keyword draft · "+score+"%"),
      proposed.length ? button("Review skills",()=>review.scrollIntoView({block:"center"}),"primary") :
        button("Apply draft",apply,"primary"),button("Discard",discardKeywordDraft));
    renderChecks();
    renderMatch();
    renderAts();
    actions.scrollIntoView({block:"nearest"});
  }

  function rowsFor(key){
    const priority=["experience","projects","achievements","summary"];
    return atsKeywordDestinations(next).filter(d=>key ? d.key===key : priority.includes(d.type))
      .sort((a,b)=>priority.indexOf(a.type)-priority.indexOf(b.type))
      .flatMap(d=>{
        const rows=sectionUnits(d.type,[d.item],language).map(row=>({...d,...row}));
        if(!rows.length && key)rows.push({...d,index:0,source:(d.item[d.field] || "").split(/\r?\n/)[0],context:""});
        return rows;
      });
  }
  // One agent request can cover several terms but never multiple explicit destinations.
  for(let key of new Set(["",...placements.values()])){
    const terms=selected.filter(term=>placements.get(term)===key);
    if(key==="new-skills"){
      const section=newSection("skills");
      next.sections.push(section);
      key=section.id+"/0";
    }
    for(let start=0;start<terms.length;start+=6){
      if(!stillCurrent())return stale();
      const already=covered(next), batch=terms.slice(start,start+6).filter(term=>!already.has(term));
      if(!batch.length)continue;
      status.textContent="Drafting rewrites for "+batch.map(label).join(", ")+"…";
      const rows=rowsFor(key).filter(row=>row.type!=="skills" && row.source.trim() && row.source.length<=1200);
      if(rows.length){
        const nearest=new Set();
        for(const term of batch){
          const ranked=rankKeywordLines(rows,term,job,language);
          // Keep explicit assignments on the matching line when the posting
          // identifies one. Otherwise let the agent choose within the entry.
          const limit=key && ranked[0].rank>=4 ? ranked[0].rank : 0;
          for(const {row} of ranked.filter(r=>r.rank>=limit).slice(0,4))nearest.add(row);
        }
        const candidates=key ? [...nearest].slice(0,20) : [...new Set([...nearest,...rows])].slice(0,20);
        const edits=await atsKeywordRewrites(candidates,job,batch,language,reviewer.request,postingKeywords,{assigned:Boolean(key)});
        if(!stillCurrent())return stale();
        for(const edit of edits)includeEdit(edit,candidates[edit.id],batch);
      }
      if(key){
        const done=covered(next), remaining=batch.filter(term=>!done.has(term));
        if(!remaining.length)continue;
        for(const {row,text} of assignedKeywordLines(rowsFor(key),remaining,job,language)){
          if(includeEdit({text},row,batch) && row.type!=="skills")reviewer.stats.local++;
        }
      }
    }
  }
  // One short second look for missed terms with concrete lexical evidence.
  // Share the original deadline, never repeat a failed or unavailable request.
  if(automatic.length && reviewer.stats.reviewed && !reviewer.stats.local){
    const done=covered(next);
    const retry=keywordRetryCandidates(rowsFor(""),automatic.filter(term=>!done.has(term)),language);
    if(retry.keywords.length){
      const edits=await atsKeywordRewrites(retry.rows,job,retry.keywords,language,reviewer.request,postingKeywords);
      if(!stillCurrent())return stale();
      for(const edit of edits)includeEdit(edit,retry.rows[edit.id],retry.keywords);
    }
  }
  // Do not silently drop selected skills just because there was no existing
  // sentence for them. The original, backed revision remains available.
  const matched=next, found=covered(next);
  const outstanding=automatic.filter(term=>!found.has(term) && proposableAtsTerm(term));
  for(let offset=0;offset<outstanding.length;offset+=40){
    const keywords=outstanding.slice(offset,offset+40);
    status.textContent="Organising the remaining skills for review…";
    const response=await reviewer.request({kind:"ats_review",skillPhrases:true,job:sectionJobContext(job),
      language,score:report.score,target:atsTarget(),keywords:atsPhraseLabels(keywords,job),units:[]});
    if(!stillCurrent())return stale();
    const proposal=proposeAtsSkills(next,job,keywords,response.groups);
    const measured=measuredMatch(proposal.doc);
    if(!measured.keywords.some(k=>k.inResume && !selected.includes(k.term) && report.missing.some(m=>m.term===k.term)))
      next=proposal.doc;
    else next=proposeAtsSkills(next,job,keywords).doc;
  }
  const placed=covered(next);
  showPreview(matched,outstanding.filter(term=>placed.has(term)));
}

// Show the fields users will actually read in the current revision, including individual project and job entries.
function visibleAtsFields(doc){
  const values=new Map();
  function add(key,label,value){if(typeof value==="string" && value.trim())values.set(key,{label,value:value.trim()});}
  for(const [key,value] of Object.entries(doc.personal).filter(([key])=>key!=="linkLabels"))add("contact/"+key,"Contact · "+key,value);
  add("summary","Summary",doc.summary);
  for(const section of doc.sections.filter(s=>s.visible)){
    const id=section.id;
    add(id+"/title","Section heading",section.title);
    add(id+"/text",section.title,section.text);
    for(const [i,item] of (section.items || []).entries()){
      const label=atsEntryLabel(item) || section.title;
      for(const field of SECTION_TYPES[section.type].fields || []){
        const key=field[0];
        add(id+"/"+i+"/"+key,section.title+" · "+label,item[key]);
      }
    }
  }
  add("layout","Template",doc.template);
  return values;
}

function atsRevisionCards(previous,next,beforeLabel,afterLabel){
  const before=visibleAtsFields(previous),after=visibleAtsFields(next),changes=[];
  for(const key of new Set([...before.keys(),...after.keys()])){
    const old=before.get(key),updated=after.get(key);
    if(old?.value===updated?.value)continue;
    changes.push(h("div",{class:"ats-revision"},h("strong",{},(updated||old).label),
      h("div",{},h("small",{},beforeLabel),h("p",{},old?.value || "Empty")),
      h("div",{},h("small",{},afterLabel),h("p",{},updated?.value || "Removed"))));
  }
  return changes;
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
  const changes=atsRevisionCards(previous,next,"Before","Now in your résumé");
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
  $("ats-status").textContent="";
  $("ats-applied").hidden=true;
  saver(resume);
  scheduleProjectSave();
  renderAts();
}
$("ats-options").onclick=()=>{
  const panel=$("ats-preferences");
  panel.hidden=!panel.hidden;
  $("ats-options").setAttribute("aria-expanded",String(!panel.hidden));
};
$("ats-target").oninput = $("ats-exact").oninput = chooseAtsTarget;
$("ats-headline").onchange = () => renderAts();

// Evaluate the actual score and page fit before committing a single undoable revision.
$("ats-optimize").onclick = async () => {
  if (optimizingTarget || draftingTerms) return;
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
  const report=displayedAtsReport(original,job,{sourceCv:cv,measuredPages:measured});
  const includeAll=target>report.score;
  const options={target,sourceCv:cv,allowHeadline:headline,includeAll,measuredPages:measured,measure:doc=>
    fitToPages({sheet,paper,target:doc.settings.pages,minPages:doc.settings.pages===2?1.5:0.8,settings:doc.settings,render:overrides=>renderResumeHtml(doc,overrides)})};
  if (!report.hasJob || isBlank(original)) return;
  const current=()=>resume===original && activeProject===project && validTarget($("ats-exact").value) &&
    Number($("ats-exact").value)===target && atsTarget()===target && jobText()===job &&
    sourceCv()===cv && $("ats-headline").checked===headline && JSON.stringify(resume)===snapshot;
  optimizingTarget=true;
  setAtsBusy();
  $("ats-optimize").textContent="Optimizing…";
  status.textContent="Checking edits against your "+target+"% target and page length…";
  document.body.append(sheet);
  let updated;
  try {
    await new Promise(resolve=>setTimeout(resolve,0));
    if (!current()) {status.textContent="Your inputs changed. Run optimization for the current target.";return;}
    let result=planAtsTarget(original,job,options);
    status.textContent="Reviewing résumé wording in every visible section for your "+target+"% target…";
    const plannedReport=result.doc===original ? report :
      displayedAtsReport(result.doc,job,{sourceCv:cv,measuredPages:result.pages});
    const reviewer=createAtsReviewer((input,signal)=>current()?askAi(input,signal):{edits:[]});
    const fixes=await atsTargetRewrites(result.doc,job,target,plannedReport,reviewer.request,{allowHeadline:headline,includeAll});
    if(!current()){
      status.textContent="Your inputs changed. Optimize again for the current target.";
      return;
    }
    if(fixes.length && (includeAll || result.score<target)){
      const adjusted=planAtsTarget(result.doc,job,{...options,measuredPages:result.pages,agentFixes:fixes});
      if(adjusted.applied.length && (includeAll || atsTargetDistance(adjusted.score,target)<atsTargetDistance(result.score,target)))
        result={...adjusted,applied:[...result.applied,...adjusted.applied]};
    }else if(fixes.length && result.score>target){
      const accept=(candidate,labels)=>{
        markAgentTuned(candidate,job);
        const fit=options.measure(candidate);
        if(!fit.fits)return false;
        const score=displayedAtsReport(candidate,job,{sourceCv:cv,measuredPages:fit.pages}).score;
        if(atsTargetDistance(score,target)>=atsTargetDistance(result.score,target))return false;
        result={doc:candidate,pages:fit.pages,score,applied:[...result.applied,...labels]};
        return true;
      };
      const combined=fixes.reduce((doc,fix)=>fix.apply(doc)||doc,result.doc);
      if(combined!==result.doc && !accept(combined,fixes.map(f=>f.label))){
        for(const fix of fixes){const doc=fix.apply(result.doc);if(doc)accept(doc,[fix.label]);}
      }
    }
    if (result.applied.length) {
      result.doc.settings.atsTarget=target;
      applyOptimizedResume(result.doc);
    }
    updated=displayedAtsReport(resume,job,{sourceCv:cv,measuredPages:measured});
    const actual=updated.score;
    const gap=target-actual;
    const missing=gap>0 ? atsMissingEvidence(updated,job) : [];
    const movement=scoreChange(report.score,actual);
    const outcome=gap===0 ? "Target reached." : gap<0 ?
      (actual===report.score ? "The résumé already exceeds your target." : "Target exceeded.") :
      gap+" "+(gap===1?"point":"points")+" to your "+target+"% target.";
    let nextStep="";
    if(gap>0 && missing.length){
      nextStep=" Use Automatic to draft rewrites for "+missing.slice(0,4).join(", ")+".";
    }else if(gap>0 && updated.missing.length){
      nextStep=" Select the remaining keywords below to preview the rewrites.";
    }else if(gap>0){
      const suggestion=atsManualSuggestions(resume,job,{sourceCv:cv}).find(item=>!item.terms);
      nextStep=" "+(suggestion?.text || "Check the score breakdown for ways to improve the match.");
    }
    status.textContent=movement+outcome+reviewMode(reviewer)+nextStep;
  } catch(error) {
    status.textContent=accessMessage(error);
  } finally {sheet.remove();optimizingTarget=false;renderAts(updated);}
};

$("ats-undo").onclick = () => {
  if (!atsBefore) return;
  if(activeProject!==atsBeforeProject || resume.builtFor!==atsBefore.builtFor){
    $("build-status").replaceChildren();
    $("cv-text").value=atsBefore.sourceCv || "";
    imported.reset();
  }
  const createdProject = activeProject !== atsBeforeProject ? activeProject : "";
  clearTimeout(projectTimer);
  if (atsBeforeProject !== null) selectProject(atsBeforeProject);
  resume = atsBefore;
  reviewBase=reviewResult=null;
  atsBefore = null;
  atsBeforeProject = null;
  $("ats-undo").hidden = true;
  $("project-name").value = activeProject;
  rebuildAll();
  $("ats-status").textContent = "Last change undone." +
    (createdProject ? " The project “" + createdProject + "” stays saved; open it from Projects." : "");
  scheduleProjectSave(true);
};

// ---------- AI ----------

async function askAi(body,signal) {
  const response = await draftFetch("/api/draft", {
    method: "POST", headers: {"Content-Type": "application/json",...(storageKey?{"X-Workspace-Account":storageKey}:{})}, body: JSON.stringify(body),signal,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(Error(data.error || "The AI request failed."),{status:response.status,code:data.code});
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
  if(proposal.job!==jobText())return false;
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
  const project=activeProject, snapshot=resume;
  const language=resume.language || resume.sourceLanguage || "";
  const entries=[];
  resume.sections.forEach((section,si)=>{
    if(!section.visible || !["experience","projects"].includes(section.type))return;
    section.items.forEach((item,ii)=>{
      const rows=sectionUnits(section.type,[item],language).filter(row=>row.field==="bullets" && row.source.length<=1200);
      for(const batch of sectionBatches(rows))entries.push({si,ii,type:section.type,where:aiEntryLabel(section,item),batch});
    });
  });
  if(!entries.length){
    status.textContent="Add a bullet in Experience or Projects to get suggestions for this job.";
    return;
  }
  suggestingBullets=true;
  setAtsBusy();
  aiProposals=[];
  renderAiReview();
  const reviewer=createAtsReviewer(askAi);
  const missing=displayedAtsReport(resume,job,{sourceCv:sourceCv(),measuredPages:measured}).missing;
  try{
    for(const [n,entry] of entries.entries()){
      status.textContent="Reviewing "+entry.where+" ("+(n+1)+" of "+entries.length+")…";
      const units=entry.batch.map(({source,field,context,experienceStyle,roleTense},id)=>
        ({id,source,field,context,experienceStyle,roleTense}));
      const data=await reviewer.request({kind:"section",type:entry.type,heading:entry.where.slice(0,160),
        alignment:"Main column",job:sectionJobContext(job),language,units});
      if(resume!==snapshot || project!==activeProject || job!==jobText()){
        aiProposals=[];
        renderAiReview();
        status.textContent="Choose Suggest rewrites for the updated résumé and posting.";
        return;
      }
      for(const {id,source} of units){
        const after=data.edits.find(edit=>edit.id===id)?.text ||
          missing.reduce((text,k)=>expandAtsTerm(text,k.term),source);
        if(after && after.trim()!==source.trim())aiProposals.push({job,si:entry.si,ii:entry.ii,
          where:entry.where,before:source.trim(),after:after.trim(),state:"pending"});
      }
    }
    renderAiReview();
    status.textContent=(aiProposals.length ? aiProposals.length+(aiProposals.length===1?" rewrite":" rewrites")+" to review below." :
      missing.length ? "Select keywords above to preview the rewrites." :
        "Review the results and numbers in your bullets for more detail.")+reviewMode(reviewer);
  }catch(error){status.textContent=accessMessage(error);}
  finally{suggestingBullets=false;setAtsBusy();}

};

// ---------- Add numbers to bullets ----------
// Lists bullets without a number, each with a question that fits it. An answer is joined to the bullet when added,
// unless the résumé would then exceed its page target.

function renderNumbers() {
  const missing = bulletsMissingNumbers(resume);
  const key = JSON.stringify([activeProject,missing, resume.settings.pages]);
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
      const candidate=structuredClone(resume);
      const item = candidate.sections[entry.si]?.items?.[entry.ii];
      const lines = String(item?.bullets || "").split(/\r?\n/);
      const index = lines.findIndex(line => line.trim() === entry.line);
      if (index < 0) { note.textContent = "This bullet was edited since; refresh the list."; return; }
      lines[index] = addResult(entry.line, value);
      item.bullets = lines.join("\n");
      if (!measureDoc(candidate).fits) {
        note.textContent = "Not added: it would push the résumé past " + (resume.settings.pages || 1) +
          (resume.settings.pages === 2 ? " pages" : " page") + ". Shorten the answer.";
        renderPreview();
        return;
      }
      const before=displayedAtsReport(resume,jobText(),{sourceCv:sourceCv(),measuredPages:measured}).score;
      applyOptimizedResume(candidate);
      const after=displayedAtsReport(resume,jobText(),{sourceCv:sourceCv(),measuredPages:measured}).score;
      $("ats-status").textContent=scoreChange(before,after)+"Updated "+entry.where+".";
      $("numbers-status").textContent = "Added to: " + lines[index];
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

// A pass may expire while the editor is still open.
function proExport(action){
  return async()=>{
    try{await requireProExport();}
    catch(error){$("notice").textContent=error.message;return;}
    action();
  };
}

// ---------- Import, export, reset ----------

$("export-json").onclick = proExport(() => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(previewDocument(), null, 2)], {type: "application/json"}));
  const link = h("a", {href: url, download: "resume-" + (previewDocument().personal.name || "draft").toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".json"});
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  $("io-status").textContent = "Exported JSON.";
});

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

$("download-txt").onclick = proExport(() => {
  const url = URL.createObjectURL(new Blob([plainResumeForDownload(previewDocument())], {type: "text/plain;charset=utf-8"}));
  const link = h("a", {href: url, download: "resume.txt"});
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

$("reset").onclick = $("new-project").onclick = () => {
  if (!confirm("Start a new project? This replaces your working draft. Named projects stay saved.")) return;
  $("projects-drawer").close();
  projectExtras = {};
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
  atsBefore=atsBeforeProject=null;
  $("ats-undo").hidden=true;
  $("build-options").open=false;
  startEditor();
  rebuildAll();
  guide?.reset();
};

// The page title becomes the suggested PDF file name, for example "Jane Doe - Resume".
// Word download: a single-column document with real headings and bullets, for applications that ask for .docx.
$("europass-docx").onclick = proExport(() =>{
  if(isBlank(previewDocument()))return;
  const cv=structuredClone(previewDocument());
  cv.settings.paper="a4";
  const order=["experience","education","languages","skills","certifications","projects"];
  const priority=type=>order.includes(type)?order.indexOf(type):order.length;
  cv.sections.sort((a,b)=>priority(a.type)-priority(b.type));
  const href=URL.createObjectURL(new Blob([resumeDocx(cv)],{type:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"}));
  const link=h("a",{href,download:(cv.personal.name || "CV")+" - A4 CV.docx"});
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(href),30000);
});
$("download-docx").onclick = proExport(() => {
  const doc=previewDocument();
  if (isBlank(doc)) { $("save-status").textContent = "Add your details first: the page shows a sample résumé until then."; return; }
  const blob = new Blob([resumeDocx(doc)], {type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"});
  const base = [doc.personal.name, doc.personal.headline].filter(Boolean).join(" ").toLowerCase()
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "resume";
  const url = URL.createObjectURL(blob);
  const link = h("a", {href: url, download: base + ".docx"});
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  $("save-status").textContent = "Word file downloaded: " + base + ".docx";
});

$("print").onclick = () => {
  openPagePreview();
};
let previewGeneration = 0;
async function openPagePreview() {
  const doc=previewDocument();
  if (isBlank(doc)) { $("notice").textContent = "Add résumé details before previewing pages."; return; }
  renderPreview();
  const generation=++previewGeneration;
  $("page-dialog").showModal();
  $("preview-print").disabled=true;
  $("preview-count").textContent="Preparing pages…";
  try {
    const result=await paginate($("preview-frame"),$("sheet").innerHTML,doc.settings.paper,(doc.personal.name || "Résumé")+" - Resume");
    if (generation!==previewGeneration) return;
    const tooLong=result.pages>doc.settings.pages;
    $("preview-count").textContent=result.pages+(result.pages===1?" page":" pages")+" · "+(doc.settings.paper==="letter"?"US Letter":"A4")+
      (tooLong?" · Exceeds target. Shorten the résumé before printing.":"") + " " + result.warnings.join(" ");
    $("preview-print").disabled=tooLong;
  } catch(error) {
    if(generation===previewGeneration) $("preview-count").textContent="Could not preview pages. "+error.message;
  }
}
$("download-pdf").onclick=()=>downloadPdf(previewDocument(),$("download-pdf"));
async function downloadPdf(doc,button){
  if(isBlank(doc)){ $("notice").textContent="Add résumé details before downloading.";return; }
  button.disabled=true;
  try{
    $("notice").textContent="Preparing PDF…";
    const onSheet=doc===previewDocument();
    if(onSheet)renderPreview();
    // A previous free preview can be downloaded while a different project
    // is open. Fit that document independently, leaving the editor intact.
    const reviewOnly=onSheet && keywordPreview?.proposed?.length;
    const markup=onSheet?$("sheet").innerHTML:measureDoc(doc,{forDownload:true}).markup;
    await downloadDocumentPdf(markup,doc.settings.paper,(doc.personal.name || "Résumé")+(reviewOnly?" - Skills review draft":" - Resume"));
    $("notice").textContent="PDF ready.";
  }catch(error){$("notice").textContent="PDF download failed. "+error.message;}
  finally{button.disabled=false;}
}
$("preview-pages").onclick=openPagePreview;
$("preview-print").onclick = proExport(() =>$("preview-frame").contentWindow.print());
$("preview-close").onclick=()=>$("page-dialog").close();
$("page-dialog").onclose=()=>{previewGeneration++;};
$("cv-file").onchange = event => {pendingUpload=readCvFile(event).finally(()=>{pendingUpload=null;});};
const importPlans=new Map();
// A STANDARD request can escalate to PREMIUM, whose attempt timeout is 25 seconds.
const draftAttemptTimeoutMs=27000;
async function digestText(value){
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,"0")).join("");
}
async function cachedImport(text,template){
  const key=await digestText(JSON.stringify([text,template]));
  if(importPlans.has(key))return importPlans.get(key);
  const cachePrefix="studio:import-plan:"+storageKey+":v2:";
  if(storageKey)try{
    const saved=JSON.parse(sessionStorage.getItem(cachePrefix+key));
    if(Array.isArray(saved?.plan?.blocks))return saved;
  }catch{}
  const current=askAi({kind:"resume_import",lines:importLines(text),template,buildId:buildRun?.id,
    language:detectLanguage(text)},AbortSignal.timeout(draftAttemptTimeoutMs));
  importPlans.set(key,current);
  if(importPlans.size>8)importPlans.delete(importPlans.keys().next().value);
  try{
    const result=await current;
    if(!Array.isArray(result.plan?.blocks))importPlans.delete(key);
    else if(storageKey)try{
      const entries=Object.keys(sessionStorage).filter(name=>name.startsWith(cachePrefix));
      for(const entry of entries.slice(0,Math.max(0,entries.length-3)))sessionStorage.removeItem(entry);
      sessionStorage.setItem(cachePrefix+key,JSON.stringify(result));
    }catch{}
    return result;
  }catch(error){importPlans.delete(key);throw error;}
}
function mapImport(text,job){
  if(!$("build-ai").checked || text.length>24000)return Promise.resolve("");
  const choice=$("build-layout").value,template=choice==="auto"?detectDomain(job).template:choice;
  return imported.mapTemplate(text,template,()=>{
    $("build-status").textContent="Matching the uploaded lines to the selected template…";
    return cachedImport(text,template);
  });
}
async function readCvFile(event) {
  const input = event.target, file = input.files[0];
  if (!file) return;
  const status = $("build-status");
  input.disabled = true;
  status.textContent = "Reading your CV…";
  try {
    const document=await readCvUpload(input,file,extractCvDocument);
    const text=decodeCvEntities(document.text).trim();
    if (!text) throw Error("No selectable text found. Paste your CV text instead.");
    uploadPortrait=["germany","at","ch"].includes(accountCountry)?document.portrait:"";
    omittedMarketPhoto=Boolean(document.portrait && marketProfile.privateFields);
    $("cv-text").value = text;
    $("build-name").value="";
    imported.reset(true);showSample(false);
    stageCv(imported.get());syncLayoutControls();
    showSourceMatch();showDetectedTitle();
    const mapping="";
    mapImport(text,$("build-job").value).then(note=>{if(note && $("cv-text").value.trim()===text && stagedImport)status.textContent+=note;});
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
  const source=$("build-source").value, jd=$("build-job").value.trim();
  const cv=source==="cv" ? $("cv-text").value.trim() : source==="current" ? resumeText(resume) : "";
  const match = cv && jd.length >= 40 && jd!==resume.builtFor?.trim() && keywordCoverage(cv, jd, {sourceCv: cv});
  $("source-match").textContent = match ? "Posting terms already in your CV: " + match.matched.length + " of " +
    (match.matched.length + match.missing.length) + "." +
    (match.missing.length ? " Review before building: " + match.missing.slice(0,5).join(", ") + "." : "") : "";
}
$("cv-text").addEventListener("paste",e=>{
  const field=e.currentTarget;
  if(field.selectionStart===0 && field.selectionEnd===field.value.length)uploadPortrait="";
});
$("cv-text").addEventListener("input",()=>{
  discardKeywordDraft();
  $("build-name").value="";
  if(!$("cv-text").value.trim())uploadPortrait="";
  imported.reset();
  if($("build-source").value==="cv" && $("cv-text").value.trim().length>=80){
    stageCv(imported.get());
  }else if(stagedImport){
    stagedImport=null;bindStyle();renderCertificates();syncLayoutControls();renderPreview();
  }
  showSourceMatch();showDetectedTitle();
  if (isBlank(resume) && $("cv-text").value.trim().length>=80) showSample(true);
  displayExample();
});

// Shows the job title that will become the headline, before building, so a wrong one can be corrected first.
function showDetectedTitle() {
  const box = $("detected-title");
  const job = $("build-job").value.trim();
  const typed = $("build-title").value.trim();
  const found = $("build-job").dataset.importedTitle || documentJobTitle(job);
  const cv=$("build-source").value==="current" ? resume :
    $("build-source").value==="cv" && $("cv-text").value.trim() ? imported?.get() : null;
  const name=cv?.personal.name || "";
  $("build-name").placeholder=name || "Enter the name to print";
  $("import-names").replaceChildren(...(name?[new Option(name,name)]:[]));
  const titles=new Set([found,cv?.personal.headline,...(cv?.sections||[]).filter(s=>s.type==="experience").flatMap(s=>s.items.map(i=>i.title))].filter(Boolean));
  $("import-titles").replaceChildren(...Array.from(titles,t=>new Option(t,t)));
  box.hidden = !job && !typed;
  box.classList.toggle("missing", !typed && !found);
  box.replaceChildren();
  const strong = document.createElement("strong");
  if (typed) {
    strong.textContent = documentJobTitle(job,found,typed);
    if(typed===$("build-title").dataset.suggested)box.append("Résumé headline: ",strong);
    else box.append("Headline: ", strong, " (your custom headline).");
  } else if (found) {
    strong.textContent = found;
    box.append("Résumé headline: ", strong, ". You can edit it after the build.");
  } else {
    box.append("No job title found in this description. Enter a résumé headline override if you want to use a different headline.");
  }
}
$("build-title").addEventListener("input", () => {
  delete $("build-title").dataset.suggested;
  showDetectedTitle();
});
function showListingTitle(listing,override=""){
  const field=$("build-title");
  field.value=documentJobTitle($("build-job").value,listing,override);
  if(!override)field.dataset.suggested=field.value;
  else delete field.dataset.suggested;
  showDetectedTitle();
}
$("build-job").oninput = () => {
  showSourceMatch();
  delete $("build-job").dataset.importedTitle;
  const title=$("build-title");
  if(title.value===title.dataset.suggested)title.value="";
  delete title.dataset.suggested;
  title.placeholder = documentJobTitle($("build-job").value) || "Optional title override";
  showDetectedTitle();
  $("job").value = $("build-job").value;
  if(!enhanceMode && document.activeElement!==$("job"))$("ats-job-field").open=$("job").value.trim().length<40;
  resume.atsJob=$("job").value;
  saver(resume);
  renderPreview();
  renderChecks();
  renderMatch();
  scheduleAts();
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
    // Use the advertised role first, with the job page title as a fallback.
    $("build-job").oninput();
    $("build-job").dataset.importedTitle = documentJobTitle(data.text,data.title);
    $("build-job").dataset.importedCompany=data.company || "";
    $("build-job").dataset.importedLocation=data.location || "";
    $("build-job").dataset.importedText=$("build-job").value.trim();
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

async function fitBuildLength(full, job, choice, retryTwo=false,deadline=Infinity) {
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
  async function printPages(markup,paper){
    if(!Number.isFinite(deadline))return paginate(frame,markup,paper,"Résumé");
    const remaining=deadline-performance.now();
    if(remaining<=0)throw Error("The print preview took too long to check.");
    let timer;
    try{
      return await Promise.race([paginate(frame,markup,paper,"Résumé"),new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(Error("The print preview took too long to check.")),remaining);
      })]);
    }finally{clearTimeout(timer);}
  }
  try {
    delete full.pageBreakBefore;
    if (choice === "2" || choice==="3") detailResume(full);
    if(choice==="auto" && !retryTwo){
      full.settings.pages=1;
      if(!measure(full).fits)full.settings.pages=2;
    }
    const target = full.settings.pages;
    let lastMarkup = "";
    for (let level = -1; level <= CAP_LEVELS[Math.min(target,2)].length; level++) {
      const doc = level < 0 ? full : compactResume(full, sectionJobContext(job), level);
      let fit = measure(doc);
      if (!fit.fits) continue;
      // On a natural two-page layout, try a section break before letting
      // pagination split a project. Never shrink the text to force a break.
      if (target === 2 && (fit.pages === 1 || fit.fill<1.9 && doc.template!=="sidebar")) {
        const cut = balancedSection(doc, sheet);
        if (cut) {
          const natural=fit;
          doc.pageBreakBefore = cut;
          fit = measure(doc);
          if (!fit.fits || natural.pages===2 && (fit.size<natural.size || fit.leading<natural.leading)) {
            delete doc.pageBreakBefore; fit = measure(doc);
          }
        }
      }
      const markup = sheet.innerHTML;
      if (markup === lastMarkup) continue;
      lastMarkup = markup;
      const printed = await printPages(markup,doc.settings.paper);
      if (printed.pages > target) {
        // A section break or a keep-with-next rule can move text onto another page.
        if (doc.pageBreakBefore) {
          delete doc.pageBreakBefore;
          measure(doc);
          const natural = await printPages(sheet.innerHTML,doc.settings.paper);
          if (natural.pages > target) continue;
          printed.pages = natural.pages;
        } else if (choice === "auto" && target === 1) {
          full.settings.pages = 2;
          return await fitBuildLength(full,job,choice,true,deadline);
        } else continue;
      }
      if (choice === "2" && printed.pages === 1) {
        if (!doc.pageBreakBefore) {
          const cut = balancedSection(doc, sheet);
          if (cut) {
            doc.pageBreakBefore = cut;
            measure(doc);
          const balanced = await printPages(sheet.innerHTML,doc.settings.paper);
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

const pendingReviews=new Map();
function sectionRequester(buildId,deadline){
  return async block=>{
    const {manualRetry,...batch}=block;
    const key=JSON.stringify(batch);
    let pending=pendingReviews.get(key);
    for(let attempt=0;attempt<2;attempt++){
      const remaining=deadline-performance.now();
      if(remaining<=0)throw Error("Tailoring time limit reached.");
      try{
        const result=await askAi({...batch,manualRetry,buildId,fast:true,sectionTimeMs:Math.floor(remaining-600),
          ...(pending && {reviewDraft:pending.reviewDraft})},
          AbortSignal.timeout(Math.ceil(Math.min(remaining,draftAttemptTimeoutMs))));
        if(result.unavailable && result.reviewDraft?.length){
          pending=result;pendingReviews.set(key,result);
          if(pendingReviews.size>40)pendingReviews.delete(pendingReviews.keys().next().value);
        }else if(!result.unavailable){
          pendingReviews.delete(key);
        }
        // A queue response can succeed at HTTP level even when a model timed
        // out. Retry just this batch once, reusing any completed draft.
        if(result.unavailable && attempt===0 && deadline-performance.now()>(pending?8000:10000))continue;
        return result;
      }catch(error){
        if(error.status && error.status<500)throw error;
        if(attempt || deadline-performance.now()<=12000){if(pending)return pending;throw error;}
      }
    }
  };
}
async function enhanceBuild(doc,job,status,choice,only=null,originalSummary){
  if(!$("build-ai").checked && !only)return "";
  const buildId=buildRun?.id || crypto.randomUUID(),started=performance.now();
  // Allow the server's section deadline (25s) plus queue/polling overhead.
  const deadline=started+27000;
  // The importer can select a whole bullet when no summary exists. A copied
  // bullet is still evidence, but must not prevent a new profile being written.
  if(originalSummary && summaryEvidence(doc,"").split(/\r?\n/).some(line=>line.trim()===originalSummary.trim()))originalSummary="";
  const brief=!only && typeof originalSummary==="string" && (originalSummary.trim().length<100 ||
    originalSummary.length>460 || !doc.summary || doc.summary.length<originalSummary.length/2);
  const profile=brief?summaryEvidence(doc,originalSummary):"";
  const summaryRequest=profile.length>=140 && doc.sections.some(s=>s.visible!==false &&
    ["experience","projects"].includes(s.type) && s.items?.length) ?
    async()=>{
      const request=retry=>askAi({kind:"summary",automatic:true,buildId,profile,summary:originalSummary,
        language:doc.language || doc.sourceLanguage,job:sectionJobContext(job) || "General professional role",retry},
        AbortSignal.timeout(Math.max(1,Math.floor(deadline-performance.now()))));
      const first=await request(false);
      return first?.verified===false && deadline-performance.now()>6500?request(true):first;
    }:null;
  const result=await enhanceDocument(doc,job,sectionRequester(buildId,deadline),(heading,completed,total)=>{
    const bar=$("build-progress");bar.hidden=false;bar.max=total;bar.value=completed;
    status.textContent="Enhancing "+heading+"…";
  },choice,only,summaryRequest);
  logBuildTiming(buildRun || {id:buildId,started},"tailoring",result.failedSections.length,started);
  Object.assign(doc,result.document);
  doc.aiIncomplete=result.failedSections;doc.aiRejected=result.rejectedEdits;
  if(result.aiChanged)markAgentTuned(doc,job);
  return "Reviewed "+result.checked+" lines and applied "+result.changed+" evidence-checked "+(result.changed===1?"edit.":"edits.") +
    (result.tenseChanged?" Aligned tense or bullet style in "+result.tenseChanged+" additional "+(result.tenseChanged===1?"line.":"lines."):"")+
    (result.busyMessage?" "+result.busyMessage+" Remaining sections kept their wording.":"")+
    (result.unavailable?(result.unavailableReasons.length?" "+result.unavailableReasons.join(". ")+".":" AI was unavailable for part of the review."):"")+
    (result.skipped?" Split "+result.skipped+" oversized paragraphs to review them too.":"")+
    (result.keptOriginal ? " Original wording was kept where a suggestion failed the evidence or length checks." : "");
}

function renderBuildRetries(node,job,choice){
  node.replaceChildren();
  if(resume.aiIncomplete?.length){
    const retry=h("button",{type:"button"},"Retry these sections");
    retry.onclick=async()=>{
      const snapshot=JSON.stringify(resume),current=resume,copy=structuredClone(resume);
      const note=h("p");node.replaceChildren(note);
      try{
        const message=await enhanceBuild(copy,job,note,choice,copy.aiIncomplete);
        if(current!==resume || JSON.stringify(resume)!==snapshot){node.textContent="The résumé changed. Build again to retry.";return;}
        copy.aiRejected=[...(current.aiRejected || []),...(copy.aiRejected || [])];
        resume=copy;refresh({structure:true});renderBuildRetries(node,job,choice);node.prepend(h("p",{},message));
      }catch{renderBuildRetries(node,job,choice);}
    };
    node.append(h("p",{},"Some sections weren’t tailored."),retry);
  }
  if(resume.aiRejected?.length){
    node.append(h("details",{},h("summary",{},"Rejected edits ("+resume.aiRejected.length+")"),
      h("ul",{},...resume.aiRejected.map(row=>h("li",{},row.heading+" · "+row.source+" — "+row.reason)))));
  }
}

function logBuildTiming(run,phase,failed=0,stageStarted){
  if(!run)return;
  fetch("/api/draft",{method:"POST",headers:{"Content-Type":"application/json",...(storageKey?{"X-Workspace-Account":storageKey}:{})},keepalive:true,
    body:JSON.stringify({kind:"build_timing",phase,buildId:run.id,elapsedMs:Math.round(performance.now()-run.started),failed,
      ...(stageStarted!==undefined && {stageMs:Math.round(performance.now()-stageStarted)})})}).catch(()=>{});
}


let buildRun;
$("build").onclick = async () => {
  referral?.remove();
  buildRun={id:crypto.randomUUID(),started:performance.now()};
  const run=buildRun;
  const main=document.querySelector("main.studio");
  $("build").disabled=true;
  main.inert=true;
  main.setAttribute("aria-busy","true");
  try {
    $("cv-text").value=decodeCvEntities($("cv-text").value);
    const cvText=$("cv-text").value.trim();
    if($("build-source").value==="cv" && cvText.length>=80 && cvText.length<=24000){
      showSample(false);stageCv(imported.get());
      logBuildTiming(run,"first_cv");
    }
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
    buildRun=null;
    logBuildTiming(run,"build",resume.aiIncomplete?.length || 0);
  }
};

async function prepareUpload({jobText,choice,selectedTitle,selectedLayout}) {
  const cvText=$("cv-text").value.trim();
  if(cvText.length>24000)throw Error("Your CV exceeds 24,000 characters. Remove "+(cvText.length-24000).toLocaleString()+" characters from the CV text and build again.");
  if(cvText.length<80)throw Error("Add your CV first: upload a file or paste at least a few lines.");
  const mapping=await mapImport(cvText,jobText);
  if(cvText!==$("cv-text").value.trim() || jobText!==$("build-job").value.trim() || selectedLayout!==$("build-layout").value)throw Error("Your inputs changed. Build again to use the current résumé, posting and template.");
  const reviewed = imported.get();
  const selectedName=$("build-name").value.trim();
  const built = buildResume({cvText, reviewedCv:reviewed, jobText, targetTitle:selectedTitle, jobTitle: $("build-job").dataset.importedTitle || "",
      preserveAll:true,country:accountCountry,company:$("build-job").dataset.importedText===jobText?$("build-job").dataset.importedCompany || "":"",
    location:$("build-job").dataset.importedText===jobText?$("build-job").dataset.importedLocation || "":"", pages: choice === "auto" ? undefined : Number(choice)});
  const active=stagedImport || resume;
  const candidate = {...built.doc, settings: applyStyleChoices({...resume.settings,
    paper:built.doc.settings.paper,
    marketCountry:accountCountry,minSize:10,
    pages:built.pages,size: built.doc.settings.size, leading: built.doc.settings.leading},active.settings)};
  if(stagedImport || resume.sourceCv===cvText)copyCertificateChoices(active,candidate);
  if(selectedName)candidate.personal.name=selectedName;
  if(uploadPortrait!==undefined)candidate.settings.portrait=uploadPortrait;
  return {candidate,reviewed,cvText,mapping,selectedName};
}

// Keep the entered sections and layout intact. A typed document never needs to be
// flattened into text and re-imported just to use the same tailoring and review tools.
async function prepareExisting({source,jobText,choice,selectedTitle}) {
  let base=resume, cvText=String(resume.sourceCv || "");
  if(source==="current"){
    if(!resume.summary.trim() && !resume.sections.some(section=>section.items?.length || section.text?.trim()))
      throw Error("Add a summary, experience or skills in Edit before tailoring your résumé.");
  }else{
    const data=await projectRequest(source.slice("project:".length));
    base=migrateResume(data.document);
    cvText=data.cv || base.sourceCv || "";
  }
  const reviewed=restoreLengthChanges(markEntries(structuredClone(base)));
  const candidate=retargetResume(reviewed,jobText,{sourceCv:cvText,targetTitle:selectedTitle,
    jobTitle:$("build-job").dataset.importedTitle || ""});
  const posting=$("build-job").dataset;
  const samePosting=sameJobText(base.builtFor,jobText);
  candidate.postingCompany=posting.importedText===jobText ? posting.importedCompany || "" : samePosting ? base.postingCompany || "" : "";
  candidate.postingLocation=posting.importedText===jobText ? posting.importedLocation || "" : samePosting ? base.postingLocation || "" : "";
  const settings=candidate.settings;
  applyStyleChoices(settings,resume.settings);
  if(!settings.paperSelected && !settings.marketCountry && accountCountry)settings.paper=marketProfile.paper;
  settings.marketCountry ||= accountCountry;
  settings.minSize ||= 10;
  if(choice!=="auto")settings.pages=Number(choice);
  return {candidate,reviewed,cvText};
}

// Both editors use the same enhancement, translation, page fitting, project and ATS flow.
async function buildFromSource() {
  const status=$("build-status"), source=$("build-source").value;
  if(source==="cv" && pendingUpload)await pendingUpload;
  const jobText=$("build-job").value.trim(), choice=$("build-pages").value;
  const selectedTitle=$("build-title").value.trim(), selectedLayout=$("build-layout").value;
  const language=outputLanguage.read();
  if(jobText.length<40)throw Error("Paste the job description or get it from a job link.");
  const previous=structuredClone(resume), previousProject=activeProject;
  const sameJob=!source.startsWith("project:") && sameJobText(resume.builtFor,jobText);
  const prepare=source==="cv" ? prepareUpload : prepareExisting;
  const {candidate:prepared,reviewed,cvText,mapping,selectedName}=await prepare({source,jobText,choice,selectedTitle,selectedLayout});
  let candidate=prepared;
  if(marketProfile.privateFields){
    if(candidate.settings.portrait || (omittedMarketPhoto && uploadPortrait===""))candidate.marketWarnings=[...(candidate.marketWarnings || []),"The photo was omitted for this market."];
    delete candidate.settings.portrait;
  }
  const addMarketNote=(title,body)=>{
    if(!body || candidate.sections.some(section=>section.type==="custom" && section.title===title))return;
    candidate.sections.push({...newSection("custom",title),text:body});
  };
  if(marketProfile.referees && $("include-referees").checked)addMarketNote("Referees","Available on request");
  if(marketProfile.workRights && $("work-rights").value.trim()){
    const existing=candidate.sections.find(section=>section.type==="custom" && section.title==="Work rights");
    if(existing)existing.text=$("work-rights").value.trim();
    else candidate.sections.unshift({...newSection("custom","Work rights"),text:$("work-rights").value.trim()});
  }
  if(marketProfile.signature && $("market-birth-date").value){
    const date=new Date($("market-birth-date").value+"T12:00:00Z");
    addMarketNote("Geburtsdatum",new Intl.DateTimeFormat("de-DE",{dateStyle:"medium",timeZone:"UTC"}).format(date));
  }
  if(marketProfile.signature && $("include-signature").checked)addMarketNote("Ort, Datum","____________________    Unterschrift: ____________________");
  if(marketProfile.consent)addMarketNote("Recruitment data consent",$("consent-clause").value.trim());
  candidate.layoutChoice = $("build-layout").value;
  if ($("build-layout").value !== "auto"){
    candidate.settings=layoutSettings(candidate.settings,candidate.template,candidate.layoutChoice);
    candidate.template=candidate.layoutChoice;
  }
  candidate.sourceCv=cvText;
  stagedImport=candidate;renderPreview();
  const aiSummary = await enhanceBuild(candidate, jobText, status, choice, null, reviewed?.summary || "");
  const tunedBeforeTranslation=isAgentTuned(candidate,jobText);
  let translationWarning="";
  try{await translateDoc(candidate,language,body=>askAi(body,AbortSignal.timeout(draftAttemptTimeoutMs)));}catch{translationWarning="Translation was unavailable. The source language was kept.";}
  status.textContent = "Fitting the résumé and checking its printed pages…";
  // An AI retry must not consume the time needed to check the actual PDF.
  const length=await fitBuildLength(candidate,jobText,choice,false,performance.now()+8000)
    .catch(()=>({doc:candidate,pages:candidate.settings.pages}));
  candidate = length.doc;
  if (tunedBeforeTranslation) markAgentTuned(candidate, jobText);
  const uploadChanged=source==="cv" && (selectedName!==$("build-name").value.trim() || cvText!==$("cv-text").value.trim());
  if (uploadChanged || source!==$("build-source").value || selectedTitle!==$("build-title").value.trim() ||
      selectedLayout!==$("build-layout").value || language!==$("output-language").value ||
      choice!==$("build-pages").value || jobText!==$("build-job").value.trim())
    throw Error("Your inputs changed during generation. Build again to apply the new choices.");
  if (!$("output-language").value && !$("build-title").value.trim() && reviewed)
    rememberAtsWording(reviewed,candidate,jobText,cvText,{headlineOnly:true});
  reviewBase=structuredClone(reviewed); reviewResult=structuredClone(candidate);
  clearTimeout(projectTimer);
  selectProject("");
  stagedImport=null;
  resume = candidate;
  // Keep the job and the original CV with the resume, so the ATS check can score and fix it after a reload.
  resume.atsJob = jobText;
  // The job this résumé was built for. Unlike atsJob it does not follow the job box as a new description is typed.
  resume.builtFor = jobText;
  resume.sourceCv = cvText;
  if(source!=="cv"){
    $("cv-text").value=cvText;
    imported.reset();
  }
  if(!enhanceMode){
    $("build-source").value="current";
    showBuildSource();
  }
  $("source-match").textContent="";
  $("job").value = jobText;
  $("ats-job-field").open=false;
  resume.sampleSeen = true;
  showSample(false);
  rebuildAll();
  renderPreview();

  const layoutName = layoutNameFor(candidate.template);
  const match=displayedAtsReport(resume,jobText,{sourceCv:cvText,measuredPages:measured});
  const missing=match.missing.map(k=>originalCase(k.term,jobText));
  const resultRows=[h("h3",{},"Résumé built"),h("p",{},h("span",{id:"built-pages"},length.pages+" page"+(length.pages===1?"":"s"))," · ",h("span",{id:"built-template"},layoutName)," · ATS match ",h("span",{id:"build-match-score"},match.score+"%"))];
  if(match.score<60 && candidate.sourceLanguage && candidate.postingLanguage && candidate.sourceLanguage!==candidate.postingLanguage)resultRows.push(h("p",{},"Low match across document languages. This role may be a weak fit. Review the requirements and consider a résumé in the posting’s language."));
  if(candidate.settings.preferredPages===1 && length.pages>1)resultRows.push(h("p",{},"One page is preferred for this market and experience level. This version uses more space to keep text readable at 10 pt or above."));
  for(const warning of candidate.marketWarnings || [])resultRows.push(h("p",{},warning));
  if(aiSummary)resultRows.push(h("p",{},aiSummary));
  if(translationWarning)resultRows.push(h("p",{},translationWarning));
  const retries=h("div");resultRows.push(retries);
  renderBuildRetries(retries,jobText,choice);
  if(mapping)resultRows.push(h("p",{},mapping));
  resultRows.push(h("p",{id:"build-missing",hidden:!missing.length},"Missing posting terms: "+missing.join(", ")+". Add only terms you can support."));
  $("change-review").open=enhanceMode;

  atsBefore = previous;
  atsBeforeProject = previousProject;
  $("ats-undo").hidden = false;
  // A résumé built for a job description becomes a project for that job. Rebuilding for the same job updates the
  // open project instead of adding a numbered copy.
  const saved = await saveForJob(resume.personal.headline || "Résumé", sameJob ? previousProject : "");
  // saveForJob assigns the project after the first render. Bind the number
  // inputs to that project now so an unrelated edit cannot discard an answer.
  renderNumbers();
  if(saved.name)void saver.flush();
  if(saved.name)resultRows.push(h("p",{},(saved.updated?"Updated project “":"Saved as project “")+saved.name+"”."));
  else resultRows.push(h("p",{},"Your draft is ready. Open Projects to save a named copy."));
  // Keep the live inputs inside ATS & Review. Link to the same controls
  // from the build result instead of leaving an empty review panel.
  if(bulletsMissingNumbers(resume).length){
    resultRows.push(button("Add numbers to your bullets",()=>{
      editorNav.select("review");
      $("ats-panel").open=true;
      const fold=$("numbers-list").closest("details");
      fold.open=true;
      fold.scrollIntoView({block:"nearest"});
      $("numbers-list").querySelector("input")?.focus();
    }));
  }
  status.classList.add("build-result");
  status.replaceChildren(...resultRows);
  $("build-next").hidden=false;
  if(referral && saved.name && !isBlank(resume))$("build-next").after(referral);
  if(!enhanceMode){
    $("build-options").open=false;
    $("build-next").scrollIntoView({block:"nearest"});
  }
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

// The quick posting editor and Set up must invalidate the same title, preview and score.
$("job").oninput = () => {
  $("build-job").value=$("job").value;
  $("build-job").oninput();
};

const buildPanel = $("build").closest("details");
function toggleToolbarMenu(button,open) {
  button.setAttribute("aria-expanded",String(open));
  $(button.getAttribute("aria-controls")).hidden=!open;
}
const toolbarMenus=["download-menu","adjust-menu"].map($);
for(const button of toolbarMenus){
  const menu=$(button.getAttribute("aria-controls"));
  button.onclick=()=>{
    const open=menu.hidden;
    toolbarMenus.forEach(other=>toggleToolbarMenu(other,false));
    toggleToolbarMenu(button,open);
  };
  document.addEventListener("click",event=>{
    if(!button.parentElement.contains(event.target))toggleToolbarMenu(button,false);
  });
  button.parentElement.addEventListener("keydown",event=>{
    if(event.key!=="Escape" || menu.hidden)return;
    toggleToolbarMenu(button,false);
    button.focus();
  });
}
$("show-projects").onclick=()=>$("projects-drawer").showModal();
$("close-projects").onclick=()=>$("projects-drawer").close();

function setupEditorNavigation() {
  const nav=$("enhance-editor-nav"), pane=nav.parentElement;
  const groups={
    setup:[
      ["manual","Template and style","Template, font, type size and page settings"],
      enhanceMode ? ["build-panel","CV and job posting","Upload your résumé and tailor it to a role"]
        : ["build-panel","Tailor to a job","Use your current résumé and a job posting"]
    ],
    edit:[
      ["contact-panel","Contact details","Name, headline and links"],
      ["summary-panel","Professional summary","Edit your introduction"],
      ["sections-panel","Résumé sections","Edit entries, reorder blocks and control visibility"]
    ],
    review:[
      ["ats-panel","ATS match","Check your score and tailor your résumé"],
      ["checks-panel","Résumé checks","Review content and formatting"],
      ["files-panel","Files and backups","Plain text download and JSON import or export"]
    ]
  };
  const controls=editorNavigation(nav,groups,h);
  const build=$("build-panel");
  if(!enhanceMode)$("editor-tab-setup").addEventListener("click",()=>{showSourceMatch();showDetectedTitle();});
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
  const extra=h("details",{class:"review-fold",id:"build-options"},h("summary",{},"Build options"));
  for(const node of [build.querySelector('label[for="build-source"]'),$("build-source"),$("build-source-hint"),
    layout,preferences,$("length-hint"),build.querySelector('label[for="build-title"]'),$("build-title"),
    build.querySelector('label[for="build-name"]'),$("build-name"),$("build-ai").closest("label"),$("market-extras")])extra.append(node);
  $("build").parentElement.after(extra);
  if(enhanceMode){
    $("cv-inputs").after(layout);
    $("preview-layout").hidden=false;
  }
  if(!enhanceMode){
    const tailor=h("button",{type:"button",id:"tailor-draft"},"Tailor to a job");
    $("editor-tools-edit").append(tailor);
    tailor.onclick=()=>{
      $("build-source").value="current";
      showBuildSource();
      controls.select("setup",{fromTabs:true});
      build.open=true;
      $("build-job").focus({preventScroll:true});
    };
  }
  $("review-built-resume").onclick=()=>{
    controls.select("review",{fromTabs:true});
    $("ats-panel").open=true;
    $("ats-job-field").open=false;
    $("ats-panel").querySelector("summary").focus({preventScroll:true});
  };

  const ats=$("ats-panel");
  const breakdown=h("details",{class:"review-fold"},h("summary",{},"Score breakdown"));
  $("ats-breakdown").before(breakdown);
  breakdown.append($("ats-explanation"),$("ats-breakdown"),$("match"),$("ats-terms"),$("ats-fixes"),$("match-evidence").closest("details"));
  for (const section of ats.querySelectorAll(".ai-rewrite")) {
    const title=section.querySelector("h3");
    const fold=h("details",{class:"review-fold"},h("summary",{},title.textContent));
    section.before(fold);
    fold.append(section);
    title.classList.add("editor-sr-only");
  }

  $("edit-built-resume").onclick=()=>$("arrange").click();
  $("edit-built-headline").onclick=()=>{
    controls.select("edit");
    $("contact-panel").open=true;
    $("resume-headline").focus();
  };
  return controls;
}

for (const link of document.querySelectorAll(".tabs a")) {
  if (link.getAttribute("href") === (enhanceMode ? "/enhance-cv" : "/resume-builder")) link.setAttribute("aria-current", "page");
  else link.removeAttribute("aria-current");
}
if (enhanceMode) {
  document.title = "Enhance CV | One Platform";
  $("ats-job-field").hidden = true;
}
function startEditor() {
  $("build-source").value=defaultSource;
  showBuildSource();
  $("ats-panel").open=true;
  buildPanel.open=true;
  $("ats-job-field").open=!enhanceMode && jobText().length<40;
  if(enhanceMode)editorNav.select("setup");
  else {
    editorNav.select("edit");
    $("contact-panel").open=true;
  }
}
startEditor();

function rebuildAll() {
  referral?.remove();
  clearKeywordPreview();
  stagedImport=null;
  aiProposals=[];
  renderAiReview();
  $("ai-rewrite-status").textContent="";
  atsKeywordListKey="";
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
  $("edit-built-resume").hidden=$("edit-built-headline").hidden=isBlank(resume);
  $("build-next").hidden=!resume.builtFor;
  if(!enhanceMode){
    // A draft can be used for interview prep even before a job is attached.
    const actions=resume.builtFor ? $("build-next") : document.querySelector(".resume-toolbar");
    actions.append($("prep-from-resume"));
  }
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
if (guideModule) {
  const {createResumeGuide} = await guideModule;
  guide=createResumeGuide({h,navigation:editorNav,current:()=>resume,templates:RESUME_TEMPLATES,referral,
    choose:selectLayout,types:SECTION_TYPES,storageKey,hasJob:()=>jobText().length>=40,
    thumbnail:id=>renderResumeHtml({...exampleResume,template:id}),
    add:type=>{$("new-type").value=type;$("add-section").click();}
  });
  // Project and job handoffs have their own entry point in the full editor.
  if (!restoringStudio && !new URLSearchParams(location.search).has("posting")) guide.open();
}
async function projectRequest(name,options={}) {
  const url = "/api/resume-projects" + (name ? "?" + new URLSearchParams({name}) : "");
  const request=async()=>{
    const response=await workspaceFetch(url,{...options,headers:{...options.headers,...(storageKey?{"X-Workspace-Account":storageKey}:{})}});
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
  $("build-name").hidden=document.querySelector('label[for="build-name"]').hidden=!fromCv;
  $("length-hint").textContent=fromCv ? "Your original CV stays available when you rebuild." : "Automatic fits your content to one or two pages.";
  showSourceMatch();
  showDetectedTitle();
  $("build").textContent = fromCv ? "Build resume" : "Tailor this résumé to the job";
  $("build-source-hint").textContent = fromCv ? "Builds a new résumé from your CV for this job."
    : source === "current" ? "Keeps your current résumé and its edits, and tailors it to this job description."
    : "Opens “" + source.slice("project:".length) + "” and tailors a copy to this job description. The saved project is not changed until you save.";
}
$("build-source").onchange = () => {
  stagedImport=null;
  bindStyle();renderCertificates();
  syncLayoutControls();
  showBuildSource();
  discardKeywordDraft();
  renderPreview();
  renderMatch();
  renderAts();
};

const projectStatus = message => {
  $("project-status").textContent = message;
  if(!$("projects-drawer").open)$("notice").textContent=message;
};

// What a project stores: the résumé, the CV it came from and the job description it was tailored to.
function projectPayload() {
  return {...projectExtras, status: $("app-status").value, appliedOn: $("app-date").value, document: resume, cv: stagedImport ? resume.sourceCv || "" : sourceCv(),
    job: jobText() || String(resume.builtFor || ""), title: $("build-title").value===$("build-title").dataset.suggested?"":$("build-title").value,
    layout: resume.layoutChoice || "auto", pages: stagedImport ? resume.lengthChoice || "auto" : $("build-pages").value, matchJob: $("job").value};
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

async function openProjectCover() {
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
  location.href = "/cover-letter?" + new URLSearchParams({project:name,workspace:"1",from:"resume"});
}
$("cover-from-project").onclick=$("build-cover").onclick=()=>openProjectCover();
document.querySelector('.op-header a[href="/cover-letter"]')?.addEventListener("click",event=>{
  if(event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !activeProject || !resume.builtFor)return;
  event.preventDefault();
  openProjectCover();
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
    $("cv-text").value = data.cv || resume.sourceCv || "";
    if(!resume.sourceCv && data.cv)resume.sourceCv=data.cv;
    $("build-source").value=defaultSource;
    $("build-status").replaceChildren();
    atsBefore=atsBeforeProject=null;
    $("ats-undo").hidden=true;
    $("build-name").value=resume.personal.name || ""; imported.reset();
    showBuildSource();
    const posting=projectPosting(data);
    $("job-url").value=posting.url;
    $("build-job").value = fromJobSearch?posting.description:data.job || data.matchJob || posting.description;
    $("build-job").oninput();
    showListingTitle(posting.title,fromJobSearch?"":data.title);
    resume.layoutChoice = data.layout || resume.layoutChoice || "auto";
    $("build-pages").value = data.pages || "auto";
    $("job").value = $("build-job").value;
    resume.sampleSeen = true;
    showSample(fromJobSearch && !resume.builtFor && isBlank(resume));
    detailChanges = [];
    $("undo-detail").hidden = true;
    rebuildAll();
  
    projectStatus("Project opened.");
    $("projects-drawer").close();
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
    const response=await workspaceFetch(versionsUrl(""));
    if(!response.ok) throw Error("Could not load versions.");
    const {versions}=await response.json();
    if(name!==activeProject) return;
    async function restore(id) {
      if(name!==activeProject || !confirm("Restore this version as the working résumé?")) return;
      try {
        const response=await workspaceFetch(versionsUrl(id));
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
    showListingTitle(posting.title);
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
    $("build-title").placeholder = documentJobTitle(input.job) || "Optional title override";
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

const requestedTemplate = new URLSearchParams(location.search).get("template");
if (RESUME_TEMPLATES.some(t=>t.id===requestedTemplate)) openPicker(requestedTemplate);
