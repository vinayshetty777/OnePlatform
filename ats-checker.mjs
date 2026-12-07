// ATS checker page: reads the CV in the browser, inspects the file for things parsers trip over (tables, columns, text
// boxes, headers, images, icon fonts, scanned pages), parses it the way the résumé builder does, and scores it for
// each applicant tracking system with the rules in ats-rules.js. "Make an ATS-ready version" rebuilds it as a clean
// DOCX with the fixes the CV itself supports.
import {parseCv, postingTitle, atsReport, atsFixes, atsManualSuggestions, resumeDocxCentred, centredBlocks, resumeText, estimatePages, migrateResume, newSection, SECTION_TYPES} from "/cv-assets/studio-core.js";
import {resumePdf} from "/cv-assets/resume-pdf.js";
import {extractCvText} from "/cv-assets/studio-ui.js";
import {ATS_SYSTEMS, cvChecks, systemReport, scoreLabel, parsePreview} from "/cv-assets/ats-rules.js";

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const tagClass = score => score >= 85 ? "g" : score >= 50 ? "y" : "r";
const storageKey = (await document.querySelector(".op-header")?.accountReady)?.storageKey || "";
const historyKey = "ats-checker:history:" + storageKey;

// The shared menu stays at the top of the window; the sticky side panel sits below it.
const menu = document.querySelector(".op-header");
const measure = () => document.documentElement.style.setProperty("--menu-h", (menu && getComputedStyle(menu).position !== "static" ? menu.offsetHeight : 0) + "px");
measure(); addEventListener("resize", measure);

// ---------- Reading the file ----------
let source = null;   // {file?, doc?, name, facts, text}
const privateUse = /[\uE000-\uF8FF]/g;  // icon fonts (Font Awesome and similar) put their symbols here

async function inspectDocx(file) {
  const {unzipSync, strFromU8} = await import("/cv-assets/zip.js");
  const parts = unzipSync(new Uint8Array(await file.arrayBuffer()), {filter: e => /^word\/(?:document|header\d*|footer\d*)\.xml$/.test(e.name) && e.originalSize <= 4 * 1024 * 1024});
  const body = parts["word/document.xml"] ? strFromU8(parts["word/document.xml"]) : "";
  const textOf = xml => (xml.match(/<w:t[^>]*>[^<]*<\/w:t>/g) || []).map(t => t.replace(/<[^>]+>/g, "")).join(" ");
  const headerFooterText = Object.entries(parts).filter(([n]) => /header|footer/.test(n)).map(([, d]) => textOf(strFromU8(d))).join(" ");
  // Layout tables are a problem; a one-row, one-cell "table" used for a line is still counted, as parsers trip on it too.
  return {tables: (body.match(/<w:tbl>/g) || []).length, textBoxes: (body.match(/<w:txbxContent/g) || []).length,
    images: (body.match(/<w:drawing>|<w:pict>/g) || []).length, columns: /<w:cols [^>]*w:num="[2-9]"/.test(body),
    iconGlyphs: (textOf(body).match(privateUse) || []).length + (body.match(/<w:sym /g) || []).length, headerFooterText, pages: 0};
}

async function inspectPdf(file) {
  const pdfjs = await import("/cv-assets/pdf.js");
  pdfjs.GlobalWorkerOptions.workerSrc = "/cv-assets/pdf-worker.js";
  const task = pdfjs.getDocument({data: await file.arrayBuffer(), isEvalSupported: false, useWasm: false});
  try {
    const pdf = await task.promise;
    let images = 0, iconGlyphs = 0, splitLines = 0, lines = 0, chars = 0;
    for (let i = 1; i <= Math.min(pdf.numPages, 4); i++) {
      const page = await pdf.getPage(i);
      const width = page.getViewport({scale: 1}).width;
      const {items} = await page.getTextContent();
      chars += items.reduce((s, it) => s + (it.str || "").trim().length, 0);
      iconGlyphs += items.reduce((s, it) => s + ((it.str || "").match(privateUse) || []).length, 0);
      // Two columns: many text lines that have words starting in both the left and the right half, with a wide gap.
      const rows = new Map();
      for (const it of items) {
        if (!(it.str || "").trim()) continue;
        const y = Math.round(it.transform[5] / 3);
        (rows.get(y) || rows.set(y, []).get(y)).push({x: it.transform[4], end: it.transform[4] + (it.width || 0)});
      }
      // A second column shows as rows whose text starts well in from the left margin, or as rows with a wide gap in the
      // middle. Right-aligned dates (a gap, then text near the right edge) are normal in one column and not counted.
      const margin = Math.min(...[...rows.values()].map(row => Math.min(...row.map(r => r.x))));
      for (const row of rows.values()) {
        lines++;
        row.sort((a, b) => a.x - b.x);
        if (row[0].x > margin + width * 0.22 && row[0].x < width * 0.7) { splitLines++; continue; }
        for (let k = 1; k < row.length; k++) {
          const gap = row[k].x - Math.max(...row.slice(0, k).map(r => r.end));
          if (gap > width * 0.06 && row[k].x > width * 0.22 && row[k].x < width * 0.7) { splitLines++; break; }
        }
      }
      const ops = await page.getOperatorList();
      images += ops.fnArray.filter(fn => fn === pdfjs.OPS.paintImageXObject || fn === pdfjs.OPS.paintInlineImageXObject).length;
    }
    // Contact rows ("email | phone | city") split across the page too, so a few split lines are normal.
    return {pages: pdf.numPages, images, iconGlyphs, columns: lines > 10 && splitLines >= 8 && splitLines / lines > 0.3,
      tables: 0, textBoxes: 0, headerFooterText: "", scanned: chars / pdf.numPages < 150 && images > 0};
  } finally { await task.destroy(); }
}

async function readFile(file) {
  const text = await extractCvText(file);
  const type = /\.pdf$/i.test(file.name) ? "pdf" : /\.docx$/i.test(file.name) ? "docx" : "txt";
  const extra = type === "docx" ? await inspectDocx(file) : type === "pdf" ? await inspectPdf(file) : {tables: 0, textBoxes: 0, images: 0, columns: false, iconGlyphs: 0, headerFooterText: "", pages: 0};
  const facts = {type, name: file.name, sizeKB: Math.round(file.size / 1024), chars: text.replace(/\s+/g, "").length, scanned: false, ...extra};
  // DOCX and TXT have no fixed pages: estimate from the parsed CV.
  if (!facts.pages) facts.pages = estimatePages(parseCv(text));
  return {file, name: file.name, facts, text};
}

function showFile(name, meta) {
  $("file-name").textContent = name; $("file-meta").textContent = meta;
  $("file-chip").hidden = false; $("drop").hidden = true; $("run").disabled = false;
  $("status").className = "status"; $("status").textContent = "Ready. Add a job posting for the keyword check, or check now.";
}
let sourceVersion=0;
function clearAnalysis(){
  clearTimeout(rescoreTimer);
  current=null;
  source=null;
  $("results").hidden=$("after").hidden=true;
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
    const text = resumeText(doc);
    const name = (doc.personal.name || "Resume").trim().replace(/\s+/g, "-") + "-CV.docx";
    source = {doc, name, text, facts: {type: "docx", name, sizeKB: 0, chars: text.replace(/\s+/g, "").length, pages: estimatePages(doc), tables: 0, textBoxes: 0, images: 0,
      columns: doc.template === "sidebar", iconGlyphs: 0, headerFooterText: "", scanned: false}};
    showFile("Current résumé" + (doc.personal.name ? " · " + doc.personal.name : ""), "From the résumé builder · checked as the DOCX it downloads");
  } catch (error) { $("status").className = "status err"; $("status").textContent = error.message; }
};

// ---------- Job posting ----------
$("job-fetch").onclick = async () => {
  const link = $("job-link").value.trim();
  if (!link) { $("job-link").focus(); return; }
  const previous=$("job").value, previousTitle=$("target-title").value;
  $("job-fetch").disabled = true; $("job-link-status").textContent = "Reading the posting…";
  try {
    const r = await fetch("/api/job-text", {method: "POST", headers: {"Content-Type": "application/json", "X-Workspace-Account": storageKey}, body: JSON.stringify({url: link})});
    const data = await r.json();
    if (!r.ok) throw Error(data.error || "Could not read that page.");
    if(link!==$("job-link").value.trim() || previous!==$("job").value || previousTitle!==$("target-title").value) throw Error("The inputs changed. Read the posting again to use this link.");
    $("job").value = [data.title, data.company && "Company: " + data.company, data.text].filter(Boolean).join("\n\n");
    updatePosting(postingTitle(data.text,data.title));
    $("job-link-status").textContent = "Read “" + (data.title || "the posting") + "”" + (data.company ? " at " + data.company : "") + ".";
  } catch (error) { $("job-link-status").textContent = error.message; }
  $("job-fetch").disabled = false;
};

// ---------- Checking ----------
function updatePosting(title){
  $("target-title").value=title;
  if (!current || $("results").hidden) return;
  current.job = $("job").value.trim();
  current.added.clear();
  seenFixes=new Set();chosenFixes=null;
  renderFixOptions();
  rescore();
}
$("job").addEventListener("input",()=>updatePosting(postingTitle($("job").value)));
$("target-title").addEventListener("input",()=>{if(current)rescore();});
let current = null;   // {resume, report, checks, systems, selected, added:Set}
function analyse(text, facts, job, doc = null) {
  const resume = doc || parseCv(text);
  const report = atsReport(resume, job, {sourceCv: text,targetTitle:$("target-title").value});
  const checks = cvChecks({facts, text, resume, report});
  const systems = ATS_SYSTEMS.map(s => systemReport(s, checks, facts));
  return {resume, report, checks, systems};
}

$("start").addEventListener("submit", e => {
  e.preventDefault();
  if (!source) return;
  const job = $("job").value.trim();
  // Checking the same CV again (for example after adding a job description) keeps the corrections made in the review.
  const same = current && current.source === source;
  const doc = same ? current.resume : source.doc ? JSON.parse(JSON.stringify(source.doc)) : null;
  current = {...analyse(source.text, source.facts, job, doc), selected: current?.selected || "workday", added: same ? current.added : new Set(), job, source};
  current.resume = same ? current.resume : JSON.parse(JSON.stringify(current.resume));  // edited in the review step
  if (!same) { chosenFixes = null; seenFixes = new Set(); }
  renderResults();
  renderReview();
  renderFixOptions();
  remember();
  $("after").hidden = true;
  $("results").hidden = false;
  $("results").scrollIntoView({behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"});
});

function renderResults() {
  const {systems, report} = current;
  const sorted = [...systems].sort((a, b) => b.score - a.score);
  const best = sorted[0], worst = sorted.at(-1);
  $("summary").textContent = best.score - worst.score <= 5
    ? "Your CV reads about the same in every system (" + worst.score + "–" + best.score + ")." + (report.hasJob ? "" : " Add a job description to include keywords.")
    : "Best in " + best.name + " (" + best.score + "), weakest in " + worst.name + " (" + worst.score + "). Click a system to see why." + (report.hasJob ? "" : " Add a job description to include keywords.");
  $("board").querySelector("tbody").replaceChildren(...systems.map(s => {
    const b = el("button", {type: "button"},
      el("span", {className: "sys"}, el("b", {textContent: s.name}), el("small", {textContent: s.used})),
      el("span", {className: "score", textContent: s.score}),
      Object.assign(el("span", {className: "bar"}, Object.assign(el("i"), {style: "width:" + s.score + "%"})), {}),
      el("span", {className: "tag " + tagClass(s.score), textContent: scoreLabel(s.score)}));
    b.setAttribute("aria-label", s.name + ": " + s.score + " out of 100, " + scoreLabel(s.score));
    b.onclick = () => { current.selected = s.id; renderResults(); document.querySelector("#board tr.on button")?.focus(); };
    return el("tr", {className: s.id === current.selected ? "on" : ""}, el("td", {}, b));
  }));
  renderDetail(systems.find(s => s.id === current.selected));
  renderPreview();
  renderKeywords();
}

function renderDetail(s) {
  $("d-score").textContent = s.score;
  $("d-label").textContent = scoreLabel(s.score); $("d-label").className = "tag " + tagClass(s.score);
  $("d-name").textContent = s.name + (s.region ? " · " + s.region : "");
  $("d-notes").replaceChildren(...s.notes.map(n => el("li", {textContent: n})));
  const first = s.problems.slice(0, 4);
  $("d-first").replaceChildren(...(first.length ? first.map(c => el("li", {}, el("b", {textContent: c.label}), el("span", {className: "pts num", textContent: "+" + s.impact[c.id]}), el("p", {textContent: c.fix || c.detail})))
    : [el("li", {}, el("b", {textContent: "Nothing important to fix for " + s.name + "."}))]));
  const icon = {pass: "✓", warn: "!", fail: "×", skip: "–"};
  $("d-checks").replaceChildren(...s.checks.map(c => el("li", {}, Object.assign(el("span", {className: "mark " + c.status, textContent: icon[c.status]}), {title: c.status}),
    el("div", {}, el("b", {textContent: c.label}), el("span", {textContent: c.detail})))));
}

function renderPreview() {
  const view = parsePreview(current.resume);
  const sys = ATS_SYSTEMS.find(s => s.id === current.selected);
  $("p-title").textContent = "What " + sys.name + " would fill in";
  $("p-contact").replaceChildren(...view.contact.flatMap(([k, v]) => [el("dt", {textContent: k}), el("dd", {}, v ? v : el("span", {className: "miss", textContent: "Not found"}))]));
  $("p-jobs").replaceChildren(...(view.jobs.length ? view.jobs.map(j => el("li", {}, el("b", {textContent: j.title || "Title not found"}), el("small", {},
    (j.company || "Company not found") + " · " + (j.dates || "no dates"), j.complete ? "" : el("span", {className: "miss", textContent: " · incomplete"}))))
    : [el("li", {className: "miss", textContent: "No jobs found. The experience section could not be read."})]));
  $("p-schools").replaceChildren(...(view.schools.length ? view.schools.map(s => el("li", {}, el("b", {textContent: s.degree || s.school || "Not found"}), el("small", {textContent: [s.degree && s.school, s.dates].filter(Boolean).join(" · ")})))
    : [el("li", {className: "miss", textContent: "No education found."})]));
  $("p-skills").replaceChildren(...(view.skills.length ? view.skills.map(s => el("span", {className: "chip", textContent: s})) : [el("span", {className: "miss", textContent: "No skills list found."})]));
}

function renderKeywords() {
  const {report} = current;
  $("kw-box").hidden = !report.hasJob;
  if (!report.hasJob) return;
  $("kw").replaceChildren(...report.keywords.map(k => {
    if (k.inResume) return el("span", {className: "chip", textContent: k.term});
    const b = el("button", {type: "button", className: "chip miss" + (current.added.has(k.term) ? " added" : ""), textContent: (current.added.has(k.term) ? "✓ " : "+ ") + k.term});
    b.title = current.added.has(k.term) ? "Will be added to Skills in the ATS-ready version" : "I have this skill: add it to the ATS-ready version";
    b.onclick = () => { current.added.has(k.term) ? current.added.delete(k.term) : current.added.add(k.term); renderKeywords(); refreshReady(); };
    return b;
  }));
}

// ---------- Check what we read ----------
// The parsed CV as an editable form. Fields that look misread are flagged with the reason. Every edit re-scores the
// CV, and the ATS-ready version is built from these values only.
const looksLikeContact = v => /@|\+?\d[\d ()\/.-]{7,}\d|linkedin\.com|https?:/i.test(v);
const dateIn = v => /\b(?:19|20)\d{2}\b/.test(v);
function flagsFor(resume) {
  const f = {};
  const p = resume.personal;
  if (!p.name.trim()) f["personal.name"] = "No name found. Type your full name.";
  else if (/\d|@/.test(p.name) || p.name.split(/\s+/).length > 5) f["personal.name"] = "This does not look like a name.";
  if (!p.headline.trim()) f["personal.headline"] = "No title found. Add your current or target job title.";
  else if (looksLikeContact(p.headline) || dateIn(p.headline) || p.headline.length > 90) f["personal.headline"] = "This looks like contact details or a sentence, not a job title.";
  else if (p.headline.trim().toLowerCase() === p.name.trim().toLowerCase()) f["personal.headline"] = "Same as your name.";
  if (!/@/.test(p.email)) f["personal.email"] = "No email found.";
  if (!p.phone.trim()) f["personal.phone"] = "No phone found.";
  resume.sections.forEach((s, si) => (s.items || []).forEach((it, ii) => {
    const key = (field) => `sections.${si}.items.${ii}.${field}`;
    if (s.type === "experience") {
      if (!it.title?.trim()) f[key("title")] = "Missing job title.";
      else if (it.title.length > 80 || /[.!?]$/.test(it.title) || dateIn(it.title)) f[key("title")] = "Looks like a sentence or contains dates, not a job title.";
      if (!it.company?.trim()) f[key("company")] = "Missing company.";
      else if (it.company.length > 70 || /[.!?]$/.test(it.company)) f[key("company")] = "Looks like a sentence, not a company name.";
      if (!it.start?.trim()) f[key("start")] = "Missing start date.";
      if (String(it.bullets || "").split("\n").some(l => l.length > 320)) f[key("bullets")] = "A very long line: two bullets may have been joined.";
    }
    if (s.type === "education" && !it.school?.trim() && !it.degree?.trim()) f[key("degree")] = "Nothing read for this entry.";
  }));
  return f;
}
const getPath = (obj, path) => path.split(".").reduce((o, k) => o?.[k], obj);
const setPath = (obj, path, v) => { const ks = path.split("."); const last = ks.pop(); ks.reduce((o, k) => o[k], obj)[last] = v; };
let rescoreTimer = null;
function rescore() {
  clearTimeout(rescoreTimer);
  rescoreTimer = setTimeout(() => {
    const fresh = analyse(source.text, source.facts, current.job, current.resume);
    Object.assign(current, {report: fresh.report, checks: fresh.checks, systems: fresh.systems});
    renderResults(); updateFlags(); renderFixOptions(); refreshReady();
  }, 400);
}
function rfield(label, path, {area = false, cls = ""} = {}) {
  const input = area ? el("textarea", {rows: 3}) : el("input", {type: "text"});
  input.value = getPath(current.resume, path) ?? "";
  input.dataset.path = path;
  input.setAttribute("aria-label", label);
  input.oninput = () => { setPath(current.resume, path, input.value); if(path==="personal.headline")$("target-title").value=""; rescore(); };
  return el("div", {className: "rfield " + cls}, el("label", {textContent: label}), input);
}
function renderReview() {
  const r = current.resume, body = $("review-body");
  const kids = [el("div", {className: "rgrid"},
    rfield("Full name", "personal.name"), rfield("Job title / headline", "personal.headline", {cls: "two"}),
    rfield("Email", "personal.email"), rfield("Phone", "personal.phone"), rfield("Location", "personal.location"),
    rfield("Links", "personal.links", {cls: "wide"}), rfield("Summary", "summary", {area: true, cls: "wide"}))];
  const removeButton = (s, ii) => {
    const b = el("button", {type: "button", className: "btn quiet", textContent: "Remove this entry"});
    b.onclick = () => { s.items.splice(ii, 1); renderReview(); rescore(); };
    return b;
  };
  r.sections.forEach((s, si) => {
    const type = SECTION_TYPES[s.type];
    if (!type || s.visible === false) return;
    const title = s.title || type.label;
    if (type.mode === "text") {
      kids.push(el("div", {className: "ritem"}, el("div", {className: "ritem-head"}, el("span", {textContent: title})),
        el("div", {className: "rgrid"}, rfield(title, `sections.${si}.text`, {area: true, cls: "wide"}))));
      return;
    }
    (s.items || []).forEach((it, ii) => {
      const base = `sections.${si}.items.${ii}.`;
      const label = s.type === "experience" ? "Job " + (ii + 1) : s.type === "education" ? "Education " + (ii + 1) : title + " " + (ii + 1);
      const fields = s.type === "experience"
        ? [rfield("Job title", base + "title"), rfield("Company", base + "company"), rfield("Location", base + "location"),
           rfield("Start", base + "start"), rfield("End", base + "end"), el("div"), rfield("Bullets, one per line", base + "bullets", {area: true, cls: "wide"})]
        : type.fields.map(([key, name, kind]) => rfield(name.replace(/,.*$/, ""), base + key, {area: kind === "bullets" || kind === "text", cls: kind ? "wide" : ""}));
      kids.push(el("div", {className: "ritem"}, el("div", {className: "ritem-head"}, el("span", {textContent: label}), removeButton(s, ii)), el("div", {className: "rgrid"}, ...fields)));
    });
    if (s.type === "experience") {
      const add = el("button", {type: "button", className: "btn quiet", textContent: "+ Add a job we missed"});
      add.onclick = () => { s.items.push({title: "", company: "", location: "", start: "", end: "", bullets: ""}); renderReview(); rescore(); body.querySelector(`[data-path="sections.${si}.items.${s.items.length - 1}.title"]`)?.focus(); };
      kids.push(add);
    }
  });
  if (!r.sections.some(s => s.type === "experience")) {
    const add = el("button", {type: "button", className: "btn quiet", textContent: "+ Add your work experience (none was found)"});
    add.onclick = () => { const s = newSection("experience"); s.items.push({title: "", company: "", location: "", start: "", end: "", bullets: ""}); r.sections.unshift(s); renderReview(); rescore(); };
    kids.push(add);
  }
  body.replaceChildren(...kids);
  updateFlags();
}
function updateFlags() {
  const flags = flagsFor(current.resume);
  document.querySelectorAll("#review-body .rfield").forEach(box => {
    const path = box.querySelector("[data-path]").dataset.path;
    box.classList.toggle("flagged", Boolean(flags[path]));
    box.querySelector(".why")?.remove();
    if (flags[path]) box.append(el("span", {className: "why", textContent: flags[path]}));
  });
  const n = Object.keys(flags).length;
  $("review-count").textContent = n ? n + " thing" + (n === 1 ? "" : "s") + " to check" : "Looks right";
  $("review-count").className = "flag-count" + (n ? "" : " ok");
}

// The automatic changes, each with its own box. Ones that write new text (your headline, a generated summary) start
// unticked: they are only applied when you choose them.
const optIn = new Set(["headline", "summary"]);
let chosenFixes = null, seenFixes = new Set();
function renderFixOptions() {
  const fixes = atsFixes(current.resume, current.job, {sourceCv: source.text,allowHeadline:false});
  chosenFixes ??= new Set();
  for (const f of fixes) if (!seenFixes.has(f.id)) { seenFixes.add(f.id); if (!optIn.has(f.id)) chosenFixes.add(f.id); }
  const notes = {headline: "Changes your title to the posting's title. Only tick this if it describes you.", summary: "Writes a summary from your CV text. Read it before you use the CV.",
    openers: "Rewrites bullets that start with “Responsible for” and similar.", "skills-from-cv": "Only skills that already appear in your CV.",
    "restore-bullets": "Only bullets from your own CV.", headings: "Standard names parsers recognise.", "single-column": "Parsers read one column reliably."};
  $("fix-options").replaceChildren(...(fixes.length ? fixes.map(f => {
    const box = el("input", {type: "checkbox", checked: chosenFixes.has(f.id)});
    box.onchange = () => box.checked ? chosenFixes.add(f.id) : chosenFixes.delete(f.id);
    return el("label", {}, box, el("span", {}, f.label, notes[f.id] ? el("small", {textContent: notes[f.id]}) : ""));
  }) : [el("p", {className: "hint", textContent: "No automatic changes needed. The rebuild still makes it a clean single-column DOCX."})]));
}

// ---------- History ----------
function remember() {
  try {
    const list = JSON.parse(localStorage.getItem(historyKey) || "[]");
    const scores = Object.fromEntries(current.systems.map(s => [s.id, s.score]));
    list.unshift({at: Date.now(), name: source.name, scores, job: current.report.jobTitle || ""});
    localStorage.setItem(historyKey, JSON.stringify(list.slice(0, 6)));
  } catch { /* storage full or blocked */ }
  showHistory();
}
function showHistory() {
  let list = [];
  try { list = JSON.parse(localStorage.getItem(historyKey) || "[]"); } catch {}
  $("history").hidden = !list.length;
  $("history-list").replaceChildren(...list.map(h => {
    const values = Object.values(h.scores);
    return el("li", {}, el("div", {}, h.name + (h.job ? " · " + h.job : ""), el("br"), el("span", {textContent: new Date(h.at).toLocaleString([], {day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"})})),
      el("b", {className: "num", textContent: Math.min(...values) + "–" + Math.max(...values)}));
  }));
}
showHistory();

// ---------- ATS-ready version ----------
// makeReady() builds the version from what is on screen right now: the reviewed fields, the ticked changes and the
// confirmed keywords. It runs again for every comparison refresh and every download, so the DOCX and the PDF always
// match the latest edits.
const sectionOrder = ["experience", "projects", "education", "skills", "certifications", "achievements", "languages", "custom"];
function tidyForAts(doc, changes) {
  // Standard order: Summary, Experience, Projects, Education, Skills, Certifications, Languages, then anything else.
  const before = doc.sections.map(s => s.id).join();
  doc.sections = [...doc.sections].sort((a, b) => {
    const ia = sectionOrder.indexOf(a.type), ib = sectionOrder.indexOf(b.type);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  if (doc.sections.map(s => s.id).join() !== before) changes.push("Put the sections in the order parsers expect: Experience, Education, Skills, then the rest.");
  for (const s of doc.sections) {
    // A skills list read one skill per line (common from two-column PDFs) becomes one comma-separated line.
    if (s.type === "skills") {
      const items = String(s.text || "").split(/\r?\n/).map(x => x.replace(/^[-•●▪*–]\s*/, "").trim()).filter(Boolean);
      if (items.length > 2 && items.every(x => x.split(/\s+/).length <= 4 && !/[:,]/.test(x))) { s.text = items.join(", "); changes.push("Joined your skills into one comma-separated line."); }
    }
    if (s.type === "languages") for (const it of s.items || []) it.level = String(it.level || "").trim().replace(/^\(([^()]*)\)$/, "$1");
  }
  return doc;
}

function makeReady() {
  const job = current.job;
  let doc = JSON.parse(JSON.stringify(current.resume));
  const changes = [];
  const target=$("target-title").value.trim();
  if(target && target!==doc.personal.headline){
    doc.personal.headline=target;
    changes.push("Set the résumé headline to “"+target+"”.");
  }
  if (doc.template === "sidebar") changes.push("Switched to a single-column layout.");
  doc.template = "centred";  // the builder's Centred template: the DOCX and PDF are drawn in its layout and fonts
  const renames = {experience: "Experience", education: "Education", skills: "Skills", projects: "Projects", certifications: "Certifications", languages: "Languages"};
  for (const s of doc.sections) if (renames[s.type] && s.title.trim() !== renames[s.type] && !/^(berufserfahrung|ausbildung|kenntnisse|sprachen|projekte|zertifikate)$/i.test(s.title.trim())) {
    changes.push("Renamed “" + s.title + "” to “" + renames[s.type] + "”."); s.title = renames[s.type];
  }
  // Only the changes ticked in step 2, applied one at a time on the reviewed CV.
  const done = new Set();
  for (let round = 0; round < 8; round++) {
    const fix = atsFixes(doc, job, {sourceCv: source.text, allowHeadline: chosenFixes.has("headline")}).find(f => chosenFixes.has(f.id) && !done.has(f.id));
    if (!fix) break;
    done.add(fix.id);
    const next = fix.apply(doc);
    if (!next) continue;
    doc = next; changes.push(fix.label + ".");
  }
  // Keywords the user confirmed they have.
  if (current.added.size) {
    let skills = doc.sections.find(s => s.type === "skills");
    if (!skills) { skills = newSection("skills"); doc.sections.push(skills); }
    const have = String(skills.text || "").toLowerCase();
    const add = [...current.added].filter(t => !have.includes(t.toLowerCase()));
    if (add.length) { skills.text = [String(skills.text || "").trim(), add.join(", ")].filter(Boolean).join(String(skills.text || "").includes("\n") ? "\n" : ", "); changes.push("Added to Skills (you confirmed these): " + add.join(", ") + "."); }
  }
  // Contact details that were only in the page header (not read as CV text) go into the main contact line.
  const header = source.facts.headerFooterText || "";
  let movedContact = false;
  if (!/@/.test(doc.personal.email || "")) { const m = header.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/); if (m) { doc.personal.email = m[0]; movedContact = true; } }
  if (!String(doc.personal.phone || "").trim()) { const m = header.match(/\+?\d[\d ()\/.-]{7,}\d/); if (m) { doc.personal.phone = m[0].trim(); movedContact = true; } }
  doc = tidyForAts(migrateResume(doc), changes);
  const base = (doc.personal.name || "Resume").trim().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") + "-CV";
  const text = resumeText(doc);
  const facts = {type: "docx", name: base + ".docx", sizeKB: 0, chars: text.replace(/\s+/g, "").length, pages: estimatePages(doc), tables: 0, textBoxes: 0, images: 0, columns: false, iconGlyphs: 0, headerFooterText: "", scanned: false};
  const before = source.facts;
  if (before.tables || before.textBoxes || before.columns) changes.push("Removed tables, text boxes and columns: everything is now plain paragraphs in one column.");
  if (before.images || before.iconGlyphs) changes.push("Dropped images and icon symbols; contact details are plain text.");
  if (movedContact) changes.push("Moved your email and phone out of the page header into the contact line under your name.");
  if (before.name !== base + ".docx" && before.name !== base + ".pdf") changes.push("Named the files " + base + ".docx and " + base + ".pdf.");
  return {doc, base, after: analyse(text, facts, job, doc), changes};
}

function showReady() {
  const ready = makeReady();
  $("export-preview").textContent=centredBlocks(ready.doc).blocks.filter(b=>b.runs.length).map(b=>b.runs.map(r=>r.text).join("")).join("\n");
  $("compare").replaceChildren(...current.systems.map(s => {
    const a = ready.after.systems.find(x => x.id === s.id).score, d = a - s.score;
    return el("tr", {}, el("td", {textContent: s.name}), el("td", {className: "num", textContent: s.score}), el("td", {className: "num", textContent: a}),
      el("td", {className: "num" + (d > 0 ? " up" : ""), textContent: d > 0 ? "+" + d : d === 0 ? "±0" : String(d)}));
  }));
  $("changes").replaceChildren(...(ready.changes.length ? ready.changes : ["Your CV was already in good shape; it is now a clean single-column file."]).map(c => el("li", {textContent: c})));
  const manual = atsManualSuggestions(ready.doc, current.job, {sourceCv: source.text}).filter(m => !m.terms || m.terms.some(t => !current.added.has(t)));
  const fromChecks = ready.after.checks.filter(c => (c.status === "warn" || c.status === "fail") && c.id !== "keywords" && c.fix).map(c => ({text: c.fix, points: 0}));
  $("manual").replaceChildren(...([...manual, ...fromChecks].slice(0, 6).map(m => el("li", {}, m.text, m.points ? el("span", {className: "num", textContent: "up to +" + m.points}) : ""))));
  if (!$("manual").children.length) $("manual").append(el("li", {textContent: "Nothing else. Review the wording once and you are ready to apply."}));
  // The PDF uses the standard fonts (Western European characters). Anything else is only kept in the DOCX.
  const pdfSafe = c => c.codePointAt(0) <= 0xff || "€‚„…•–—‘’“”™ŠšŒœŽžŸƒ†‡‰₹→←✓✔★●▪◦\u2010\u2011\u2212\u2009\u202f\u200b".includes(c) || /\p{M}/u.test(c.normalize("NFD").slice(1));
  const missing = [...new Set([...resumeText(ready.doc)].filter(c => !pdfSafe(c) && !/\s/.test(c)))];
  $("ready-note").textContent = "Up to date with your edits · " + new Date().toLocaleTimeString([], {hour: "2-digit", minute: "2-digit", second: "2-digit"}) +
    (missing.length ? " · The PDF cannot show " + missing.slice(0, 6).join(" ") + (missing.length > 6 ? " …" : "") + "; the DOCX keeps every character." : "");
  return ready;
}
// Once built, the comparison follows every edit and every ticked change.
const refreshReady = () => { if (!$("after").hidden) showReady(); };
$("fix-options").addEventListener("change", refreshReady);
$("build").onclick = () => {
  // Something to rebuild from: a name, contact details, a summary or any filled section (typed in step 1 counts too).
  const r = current.resume, p = r.personal;
  const hasContent = [p.name, p.email, p.phone, r.summary].some(v => String(v || "").trim()) ||
    r.sections.some(s => (s.items || []).some(it => Object.values(it).some(v => typeof v === "string" && v.trim())) || String(s.text || "").trim());
  if (!hasContent) {
    $("save-status").textContent = "";
    $("build-blocked").textContent = "There is no readable text to rebuild from. Upload a text-based PDF or a DOCX, or type your details into step 1 above.";
    return;
  }
  $("build-blocked").textContent = "";
  $("after").hidden = false; showReady(); $("save-status").textContent = ""; $("after").scrollIntoView({block: "nearest"});
};

function download(bytes, name, type) {
  const a = el("a", {href: URL.createObjectURL(new Blob([bytes], {type})), download: name});
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
$("download").onclick = () => { const r = showReady(); download(resumeDocxCentred(r.doc), r.base + ".docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"); };
$("download-pdf").onclick = () => { const r = showReady(); download(resumePdf(centredBlocks(r.doc)), r.base + ".pdf", "application/pdf"); };
$("save").onclick = async () => {
  const ready = showReady();
  const wanted = "ATS-ready – " + source.name.replace(/\.[a-z]+$/i, "").slice(0, 120);
  $("save").disabled = true; $("save-status").textContent = "Saving…";
  try {
    // A new name when one is taken: "… (2)", "… (3)".
    const taken = new Set(((await (await fetch("/api/resume-projects", {headers: {"X-Workspace-Account": storageKey}})).json()).projects || []).map(p => p.name));
    let name = wanted;
    for (let n = 2; taken.has(name); n++) name = wanted + " (" + n + ")";
    const r = await fetch("/api/resume-projects?" + new URLSearchParams({name}), {method: "PUT", headers: {"Content-Type": "application/json", "X-Workspace-Account": storageKey},
      body: JSON.stringify({document: ready.doc, cv: source.text.slice(0, 60000), job: current.job.slice(0, 20000), title: ready.doc.personal.headline || "", status: "", appliedOn: ""})});
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(data.error || "Could not save.");
    location.assign("/resume-builder?" + new URLSearchParams({project: name}));
  } catch (error) { $("save-status").textContent = error.message; $("save").disabled = false; }
};
