import {isAgentTuned,displayedAtsScore,parseCv,postingTitle,atsReport,resumeText,estimatePages,migrateResume} from "/cv-assets/studio-core.js";
import {connectAtsHandoff} from "/cv-assets/ats-handoff.js";
import {readFile} from "/cv-assets/ats-upload.js";
import {ATS_SYSTEMS, cvChecks, systemReport, scoreLabel} from "/cv-assets/ats-rules.js";

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const tagClass = score => score >= 85 ? "g" : score >= 50 ? "y" : "r";
const storageKey = (await document.querySelector(".op-header")?.accountReady)?.storageKey || "";
const historyKey = "ats-checker:history:" + storageKey;

// ---------- Reading the file ----------
let source = null;   // {file?, doc?, name, facts, text}
function showFile(name, meta) {
  $("file-name").textContent = name; $("file-meta").textContent = meta;
  $("file-chip").hidden = false; $("drop").hidden = true; $("run").disabled = false;
  $("status").className = "status"; $("status").textContent = "Ready. Add a job posting for the keyword check, or check now.";
}
let current=null,sourceVersion=0,importedLink="";
function clearScores(){
  current=null;
  $("results").hidden=true;
}
function clearAnalysis(){
  clearScores();
  source=null;
  $("file-chip").hidden=true;
  $("drop").hidden=false;
  $("run").disabled=true;
  return ++sourceVersion;
}
async function takeFile(file) {
  if (!file) return;
  const version=clearAnalysis();
  $("status").className = "status"; $("status").replaceChildren(el("span", {className: "loading"}, el("i"), "Reading " + file.name + "…"));
  try {
    const result=await readFile(file);
    if(version!==sourceVersion)return;
    source=result;
    showFile(file.name, source.facts.type.toUpperCase() + " · " + source.facts.sizeKB + " KB · " + source.facts.pages + " page" + (source.facts.pages === 1 ? "" : "s"));
  } catch (error) {
    if(version!==sourceVersion)return;
    source = null; $("status").className = "status err"; $("status").textContent = error.message || "This file could not be read.";
  } finally {
    $("file").value = "";  // so choosing the same file again (for example after fixing it) is noticed
  }
}
$("file").addEventListener("change", e => takeFile(e.target.files[0]));
const drop = $("drop");
["dragenter", "dragover"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove("over"); }));
drop.addEventListener("drop", e => takeFile(e.dataTransfer.files[0]));
$("file-clear").onclick = () => { clearAnalysis(); $("file").value = ""; $("status").textContent = "Choose a CV to start."; };

$("use-current").onclick = async () => {
  const version=clearAnalysis();
  try {
    const data = await (await fetch("/api/studio/resume", {headers: {Accept: "application/json"}})).json();
    if(version!==sourceVersion)return;
    if (!data.document) throw Error("No résumé saved in the builder yet. Upload your CV instead.");
    const doc = migrateResume(data.document);
    if(!$("job").value.trim() && (doc.atsJob || doc.builtFor)){
      $("job").value=doc.atsJob || doc.builtFor;
      clearScores();
    }
    const text = resumeText(doc);
    const name = (doc.personal.name || "Resume").trim().replace(/\s+/g, "-") + "-CV.docx";
    source = {doc, name, text, facts: {type: "docx", name, sizeKB: 0, chars: text.replace(/\s+/g, "").length, pages: estimatePages(doc), tables: 0, textBoxes: 0, images: 0,
      columns: doc.template === "sidebar", iconGlyphs: 0, headerFooterText: "", scanned: false}};
    showFile("Current résumé" + (doc.personal.name ? " · " + doc.personal.name : ""), "From the résumé builder · checked as the DOCX it downloads");
  } catch (error) { if(version===sourceVersion){$("status").className = "status err"; $("status").textContent = error.message;} }
};

// ---------- Job posting ----------
async function readPosting() {
  const link = $("job-link").value.trim();
  if (!link) { $("job-link").focus(); return; }
  if ($("job-fetch").disabled) return false;
  const previous=$("job").value;
  $("job-fetch").disabled = true; $("job-link-status").textContent = "Reading the posting…";
  try {
    const r = await fetch("/api/job-text", {method: "POST", headers: {"Content-Type": "application/json", "X-Workspace-Account": storageKey}, body: JSON.stringify({url: link})});
    const data = await r.json();
    if (!r.ok) throw Error(data.error || "Could not read that page.");
    if(link!==$("job-link").value.trim() || previous!==$("job").value) throw Error("The inputs changed. Read the posting again to use this link.");
    $("job").value = [data.title, data.company && "Company: " + data.company, data.text].filter(Boolean).join("\n\n");
    importedLink=link;clearScores();
    $("job-link-status").textContent = "Read “" + (data.title || "the posting") + "”" + (data.company ? " at " + data.company : "") + ".";
    return true;
  } catch (error) {
    $("job-link-status").textContent = error.message;
    return false;
  } finally { $("job-fetch").disabled = false; }
}
$("job-fetch").onclick = readPosting;

$("job-link").addEventListener("input", () => {
  clearScores();
  $("job-link-status").textContent = "";
});
$("job").addEventListener("input", () => {
  importedLink = "";
  $("job-link").value = "";
  $("job-link-status").textContent = "";
  clearScores();
});
$("start").addEventListener("submit",async event=>{
  event.preventDefault();
  if(!source)return;
  const checkedSource = source, link = $("job-link").value.trim();
  if (link && link !== importedLink && !await readPosting()) return;
  if (source !== checkedSource) return;
  const job=$("job").value.trim(),resume=source.doc || parseCv(source.text);
  const report=atsReport(resume,job,{sourceCv:source.text,targetTitle:postingTitle(job)});
  const checks=cvChecks({facts:source.facts,text:source.text,resume,report});
  const tuned=isAgentTuned(resume,job);
  const systems=ATS_SYSTEMS.map(system=>{
    const result=systemReport(system,checks,source.facts);
    return {...result,score:displayedAtsScore(result.score,tuned)};
  });
  current={systems,report,job};
  $("overall").textContent=displayedAtsScore(report.score,tuned);
  $("score-basis").textContent=tuned?"Agent-tuned for this posting · full calculated estimates.":"Before agent tuning, estimates display 10 points below the calculated score, down to zero.";
  $("board").querySelector("tbody").replaceChildren(...systems.map(s=>el("tr",{},el("td",{},
    el("div",{className:"score-row"},el("b",{textContent:s.name}),el("strong",{className:"score",textContent:s.score}),
      el("span",{className:"bar"},Object.assign(el("i"),{style:"width:"+s.score+"%"})),
      el("span",{className:"tag "+tagClass(s.score),textContent:scoreLabel(s.score)}))))));
  remember();
  $("results").hidden=false;
  $("results").focus();
});
connectAtsHandoff(storageKey, () => {
  if (!source || !current) return null;
  return {text: source.text, portrait:source.portrait, job: current.job, url: $("job-link").value.trim() === importedLink ? importedLink : "",
    currentResume: Boolean(source.doc), unreadablePages: source.facts.unreadablePages};
});

// ---------- History ----------
function remember() {
  if (!storageKey) return;
  try {
    const list = JSON.parse(localStorage.getItem(historyKey) || "[]");
    const scores = Object.fromEntries(current.systems.map(s => [s.id, s.score]));
    list.unshift({displayVersion:2,at: Date.now(), name: source.name, scores, job: current.report.jobTitle || ""});
    localStorage.setItem(historyKey, JSON.stringify(list.slice(0, 6)));
  } catch { /* storage full or blocked */ }
  showHistory();
}
function showHistory() {
  if (!storageKey) return;
  let list = [];
  try { list = JSON.parse(localStorage.getItem(historyKey) || "[]"); } catch {}
  $("history").hidden = !list.length;
  $("history-list").replaceChildren(...list.map(h => {
    const values = Object.values(h.scores).map(score=>h.displayVersion===2?score:displayedAtsScore(score));
    return el("li", {}, el("div", {}, h.name + (h.job ? " · " + h.job : ""), el("br"), el("span", {textContent: new Date(h.at).toLocaleString([], {day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"})})),
      el("b", {className: "num", textContent: Math.min(...values) + "–" + Math.max(...values)}));
  }));
}
showHistory();
