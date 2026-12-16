const $ = id => document.getElementById(id);
const tools = document.querySelector(".navbar details");
document.addEventListener("click", event=>{if(!tools.contains(event.target) || event.target.closest("a")) tools.open=false;});
document.addEventListener("keydown",event=>{if(event.key==="Escape" && tools.open){tools.open=false;tools.querySelector("summary").focus();}});
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const esc = s => String(s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));

/* ---------- Shared vocabulary for the demos ---------- */
const VOCAB = ["python","sql","kafka","spark","airflow","dbt","delta lake","docker","kubernetes","terraform","power bi","tableau","looker",
  "excel","a/b testing","experimentation","statistics","forecasting","stakeholders","dashboards","etl","aws","azure","gcp","machine learning",
  "pandas","snowflake","product analytics","communication","streaming","data modelling","reporting"];
const ALIASES = {"stakeholder":"stakeholders","dashboard":"dashboards","a/b test":"a/b testing","modeling":"data modelling","modelling":"data modelling","data models":"data modelling","report":"reporting","forecast":"forecasting"};
function termsIn(text) {
  const t = " " + String(text).toLowerCase().replace(/[^a-z0-9/+#. -]+/g, " ") + " ";
  const found = new Set();
  for (const v of VOCAB) if (t.includes(" " + v + " ") || t.includes(" " + v + ".") || t.includes(" " + v + ",") || t.includes(" " + v + "s ")) found.add(v);
  for (const [a, v] of Object.entries(ALIASES)) if (t.includes(" " + a)) found.add(v);
  return [...found];
}
function titleOf(text) {
  const lines = String(text).split(/\n/).map(l => l.trim()).filter(l => l && !/^(about (the )?(job|role)|job description|overview)$/i.test(l));
  const first = lines[0] || "";
  if (first && first.length <= 80 && !/[.!?]$/.test(first) && /[A-Za-z]/.test(first)) return first;
  const m = String(text).match(/\b(?:hiring|looking for|seeking|join (?:us|our team) as)\s+an?\s+((?:[A-Z][\w&/+-]*|of|and|&|–|-)(?:\s+(?:[A-Z][\w&/+-]*|of|and|&|–|-|\([^)]{1,12}\))){0,7})/);
  return m ? m[1].replace(/\s+(?:of|and|&|–|-)$/, "") : "";
}

/* ---------- Hero: live tailoring console ---------- */
const JOBS = [
  "Senior Data Engineer (m/f/d)\nBuild streaming pipelines with Kafka, Spark and Delta Lake. Orchestrate with Airflow, model data in dbt and ship with Docker and Kubernetes on Azure. Strong Python and SQL.",
  "Product Analyst – Growth\nRun A/B testing and experimentation, build dashboards in Looker or Power BI, write SQL and Python, and turn product analytics into decisions with stakeholders.",
  "About the job\nWe are hiring a BI Developer to own Power BI dashboards, data modelling in Snowflake and forecasting for finance stakeholders. Excel and clear communication matter."
];
const BULLETS = [
  "Built Kafka and Spark streaming pipelines into Delta Lake processing 2M events a day",
  "Ran A/B testing on checkout changes and presented results to product stakeholders",
  "Designed Power BI dashboards used by 40 finance managers for weekly reporting",
  "Modelled warehouse tables in dbt and Snowflake with tests and documentation",
  "Orchestrated nightly jobs in Airflow and containerised them with Docker",
  "Wrote SQL and Python forecasting models for monthly demand planning"
];
const SKILLS = ["Python","SQL","Kafka","Spark","Delta Lake","dbt","Airflow","Docker","Power BI","Snowflake","A/B testing","Forecasting","Excel","Dashboards","Stakeholders","Data modelling","Reporting","Streaming","Experimentation","Communication","Product analytics"];
const resumeTerms = new Set(termsIn(BULLETS.join(" ") + " " + SKILLS.join(" ")));
const list = $("hero-bullets");
BULLETS.forEach((b, i) => { const li = document.createElement("li"); li.dataset.i = i; list.append(li); });
function highlight(text, hits) {
  let html = esc(text);
  for (const h of [...hits].sort((a, b) => b.length - a.length)) {
    const re = new RegExp("(^|[^\\w>])(" + h.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&") + "s?)(?=[^\\w]|$)", "gi");
    html = html.replace(re, "$1<mark>$2</mark>");
  }
  return html;
}
let version = "tailored";
const originalOrder = [5, 2, 1, 0, 3, 4];
const summaries = [
  "Builds streaming pipelines that process two million events a day for a retail marketplace.",
  "Runs checkout experiments and shares the results with product teams deciding what to build next.",
  "Builds Power BI dashboards that 40 finance managers use to review trading each week.",
  "Models warehouse tables in dbt and Snowflake, with tests and documentation for the team.",
  "Orchestrates nightly jobs in Airflow and packages them in Docker for repeatable deployments.",
  "Writes SQL and Python forecasts to help retail teams plan for monthly demand."
];
function animateNumber(el, from, to) {
  cancelAnimationFrame(el.tick);
  from = Number(el.textContent) || from;
  if (reduce) { el.textContent = to; return; }
  const start = performance.now();
  const step = now => { const k = Math.min(1, (now - start) / 600); el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))); if (k < 1) el.tick = requestAnimationFrame(step); };
  el.tick = requestAnimationFrame(step);
}
function tailor() {
  const job = $("demo-job").value;
  const want = termsIn(job);
  const hits = want.filter(term => resumeTerms.has(term));
  const missing = want.filter(term => !resumeTerms.has(term));
  const tailored = version === "tailored";
  const marks = tailored ? hits : [];
  const ranked = originalOrder.map(index => ({
    index, matches: termsIn(BULLETS[index]).filter(term => want.includes(term)).length
  }));
  if (tailored) ranked.sort((a, b) => b.matches - a.matches || a.index - b.index);
  const title = titleOf(job);
  $("hero-headline").textContent = tailored && title ? title : "Data & Analytics Engineer";
  const lead = ranked[0];
  const summary = tailored && lead.matches ? summaries[lead.index]
    : "Works across retail data engineering and analytics, from demand forecasts to product experiments and reporting.";
  $("hero-summary").innerHTML = highlight(summary, marks);
  const bullets = [...list.children];
  for (const {index} of ranked) {
    const item = bullets.find(li => Number(li.dataset.i) === index);
    item.innerHTML = highlight(BULLETS[index], marks);
    list.append(item);
  }
  const skills = [...SKILLS];
  if (tailored) skills.sort((a, b) => Number(hits.includes(b.toLowerCase())) - Number(hits.includes(a.toLowerCase())));
  const compact = $("hero-sheet").dataset.compact === "true";
  $("hero-skills").innerHTML = highlight((compact ? skills.slice(0, 7) : skills).join(", "), marks);
  $("radar").innerHTML = hits.map(t => '<span class="kw hit">✓ ' + esc(t) + '</span>').join("")
    + missing.map(t => '<span class="kw miss">+ ' + esc(t) + '</span>').join("");
  $("match-count").textContent = want.length ? hits.length + "/" + want.length + " keywords" : "";
  $("match-count").style.setProperty("--coverage", (want.length ? 100 * hits.length / want.length : 0) + "%");
  $("ring-text").textContent = !want.length ? "Add a posting with skills to check them against the sample résumé."
    : missing.length ? "Outside this sample résumé: " + missing.join(", ") + "."
    : "The sample résumé includes every keyword checked here.";
  $("preview-status").textContent = (tailored ? "Tailored" : "Original") + " résumé. " + (title || "Custom posting") + ". "
    + (want.length ? hits.length + " of " + want.length + " job keywords found." : "");
}
function showVersion(next) {
  version = next;
  document.querySelectorAll("[data-version]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.version === next)));
  tailor();
  if (!reduce) $("hero-sheet").animate([{opacity: .7, transform: "translateY(3px)"}, {opacity: 1, transform: "none"}], {duration: 180});
}
document.querySelectorAll("[data-version]").forEach(btn => btn.addEventListener("click", () => showVersion(btn.dataset.version)));
$("toggle-bullets").addEventListener("click", () => {
  const expand = $("hero-sheet").dataset.compact === "true";
  $("hero-sheet").dataset.compact = String(!expand);
  $("toggle-bullets").setAttribute("aria-expanded", String(expand));
  $("toggle-bullets").textContent = expand ? "Show fewer bullets" : "Show all 6 bullets";
  tailor();
});
let jobTimer;
$("demo-job").addEventListener("input", () => {
  document.querySelectorAll("[data-job]").forEach(b => b.setAttribute("aria-pressed", String(JOBS[b.dataset.job] === $("demo-job").value)));
  clearTimeout(jobTimer);
  jobTimer = setTimeout(tailor, 120);
});
document.querySelectorAll("[data-job]").forEach(btn => btn.addEventListener("click", () => {
  clearTimeout(jobTimer);
  document.querySelectorAll("[data-job]").forEach(b => b.setAttribute("aria-pressed", String(b === btn)));
  $("demo-job").value = JOBS[btn.dataset.job];
  showVersion(version);
}));
/* ---------- ATS lab ---------- */
const CATS = [["Job keywords", 40], ["Job title", 10], ["Standard sections", 15], ["Contact and layout", 15], ["Achievement bullets", 12], ["Length", 8]];
const BASE = [0.45, 0.3, 0.8, 0.6, 0.4, 1];
const FIX = {title: [1, 1], keywords: [0, 0.82], numbers: [4, 0.95], layout: [3, 1], openers: [4, 0.95]};
$("lab-bars").innerHTML = CATS.map(([name, max], i) => '<div class="bar"><span>' + name + '</span><span class="track"><span class="fill" id="bar' + i + '"></span></span><span id="barv' + i + '"></span></div>').join("");
let labLast = 0;
function lab() {
  const parts = [...BASE];
  document.querySelectorAll("[data-fix]").forEach(box => {
    if (!box.checked) return;
    const [cat, value] = FIX[box.dataset.fix];
    if (box.dataset.fix === "openers") parts[cat] = Math.max(parts[cat], document.querySelector("[data-fix=numbers]").checked ? 1 : 0.6);
    else parts[cat] = Math.max(parts[cat], value);
  });
  if (document.querySelector("[data-fix=layout]").checked) parts[2] = 1;
  let total = 0;
  CATS.forEach(([, max], i) => {
    const points = Math.round(parts[i] * max); total += points;
    $("bar" + i).style.width = (parts[i] * 100) + "%"; $("barv" + i).textContent = points + "/" + max;
  });
  animateNumber($("lab-score"), labLast, total); labLast = total;
  const target = +$("lab-target").value;
  $("lab-target-v").textContent = target + "%";
  $("lab-verdict").textContent = total >= target ? "Target reached" : total >= 75 ? "Almost there" : "Needs work";
  $("score-ring").style.strokeDashoffset = 100 - total;
  const off = [...document.querySelectorAll("[data-fix]")].filter(b => !b.checked).length;
  $("lab-note").textContent = total >= target ? "The sample résumé meets your target." : (target - total) + " points to go" + (off ? ": switch on another fix." : ". Some targets need content only you can add.");
}
document.querySelectorAll("[data-fix]").forEach(b => b.addEventListener("change", lab));
$("lab-target").addEventListener("input", lab);

/* ---------- Bullet morph ---------- */
const EXAMPLES = [
  {q: "How many people used the dashboards?", n: "40 finance managers", steps: [
    "Responsible for dashboards.",
    "Responsible for <ins>Power BI</ins> dashboards for <ins>finance reporting</ins>.",
    "Built Power BI dashboards for finance reporting, <ins>used by {n}</ins>.",
    "<ins>Built</ins> Power BI finance dashboards used by {n}, <ins>replacing weekly spreadsheets</ins>."]},
  {q: "How much faster, or how much data?", n: "30% faster runs", steps: [
    "Worked on data pipelines.",
    "Worked on <ins>Kafka</ins> and <ins>Airflow</ins> data pipelines into <ins>Delta Lake</ins>.",
    "Rebuilt Kafka and Airflow pipelines into Delta Lake, <ins>giving {n}</ins>.",
    "<ins>Rebuilt</ins> Kafka and Airflow pipelines into Delta Lake for {n} <ins>and fewer failed loads</ins>."]},
  {q: "What changed because of the test?", n: "a 6% lift in checkout conversion", steps: [
    "Helped with experiments.",
    "Helped run <ins>A/B testing</ins> on the <ins>checkout</ins> with <ins>stakeholders</ins>.",
    "Ran A/B testing on the checkout with stakeholders, <ins>leading to {n}</ins>.",
    "<ins>Designed and ran</ins> checkout A/B tests with product stakeholders, leading to {n}."]}
];
let ex = 0;
const STEP_NAMES = ["Original", "Job's words", "Your result", "Tightened"];
function morph() {
  const step = +$("morph-range").value;
  const n = esc($("morph-number").value.trim() || EXAMPLES[ex].n);
  $("morph-stage").innerHTML = EXAMPLES[ex].steps[step].replaceAll("{n}", n);
  $("morph-step-name").textContent = "Step " + (step + 1) + " · " + STEP_NAMES[step];
}
document.querySelectorAll("[data-ex]").forEach(btn => btn.addEventListener("click", () => {
  ex = +btn.dataset.ex;
  document.querySelectorAll("[data-ex]").forEach(b => b.setAttribute("aria-pressed", String(b === btn)));
  $("morph-q").textContent = EXAMPLES[ex].q; $("morph-number").value = EXAMPLES[ex].n; morph();
}));
$("morph-range").addEventListener("input", morph);
$("morph-number").addEventListener("input", () => { if (+$("morph-range").value < 2) $("morph-range").value = 2; morph(); });

/* ---------- Layout studio ---------- */
const ROLES = [
  ["Data & Analytics Engineer · Northbridge Market", "2021 – Present", BULLETS.slice(0, 3)],
  ["Data Analyst · Lumen Health", "2019 – 2021", ["Automated weekly KPI reporting in SQL, saving 6 hours a week", "Built patient-flow dashboards in Tableau for 12 clinics", "Cleaned and joined appointment data with Python and pandas"]],
  ["BI Intern · Kestrel Logistics", "2018 – 2019", ["Mapped delivery delays by depot in Power BI", "Documented 40 data sources for the analytics team"]],
  ["Research Assistant · TU Berlin", "2017 – 2018", ["Ran statistics on survey data for two published papers", "Taught weekly Python tutorials to 25 students"]],
  ["Junior Analyst · Fable Retail", "2016 – 2017", ["Forecast store demand in Excel for 30 branches", "Built a price-change tracker used by buyers"]],
  ["Student Assistant · Library Systems", "2015 – 2016", ["Migrated the loans database to PostgreSQL", "Wrote SQL reports for the library board"]]
];
function studio() {
  const sheet = $("studio-sheet");
  const count = +$("studio-more").value;
  $("studio-more-v").textContent = count;
  const size = +$("studio-size").value;
  $("studio-size-v").textContent = size + " pt";
  sheet.innerHTML = '<div class="who"><div><h3>Alex Morgan</h3><div class="hl">Senior Data Engineer (m/f/d)</div></div><small>Berlin · alex@example.com · +49 30 1234567</small></div>' +
    '<h4>Summary</h4><p>Data engineer with five years of experience in Kafka, Spark, dbt and Airflow, building pipelines teams rely on every day.</p>' +
    "<h4>Experience</h4>" + ROLES.slice(0, count).map(([r, d, bs]) => '<div class="role-line"><b>' + r + "</b><em>" + d + "</em></div><ul>" + bs.map(b => "<li>" + esc(b) + "</li>").join("") + "</ul>").join("") +
    "<h4>Education</h4><p><b>M.Sc. Computer Science</b>, TU Berlin · 2019</p><h4>Skills</h4><p>" + SKILLS.slice(0, 14).join(", ") + "</p>";
  const frame = $("page-frame");
  sheet.style.setProperty("--fs", (size * frame.clientWidth / 794 * 96 / 72).toFixed(2) + "px");
  const fill = sheet.scrollHeight / frame.clientHeight;
  const over = fill > 1;
  $("fill-bar").style.width = Math.min(100, fill * 100) + "%";
  $("fill-bar").classList.toggle("over", over);
  frame.classList.toggle("over", over);
  $("fill-text").textContent = over ? "Fills " + fill.toFixed(2) + " pages: the builder would move to two pages, or trim the oldest entry to keep one."
    : "Fills " + fill.toFixed(2) + " of 1 page" + (fill < 0.8 ? ": a little short, the builder would enlarge type slightly." : ". A good one-page résumé.");
}
document.querySelectorAll("button[data-layout]").forEach(btn => btn.addEventListener("click", () => {
  document.querySelectorAll("button[data-layout]").forEach(b => b.setAttribute("aria-pressed", String(b === btn)));
  $("studio-sheet").dataset.layout = btn.dataset.layout; studio();
}));
document.querySelectorAll("[data-accent]").forEach(btn => btn.addEventListener("click", () => {
  document.querySelectorAll("[data-accent]").forEach(b => b.setAttribute("aria-pressed", String(b === btn)));
  $("studio-sheet").style.setProperty("--accent", btn.dataset.accent);
}));
$("studio-size").addEventListener("input", studio);
$("studio-more").addEventListener("input", studio);

$("demo-job").value=JOBS[0];
tailor();
lab();
morph();
studio();
document.fonts.ready.then(studio);

function choices(name, select) {
  const buttons = [...document.querySelectorAll("[data-"+name+"]")];
  const choose = btn => {
    buttons.forEach(other=>other.setAttribute("aria-pressed",String(other===btn)));
    select(btn.dataset[name]);
  };
  buttons.forEach(btn=>btn.addEventListener("click",()=>choose(btn)));
  choose(buttons.find(btn=>btn.getAttribute("aria-pressed")==="true"));
}
function refresh(el) {
  if (!reduce) el.animate([{opacity:.4,translate:"0 7px"},{opacity:1,translate:"0 0"}],{duration:320,easing:"ease-out"});
}

// All examples run locally. No CV, search or AI requests from the tour.
const listings = [
  ["Berlin, Germany","Data Engineer","Python · SQL · Kafka",92,13,52],
  ["London, UK","Product Analyst","SQL · A/B testing · Tableau",87,0,51],
  ["Bengaluru, India","BI Developer","Power BI · Excel · SQL",89,78,13]
];
let selected=0;
choices("city", value=>{
  selected=Number(value);
  const [city,role,skills,score]=listings[selected];
  $("city-name").textContent=city;
  $("job-name").textContent=role;
  $("job-tags").textContent=skills;
  $("match").textContent=score+"%";
  refresh($("map-job"));
  const earth=$("earth");
  earth.dataset.lon=listings[selected][4];
  earth.dataset.lat=listings[selected][5];
  earth.dispatchEvent(new Event("redraw"));
});
const fullOpening=$("opening").textContent;
choices("length",value=>{
  $("opening").textContent=value==="full" ? fullOpening :
    "I’d like to help Meridian spot changes in retail demand using my experience processing two million events a day with Kafka.";
  refresh($("stationery"));
});
choices("stage",value=>{
  document.querySelector(".milestones").style.setProperty("--done",Number(value)/3*75+"%");
  $("milestone").textContent=[
    "Job saved. Review the posting and tailor your documents.",
    "Application sent. Your résumé and letter are together here.",
    "Interview scheduled. Review the role and practise your examples.",
    "Offer received. Review the terms and note your reply date."
  ][value];
  refresh($("milestone"));
});
const interview=[
  ["How did you keep your pipeline reliable at two million events a day?",
   "Describe the traffic spike.","Explain the reliability target.","Walk through one safeguard you added.","Share how you measured reliability."],
  ["Tell me about a dashboard that changed a team’s decision.",
   "Name the team and its decision.","Explain what it needed to know.","Describe your choice of metrics.","Say what the team did differently."],
  ["How did you handle a surprising A/B test result?",
   "Set out the original hypothesis.","Describe what you had to verify.","Explain which checks you ran.","Share the decision and what you learned."]
];
let current=0;
function question() {
  const [prompt,...guide]=interview[current];
  $("question-index").textContent="Sample question 0"+(current+1)+" / 03";
  $("question").textContent=prompt;
  $("answer").innerHTML=guide.map((text,i)=>"<p><b>"+["Situation","Task","Action","Result"][i]+"</b>"+text+"</p>").join("");
  showAnswer(false);
  refresh($("question"));
}
function showAnswer(show){
  $("answer").hidden=!show;
  $("hint").setAttribute("aria-expanded",String(show));
  $("hint").textContent=show?"Hide answer guide":"Show answer guide";
}
$("hint").onclick=()=>showAnswer($("answer").hidden);
$("another").onclick=()=>{ current=(current+1)%interview.length; question(); };
question();

const reveal=new IntersectionObserver(entries=>{
  for(const entry of entries) if(entry.isIntersecting){
    if(!reduce) entry.target.animate([{opacity:.35,translate:"0 22px"},{opacity:1,translate:"0 0"}],{duration:600,easing:"cubic-bezier(.16,.7,.25,1)"});
    reveal.unobserve(entry.target);
  }
});
document.querySelectorAll(".reveal").forEach(el=>reveal.observe(el));
