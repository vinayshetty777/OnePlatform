import {countryOf, matchedPlaces} from "/cv-assets/job-geo.js";
// Auto-apply: finds jobs through the job search API, tailors a résumé project and cover letter for each from the
// user's own résumé, and queues them (review mode) or sends the email applications at once (automatic mode).
// Every application is a résumé project with an `autoApply` record, so it also appears in the résumé builder's
// projects and tracker.
import {
  emptyResume, migrateResume, retargetResume, keywordCoverage, atsReport, atsFixes, resumeText, renderResumeHtml,
  jobFit, expandTitles, sameJobKey, optimizeForJob, coverLetterFor, matchingJobs, pickJobs, cleanAiLetter, resumeDocx, localCoverLetter, emptyCover,
} from "/cv-assets/studio-core.js";
import {fitToPages,loadDocument} from "/cv-assets/studio-ui.js";

const $ = id => document.getElementById(id);


const status = text => { $("aa-status").textContent = text; };
const h = (tag, props = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key === "value") node.value = value;
    else node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...children.flat().filter(c => c !== null && c !== undefined && c !== false));
  return node;
};

async function api(url, options) {
  const response = await fetch(url, {...options,headers:{...options?.headers,"X-Workspace-Account":storageKey}});
  const data = await response.json().catch(() => ({}));
  if (!response.ok) { const error = Error(data.error || "Request failed."); error.data = data; error.status = response.status; throw error; }
  return data;
}
const projectUrl = name => "/api/resume-projects?" + new URLSearchParams({name});
const putProject = (name, body) => api(projectUrl(name), {method: "PUT", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)});

// ---------- Settings, kept in this browser ----------
const accountResponse = await fetch("/api/account");
if (!accountResponse.ok) throw Error("Sign in again before using auto-apply.");
const {storageKey} = await accountResponse.json();
if (!storageKey) throw Error("Could not identify your account.");
const settingsKey = "auto-apply:settings:" + storageKey;
const lastRunKey = "auto-apply:last-run:" + storageKey;
const emailEligible = apply => ["us","india"].includes(apply.country) && apply.channel === "email";
const answerFields = ["aa-ans-notice", "aa-ans-start", "aa-ans-salary", "aa-ans-permit", "aa-ans-years", "aa-ans-languages", "aa-ans-relocate", "aa-ans-links"];
const fields = [...answerFields, "aa-role", "aa-city", "aa-area", "aa-per-company", "aa-mode-work", "aa-days", "aa-fit", "aa-max", "aa-exclude", "aa-hide", "aa-base"];
function saveSettings() {
  const values = Object.fromEntries(fields.map(id => [id, $(id).value]));
  values.mode = document.querySelector("[name=aa-mode]:checked").value;
  values.consent = $("aa-consent").checked;
  values.countries = countries();
  values.remote = $("aa-remote").checked;
  values.skipGerman = $("aa-skip-german").checked;
  values.daily = $("aa-daily").checked;
  values.similar = $("aa-similar").checked;
  values.related = $("aa-related").checked;
  values.aiLetters = $("aa-ai-letters").checked;
  values.germanLetters = $("aa-german-letters").checked;
  values.levels = [...document.querySelectorAll("[name=aa-level]:checked")].map(box => box.value);
  values.summary = $("aa-summary").checked;
  localStorage.setItem(settingsKey, JSON.stringify(values));
  saveToServer();
}
function loadSettings() {
  try {
    const values = JSON.parse(localStorage.getItem(settingsKey) || "{}");
    for (const id of fields) if (values[id] !== undefined && id !== "aa-base") $(id).value = values[id];
    if (values.mode) document.querySelector(`[name=aa-mode][value=${values.mode}]`).checked = true;
    $("aa-consent").checked = Boolean(values.consent);
    $("aa-remote").checked = Boolean(values.remote);
    $("aa-skip-german").checked = Boolean(values.skipGerman);
    $("aa-daily").checked = Boolean(values.daily);
    if (values.summary !== undefined) $("aa-summary").checked = Boolean(values.summary);
    if (values.similar !== undefined) $("aa-similar").checked = Boolean(values.similar);
    $("aa-related").checked = Boolean(values.related);
    if (values.aiLetters !== undefined) $("aa-ai-letters").checked = Boolean(values.aiLetters);
    $("aa-german-letters").checked = Boolean(values.germanLetters);
    if (Array.isArray(values.levels)) document.querySelectorAll("[name=aa-level]").forEach(box => { box.checked = values.levels.includes(box.value); });
    if (Array.isArray(values.countries) && values.countries.length) {
      document.querySelectorAll("[name=aa-country]").forEach(box => { box.checked = values.countries.includes(box.value); });
    }
    return values;
  } catch { return {}; }
}
const mode = () => document.querySelector("[name=aa-mode]:checked").value;
function currentSettings() {
  return {titles: $("aa-role").value, similar: $("aa-similar").checked, related: $("aa-related").checked, days: $("aa-days").value, workMode: $("aa-mode-work").value,
    exclude: $("aa-exclude").value, hide: $("aa-hide").value, skipGerman: $("aa-skip-german").checked,
    levels: [...document.querySelectorAll("[name=aa-level]:checked")].map(box => box.value),
    perCompany: $("aa-per-company").value, minFit: $("aa-fit").value, max: $("aa-max").value};
}
// Everything the daily run on the server needs, saved to the account a moment after each change.
function serverSettings() {
  return {...currentSettings(), countries: countries(), city: $("aa-city").value, area: $("aa-area").value, remote: $("aa-remote").checked,
    mode: mode(), consent: $("aa-consent").checked, aiLetters: $("aa-ai-letters").checked, germanLetters: $("aa-german-letters").checked,
    base: $("aa-base").value, summary: $("aa-summary").checked};
}
let serverTimer;
function saveToServer() {
  clearTimeout(serverTimer);
  serverTimer = setTimeout(() => api("/api/auto-apply/settings", {method: "PUT", headers: {"Content-Type": "application/json"},
    body: JSON.stringify({daily: $("aa-daily").checked, settings: serverSettings()})}).catch(() => {}), 700);
}
const countries = () => [...document.querySelectorAll("[name=aa-country]:checked")].map(box => box.value);
const titles = () => [...new Set($("aa-role").value.split(",").map(t => t.trim()).filter(Boolean))].slice(0, 5);

async function searchAll(filters,onProgress) {
  const pairs = expandTitles(filters.titles.split(","),filters.similar).flatMap(title => filters.countries.map(country => [title, country]));
  const seen = new Map();
  const failed = [];
  const warnings = new Set();
  let next = 0, done = 0, partial = false;
  const worker = async () => {
    while (next < pairs.length) {
      const [title, country] = pairs[next++];
      const params = new URLSearchParams({role: title, country});
      if (filters.city.trim()) { params.set("location",filters.city.trim()); params.set("area",filters.area); }
      if (filters.days) params.set("days", filters.days);
      if (filters.levels.length === 1 && filters.levels[0] === "Entry / associate") params.set("entry","1");
      if (filters.remote) params.set("remote", "1");
      try {
        const data = await api("/api/jobs?" + params);
        for (const warning of data.warnings || []) warnings.add(warning);
        partial ||= Boolean(data.partial || data.failed);
        if (data.redirect) throw Error("The location belongs to another country. Check the country selection.");
        for (const job of data.jobs || []) {
          const places=matchedPlaces(job,country,filters.city,filters.area);
          if (!places.length || !job.url || seen.has(job.url) || (job.country && job.country!==country)) continue;
          const location=places.map(p=>p.name || [p.city,p.region,p.country].filter(Boolean).join(", ")).join("; ");
          seen.set(job.url,{...job,country,location});
        }
      } catch (error) {
        failed.push(title + " in " + country + ": " + error.message);
      }
      onProgress(++done, pairs.length, title, country);
    }
  };
  // Three searches at a time: faster than one by one, without flooding the job sources.
  await Promise.all(Array.from({length: Math.min(3, pairs.length)}, worker));
  return {jobs: [...seen.values()], searches: pairs.length, warnings:[...warnings], failed, partial};
}
function updateFilterSummary() {
  const selectedCountries = [...document.querySelectorAll("[name=aa-country]:checked")].map(box => box.parentElement.textContent.trim());
  const levels = [...document.querySelectorAll("[name=aa-level]:checked")];
  const place = [$("aa-city").value.trim(), ...selectedCountries].filter(Boolean).join(", ");
  const days = $("aa-days").selectedOptions[0]?.textContent;
  const seniority = levels.length === 1 ? levels[0].parentElement.textContent.trim() :
    levels.length ? levels.length + " seniority levels" : "Choose seniority";
  const label = [place || "Choose a country", days, $("aa-mode-work").value, seniority];
  $("aa-filter-summary").textContent = label.filter(Boolean).join(" · ");
  $("aa-entry-only").hidden = levels.length === 1 && levels[0].value === "Entry / associate";
}

$("aa-entry-only").onclick = () => {
  for (const box of document.querySelectorAll("[name=aa-level]")) box.checked = box.value === "Entry / associate";
  document.querySelector('[name="aa-level"][value="Entry / associate"]').focus();
  updateFilterSummary();
  saveSettings();
};
function resetIncompatibleCity() {
  const city = $("aa-city");
  const owner = countryOf({city: city.value});
  const selected = countries();
  if (!owner || !selected.length || selected.includes(owner)) return false;
  const previous = city.value;
  city.value = "";
  $("aa-daily").checked = false;
  status("Cleared " + previous + " because it is outside the selected countries. Choose a city or search nationwide.");
  return true;
}
$("aa-form").addEventListener("input", event => {
  if (event.target.name === "aa-country") resetIncompatibleCity();
  updateFilterSummary();
});

function showConsent() {
  const automatic = mode() === "auto";
  $("aa-consent-box").hidden = !automatic;
  $("aa-run").textContent = automatic ? "Run Auto Apply" : "Prepare applications";
}
$("aa-form").addEventListener("invalid", event => {
  for (let panel = event.target.closest("details"); panel; panel = panel.parentElement.closest("details")) panel.open = true;
}, true);
document.querySelectorAll("[name=aa-mode]").forEach(r => r.addEventListener("change", () => { showConsent(); saveSettings(); }));
$("aa-form").addEventListener("change", saveSettings);

// ---------- What auto-apply can do right now ----------
let health = {};
async function loadHealth() {
  try { health = await api("/api/auto-apply/status"); } catch { health = {}; return; }
  const line = (ok, text) => h("div", {class: ok ? "ok" : "warn"}, (ok ? "✓ " : "! ") + text);
  const missing = Object.entries(health.sources || {}).filter(([, on]) => !on).map(([name]) => name);
  const connected = Object.entries(health.sources || {}).filter(([, on]) => on).map(([name]) => name);
  $("aa-health").replaceChildren(
    line(health.emailReady, health.emailReady ? "Email applications: ready" + (health.mailSink ? " (test mode: logged, not sent)" : "") + " · sent today " + health.sentToday + " of " + health.dailyLimit
      : "Email applications: not set up yet, so they open your mail app instead (needs RESEND_API_KEY and APPLY_FROM_EMAIL)"),
    health.monthlyLimit ? line(health.preparedThisMonth < health.monthlyLimit, "Free plan: " + health.preparedThisMonth + " of " + health.monthlyLimit + " applications prepared this month") : line(true, "Pro plan: unlimited applications"),
    line(health.drafting, health.drafting ? "AI cover letters: connected" : "AI cover letters: not connected, letters are written from your résumé without AI"),
    line(!missing.length, (connected.length ? "Job sources with keys: " + connected.join(", ") + ". " : "") +
      (missing.length ? "Not connected (add keys for many more jobs): " + missing.join(", ") + "." : "All keyed job sources connected.") +
      " Always on: company career sites, Federal Employment Agency, Arbeitnow, Remotive, Jobicy (countrywide remote listings)."),
    health.searchApi ? line(health.searchApi.used < health.searchApi.limit, "SearchApi (Google Jobs): " + health.searchApi.used + " of " + health.searchApi.limit +
      " requests used today, " + health.searchApi.pages + " page per search") : null);
  renderCopilotInstall();
}

// ---------- Queue ----------
let projects = [];
let tab = "review";
const selected = new Set();
const followUpDue = apply => (apply.status === "sent" || apply.status === "applied") && !apply.reply && !apply.followedUp &&
  Date.now() - Date.parse(apply.sentAt || apply.queuedAt || Date.now()) > 7 * 86400000;
const tabOf = apply => followUpDue(apply) ? "followup" : apply.status === "sent" || apply.status === "applied" ? "sent" : apply.status === "skipped" ? "skipped" : apply.status === "ready" ? "ready" : "review";

async function loadProjects() {
  const {projects: list} = await api("/api/resume-projects");
  projects = list.map(p => ({...p, autoApply: typeof p.auto_apply === "string" ? JSON.parse(p.auto_apply) : p.auto_apply || null}));
  const base = $("aa-base");
  const chosen = base.value || (JSON.parse(localStorage.getItem(settingsKey) || "{}")["aa-base"]) || "current";
  base.replaceChildren(new Option("My current résumé", "current"),
    ...projects.filter(p => !p.autoApply).map(p => new Option(p.name, "project:" + p.name)));
  base.value = [...base.options].some(o => o.value === chosen) ? chosen : "current";
  renderQueue();
}

const scopeKey="auto-apply:latest-search:"+storageKey;
let visibleQueue=[];
let previewUrls=null;
const searchHistoryKey = "auto-apply:searches:" + storageKey;
function recordSearch(filters, count) {
  let records = [];
  try { records = JSON.parse(localStorage.getItem(searchHistoryKey) || "[]"); } catch {}
  if (!Array.isArray(records)) records = [];
  const {titles,countries,city,area,levels,days,workMode,remote,similar,related,exclude,hide,skipGerman} = filters;
  records.unshift({titles,countries,city,area,levels,days,workMode,remote,similar,related,exclude,hide,skipGerman,count,at:new Date().toISOString()});
  records = records.slice(0,20);
  try { localStorage.setItem(searchHistoryKey,JSON.stringify(records)); } catch {}
  $("aa-search-history").replaceChildren(...records.map(r => h("li",{},[
    r.titles, [r.city,...r.countries].filter(Boolean).join(", "), r.city && r.area, r.levels.join(", "),
    r.days && r.days+" days", r.workMode, r.remote && "Remote", r.count+" matches", new Date(r.at).toLocaleString()
  ].filter(Boolean).join(" · "))));
}
function showMatches(items, filters, {jobs, failed, partial, warnings=[]}) {
  if (!failed.length || jobs.length) recordSearch(filters, items.length);
  $("aa-results").hidden=false;
  const region=[filters.city,...filters.countries.map(c=>({germany:"Germany",india:"India",us:"United States"})[c])].filter(Boolean).join(", ");
  $("aa-result-summary").textContent=items.length+" matched out of "+jobs.length+" regional listings · "+region+" · "+filters.titles+(filters.workMode?" · "+filters.workMode:"")+
    (filters.days?" · Last "+filters.days+" days":"")+(warnings.length?" · "+warnings.join(". "):"")+(partial?" · Some sources returned partial results.":"")+(failed.length?" · "+failed.join(". "):"");
  $("aa-result-list").replaceChildren(h("ul",{},...items.map(({job,fit})=>h("li",{},
    h("a",{href:job.url,target:"_blank",rel:"noopener"},job.title),
    h("small",{},[job.company,job.location,job.workMode,job.source,fit == null ? "" : fit+"% fit",!job.posted && job.providerWindowDays ? "Past week (provider filter)" : "",String(job.description || "").trim().length <= 120 ? "Open posting for full description" : ""].filter(Boolean).join(" · "))))));
}

function renderQueue() {
  const apps = projects.filter(p => p.autoApply);
  const by = $("queue-sort").value;
  const needle = $("queue-search").value.trim().toLowerCase();
  const latestRun = [localStorage.getItem(scopeKey) || "", ...apps.map(p=>p.autoApply.runId || "")].sort().at(-1);
  // "Latest search" applies to new applications (To review, Ready to submit) so older searches don't mix in there;
  // Sent, Follow up and Skipped always show everything, since they are about earlier applications.
  const inScope = p => !["review", "ready"].includes(tabOf(p.autoApply)) || $("queue-scope").value === "all" ||
    (previewUrls ? previewUrls.has(p.autoApply.url) : !latestRun || p.autoApply.runId === latestRun);
  const scoped=apps.filter(p=>inScope(p) && (!needle || [p.autoApply.title,p.autoApply.company,p.autoApply.location].join(" ").toLowerCase().includes(needle)));
  for (const button of document.querySelectorAll("[data-tab]")) {
    button.setAttribute("aria-pressed",String(button.dataset.tab===tab));
    button.querySelector("span").textContent="("+scoped.filter(p=>tabOf(p.autoApply)===button.dataset.tab).length+")";
  }
  const shown = scoped.filter(p => tabOf(p.autoApply) === tab).sort((a, b) =>
    by === "new" ? String(b.autoApply.queuedAt || "").localeCompare(String(a.autoApply.queuedAt || "")) :
    by === "company" ? String(a.autoApply.company || "").localeCompare(String(b.autoApply.company || "")) :
    (b.autoApply.fit || 0) - (a.autoApply.fit || 0));
  for (const name of [...selected]) if (!shown.some(p => p.name === name)) selected.delete(name);
  $("queue").replaceChildren(...shown.map(card));
  visibleQueue=shown;
  showBatch(shown);
  $("queue-status").textContent="";
  if (!shown.length) $("queue-status").textContent = {review: "Nothing waiting for review.", ready: "Nothing waiting to be submitted.",
    sent: "No applications sent yet.", followup: "No follow-ups due: they appear 7 days after applying when there is no reply.", skipped: "Nothing skipped."}[tab];
  // Replies so far, overall and for well-matched jobs.
  const done = apps.filter(p => ["sent", "followup"].includes(tabOf(p.autoApply)));
  const replied = done.filter(p => ["interview", "offer", "rejected"].includes(p.autoApply.reply));
  const interviews = done.filter(p => ["interview", "offer"].includes(p.autoApply.reply)).length;
  const strong = done.filter(p => (p.autoApply.fit || 0) >= 60);
  $("aa-stats").textContent = done.length ? done.length + " sent or applied · " + replied.length + " replies (" + Math.round(100 * replied.length / done.length) + "%) · " +
    interviews + " interview" + (interviews === 1 ? "" : "s") + (strong.length ? " · fit 60%+: " + strong.filter(p => p.autoApply.reply && p.autoApply.reply !== "none").length + " of " + strong.length + " replied" : "") : "";
}
document.querySelectorAll("[data-tab]").forEach(b => b.addEventListener("click", () => { tab = b.dataset.tab; selected.clear(); renderQueue(); }));
$("queue-sort").addEventListener("change", renderQueue);
$("queue-scope").addEventListener("change", renderQueue);

// ---------- Batch actions on the selected applications ----------
function showBatch(shown) {
  $("batch").hidden = !shown.length || tab === "sent";
  $("selected-count").textContent = selected.size + " selected";
  $("select-all").checked = shown.length > 0 && shown.every(p => selected.has(p.name));
  const active = tab === "review" || tab === "ready";
  $("batch-send").hidden = $("batch-applied").hidden = $("batch-skip").hidden = !active;
  $("batch-restore").hidden = tab !== "skipped";
  const emailCount = shown.filter(p => selected.has(p.name) && emailEligible(p.autoApply)).length;
  $("batch-send").textContent = "Send selected by email" + (emailCount ? " (" + emailCount + ")" : "");
  for (const id of ["batch-send", "batch-applied", "batch-skip", "batch-restore", "batch-open"]) $(id).disabled = !selected.size;
  $("batch-open").hidden = !active;
  $("batch-send").disabled = !emailCount;
}
$("select-all").addEventListener("change", () => {
  const shown = visibleQueue;
  for (const p of shown) $("select-all").checked ? selected.add(p.name) : selected.delete(p.name);
  renderQueue();
});
async function batch(label, names, run) {
  const buttons = ["batch-send", "batch-applied", "batch-skip", "batch-restore"].map($);
  buttons.forEach(b => { b.disabled = true; });
  let done = 0;
  const problems = [];
  for (const name of names) {
    $("queue-status").textContent = label + " " + (done + 1) + " of " + names.length + "…";
    try { await run(name); done++; }
    catch (error) {
      problems.push(name + ": " + error.message);
      if (error.status === 429) break;
    }
  }
  selected.clear();
  renderQueue();
  $("queue-status").textContent = label + " done: " + done + " of " + names.length + "." + (problems.length ? " Not done: " + problems.slice(0, 3).join("; ") : "");
}
$("batch-send").addEventListener("click", () => {
  const names = projects.filter(p => selected.has(p.name) && emailEligible(p.autoApply)).map(p => p.name);
  const others = selected.size - names.length;
  if (!names.length || !confirm("Send " + names.length + " application(s) by email now?" + (others ? " " + others + " selected application(s) without an email address stay in the queue." : ""))) return;
  batch("Sending", names, async name => {
    const result = await send(name);
    if (result === "mailto") { const error = Error("email sending isn't set up; your mail app was opened"); throw error; }
  });
});
$("batch-applied").addEventListener("click", () => batch("Marking as applied", [...selected], name => updateApply(name, {status: "applied", sentAt: new Date().toISOString()})));
$("batch-skip").addEventListener("click", () => batch("Skipping", [...selected], name => updateApply(name, {status: "skipped"})));
$("batch-restore").addEventListener("click", () => batch("Moving back", [...selected], name => updateApply(name, {status: "review"})));

const saveChains = new Map();
function updateApply(name, change) {
  const run = (saveChains.get(name) || Promise.resolve()).catch(() => {}).then(() => updateApplyNow(name, change));
  saveChains.set(name, run);
  return run;
}
async function updateApplyNow(name, change) {
  const body = await api(projectUrl(name));
  body.autoApply = {...body.autoApply, ...change};
  if (change.status === "applied" || change.status === "sent") { body.status = "applied"; body.appliedOn = new Date().toLocaleDateString("en-CA"); }
  if (["review", "ready", "skipped"].includes(change.status)) { body.status = ""; body.appliedOn = ""; }
  // A reply moves the tracker status on: interview, offer or rejected.
  if (change.reply) body.status = change.reply === "none" ? "applied" : change.reply;
  await putProject(name, body);
  const local = projects.find(p => p.name === name);
  if (local) { local.autoApply = body.autoApply; local.status = body.status; }
  return body;
}

function toBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
const docxName = doc => ([doc.personal.name, doc.personal.headline].filter(Boolean).join(" ").toLowerCase()
  .normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "resume") + ".docx";

// Sends one email application. Returns "sent", "mailto" (email not set up: the user's mail app is opened) or throws.
async function send(name) {
  const body = await api(projectUrl(name));
  const doc = migrateResume(body.document);
  try {
    await api("/api/auto-apply/send", {method: "POST", headers: {"Content-Type": "application/json"},
      body: JSON.stringify({project: name, resumeDocx: toBase64(resumeDocx(doc)), fileName: docxName(doc)})});
    const local = projects.find(p => p.name === name);
    if (local) local.autoApply = {...local.autoApply, status: "sent", sentAt: new Date().toISOString()};
    return "sent";
  } catch (error) {
    if (error.data?.fallback !== "mailto") throw error;
    const apply = body.autoApply;
    const link = "mailto:" + encodeURIComponent(apply.applyEmail) + "?" + new URLSearchParams({
      subject: "Application: " + apply.title + " – " + (doc.personal.name || ""), body: apply.coverLetter}).toString().replace(/\+/g, "%20");
    window.open(link, "_blank");
    return "mailto";
  }
}

// ---------- Application cards ----------
// Messages, open cover-letter editors and running actions are kept per application, so they survive the queue being
// redrawn after any change.
const cardNotes = new Map();
const letterDrafts = new Map();   // the letter as last typed, per application
const letterTimers = new Map();   // pending autosaves, per application
const openLetters = new Set();
const busy = new Set();
let askSubmitted = "";      // the application whose employer page was opened, asked about when the user comes back
let refreshOnReturn = false; // a résumé was opened for editing in another tab
let undoTimer;

function setNote(name, text) { cardNotes.set(name, text); renderQueue(); }

// A change shown at once, saved in the background, with Undo for a few seconds. A failed save puts the card back.
async function quickChange(name, change, label) {
  const local = projects.find(p => p.name === name);
  if (!local) return;
  const before = {...local.autoApply};
  local.autoApply = {...local.autoApply, ...change};
  cardNotes.delete(name);
  renderQueue();
  showUndo(label, async () => {
    local.autoApply = before;
    renderQueue();
    await updateApply(name, before).catch(error => { $("queue-status").textContent = "Could not undo: " + error.message; });
  });
  try { await updateApply(name, change); }
  catch (error) {
    local.autoApply = before;
    renderQueue();
    $("queue-status").textContent = "Not saved: " + error.message + ". Try again.";
  }
}
function showUndo(label, undo) {
  clearTimeout(undoTimer);
  const button = h("button", {type: "button", class: "link", onclick: async () => {
    clearTimeout(undoTimer);
    $("queue-status").textContent = "Undone.";
    await undo();
  }}, "Undo");
  $("queue-status").replaceChildren(label + " ", button);
  undoTimer = setTimeout(() => { if ($("queue-status").contains(button)) $("queue-status").textContent = ""; }, 8000);
}

// Coming back to this tab: ask whether the application was submitted, and refresh résumés edited in another tab.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  if (askSubmitted) { tab = tabOf(projects.find(p => p.name === askSubmitted)?.autoApply || {}) || tab; renderQueue(); }
  if (refreshOnReturn) { refreshOnReturn = false; loadProjects().catch(() => {}); }
});

const aiErrors = {503: "AI isn't connected yet.", 402: "AI letters need the Pro plan.", 429: "Too many AI requests right now; try again in a minute.",
  400: "Your résumé needs more detail before the AI can write a letter.", 413: "This posting is too long for the AI.",
  500: "The AI service had a problem.", 502: "The AI service did not answer properly."};

function letterEditor(name, apply) {
  const status = h("span", {class: "muted-aa"});
  const words = h("span", {class: "muted-aa"});
  const writing = busy.has(name);
  const area = h("textarea", {"aria-label": "Cover letter for " + apply.title + " at " + apply.company, value: letterDrafts.get(name) ?? apply.coverLetter ?? "",
    readonly: writing, title: writing ? "The AI is writing a new letter" : undefined});
  if (writing) status.textContent = "The AI is writing a new letter…";
  else if (apply.letterByAi) status.textContent = apply.letterEdited ? "Written with AI · edited" : "Written with AI";
  const count = () => { const n = (area.value.match(/\S+/g) || []).length; words.textContent = n + " words" + (n > 400 ? " · long for one page" : ""); };
  count();
  area.addEventListener("input", () => {
    if (busy.has(name)) return;
    count();
    letterDrafts.set(name, area.value);
    status.textContent = "Saving…";
    clearTimeout(letterTimers.get(name));
    letterTimers.set(name, setTimeout(async () => {
      letterTimers.delete(name);
      const text = area.value;
      const local = projects.find(p => p.name === name);
      try {
        await updateApply(name, {coverLetter: text, ...(local?.autoApply.letterByAi ? {letterEdited: true} : {})});
        if (local) local.autoApply.coverLetter = text;
        if (letterDrafts.get(name) === text) letterDrafts.delete(name);
        if (local?.autoApply.letterByAi) local.autoApply.letterEdited = true;
        status.textContent = local?.autoApply.letterByAi ? "Saved ✓ · written with AI, edited" : "Saved ✓";
      } catch (error) { status.textContent = "Not saved: " + error.message; }
    }, 800));
  });
  const copy = h("button", {type: "button", class: "ghost", onclick: () => {
    navigator.clipboard?.writeText(area.value).then(() => { status.textContent = "Copied ✓"; }, () => { area.select(); status.textContent = "Press Ctrl+C to copy"; });
  }}, "Copy");
  const download = h("button", {type: "button", class: "ghost", onclick: () => {
    const url = URL.createObjectURL(new Blob([area.value], {type: "text/plain;charset=utf-8"}));
    const link = h("a", {href: url, download: ("cover-letter-" + apply.company + "-" + apply.title).toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 80) + ".txt"});
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }}, "Download");
  const restore = apply.previousLetter ? h("button", {type: "button", class: "ghost", onclick: async () => {
    const current = area.value;
    area.value = apply.previousLetter;
    count();
    try {
      letterDrafts.delete(name);
      await updateApply(name, {coverLetter: apply.previousLetter, previousLetter: current, letterByAi: false, letterEdited: false});
      status.textContent = "Previous version restored ✓";
    } catch (error) { status.textContent = "Not saved: " + error.message; }
  }}, "Restore previous version") : null;
  return h("div", {class: "letter-editor"}, area, h("div", {class: "toolbar"}, copy, download, restore, status, words));
}

function card(project) {
  const apply = project.autoApply;
  const name = project.name;
  const where = tabOf(apply);
  const after = where === "sent" || where === "followup";
  const running = busy.has(name);
  const note = h("p", {class: "status", role: "status"}, cardNotes.get(name) || "");
  const fitClass = apply.fit >= 60 ? "fit-high" : apply.fit >= 40 ? "fit-mid" : "";
  const buttons = [];

  if (where === "review" || where === "ready") {
    if (emailEligible(apply)) {
      buttons.push(h("button", {type: "button", disabled: running, onclick: async () => {
        busy.add(name); setNote(name, "Sending…");
        try {
          const result = await send(name);
          setNote(name, result === "mailto"
            ? "Email sending isn't set up yet, so your mail app opened with the letter. Attach the résumé (Edit résumé → Download Word), send it, then choose Mark as applied."
            : "Sent ✓");
          if (result !== "mailto") showUndo("Application sent to " + apply.applyEmail + ".", async () => {});
        } catch (error) { setNote(name, error.message); }
        finally { busy.delete(name); renderQueue(); }
      }}, running ? "Sending…" : "Approve and send by email"));
    }
    buttons.push(h("button", {type: "button", class: emailEligible(apply) ? "ghost" : "", onclick: () => {
      navigator.clipboard?.writeText(apply.coverLetter || "").catch(() => {});
      const opened = window.open(apply.url, "_blank");
      if (!opened) { setNote(name, "Your browser blocked the new tab. Allow pop-ups for this site, or use the posting link: " + apply.url); return; }
      opened.opener = null;
      askSubmitted = name;
      setNote(name, "Cover letter copied. Paste it into the employer's form" + (answersText() ? ", and use Copy answers for the other questions" : "") + ". When you come back, we'll ask whether you applied.");
    }}, "Open employer page"));
    buttons.push(h("button", {type: "button", class: "ghost", onclick: () => { askSubmitted = ""; quickChange(name, {status: "applied", sentAt: new Date().toISOString()}, "Marked “" + apply.title + "” as applied."); }}, "Mark as applied"));
    buttons.push(h("button", {type: "button", class: "ghost", onclick: () => { askSubmitted = ""; quickChange(name, {status: "skipped"}, "Skipped “" + apply.title + "”."); }}, "Skip"));
  } else if (where === "followup") {
    const followUp = followUpText(apply);
    buttons.push(h("button", {type: "button", onclick: () => { navigator.clipboard?.writeText(followUp).catch(() => {}); setNote(name, "Follow-up copied ✓"); }}, "Copy follow-up"));
    if (apply.applyEmail) buttons.push(h("a", {class: "ghost-label", href: "mailto:" + encodeURIComponent(apply.applyEmail) + "?" +
      new URLSearchParams({subject: "Following up: " + apply.title, body: followUp}).toString().replace(/\+/g, "%20")}, "Email follow-up"));
    buttons.push(h("button", {type: "button", class: "ghost", onclick: () => quickChange(name, {followedUp: new Date().toISOString()}, "Marked as followed up.")}, "Mark followed up"));
  } else if (where === "skipped") {
    buttons.push(h("button", {type: "button", class: "ghost", onclick: () => quickChange(name, {status: emailEligible(apply) && mode() === "auto" ? "ready" : "review"}, "Moved “" + apply.title + "” back.")}, "Move back to review"));
  }

  const reply = after ? h("label", {class: "reply"}, "Reply ", h("select", {"aria-label": "Reply from " + apply.company,
    onchange: event => quickChange(name, {reply: event.target.value}, "Reply saved.")},
    ...[["none", "None yet"], ["interview", "Interview"], ["offer", "Offer"], ["rejected", "Rejected"]].map(([value, label]) => {
      const option = new Option(label, value); option.selected = (apply.reply || "none") === value; return option;
    }))) : null;
  const answers = answersText();
  const pick = after ? null : h("input", {type: "checkbox", class: "app-select", "aria-label": "Select " + apply.title + " at " + apply.company,
    onchange: event => { event.target.checked ? selected.add(name) : selected.delete(name); renderQueue(); }});
  if (pick) pick.checked = selected.has(name);

  // "Did you apply?" after coming back from the employer's page.
  const asked = askSubmitted === name && !after && document.visibilityState === "visible" && cardNotes.get(name)?.startsWith("Cover letter copied")
    ? h("div", {class: "ask"}, "Did you submit the application on the employer's page? ",
        h("button", {type: "button", onclick: () => { askSubmitted = ""; quickChange(name, {status: "applied", sentAt: new Date().toISOString()}, "Marked “" + apply.title + "” as applied."); }}, "Yes, I applied"),
        h("button", {type: "button", class: "ghost", onclick: () => { askSubmitted = ""; setNote(name, "Kept in your queue."); }}, "Not yet"))
    : null;

  const improve = after ? null : h("button", {type: "button", class: "ghost", disabled: running, onclick: async () => {
    if (busy.has(name)) return;
    // Whatever was typed is saved first and kept as the previous version.
    clearTimeout(letterTimers.get(name)); letterTimers.delete(name);
    const local = projects.find(p => p.name === name);
    const current = letterDrafts.get(name) ?? local?.autoApply.coverLetter ?? "";
    if (letterDrafts.has(name)) { await updateApply(name, {coverLetter: current}).catch(() => {}); if (local) local.autoApply.coverLetter = current; letterDrafts.delete(name); }
    busy.add(name); setNote(name, "Writing a new letter with AI… this can take up to a minute.");
    try {
      const warnings = await improveLetter(name, current);
      openLetters.add(name);
      setNote(name, "New letter written with AI. Review it below; Restore previous version brings the old one back." + (warnings.length ? " " + warnings.join(" ") : ""));
    } catch (error) { setNote(name, (aiErrors[error.status] || (error.status ? "The AI letter could not be written: " + error.message : error.message)) + " Your letter is unchanged."); }
    finally { busy.delete(name); renderQueue(); }
  }}, running && cardNotes.get(name)?.startsWith("Writing") ? "Writing…" : "Improve letter with AI");

  return h("article", {class: "app" + (selected.has(name) ? " selected" : "")},
    h("div", {class: "app-top"},
      h("div", {style: "display:flex;align-items:flex-start"}, pick, h("div", {},
        h("h3", {}, h("a", {href: apply.url, target: "_blank", rel: "noopener noreferrer", class: "posting-link"}, apply.title)),
        h("p", {class: "meta"}, [apply.company, apply.location].filter(Boolean).join(" · ")),
        apply.skills?.length ? h("p", {class: "meta"}, "Matches your: " + apply.skills.slice(0, 8).join(", ")) : null,
        apply.search && $("queue-scope").value === "all" ? h("p", {class: "meta"}, "From search: " + apply.search) : null)),
      h("div", {class: "badges"},
        h("span", {class: "badge " + fitClass}, "Fit " + (apply.fit ?? "?") + "%"),
        apply.ats ? h("span", {class: "badge ats", title: "ATS score of the tailored résumé for this posting"}, "ATS " + (apply.atsBefore && apply.atsBefore !== apply.ats ? apply.atsBefore + " → " : "") + apply.ats + "%") : null,
        h("span", {class: "badge " + (emailEligible(apply) ? "email" : "")}, emailEligible(apply) ? "Apply by email" : "Employer site"),
        apply.reply && apply.reply !== "none" ? h("span", {class: "badge"}, {interview: "Interview", offer: "Offer", rejected: "Rejected"}[apply.reply]) : null,
        apply.trimmed ? h("span", {class: "badge", title: "Bullets left out so the résumé keeps its page length"}, "Trimmed " + apply.trimmed) : null,
        after ? h("span", {class: "badge sent"}, (apply.status === "sent" ? "Sent " : "Applied ") + new Date(apply.sentAt || Date.now()).toLocaleDateString()) : null)),
    h("div", {class: "toolbar"},
      ...buttons,
      h("a", {class: "ghost-label", href: "/enhance-cv?" + new URLSearchParams({project: name}), target: "_blank",
        onclick: () => { refreshOnReturn = true; setNote(name, "The résumé opened in a new tab. Changes save automatically; this card updates when you come back."); }}, "Edit résumé"),
      h("button", {type: "button", class: openLetters.has(name) ? "" : "ghost", "aria-expanded": String(openLetters.has(name)),
        onclick: () => { openLetters.has(name) ? openLetters.delete(name) : openLetters.add(name); renderQueue(); }}, openLetters.has(name) ? "Hide cover letter" : "Cover letter"),
      answers && !after ? h("button", {type: "button", class: "ghost", onclick: () => { navigator.clipboard?.writeText(answers).catch(() => {}); setNote(name, "Your answers are on the clipboard ✓"); }}, "Copy answers") : null,
      improve, reply),
    asked,
    openLetters.has(name) ? letterEditor(name, apply) : null,
    where === "followup" ? h("pre", {}, followUpText(apply)) : null,
    note);
}

function answersText() {
  const labels = {"aa-ans-notice": "Notice period", "aa-ans-start": "Earliest start date", "aa-ans-salary": "Salary expectation",
    "aa-ans-permit": "Work permit", "aa-ans-years": "Years of relevant experience", "aa-ans-languages": "Languages",
    "aa-ans-relocate": "Willing to relocate", "aa-ans-links": "LinkedIn / portfolio"};
  return answerFields.map(id => $(id).value.trim() ? labels[id] + ": " + $(id).value.trim() : "").filter(Boolean).join("\n");
}
function followUpText(apply) {
  const name = (projects.find(p => p.autoApply === apply)?.name || "");
  return "Dear Hiring Manager,\n\nI applied for the " + apply.title + " role" + (apply.company ? " at " + apply.company : "") + " on " +
    new Date(apply.sentAt || apply.queuedAt).toLocaleDateString() + " and wanted to follow up. I am still very interested in the role and would be glad to " +
    "share more about my experience or answer any questions.\n\nThank you for your time.\n\nKind regards";
}

// ---------- Page length ----------
// The tailored résumé keeps the page length of the résumé it came from: the least relevant bullet (the last one of the
// entry with the most bullets) is left out until it fits.
let measureSheet;
function keepPageLength(doc) {
  measureSheet ||= document.body.appendChild(h("article", {class: "sheet", "aria-hidden": "true", style: "position:absolute;left:-10000px;top:0"}));
  const paper = doc.settings?.paper === "letter" ? "letter" : "a4";
  measureSheet.className = "sheet" + (paper === "letter" ? " letter" : "");
  const target = doc.settings?.pages === 2 ? 2 : 1;
  let trimmed = 0;
  for (let i = 0; i < 40; i++) {
    const fit = fitToPages({sheet: measureSheet, paper, target, settings: doc.settings, render: overrides => renderResumeHtml(doc, overrides)});
    if (fit.fits) break;
    const items = doc.sections.filter(s => s.visible !== false && (s.type === "experience" || s.type === "projects")).flatMap(s => s.items)
      .filter(item => String(item.bullets || "").split("\n").filter(Boolean).length > 1);
    if (!items.length) break;
    const longest = items.reduce((a, b) => String(b.bullets).split("\n").length > String(a.bullets).split("\n").length ? b : a);
    longest.bullets = String(longest.bullets).split("\n").filter(Boolean).slice(0, -1).join("\n");
    trimmed++;
  }
  measureSheet.innerHTML = "";
  return trimmed;
}

// ---------- AI cover letters ----------
async function aiLetter(doc, job, language) {
  return (await requestAiLetter(doc, job, job.description, language)).letter;
}

// ---------- Find and prepare ----------
async function baseResume() {
  const choice = $("aa-base").value;
  if (choice.startsWith("project:")) {
    const body = await api(projectUrl(choice.slice(8)));
    return {doc: migrateResume(body.document), cv: body.cv || body.document?.sourceCv || ""};
  }
  const {doc} = await loadDocument("resume","studio:resume:"+storageKey,migrateResume,emptyResume);
  return {doc, cv: doc.sourceCv || ""};
}

function uniqueName(base) {
  const taken = new Set(projects.map(p => p.name));
  const name = base.replace(/\s+/g, " ").trim().slice(0, 190);
  if (!taken.has(name)) return name;
  for (let n = 2; ; n++) if (!taken.has(name + " (" + n + ")")) return name + " (" + n + ")";
}


$("aa-form").addEventListener("submit", async event => {
  event.preventDefault();
  saveSettings();
  const previewOnly=event.submitter?.id==="aa-preview";
  const filters=serverSettings();
  const auto = !previewOnly && filters.mode === "auto";
  if (auto && !$("aa-consent").checked) { $("aa-consent").closest("details").open = true; $("aa-consent").focus(); status("Tick the consent box to let automatic mode send email applications, or choose Review each application."); return; }
  if (!titles().length) { $("aa-role").focus(); return; }
  if (!countries().length) { status("Choose at least one country."); return; }
  if (!filters.levels.length) {status("Choose at least one seniority level.");return;}
  const runId=new Date().toISOString();
  $("aa-run").disabled = $("aa-preview").disabled = $("aa-entry-only").disabled = true;
  $("aa-form").querySelectorAll("input,select").forEach(el=>{el.disabled=true;});
  $("aa-results").hidden=true;
  previewUrls=previewOnly ? new Set() : null;
  if (!previewOnly) localStorage.setItem(scopeKey,runId);
  $("queue-scope").value="latest";
  selected.clear();renderQueue();
  const bar = $("aa-bar");
  bar.style.width = "5%";
  try {
    let base, cv;
    if (!previewOnly) {
      ({doc: base, cv} = await baseResume());
      if (resumeText(base).length < 80) throw Error("Choose a résumé before preparing applications.");
    }
    status("Searching job sources…");
    const data = await searchAll(filters,(index, total, title, country) => {
      status("Searched " + index + " of " + total + ": " + title + " in " + {germany: "Germany", us: "the United States", india: "India"}[country] + "…");
      bar.style.width = (5 + 20 * index / total) + "%";
    });
    bar.style.width = "25%";
    // Listings that arrived without their text (some Federal Employment Agency results) get it now, so fit can be scored.
    const short = previewOnly ? [] : data.jobs.filter(job => job.detailId && String(job.description || "").length < 400).slice(0, 20);
    let nextDetail = 0;
    await Promise.all(Array.from({length: Math.min(4, short.length)}, async () => {
      while (nextDetail < short.length) {
        const job = short[nextDetail++];
        try { const detail = await api("/api/job-detail?" + new URLSearchParams({source: "bundesagentur", id: job.detailId})); if (detail.description) job.description = detail.description; }
        catch { /* Kept with its short text. */ }
      }
    }));
    const existing = projects.filter(p => p.autoApply && p.autoApply.status !== "preparing").map(p => p.autoApply);
    const queued = new Set(existing.map(a => a.url));
    const queuedJobs = new Set(existing.map(a => sameJobKey(a.title, a.company)));
    const minFit = Number($("aa-fit").value);
    const matched=matchingJobs(data.jobs,base,filters,existing);
    if (data.failed.length === data.searches && !data.jobs.length) throw Error(data.failed.join(". "));
    showMatches(matched,filters,data);
    if (previewOnly) {
      previewUrls=new Set(matched.map(({job})=>job.url));
      renderQueue();
      status(matched.length+" matching jobs. Preview complete.");
      return;
    }
    const candidates = pickJobs(data.jobs,base,filters,existing,matched);
    if (!candidates.length) {
      const found = (data.jobs || []).length;
      const best = Math.max(0, ...(data.jobs || []).map(job => jobFit(job, base, titles()).fit));
      const already = (data.jobs || []).filter(job => queued.has(job.url) || queuedJobs.has(sameJobKey(job.title, job.company))).length;
      const shortMatches = matched.filter(({job}) => String(job.description || "").trim().length <= 120).length;
      status((matched.length ? matched.length + " jobs matched. No applications prepared. " : "No new jobs matched your filters. ") + found + " regional listings checked, " + matched.length +
        " matched your filters" + (shortMatches ? ", " + shortMatches + " need the full description" : "") +
        (already ? ", " + already + " listings already in your applications" : "") + ". Minimum fit " + minFit +
        "%, highest fit before filters " + best + "%.");
      return;
    }
    let prepared = 0, sent = 0, mailto = 0, done = 0;
    const searchLabel = [titles().join(", "), $("aa-city").value.trim() || countries().map(c => ({germany: "Germany", us: "US", india: "India"})[c]).join(", ")].filter(Boolean).join(" · ");
    const problems = [];
    // Names are chosen first, in order, so parallel saves never pick the same one.
    const work = candidates.map(item => {
      const name = uniqueName(item.job.title + " – " + (item.job.company || "Employer"));
      projects.push({name, autoApply: {url: item.job.url, title: item.job.title, company: item.job.company || "", status: "preparing"}});
      return {...item, name};
    });
    const toSend = [];
    let stop = false;
    const prepareOne = async ({job, fit, skills, name}) => {
      const {doc: tailored, atsBefore, ats} = optimizeForJob(base, job, cv);
      const trimmed = keepPageLength(tailored);
      let coverLetter = coverLetterFor(tailored, job), letterByAi = false;
      if ($("aa-ai-letters").checked && health.drafting) {
        const language = $("aa-german-letters").checked && job.language === "German" ? "de" : "en";
        try { coverLetter = await aiLetter(tailored, job, language); letterByAi = true; } catch { /* The letter written without AI is kept. */ }
      }
      const channel = job.country !== "germany" && job.applyEmail ? "email" : "employer";
      const autoApply = {runId, search: searchLabel, language: job.language || "", country:job.country,url: job.url, title: job.title, company: job.company || "", location: job.location || "", channel,
        applyEmail: job.applyEmail || "", fit, skills, ats, atsBefore, trimmed, letterByAi, coverLetter, queuedAt: new Date().toISOString(),
        status: auto && channel !== "email" ? "ready" : auto ? "sending" : "review"};
      try {
        await putProject(name, {document: tailored, cv, job: job.description, title: job.title, layout: "auto", pages: "auto",
          matchJob: job.description, status: "", appliedOn: "", autoApply});
        const local = projects.find(p => p.name === name); if (local) local.autoApply = autoApply;
        prepared++;
        if (auto && channel === "email") toSend.push({name, job});
      } catch (error) {
        problems.push(job.title + ": " + error.message);
        if (error.status === 402) stop = true;
      }
      done++;
      status("Prepared " + done + " of " + work.length + ": " + job.title + " at " + (job.company || "the employer") + "…");
      bar.style.width = (25 + 60 * done / work.length) + "%";
    };
    let next = 0;
    await Promise.all(Array.from({length: Math.min(3, work.length)}, async () => {
      while (next < work.length && !stop) await prepareOne(work[next++]);
    }));
    for (const [index, {name, job}] of toSend.entries()) {
      status("Sending " + (index + 1) + " of " + toSend.length + " by email: " + job.title + "…");
      const result = await send(name).catch(error => { problems.push(job.title + ": " + error.message); return "failed"; });
      if (result === "sent") sent++;
      else {
        if (result === "mailto") mailto++;
        await updateApply(name, {status: "ready"}).catch(() => {});
      }
      bar.style.width = (85 + 15 * (index + 1) / toSend.length) + "%";
    }
    await loadProjects();
    tab = auto ? (sent ? "sent" : "ready") : "review";
    renderQueue();
    loadHealth();
    localStorage.setItem(lastRunKey, JSON.stringify({at: new Date().toISOString(), prepared, sent}));
    showLastRun();
    status([prepared + (prepared === 1 ? " application" : " applications") + " prepared" + (auto ? "" : " for your review") +
      " from " + data.jobs.length + " jobs in " + data.searches + (data.searches === 1 ? " search" : " searches") + ".",
      data.failed.length && data.failed.length + " search(es) failed.",
      sent && sent + " sent by email.", mailto && "Email sending isn't set up, so " + mailto + " email application(s) wait in Ready to submit.",
      auto && prepared - sent - mailto > 0 && "Postings without an email address wait in Ready to submit: open each employer page to finish.",
      problems.length && "Not prepared: " + problems.slice(0, 3).join("; ")].filter(Boolean).join(" "));
  } catch (error) {
    status(error.message);
  } finally {
    $("aa-form").querySelectorAll("input,select").forEach(el=>{el.disabled=false;});
    $("aa-run").disabled = $("aa-preview").disabled = $("aa-entry-only").disabled = false;
    setTimeout(() => { bar.style.width = "0"; }, 800);
  }
});

let serverRun = null;
async function loadServerRun() {
  try {
    const data = await api("/api/auto-apply/settings");
    serverRun = data.lastRun ? {at: new Date(data.lastRun).toISOString(), summary: data.lastSummary} : null;
    if (serverRun?.summary) $("aa-server-run").textContent = "Last daily run on the server " + new Date(serverRun.at).toLocaleString() + ": " +
      serverRun.summary.prepared + " prepared, " + serverRun.summary.sent + " sent" + (serverRun.summary.note ? ". " + serverRun.summary.note : ".");
  } catch { /* The page works without it. */ }
}
function showLastRun() {
  try {
    const last = JSON.parse(localStorage.getItem(lastRunKey) || "null");
    $("aa-last").textContent = last ? "Last run " + new Date(last.at).toLocaleString() + ": " + last.prepared + " prepared" + (last.sent ? ", " + last.sent + " sent" : "") + "." : "";
  } catch { $("aa-last").textContent = ""; }
}

// ---------- Queue search, CSV export, batch open, AI cover letters ----------
$("queue-search").addEventListener("input", () => renderQueue());
$("export-csv").addEventListener("click", () => {
  const rows = [["Title", "Company", "Location", "Status", "Fit %", "ATS %", "Channel", "Apply email", "Posting", "Prepared", "Sent or applied"]];
  for (const p of projects.filter(p => p.autoApply)) {
    const a = p.autoApply;
    rows.push([a.title, a.company, a.location, a.status, a.fit, a.ats, a.channel, a.applyEmail, a.url, a.queuedAt, a.sentAt]);
  }
  const csv = rows.map(row => row.map(value => '"' + String(value ?? "").replace(/"/g, '""') + '"').join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\ufeff" + csv], {type: "text/csv;charset=utf-8"}));
  const link = h("a", {href: url, download: "applications-" + new Date().toLocaleDateString("en-CA") + ".csv"});
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  $("queue-status").textContent = "Exported " + (rows.length - 1) + " applications.";
});
$("batch-open").addEventListener("click", () => {
  const chosen = projects.filter(p => selected.has(p.name) && p.autoApply?.url).slice(0, 5);
  let blocked = 0;
  // window.open returns nothing when "noopener" is passed, so the link back to this page is cut after opening instead.
  for (const p of chosen) { const tab = window.open(p.autoApply.url, "_blank"); if (tab) tab.opener = null; else blocked++; }
  if (chosen[0]) navigator.clipboard?.writeText(chosen[0].autoApply.coverLetter || "").catch(() => {});
  $("queue-status").textContent = blocked ? "Your browser blocked " + blocked + " of the pages: allow pop-ups for this site and try again."
    : "Opened " + chosen.length + " employer page(s)" + (selected.size > 5 ? " (at most 5 at a time)" : "") + ". The first cover letter is on the clipboard. Mark them as applied once submitted.";
});
// Asks the AI for a letter body, cleans it and returns the whole letter. Throws an error with a plain message (and the
// HTTP status where there was one) when no usable letter came back; the existing letter is then left as it is.
async function requestAiLetter(doc, apply, description, language) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), window.__aiTimeoutMs || 90000);
  let data;
  try {
    data = await api("/api/draft", {method: "POST", headers: {"Content-Type": "application/json"}, signal: controller.signal,
      body: JSON.stringify({kind: "cover_letter", profile: resumeText(doc).slice(0, 12000), language,
        job: [apply.title, apply.company, description].filter(Boolean).join("\n").slice(0, 9000)})});
  } catch (error) {
    if (error.name === "AbortError") throw Object.assign(Error("The AI took too long to answer."), {status: 0});
    throw error;
  } finally { clearTimeout(timer); }
  const cleaned = cleanAiLetter(data.cover_letter, {name: doc.personal.name || "", company: apply.company || "", title: apply.title || "", language});
  if (!cleaned.ok) throw Object.assign(Error(cleaned.warnings.join(" ")), {status: 0});
  return {letter: cleaned.letter, warnings: [...(data.warnings || []), ...cleaned.warnings]};
}

// Rewrites one application's letter. `current` is the letter as the user last saw it, kept as the previous version.
async function improveLetter(name, current) {
  const body = await api(projectUrl(name));
  const a = body.autoApply;
  const language = $("aa-german-letters").checked && a.language === "German" ? "de" : "en";
  const {letter, warnings} = await requestAiLetter(migrateResume(body.document), a, body.job, language);
  await updateApply(name, {coverLetter: letter, letterByAi: true, letterEdited: false, previousLetter: current ?? a.coverLetter ?? ""});
  return warnings;
}

// ---------- Copilot browser extension ----------
// The extension's bridge script answers on this page; Connect creates a Copilot key and hands it, with the answers to
// common questions, to the extension. Messages go only to and from this same page.
let copilotInstalled = false;
const copilotAnswers = () => Object.fromEntries(answerFields.map(id => [id, $(id).value.trim()]).filter(([, value]) => value));
const toCopilot = data => window.postMessage({source: "one-platform-page", ...data}, location.origin);
// Installing: browsers do not let websites install extensions, so before Copilot is in the stores the button downloads
// it with guided steps; once COPILOT_CHROME_URL / COPILOT_EDGE_URL are set, it opens the store page for one-click install.
const browserName = /Edg\//.test(navigator.userAgent) ? "edge" : /Chrome\//.test(navigator.userAgent) && !/OPR\/|Brave/.test(navigator.userAgent) ? "chrome" : "other";
function renderCopilotInstall() {
  const box = $("copilot-install");
  box.hidden = copilotInstalled;
  if (copilotInstalled) return;
  const store = health.copilot?.[browserName];
  const supported = browserName !== "other";
  $("copilot-store").hidden = !store || !supported;
  if (store) { $("copilot-store").href = store; $("copilot-store").textContent = browserName === "edge" ? "Add to Edge" : "Add to Chrome"; }
  $("copilot-download").hidden = Boolean(store) || !supported;
  $("copilot-version").textContent = !store && supported && health.copilot?.version ? "Version " + health.copilot.version : "";
  $("copilot-ext-url").textContent = browserName === "edge" ? "edge://extensions" : "chrome://extensions";
  $("copilot-browser-note").hidden = supported;
}
$("copilot-download").addEventListener("click", () => {
  sessionStorage.setItem("copilot-installing", "1");
  $("copilot-steps").hidden = false;
  $("copilot-status").textContent = "Downloading Copilot… follow the steps below, then come back to this tab.";
});
$("copilot-store").addEventListener("click", () => {
  sessionStorage.setItem("copilot-installing", "1");
  $("copilot-status").textContent = "Install Copilot from the store page, then come back to this tab.";
});
$("copilot-copy").addEventListener("click", () => {
  navigator.clipboard?.writeText($("copilot-ext-url").textContent).then(() => { $("copilot-copy").textContent = "Copied ✓"; }, () => {});
});
// Extensions only start on pages opened after they were installed, so coming back reloads the page once to detect it.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && !copilotInstalled && sessionStorage.getItem("copilot-installing") === "1") location.reload();
});

function showCopilot(connected) {
  $("copilot-status").textContent = !copilotInstalled ? "The extension is not installed in this browser yet. See How to install."
    : connected ? "Copilot is connected. Open an application form on an employer's site and choose Autofill."
    : "The extension is installed. Choose Connect Copilot to link it to your account.";
  if (!copilotInstalled) $("copilot-status").textContent = browserName === "other" ? "Copilot needs Google Chrome or Microsoft Edge."
    : "Install Copilot in this browser: it fills application forms on employer sites with your résumé, letter and answers.";
  $("copilot-connect").disabled = !copilotInstalled;
  $("copilot-connect").hidden = connected;
  $("copilot-disconnect").hidden = !connected;
  renderCopilotInstall();
  // Just installed (through the button here, or the extension opened this page after installing): ask before connecting.
  const justInstalled = sessionStorage.getItem("copilot-installing") === "1" || new URLSearchParams(location.search).get("copilot") === "installed";
  $("copilot-confirm").hidden = !(copilotInstalled && !connected && justInstalled);
  if (connected || !copilotInstalled) $("copilot-confirm").hidden = true;
}
window.addEventListener("message", event => {
  if (event.source !== window || event.origin !== location.origin || event.data?.source !== "one-platform-copilot") return;
  const data = event.data;
  if (data.type === "ready") { copilotInstalled = true; toCopilot({type: "hello"}); }
  if (data.type === "status") { copilotInstalled = true; showCopilot(data.connected); }
  if (data.type === "connected") { showCopilot(data.ok); if (!data.ok) $("copilot-status").textContent = "Could not connect: " + (data.error || "unknown error"); }
});
$("copilot-connect").addEventListener("click", async () => {
  $("copilot-connect").disabled = true;
  try {
    const {token} = await api("/api/copilot/connect", {method: "POST"});
    toCopilot({type: "connect", token, answers: copilotAnswers()});
  } catch (error) { $("copilot-status").textContent = "Could not connect: " + error.message; $("copilot-connect").disabled = false; }
});
const endInstallPrompt = () => {
  sessionStorage.removeItem("copilot-installing");
  if (new URLSearchParams(location.search).has("copilot")) history.replaceState(null, "", location.pathname);
  $("copilot-confirm").hidden = true;
};
$("copilot-confirm-yes").addEventListener("click", () => { endInstallPrompt(); $("copilot-connect").click(); });
$("copilot-confirm-no").addEventListener("click", () => {
  endInstallPrompt();
  $("copilot-status").textContent = "Copilot is installed but not connected. Choose Connect Copilot whenever you are ready.";
});
$("copilot-disconnect").addEventListener("click", async () => {
  await api("/api/copilot/connect", {method: "DELETE"}).catch(() => {});
  toCopilot({type: "disconnect"});
});
// Answers changed on this page reach the extension too.
answerFields.forEach(id => $(id).addEventListener("change", () => toCopilot({type: "answers", answers: copilotAnswers()})));
toCopilot({type: "hello"});
setTimeout(() => { if (!copilotInstalled) showCopilot(false); }, 1500);

loadSettings();
// Empty answers and an empty job title come from the profile page, so they are typed once. What is filled in here wins.
api("/api/profile/details").then(data => {
  let filled = 0;
  for (const id of answerFields) if (!$(id).value.trim() && data.answers?.[id]) { $(id).value = data.answers[id]; filled++; }
  if (!$("aa-role").value.trim() && data.profile?.prefs?.titles?.length) { $("aa-role").value = data.profile.prefs.titles.slice(0, 5).join(", "); filled++; }
  if (filled) { saveSettings(); updateFilterSummary(); }
}).catch(() => { /* the page works without a profile */ });
if (resetIncompatibleCity()) saveSettings();
updateFilterSummary();
showConsent();
showLastRun();
loadHealth();
loadProjects().then(loadServerRun).then(() => {
  // Once a day, when chosen: run the saved search on opening the page.
  const local = JSON.parse(localStorage.getItem(lastRunKey) || "null");
  const last = [local, serverRun].filter(Boolean).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0] || null;
  if ($("aa-daily").checked && titles().length && (!last || Date.now() - Date.parse(last.at) > 20 * 3600000)) {
    status("Running your daily search…");
    $("aa-form").requestSubmit();
  }
}).catch(error => { $("queue-status").textContent = error.message; });

