// One Platform Copilot: fills the job application form on this page with the user's details, answers, résumé file and
// cover letter. It only fills empty fields, highlights what it filled, lists required questions it left for the user,
// and never submits. After the user submits, it offers to record the application as applied.
(() => {
  if (window.__onePlatformCopilot) return;
  window.__onePlatformCopilot = true;

  // ---------- Reading the form ----------
  const visible = el => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length) && getComputedStyle(el).visibility !== "hidden";
  const clean = text => String(text || "").replace(/\s+/g, " ").trim();
  // What a field asks for: its label, name, id, placeholder, ARIA label and the question text around it.
  function describe(el) {
    const parts = [el.name, el.id, el.getAttribute("autocomplete"), el.placeholder, el.getAttribute("aria-label"), el.getAttribute("data-automation-id")];
    if (el.id) document.querySelectorAll(`label[for="${CSS.escape(el.id)}"]`).forEach(label => parts.push(label.textContent));
    const wrapping = el.closest("label"); if (wrapping) parts.push(wrapping.textContent);
    for (const id of (el.getAttribute("aria-labelledby") || "").split(/\s+/).filter(Boolean)) parts.push(document.getElementById(id)?.textContent);
    // The question text in the field's container (Greenhouse, Lever, Workday and most forms put it there).
    let box = el.parentElement;
    for (let depth = 0; box && depth < 3; depth++, box = box.parentElement) {
      const text = clean([...box.childNodes].filter(n => n !== el && !(n.contains && n.contains(el)) ).map(n => n.textContent).join(" "));
      if (text && text.length < 200) { parts.push(text); break; }
    }
    return clean(parts.filter(Boolean).join(" ")).toLowerCase();
  }
  // The question as the user sees it, for "Still needs you": visible label text only, not field names or ids.
  function questionText(el) {
    const texts = [];
    if (el.id) document.querySelectorAll(`label[for="${CSS.escape(el.id)}"]`).forEach(label => texts.push(label.textContent));
    for (const id of (el.getAttribute("aria-labelledby") || "").split(/\s+/).filter(Boolean)) texts.push(document.getElementById(id)?.textContent);
    const wrapping = el.closest("label"); if (wrapping) texts.push([...wrapping.childNodes].filter(n => n.nodeType === 3 || !n.matches?.("input,select,textarea")).map(n => n.textContent).join(" "));
    texts.push(el.getAttribute("aria-label"), el.placeholder);
    const text = clean(texts.filter(Boolean).join(" ")).replace(/\s*\*\s*/g, " ").trim();
    return (text.length > 90 ? text.slice(0, 87).replace(/\s+\S*$/, "") + "…" : text) || "an unlabelled field";
  }
  const isRequired = (el, label) => el.required || el.getAttribute("aria-required") === "true" || /\*\s*$|\(required\)|\brequired\b/.test(label);

  // ---------- What goes where ----------
  // Ordered: the first rule that matches a field decides it. `skip` rules stop a field being filled by a later, looser rule.
  const rules = [
    {skip: /captcha|password|\bssn\b|social security|date of birth|birth ?date|geburtsdatum|gender|race|ethnic|veteran|disabilit|pronoun|referr(?:ed|al) by|how did you hear/},
    {key: "firstName", match: /first.?name|given.?name|vorname|fname\b/},
    {key: "lastName", match: /last.?name|family.?name|surname|nachname|lname\b/},
    {key: "email", match: /e-?mail/},
    {key: "phone", match: /phone|mobile|telefon|handy|\btel\b/},
    {key: "linkedin", match: /linkedin/},
    {key: "github", match: /github/},
    {key: "website", match: /website|portfolio|personal (?:site|url|page)|homepage|\burl\b/},
    {key: "currentCompany", match: /current (?:company|employer)|company name|present employer|aktueller arbeitgeber/},
    {key: "currentTitle", match: /current (?:job )?(?:title|role|position)|job title|position title|aktuelle position/},
    {key: "school", match: /school|university|college|hochschule|universität/},
    {key: "degree", match: /\bdegree\b|abschluss/},
    {key: "answer:aa-ans-salary", match: /salary|compensation|pay expectation|gehalt|ctc/},
    {key: "answer:aa-ans-notice", match: /notice period|kündigungsfrist/},
    {key: "answer:aa-ans-start", match: /start date|earliest start|availability|available to start|when can you start|eintrittstermin/},
    {key: "sponsorship", match: /sponsorship|require (?:a )?visa|need (?:a )?visa|visa sponsor/},
    {key: "answer:aa-ans-permit", match: /work (?:permit|authori[sz]ation)|authori[sz]ed to work|visa status|arbeitserlaubnis/, textOnly: true},
    {key: "answer:aa-ans-years", match: /years of (?:relevant |professional )?experience|berufserfahrung/},
    {key: "answer:aa-ans-languages", match: /languages? (?:you speak|spoken|skills)|sprachkenntnisse/},
    {key: "answer:aa-ans-relocate", match: /relocat/},
    {key: "coverLetter", match: /cover.?letter|motivation|anschreiben|why (?:do you want|are you interested|us|this role|join)/, textarea: true},
    {key: "location", match: /\bcity\b|current location|\blocation\b|where are you based|wohnort|\bort\b|address/},
    {key: "name", match: /\bfull.?name\b|^name\b|your name|\bname\b/},
  ];
  const textTypes = new Set(["", "text", "email", "tel", "url", "search", "number"]);

  // Sets a value the way typing would, so React and Angular forms (Workday, Greenhouse, Lever) register it.
  function setValue(el, value) {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value);
    for (const type of ["input", "change", "blur"]) el.dispatchEvent(new Event(type, {bubbles: true}));
  }
  function fileFrom(base64, name, type) {
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    return new File([bytes], name, {type});
  }
  function attach(el, file) {
    const transfer = new DataTransfer();
    transfer.items.add(file);
    el.files = transfer.files;
    el.dispatchEvent(new Event("input", {bubbles: true}));
    el.dispatchEvent(new Event("change", {bubbles: true}));
  }
  const mark = el => { el.style.outline = "2px solid #3aa76d"; el.style.outlineOffset = "1px"; el.dataset.onePlatformFilled = "1"; };

  // Voluntary disclosure questions (US forms) are filled only when the user chose to share them on their profile.
  const eeoQuestions = [
    {key: "gender", match: /gender|\bsex\b/},
    {key: "ethnicity", match: /race|ethnic/},
    {key: "veteran", match: /veteran/},
    {key: "disability", match: /disabilit/},
  ];
  const optionPatterns = {
    Woman: /\b(?:woman|female)\b/, Man: /\b(?:man|male)\b/, "Non-binary": /non.?binary/,
    "Prefer not to say": /prefer not|decline|(?:don.?t|do not) (?:wish|want)|not to (?:say|answer|disclose)/,
    Yes: /^(?:yes|i am|i have|i identify)/, No: /^(?:no\b|i am not|i do not|i don.?t)/,
  };
  // The option of a dropdown that means the wanted answer, or null.
  function optionFor(select, wanted) {
    const options = [...select.options].filter(o => o.value && !/^(?:select|choose|please|--)/i.test(o.textContent.trim()));
    const pattern = optionPatterns[wanted];
    return options.find(o => pattern ? pattern.test(clean(o.textContent)) : clean(o.textContent).includes(clean(wanted))) || null;
  }
  // A saved question from the profile's answer library that asks the same thing as the form's question: most of its
  // meaningful words appear in the form's label.
  const stop = new Set("the a an and or of to in for you your do are is with what how why have has be this that our we on at as by".split(" "));
  const meaningful = text => clean(text).split(/[^a-z0-9äöüß+#]+/).filter(w => w.length > 2 && !stop.has(w));
  function libraryAnswer(library, label) {
    const words = new Set(meaningful(label));
    let best = null, bestScore = 0;
    for (const item of library || []) {
      const q = meaningful(item.q);
      if (!q.length) continue;
      const score = q.filter(w => words.has(w)).length / q.length;
      if (score > bestScore) { best = item; bestScore = score; }
    }
    return bestScore >= 0.6 ? best.a : "";
  }

  function fill(data) {
    const values = {...data.profile, sponsorship: data.sponsorship || ""};
    for (const [id, value] of Object.entries(data.answers || {})) values["answer:" + id] = value;
    values.coverLetter = data.application?.coverLetter || "";
    const resume = data.application?.resume || data.resume;
    const report = {filled: [], attached: [], needsYou: []};
    const fields = [...document.querySelectorAll("input, textarea, select")]
      .filter(el => !el.disabled && !el.readOnly && (el.type === "file" || visible(el)) && !["hidden", "submit", "button", "checkbox", "radio", "password", "image", "reset"].includes(el.type));
    for (const el of fields) {
      const label = describe(el);
      if (el.type === "file") {
        const accept = (el.accept || "").toLowerCase();
        const isCover = /cover|anschreiben|motivation/.test(label);
        if (isCover && values.coverLetter && !el.files?.length) {
          attach(el, new File([values.coverLetter], "cover-letter.txt", {type: "text/plain"})); mark(el); report.attached.push("cover letter");
        } else if (!isCover && /resume|résumé|\bcv\b|lebenslauf|curriculum/.test(label + " " + accept) && resume?.base64 && !el.files?.length) {
          attach(el, fileFrom(resume.base64, resume.fileName || "resume.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"));
          mark(el); report.attached.push("résumé (" + (data.application ? "tailored for this job" : "your current résumé") + ")");
        }
        continue;
      }
      const eeo = data.eeo && eeoQuestions.find(q => q.match.test(label));
      if (el instanceof HTMLSelectElement) {
        // Dropdowns: sponsorship and the voluntary questions; anything else is left for the user.
        const wanted = eeo ? data.eeo[eeo.key] : /sponsorship|require (?:a )?visa|need (?:a )?visa/.test(label) ? values.sponsorship : "";
        const option = wanted && !(el.value && el.selectedIndex > 0) ? optionFor(el, wanted) : null;
        if (option) { setValue(el, option.value); mark(el); report.filled.push(questionText(el)); continue; }
        if (isRequired(el, label) && !el.value) report.needsYou.push(questionText(el));
        continue;
      }
      if (!(el instanceof HTMLTextAreaElement) && !textTypes.has(el.type)) continue;
      if (clean(el.value)) continue;  // never overwrite what is already there
      if (eeo && data.eeo[eeo.key]) { setValue(el, data.eeo[eeo.key]); mark(el); report.filled.push(questionText(el)); continue; }
      const rule = rules.find(r => (r.skip || r.match).test(label));
      const sensitive = /captcha|password|\bssn\b|social security|birth|geburts/.test(label);
      const saved = !sensitive && (!rule || rule.skip || !values[rule.key]) ? libraryAnswer(data.library, label) : "";
      if (saved) { setValue(el, el.maxLength > 0 ? saved.slice(0, el.maxLength) : saved); mark(el); report.filled.push(questionText(el) + " (saved answer)"); continue; }
      if (!rule || rule.skip || (rule.textarea && !(el instanceof HTMLTextAreaElement))) { if (isRequired(el, label)) report.needsYou.push(questionText(el)); continue; }
      let value = values[rule.key];
      if (rule.key === "name" && /company|employer|school|university|reference|manager|recruiter/.test(label)) value = "";
      if (el.type === "email" && rule.key !== "email") value = "";
      if (el.type === "number") value = String(value || "").match(/\d+(?:[.,]\d+)?/)?.[0] || "";
      if (!value) { if (isRequired(el, label)) report.needsYou.push(questionText(el)); continue; }
      setValue(el, el.maxLength > 0 ? String(value).slice(0, el.maxLength) : String(value));
      mark(el);
      report.filled.push(questionText(el));
    }
    return report;
  }

  // ---------- The panel ----------
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483647";
  const root = host.attachShadow({mode: "open"});
  root.innerHTML = `<style>
    .box{font:14px/1.45 system-ui,sans-serif;background:#fff;color:#14322b;border:1px solid #cdd8c8;border-radius:14px;box-shadow:0 10px 30px #0003;width:300px;padding:12px 14px}
    .row{display:flex;gap:8px;align-items:center;justify-content:space-between}
    b{font-size:14px}.x{background:none;border:0;font-size:18px;cursor:pointer;color:#5d7268}
    button.main{width:100%;margin-top:8px;border:0;border-radius:999px;padding:9px 12px;font-weight:700;background:#174f3b;color:#fff;cursor:pointer}
    button.alt{width:100%;margin-top:6px;border:1px solid #174f3b;border-radius:999px;padding:7px 12px;font-weight:600;background:#fff;color:#174f3b;cursor:pointer}
    button:disabled{opacity:.6;cursor:wait}.msg{margin-top:8px;font-size:13px;color:#33463f;white-space:pre-line}.warn{color:#8a5a00}
    .pill{display:inline-block;background:#d6fa94;border-radius:999px;padding:1px 8px;font-size:12px;font-weight:700;margin-left:6px}
  </style><div class="box" role="dialog" aria-label="One Platform Copilot">
    <div class="row"><b>One Platform Copilot<span class="pill" id="match" hidden>Prepared</span></b><button class="x" id="close" aria-label="Close">×</button></div>
    <div class="msg" id="msg">Fill this application with your résumé and answers. You review and submit.</div>
    <button class="main" id="fill">Autofill this application</button>
    <button class="alt" id="applied" hidden>I submitted it: mark as applied</button>
  </div>`;
  const $ = id => root.getElementById(id);
  const msg = (text, warn = false) => { $("msg").textContent = text; $("msg").className = "msg" + (warn ? " warn" : ""); };
  const send = message => new Promise(resolve => chrome.runtime.sendMessage(message, reply => resolve(reply || {error: chrome.runtime.lastError?.message || "No reply"})));
  let application = null;

  async function autofill() {
    $("fill").disabled = true; msg("Filling…");
    const data = await send({type: "fill-data", url: location.href});
    $("fill").disabled = false;
    if (data.error) { msg(data.error, true); return; }
    application = data.application;
    $("match").hidden = !application;
    const report = fill(data);
    const lines = [];
    lines.push(report.filled.length ? "Filled " + report.filled.length + " field" + (report.filled.length === 1 ? "" : "s") + "." : "No empty fields matched your details.");
    if (report.attached.length) lines.push("Attached: " + report.attached.join(", ") + ".");
    if (application) lines.push("Using your prepared application for " + application.title + " at " + application.company + ".");
    if (report.needsYou.length) lines.push("Still needs you: " + [...new Set(report.needsYou)].slice(0, 5).map(q => q.replace(/[.?!:;,\s]+$/, "")).join("; ") + ".");
    lines.push("Check everything (green outlines), then submit yourself.");
    msg(lines.join("\n"), report.needsYou.length > 0);
    $("applied").hidden = !application;
  }
  $("fill").addEventListener("click", autofill);
  $("close").addEventListener("click", () => host.remove());
  $("applied").addEventListener("click", async () => {
    if (!application) return;
    const reply = await send({type: "applied", name: application.name});
    msg(reply.error ? reply.error : "Recorded as applied in your One Platform tracker ✓", Boolean(reply.error));
    if (!reply.error) $("applied").hidden = true;
  });
  // After the user submits, the "mark as applied" button is offered (for a prepared application).
  document.addEventListener("submit", () => { if (application) { $("applied").hidden = false; msg("Submitted? Record it in your tracker."); } }, true);
  chrome.runtime.onMessage.addListener((message, sender, reply) => { if (message.type === "autofill-now") { autofill().then(() => reply({done: true})); return true; } });
  const show = () => { if (!host.isConnected) document.documentElement.appendChild(host); };
  // Show the panel only on pages that look like an application form.
  const looksLikeForm = () => document.querySelector('input[type="file"], input[type="email"], textarea, input[name*="name" i]');
  if (looksLikeForm()) show();
  else new MutationObserver((_, observer) => { if (looksLikeForm()) { show(); observer.disconnect(); } }).observe(document.documentElement, {childList: true, subtree: true});
  window.__onePlatformCopilotShow = show;
})();
