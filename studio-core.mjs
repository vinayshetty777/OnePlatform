// Shared model, templates, rendering and checks for the Resume Builder and Cover Letter editor.
// Loaded in the browser as /cv-assets/studio-core.js.

export const SECTION_TYPES = {
  experience: {label: "Experience", mode: "items", fields: [
    ["title", "Job title"], ["company", "Company"], ["location", "Location"],
    ["start", "Start"], ["end", "End (or Present)"], ["bullets", "Achievements, one per line", "bullets"],
  ]},
  education: {label: "Education", mode: "items", fields: [
    ["school", "School"], ["degree", "Degree"], ["location", "Location"],
    ["start", "Start"], ["end", "End"], ["details", "Details, one per line", "bullets"],
  ]},
  projects: {label: "Projects", mode: "items", fields: [
    ["kind", "Type, for example Personal project"], ["role", "Your role, for example Data engineer"],
    ["name", "Project name"], ["link", "Tech stack, for example Databricks | Kafka"],
    ["description", "Description: one or two sentences on what it does and why", "text"],
    ["bullets", "Key highlights, one per line", "bullets"],
  ]},
  certifications: {label: "Certifications", mode: "items", fields: [
    ["name", "Certification"], ["issuer", "Issuer"], ["date", "Date"],
  ]},
  languages: {label: "Languages", mode: "items", fields: [["name", "Language"], ["level", "Level"]]},
  skills: {label: "Skills", mode: "text", hint: "Separate with commas or new lines"},
  achievements: {label: "Achievements", mode: "text", hint: "One achievement per line"},
  custom: {label: "Custom section", mode: "text", hint: "Any text, one line per entry"},
};

export const RESUME_TEMPLATES = [
  {id: "centred", name: "Centred", note: "Centred name and contacts, serif type, bold key terms (sample layout A)"},
  {id: "left", name: "Left-aligned", note: "Left-aligned name with contact icons (sample layout B)"},
  {id: "split", name: "Split header", note: "Name on the left, contacts on the right (sample layout C)"},
  {id:"folio",name:"Folio",note:"Serif masthead and double rule",portrait:true},
  {id:"ledger",name:"Ledger",note:"Ruled entries and compact section labels",portrait:true},
  {id:"studio",name:"Studio",note:"Tinted header and rounded portrait",portrait:true},
  {id:"axis",name:"Axis",note:"Accent rail and left-aligned section titles",portrait:true},
  {id: "classic", name: "Classic", note: "Serif type, centred header, rules under each heading"},
  {id: "modern", name: "Modern", note: "Sans-serif with an accent bar beside each heading"},
  {id: "sidebar", name: "Sidebar", note: "Two columns: skills, languages and certifications on the side"},
  {id: "minimal", name: "Minimal", note: "No colour and open spacing; reads cleanly in applicant tracking systems"},
  {id: "executive", name: "Executive", note: "Accent band across the top for senior profiles"},
  {id: "compact", name: "Compact", note: "Tighter spacing to keep long careers to two pages"},
];

export const COVER_TEMPLATES = [
  ...RESUME_TEMPLATES.filter(t => t.portrait),
  {id: "classic", name: "Classic", note: "Left-aligned serif letter based on the three reference PDFs"},
  {id: "modern", name: "Modern", note: "Sans-serif letter; pairs with the Modern resume"},
  {id: "minimal", name: "Minimal", note: "Plain letter with no colour; pairs with the Minimal resume"},
  {id: "executive", name: "Executive", note: "Accent band across the top; pairs with the Executive resume"},
];

// Only short items go in the sidebar; long certification names wrap badly in a narrow column.
export const SIDE_TYPES = ["skills", "languages"];

export const uid = () => Math.random().toString(36).slice(2, 10);

export const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[c]);

const safeColor = value => /^#[0-9a-fA-F]{6}$/.test(value || "") ? value : "#1f5f5b";

export function newItem(type) {
  return Object.fromEntries(SECTION_TYPES[type].fields.map(([key]) => [key, ""]));
}

export function newSection(type, title) {
  const def = SECTION_TYPES[type];
  const section = {id: uid(), type, title: title || def.label, visible: true};
  if (def.mode === "items") section.items = [];
  else section.text = "";
  return section;
}

export function emptyResume() {
  return {
    version: 1,
    template: "centred",
    settings: {accent: "#1f5f5b", size: 9.6, leading: 1.3, paper: "a4", pages: 2},
    personal: {name: "", headline: "", email: "", phone: "", location: "", links: ""},
    summary: "",
    sections: [newSection("experience"), newSection("education"), newSection("skills")],
  };
}

export function emptyCover() {
  return {
    version: 1,
    template: "classic",
    settings: {accent: "#1f5f5b", size: 10.4, leading: 1.3654, paper: "a4"},
    sender: {name: "", email: "", phone: "", location: ""},
    recipient: {name: "", company: "", address: ""},
    job: {role: ""},
    date: new Date().toISOString().slice(0, 10),
    subject: "",
    greeting: "Dear Hiring Manager,",
    paragraphs: ["", "", ""],
    closing: "Kind regards,",
  };
}

// Accepts a saved or imported document and fills in anything missing.
export function migrateResume(input) {
  const base = emptyResume();
  if (!input || typeof input !== "object" || !Array.isArray(input.sections)) throw new Error("This file is not a résumé export.");
  const sections = input.sections
    .filter(s => s && SECTION_TYPES[s.type])
    .map(s => {
      const section = {...newSection(s.type, s.title), ...s, id: s.id || uid(), visible: s.visible !== false};
      if (SECTION_TYPES[s.type].mode === "items") {
        section.items = (Array.isArray(s.items) ? s.items : []).map(item => ({...newItem(s.type), ...item}));
      } else {
        section.text = typeof s.text === "string" ? s.text : "";
      }
      return section;
    });
  return {
    ...base,
    ...input,
    settings: {...base.settings, ...(input.settings || {})},
    personal: {...base.personal, ...(input.personal || {})},
    template: RESUME_TEMPLATES.some(t => t.id === input.template) ? input.template : base.template,
    summary: typeof input.summary === "string" ? input.summary : "",
    sections,
  };
}

export function migrateCover(input) {
  const base = emptyCover();
  if (!input || typeof input !== "object" || !Array.isArray(input.paragraphs)) throw new Error("This file is not a cover letter export.");
  return {
    ...base,
    ...input,
    settings: {...base.settings, ...(input.settings || {})},
    sender: {...base.sender, ...(input.sender || {})},
    recipient: {...base.recipient, ...(input.recipient || {})},
    job: {...base.job, ...(input.job || {})},
    template: COVER_TEMPLATES.some(t => t.id === input.template) ? input.template : base.template,
    paragraphs: input.paragraphs.map(p => String(p ?? "")).slice(0, 12),
  };
}

// ---------- Text extraction used by checks and AI requests ----------

export function resumeLines(resume) {
  const p = resume.personal;
  const lines = [p.name, p.headline, [p.email, p.phone, p.location, p.links].filter(Boolean).join(" | "), resume.summary];
  for (const section of resume.sections) {
    if (!section.visible) continue;
    lines.push(section.title);
    if (SECTION_TYPES[section.type].mode === "text") {
      lines.push(section.text || "");
    } else {
      for (const item of section.items) {
        const head = SECTION_TYPES[section.type].fields
          .filter(([, , kind]) => !kind).map(([key]) => item[key]).filter(Boolean).join(" · ");
        if (head) lines.push(head);
        for (const [key, , kind] of SECTION_TYPES[section.type].fields) if ((kind === "bullets" || kind === "text") && item[key]) lines.push(item[key]);
      }
    }
  }
  return lines.map(line => String(line || "").trim()).filter(Boolean);
}

export const resumeText = resume => resumeLines(resume).join("\n");

export function bulletsOf(resume) {
  const bullets = [];
  for (const section of resume.sections) {
    if (!section.visible) continue;
    if (SECTION_TYPES[section.type].mode === "text") {
      if (section.type === "achievements") bullets.push(...section.text.split(/\r?\n/).map(s => s.trim()).filter(Boolean));
    } else {
      for (const item of section.items) {
        for (const [key, , kind] of SECTION_TYPES[section.type].fields) {
          if (kind === "bullets") bullets.push(...item[key].split(/\r?\n/).map(s => s.trim()).filter(Boolean));
        }
      }
    }
  }
  return bullets;
}

// ---------- Keyword matching (same spirit as the existing Enhance CV) ----------

const stopWords = new Set(("about after also among and are based been being can career company day days description drive each employer " +
  "employment ensure experience for from full have help hiring including job join looking make more must new offer opportunities " +
  "our preferred qualifications required requirements responsibilities role skills strong support team than that the them their " +
  "these they this through time using use will with work working year years you your und oder der die das den dem des ein eine " +
  "einen einer eines auch auf aus bei bis für hat im in ist mit nach nicht oder sind sie sich sowie über um von vor wir werden " +
  "wird zum zur unser unsere ihnen deine dein suchen erfahrung kenntnisse anforderungen aufgaben mitbringen bieten").split(" "));

export const keywordTokens = text => String(text || "").normalize("NFKC").toLowerCase()
  .match(/\.?[\p{L}][\p{L}\p{N}]*(?:[./-][\p{L}\p{N}]+)*(?:[+#]+)?/gu) || [];

export function postingTerms(description) {
  const words = keywordTokens(description);
  const counts = new Map();
  for (const word of words) {
    if (!stopWords.has(word) && (word.length >= 3 || /^(r|go|c\+\+|c#|ai|ml|ux|ui|sql|bi)$/.test(word))) {
      counts.set(word, (counts.get(word) || 0) + 1);
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([key]) => key);
}

export function keywordMatch(text, description) {
  const terms = postingTerms(description);
  if (!terms.length) return null;
  const haystack = " " + keywordTokens(text).join(" ") + " ";
  const matched = terms.filter(term => haystack.includes(" " + term + " "));
  const missing = terms.filter(term => !matched.includes(term));
  return {percent: Math.round(matched.length / terms.length * 100), matched, missing};
}

// ---------- Rendering ----------

function entryHtml(section, item) {
  const def = SECTION_TYPES[section.type];
  const bullets = def.fields.filter(([, , kind]) => kind === "bullets")
    .flatMap(([key]) => item[key].split(/\r?\n/).map(s => s.trim()).filter(Boolean));
  const list = bullets.length ? `<ul>${bullets.map(b => `<li>${esc(b)}</li>`).join("")}</ul>` : "";
  if (section.type === "experience") {
    const dates = [item.start, item.end].filter(Boolean).join(" – ");
    return `<div class="entry"><div class="row"><strong>${esc(item.title)}</strong><span class="dates">${esc(dates)}</span></div>` +
      `<div class="sub">${esc([item.company, item.location].filter(Boolean).join(" · "))}</div>${list}</div>`;
  }
  if (section.type === "education") {
    const dates = [item.start, item.end].filter(Boolean).join(" – ");
    return `<div class="entry"><div class="row"><strong>${esc(item.school)}</strong><span class="dates">${esc(dates)}</span></div>` +
      `<div class="sub">${esc([item.degree, item.location].filter(Boolean).join(" · "))}</div>${list}</div>`;
  }
  if (section.type === "projects") {
    // The tech stack goes on its own line so long titles keep the full width.
    const description = item.description ? `<p class="desc">${esc(item.description)}</p>` : "";
    const stack = item.link ? `<div class="sub stack">${linkedText(item.link)}</div>` : "";
    return `<div class="entry project-entry"><div class="row"><strong>${esc(item.name)}</strong></div>${stack}${description}${list}</div>`;
  }
  if (section.type === "certifications") {
    return `<div class="entry"><div class="row"><strong>${esc(item.name)}</strong><span class="dates">${esc(item.date)}</span></div>` +
      `<div class="sub">${esc(item.issuer)}</div></div>`;
  }
  if (section.type === "languages") {
    return `<div class="entry line"><strong>${esc(item.name)}</strong>${item.level ? ` <span class="sub">${esc(item.level)}</span>` : ""}</div>`;
  }
  return "";
}

function sectionHtml(section) {
  const def = SECTION_TYPES[section.type];
  let body;
  if (def.mode === "text") {
    // Skills written as "Label: a, b, c" lines render as labelled rows; a plain list renders as chips.
    const labelled = section.type === "skills" && /^[^:\n]{1,40}:\s+\S/m.test(section.text);
    const asChips = section.type === "skills" && !labelled;
    const lines = asChips
      ? section.text.split(/[,\n]/).map(s => s.trim()).filter(Boolean)
      : section.text.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    if (!lines.length) return "";
    body = asChips
      ? `<ul class="chips">${lines.map(l => `<li>${esc(l)}</li>`).join("")}</ul>`
      : lines.map(l => {
        const label = l.match(/^([^:]{1,40}):\s+(.+)$/);
        return label ? `<p><strong>${esc(label[1])}:</strong> ${esc(label[2])}</p>` : `<p>${esc(l)}</p>`;
      }).join("");
  } else {
    body = section.items.map(item => entryHtml(section, item)).filter(Boolean).join("");
  }
  if (!body) return "";
  return `<section class="rsec" data-type="${section.type}"><h2>${esc(section.title)}</h2>${body}</section>`;
}

// ---------- Sample-format templates: Centred (A), Left-aligned (B), Split header (C) ----------
// Matches the user's sample layouts: serif type, uppercase headings over grey rules, italic company and
// date lines, and bold key terms (skills, job-matched terms and metrics) inside the text.

export const FORMAT_TEMPLATES = new Set(["centred", "left", "split"]);

const metricPattern = "\\d+(?:[.,]\\d+)*(?:\\s?%|\\+)";

function emphasisTerms(resume) {
  const seen = new Set();
  const terms = [];
  for (const term of [...skillList(resume), ...(Array.isArray(resume.focus) ? resume.focus : [])]) {
    const value = String(term || "").trim();
    const key = value.toLowerCase();
    if (value.length < 2 || value.length > 40 || seen.has(key)) continue;
    seen.add(key);
    terms.push(value);
  }
  return terms.sort((a, b) => b.length - a.length).slice(0, 80);
}

// Escapes the text and wraps key terms and metrics in <strong>.
function emphasize(text, terms) {
  const source = String(text || "");
  if (!source) return "";
  const pattern = new RegExp("(?<![\\p{L}\\p{N}])(" + [...terms.map(escapeRe), metricPattern].join("|") + ")(?![\\p{L}\\p{N}])", "giu");
  let html = "";
  let last = 0;
  for (const match of source.matchAll(pattern)) {
    html += esc(source.slice(last, match.index)) + "<strong>" + esc(match[0]) + "</strong>";
    last = match.index + match[0].length;
  }
  return html + esc(source.slice(last));
}

// "Label: rest" lines get a bold label, as in the sample summaries.
function leadOrEmphasis(line, terms) {
  const lead = String(line).match(/^([^:]{2,40}):\s+(.+)$/);
  return lead ? "<strong>" + esc(lead[1]) + ":</strong> " + emphasize(lead[2], terms) : emphasize(line, terms);
}

const fmtBullets = (lines, terms, extra = "") => lines.length
  ? `<ul class="fbul${extra ? " " + extra : ""}">${lines.map(line => `<li>${leadOrEmphasis(line, terms)}</li>`).join("")}</ul>` : "";
const fmtLines = text => String(text || "").split(/\r?\n/).map(s => s.replace(/^•\s*/, "").trim()).filter(Boolean);
const fmtSection = (title, inner, cls = "") => inner ? `<section class="fsec${cls ? " " + cls : ""}"><h2>${esc(title)}</h2>${inner}</section>` : "";

const contactIcons = {
  phone: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="4.5" y="1.5" width="7" height="13" rx="1.5" fill="none" stroke="#1f5c3a" stroke-width="1.6"/><circle cx="8" cy="12.2" r="0.9" fill="#1f5c3a"/></svg>',
  email: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="3.5" width="13" height="9" rx="1" fill="#fff" stroke="#c4221f" stroke-width="1.4"/><path d="M2 4.5l6 4.6 6-4.6" fill="none" stroke="#c4221f" stroke-width="1.4"/></svg>',
  linkedin: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1" y="1" width="14" height="14" rx="2" fill="#0a66c2"/><text x="8" y="11.6" font-size="8.5" font-family="Arial,sans-serif" font-weight="700" fill="#fff" text-anchor="middle">in</text></svg>',
  github: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="#24292f"/><text x="8" y="10.4" font-size="5.6" font-family="Arial,sans-serif" font-weight="700" fill="#fff" text-anchor="middle">&lt;/&gt;</text></svg>',
  web: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.3" fill="none" stroke="#1f4e79" stroke-width="1.4"/><path d="M1.8 8h12.4M8 1.7c-3 3.6-3 9 0 12.6M8 1.7c3 3.6 3 9 0 12.6" fill="none" stroke="#1f4e79" stroke-width="1.1"/></svg>',
  location: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 15s5-5.3 5-8.8A5 5 0 0 0 3 6.2C3 9.7 8 15 8 15z" fill="none" stroke="#1f5c3a" stroke-width="1.4"/><circle cx="8" cy="6.3" r="1.7" fill="#1f5c3a"/></svg>',
};

function socialParts(value, plain, link) {
  const pattern = /(?<![\w@./-])(?:https?:\/\/)?(?:[a-z0-9-]+\.)*(linkedin\.com|github\.com)\/[^\s<>"'|]+/gi;
  const text = String(value || "");
  let result = "", start = 0;
  for (const match of text.matchAll(pattern)) {
    const raw = match[0].replace(/[.,;!)]+$/, "");
    const href = /^https?:/i.test(raw) ? raw : "https://" + raw;
    result += plain(text.slice(start, match.index)) + link(match[1].toLowerCase()==="github.com" ? "GitHub" : "LinkedIn",href);
    start = match.index + raw.length;
  }
  return result + plain(text.slice(start));
}
const socialAnchor = (label,url) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
const linkedText = value => socialParts(value,esc,socialAnchor);
function contactItems(p) {
  const links = String(p.links || "").split(/\s*\|\s*/).map(s => s.trim()).filter(Boolean);
  const href = value => /^https?:\/\//i.test(value) ? value : "https://" + value;
  return [
    p.phone && {kind: "phone", html: esc(p.phone)},
    p.email && {kind: "email", html: `<a href="mailto:${esc(p.email)}">${esc(p.email)}</a>`},
    p.location && {kind: "location", html: esc(p.location)},
    ...links.map(link => ({
      kind: /linkedin/i.test(link) ? "linkedin" : /github/i.test(link) ? "github" : "web",
      html: linkedText(link) !== esc(link) ? linkedText(link) : `<a href="${esc(href(link))}" target="_blank" rel="noopener noreferrer">${esc(link.replace(/^https?:\/\//i, "").split(/[?#]/)[0])}</a>`,
    })),
  ].filter(Boolean);
}

function formatHeader(resume) {
  const p = resume.personal;
  const name = `<h1>${esc(p.name || "Your name")}</h1>`;
  const headline = p.headline ? `<p class="fhl">${esc(p.headline)}</p>` : "";
  const items = contactItems(p);
  let contacts;
  if (resume.template === "left") {
    contacts = items.map(item => `<div>${contactIcons[item.kind] || ""}<span>${item.html}</span></div>`).join("");
  } else if (resume.template === "split") {
    contacts = items.map(item => `<div>${item.html}</div>`).join("");
  } else {
    const first = items.filter(item => ["phone", "email", "location"].includes(item.kind));
    const second = items.filter(item => !["phone", "email", "location"].includes(item.kind));
    contacts = [first, second].filter(row => row.length)
      .map(row => `<div>${row.map(item => item.html).join(' <span class="fsep">|</span> ')}</div>`).join("");
  }
  const block = `<div class="fct">${contacts}</div>`;
  return resume.template === "split"
    ? `<header class="fh"><div class="fname">${name}${headline}</div>${block}</header><div class="frule"></div>`
    : `<header class="fh">${name}${headline}${block}</header><div class="frule"></div>`;
}

function formatSection(section, terms, language) {
  if (section.type === "experience") {
    return fmtSection(section.title, section.items.map(item => {
      const dates = [item.start, item.end].filter(Boolean).join(" - ");
      const where = [item.company, item.location].filter(Boolean).join(", ");
      const meta = [where, dates].filter(Boolean).join(" | ");
      return `<div class="fent">${item.title ? `<div class="ftitle">${esc(item.title)}</div>` : ""}` +
        (meta ? `<div class="fmeta">${esc(meta)}</div>` : "") + fmtBullets(fmtLines(item.bullets), terms) + "</div>";
    }).join(""), "fexp");
  }
  if (section.type === "education") {
    return fmtSection(section.title, section.items.map(item => {
      const dates = [item.start, item.end].filter(Boolean).join(" - ");
      const head = [item.degree, item.school, item.location].filter(Boolean).join(", ");
      return `<div class="fent"><div><strong class="fup">${esc(head)}</strong>${dates ? " | " + esc(dates) : ""}</div>` +
        fmtLines(item.details).map(line => `<div class="fmeta">${esc(line)}</div>`).join("") + "</div>";
    }).join(""), "fedu");
  }
  if (section.type === "projects") {
    return fmtSection(section.title, section.items.map(item => {
      const stack = String(item.link || "").replace(/\s*·\s*|,\s+(?!\d)/g, " | ").trim();
      const meta = [item.kind, item.role, stack].map(s => String(s || "").trim()).filter(Boolean);
      const highlights = fmtLines(item.bullets);
      return `<div class="fproj">` +
        (meta.length ? `<div class="fpmeta">${meta.map(part => `<span>${linkedText(part)}</span>`).join("")}</div>` : "") +
        (item.name ? `<div class="fptitle">${esc(item.name)}</div>` : "") +
        (item.description ? `<p class="fdesc">${emphasize(item.description, terms)}</p>` : "") +
        (highlights.length ? `<div class="fkh">${language === "de" ? "Schwerpunkte" : "Key Highlights"}:</div>${fmtBullets(highlights, terms, "fhi")}` : "") + "</div>";
    }).join(""), "fprojects");
  }
  if (section.type === "certifications") {
    return fmtSection(section.title, `<ul class="fbul">${section.items.map(item => {
      const details = [item.date, item.issuer].filter(Boolean).join(", ");
      return details
        ? `<li><strong>${esc(item.name)}</strong> (${esc(details)})</li>`
        : `<li>${leadOrEmphasis(item.name, terms)}</li>`;
    }).join("")}</ul>`);
  }
  if (section.type === "languages") {
    return fmtSection(section.title, `<ul class="fbul">${section.items.map(item =>
      `<li><strong>${esc(item.name)}</strong>${item.level ? " – " + esc(item.level) : ""}</li>`).join("")}</ul>`);
  }
  if (section.type === "skills" || (section.type === "custom" && /skill/i.test(section.title))) {
    const items = section.text.split(/[,\n]/).map(v => v.replace(/^[^:]{1,40}:\s*/, "").trim()).filter(Boolean);
    return fmtSection(section.title, items.length ? `<p>${esc(items.join(", "))}</p>` : "");
  }
  if (section.type === "achievements") return fmtSection(section.title, fmtBullets(fmtLines(section.text), terms));
  return fmtSection(section.title, fmtLines(section.text).map(line => `<p>${leadOrEmphasis(line, terms)}</p>`).join(""));
}

function renderFormatHtml(resume, overrides = {}) {
  const s = {...resume.settings, ...overrides};
  const terms = emphasisTerms(resume);
  const summaryLines = resume.summary.includes("\n") ? fmtLines(resume.summary) : sentencesOf(resume.summary);
  const body = fmtSection(resume.language === "de" ? "Kurzprofil" : "Summary", fmtBullets(summaryLines, terms)) +
    resume.sections.filter(section => section.visible).map(section => formatSection(section, terms, resume.language)).join("");
  return `<div class="doc fmt fmt-${esc(resume.template)}" style="font-size:${Number(s.size) || 9.6}pt;line-height:${Number(s.leading) || 1.3}">` +
    formatHeader(resume) + body + "</div>";
}

export function renderResumeHtml(resume, overrides = {}) {
  if (FORMAT_TEMPLATES.has(resume.template)) return renderFormatHtml(resume, overrides);
  const p = resume.personal;
  const contact = contactItems(p).map(item => item.html);
  const visible = resume.sections.filter(s => s.visible);
  // A summary written as several lines shows as bullets; a single paragraph stays a paragraph.
  const summaryLines = resume.summary.split(/\r?\n/).map(s => s.replace(/^•\s*/, "").trim()).filter(Boolean);
  const summaryBody = summaryLines.length > 1
    ? `<ul>${summaryLines.map(line => `<li>${esc(line)}</li>`).join("")}</ul>` : `<p>${esc(resume.summary.trim())}</p>`;
  const summary = summaryLines.length
    ? `<section class="rsec" data-type="summary"><h2>${resume.language === "de" ? "Kurzprofil" : "Summary"}</h2>${summaryBody}</section>` : "";
  let content;
  if (resume.template === "sidebar") {
    const side = visible.filter(s => SIDE_TYPES.includes(s.type)).map(sectionHtml).join("");
    const main = visible.filter(s => !SIDE_TYPES.includes(s.type)).map(sectionHtml).join("");
    content = `<div class="cols"><aside>${side}</aside><main>${summary}${main}</main></div>`;
  } else {
    content = summary + visible.map(sectionHtml).join("");
  }
  const headline = p.headline ? `<p class="headline">${esc(p.headline)}</p>` : "";
  const s = {...resume.settings, ...overrides};
  const portraitLayout = RESUME_TEMPLATES.some(t => t.id === resume.template && t.portrait);
  const photo = portraitLayout && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s.portrait || "") ?
    `<img class="resume-portrait" data-shape="${s.portraitShape === "round" || (!s.portraitShape && resume.template === "studio") ? "round" : "square"}" alt="" width="68" height="68" src="${esc(s.portrait)}">` : "";
  const header = `<h1>${esc(p.name || "Your name")}</h1>${headline}<p class="contact">${contact.join(" · ")}</p>`;
  return `<div class="doc resume tpl-${esc(resume.template)}" style="--accent:${safeColor(s.accent)};font-size:${Number(s.size) || 10.5}pt;line-height:${Number(s.leading) || 1.35}">` +
    `<header class="rh${photo ? " portrait-header" : ""}" data-side="${s.portraitSide === "right" ? "right" : "left"}">${photo}${photo ? "<div>"+header+"</div>" : header}</header>${content}</div>`;
}

// Shows an ISO date from the date picker as "5 December 2026"; any other text is shown as typed.
function formatLetterDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
  if (!match) return value || "";
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return Number(match[3]) + " " + months[Number(match[2]) - 1] + " " + match[1];
}

export function coverPageFraction(mode) {
  return mode === "half" ? 0.5 : mode === "three-quarter" ? 0.75 : 1;
}

// A4 reference PDFs: body words, paragraph count and signature baseline from the top (points).
export function coverReference(mode) {
  if (mode === "half") return {words:141, blocks:3, baseline:436};
  if (mode === "three-quarter") return {words:294, blocks:7, baseline:596};
  return {words:440, blocks:10, baseline:748};
}

export function renderCoverHtml(cover, overrides = {}) {
  const s = {...cover.settings, ...overrides};
  const sender = [cover.sender.email, cover.sender.phone, cover.sender.location].filter(Boolean);
  const recipient = [cover.recipient.name, cover.recipient.company, cover.recipient.address].filter(Boolean);
  const paragraphs = cover.paragraphs.map(p => p.trim()).filter(Boolean).map(p => `<p>${linkedText(p)}</p>`).join("");
  if (cover.template === "classic") {
    const contactRows = contactItems({...cover.sender,location:""}).map(({kind,html}) =>
      `<div class="ref-contact">${contactIcons[kind]}<span>${html}</span></div>`).join("");
    const subject = cover.subject.trim() || (cover.job.role ? "Application: " + cover.job.role : "");
    const date = [cover.sender.location, formatLetterDate(cover.date)].filter(Boolean).join(", ");
    return `<div class="doc cover ref-letter" style="--accent:${safeColor(s.accent)};font-size:${Number(s.size) || 10.4}pt;line-height:${Number(s.leading) || 1.3654}"><header><h1>${esc(cover.sender.name || "Your name")}</h1><div class="ref-role">${esc(cover.job.role)}</div>${contactRows}</header><div class="ref-body">` +
      (recipient.length ? `<p class="recipient">${recipient.map(esc).join("<br>")}</p>` : "") +
      `<p class="date">${esc(date)}</p>` + (subject ? `<p class="subject"><strong>${esc(subject)}</strong></p>` : "") +
      `<p class="greeting">${esc(cover.greeting)}</p><div class="letter-blocks">${paragraphs}</div><p class="closing">${esc(cover.closing)}<strong>${esc(cover.sender.name)}</strong></p></div></div>`;
  }
  const portrait = COVER_TEMPLATES.some(t=>t.id===cover.template && t.portrait) && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s.portrait || "") ?
    `<img class="resume-portrait" data-shape="${s.portraitShape==="square"?"square":"round"}" alt="" src="${esc(s.portrait)}">` : "";
  return `<div class="doc cover tpl-${esc(cover.template)}" style="--accent:${safeColor(s.accent)};font-size:${Number(s.size) || 11}pt;line-height:${Number(s.leading) || 1.45}">` +
    `<header class="rh${portrait?" portrait-header":""}" data-side="${s.portraitSide==="right"?"right":"left"}">${portrait}<div><h1>${esc(cover.sender.name || "Your name")}</h1><p class="contact">${sender.map(esc).join(" · ")}</p></div></header>` +
    `<p class="date">${esc(formatLetterDate(cover.date))}</p>` +
    (recipient.length ? `<p class="recipient">${recipient.map(esc).join("<br>")}</p>` : "") +
    (cover.subject.trim() ? `<p class="subject"><strong>${esc(cover.subject)}</strong></p>` : "") +
    `<p class="greeting">${esc(cover.greeting)}</p><div class="letter-blocks">${paragraphs}</div>` +
    `<p class="closing">${esc(cover.closing)}<br>${esc(cover.sender.name)}</p></div>`;
}

// ---------- Checks ----------

export function estimatePages(resume) {
  const words = resumeText(resume).split(/\s+/).filter(Boolean).length;
  const perPage = resume.template === "compact" ? 800 : resume.template === "sidebar" ? 600 : 520;
  return Math.max(1, Math.ceil(words / perPage));
}

export function resumeChecks(resume, description = "", measuredPages) {
  const text = resumeText(resume);
  const bullets = bulletsOf(resume);
  const visible = resume.sections.filter(s => s.visible);
  const filled = s => SECTION_TYPES[s.type].mode === "text" ? s.text.trim() : s.items.length > 0;
  const has = type => visible.some(s => s.type === type && filled(s));
  const quantified = bullets.filter(b => /\d|%|€|\$|£/.test(b)).length;
  const weak = bullets.filter(b => /^(responsible|helped|worked on|assisted|involved|duties|in charge)/i.test(b)).length;
  const firstPerson = bullets.filter(b => /^(i|me|my)\b/i.test(b)).length;
  const groups = [
    ["Contact and structure", [
      [!!resume.personal.name.trim(), "Name at the top", "Add your full name."],
      [/@/.test(resume.personal.email), "Email address present", "Add an email address recruiters can reach."],
      [!!resume.personal.phone.trim(), "Phone number present", "Add a phone number."],
      [has("experience"), "Experience has entries", "Add at least one experience entry."],
      [has("education"), "Education has entries", "Add education or training."],
      [has("skills"), "Skills listed", "List the skills the role asks for."],
      [visible.every(filled), "No empty visible sections", "Fill in or hide empty sections."],
    ]],
    ["Content quality", [
      [bullets.length >= 3, "Enough achievement bullets", "Add at least three bullets with outcomes."],
      [bullets.length === 0 || quantified * 3 >= bullets.length, "Results are quantified", "Add numbers to about a third of your bullets."],
      [bullets.every(b => b.length <= 200), "Bullets stay under 200 characters", "Shorten long bullets."],
      [weak === 0, "Strong action openers", weak + " bullets open with a weak phrase such as 'Responsible for'."],
      [firstPerson === 0, "No first-person bullets", "Start bullets with an action verb instead of 'I'."],
      [!/lorem ipsum|\[(your|company|name|firmenname)/i.test(text), "No placeholder text", "Replace template placeholders with your details."],
    ]],
  ];
  const match = keywordCoverage(text, description, {resume});
  if (match) {
    groups.push(["Job match", [
      [match.percent >= 60, "Keyword coverage " + match.percent + "%",
        "Add missing terms that reflect your experience: " + match.missing.slice(0, 8).join(", ") + "."],
    ]]);
  }
  const pages = measuredPages ?? estimatePages(resume);
  const target = resume.settings.pages || 2;
  groups.push(["Length", [[pages <= target, "Fits " + target + (target === 1 ? " page" : " pages") + " (about " + pages + " in use)", "Shorten the content or choose a longer target; the layout runs to " + pages + " pages."]]]);
  const all = groups.flatMap(([, items]) => items);
  const score = Math.round(all.filter(([ok]) => ok).length / all.length * 100);
  return {groups, score, pages, match};
}

// ---------- Local helpers (no AI needed) ----------

const weakOpeners = [
  [/^responsible for\s+/i, "Owned "], [/^helped (to )?/i, "Supported "], [/^worked on\s+/i, "Built "],
  [/^assisted (with|in)?\s*/i, "Supported "], [/^involved in\s+/i, "Contributed to "],
  [/^in charge of\s+/i, "Managed "], [/^duties included\s+/i, "Delivered "],
];

export function improveBullet(text) {
  let value = String(text || "").trim().replace(/\s+/g, " ").replace(/\.$/, "");
  const notes = [];
  for (const [pattern, replacement] of weakOpeners) {
    if (pattern.test(value)) {
      value = value.replace(pattern, replacement);
      notes.push("Start with a stronger action verb");
      break;
    }
  }
  if (value && !/^[A-Z]/.test(value)) value = value[0].toUpperCase() + value.slice(1);
  if (value && !/\d/.test(value)) notes.push("Add a number: how many, how much, or how often");
  if (value.length > 200) notes.push("Shorten to under 200 characters");
  return {text: value, notes};
}

// ---------- Summary writing ----------
// Generated summaries open with the candidate's name: "I am Name, a Role with experience in A, B and C."
// Every term comes from the CV; the job description only decides which ones lead.

const displayName = name => {
  const value = String(name || "").trim();
  return value && value === value.toUpperCase()
    ? value.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, c => c.toUpperCase()) : value;
};
const withArticle = role => (/^[aeiou]/i.test(role) ? "an " : "a ") + role;
const joinList = items => items.length <= 1 ? items.join("") : items.slice(0, -1).join(", ") + " and " + items[items.length - 1];
const escapeRe = value => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function originalCase(term, text) {
  const match = String(text).match(new RegExp("(^|[^\\p{L}\\p{N}])(" + escapeRe(term) + ")(?![\\p{L}\\p{N}])", "iu"));
  return match ? match[2] : term;
}

function skillList(resume) {
  return resume.sections
    .filter(s => s.visible !== false && (s.type === "skills" || (s.type === "custom" && /skill/i.test(s.title))))
    .flatMap(s => s.text.split(/[,\n]/).map(v => v.replace(/^[^:]{1,40}:\s*/, "").trim()).filter(Boolean));
}

const genericJobWords = new Set(["data", "junior", "senior", "lead", "team", "teams", "work", "role", "experience", "business",
  "analyst", "analysts", "engineer", "engineering", "years", "year", "skills", "strong", "knowledge", "position", "company"]);

// Job terms that the CV already contains, preferring ones listed as skills, in the CV's own spelling.
function jobStrengths(resume, description, role) {
  if (!String(description || "").trim()) return [];
  // First choice: whole skills from the CV (such as "Delta Lake") that the job mentions, in the job's order.
  const jobHaystack = normalizeForMatch(description);
  const roleText = String(role || "").toLowerCase();
  const phrases = [...new Set(skillList(resume))]
    .filter(skill => skill.length <= 40 && !roleText.includes(skill.toLowerCase()) &&
      jobHaystack.includes(normalizeForMatch(skill)))
    .sort((a, b) => jobHaystack.indexOf(normalizeForMatch(a)) - jobHaystack.indexOf(normalizeForMatch(b)));
  if (phrases.length >= 2) return phrases.slice(0, 4);
  const match = keywordMatch(resumeText(resume), description);
  if (!match) return [];
  const roleWords = new Set(keywordTokens(role));
  const usable = match.matched.filter(term => !genericJobWords.has(term) && !roleWords.has(term));
  const skills = skillList(resume).join(" , ").toLowerCase();
  const inSkills = usable.filter(term => skills.includes(term));
  const text = resumeText(resume);
  return [...inSkills, ...usable.filter(term => !inSkills.includes(term))].slice(0, 4).map(term => originalCase(term, text));
}

function summaryOpening(name, role, strengths) {
  const who = displayName(name);
  let text = "I am " + (who ? who + ", " : "") + withArticle(role || "professional");
  if (strengths.length) text += " with experience in " + joinList(strengths);
  return text + ".";
}

// Splits text into sentences without breaking abbreviations such as "M.Sc." or "e.g.".
function sentencesOf(text) {
  return String(text || "").replace(/^•\s*/gm, "")
    .replace(/\b([A-Za-z])\.([A-Za-z]{1,4})\./g, "$1§$2§")
    .split(/(?<=[.!?])\s+(?=[A-Z0-9])|\n+/)
    .map(s => s.replace(/§/g, ".").trim()).filter(Boolean);
}

const pastVerb = /^(\w+ed|built|led|ran|made|wrote|cut|drove|grew|won|set|ran|took|gave|brought|taught|sold|kept|held)\b/i;

export function localSummary(resume, description = "") {
  const experience = resume.sections.find(s => s.type === "experience" && s.visible !== false && s.items.length);
  const job = experience?.items[0];
  const role = resume.personal.headline || job?.title || "professional";
  const strengths = jobStrengths(resume, description, role);
  let text = summaryOpening(resume.personal.name, role, strengths.length ? strengths : skillList(resume).slice(0, 4));
  if (job) {
    const terms = postingTerms(description);
    const bullets = job.bullets.split(/\r?\n/).map(s => s.trim()).filter(s => pastVerb.test(s));
    const best = bullets.map((line, index) => ({line, index, hits: terms.filter(t => normalizeForMatch(line).includes(" " + t + " ")).length}))
      .sort((a, b) => b.hits - a.hits || a.index - b.index)[0];
    if (best) {
      const where = [job.title && "as " + job.title, job.company && "at " + job.company].filter(Boolean).join(" ");
      text += " Most recently" + (where ? ", " + where + "," : "") + " I " + best.line.charAt(0).toLowerCase() + best.line.slice(1).replace(/\.$/, "") + ".";
    }
  }
  return text;
}

export function localCoverLetter(cover, resume, description = "", evidenceLimit) {
  const target = cover.job.role.trim() || "open position";
  const company = cover.recipient.company.trim();
  const terms = new Set(keywordTokens(description));
  const evidence = resume.sections.filter(s => ["experience","projects"].includes(s.type))
    .flatMap(s => s.items.flatMap(item => [item.description, ...(item.bullets || "").split(/\r?\n/)]
      .filter(Boolean).map(text => text.trim().replace(/^[•-]\s*/, ""))))
    .filter(text => text.length >= 25 && text.length <= 420)
    .map(text => ({text, score: new Set(keywordTokens(text).filter(word => terms.has(word))).size}))
    .sort((a,b) => b.score - a.score);
  const opening = {
    classic:"I would like to apply for the",modern:"I’m interested in the",
    minimal:"I’m applying for the",executive:"Please consider my application for the",
  }[cover.template] || "I’m applying for the";
  const paragraphs = [opening + " " + target + (company ? " at " + company : "") + "."];
  for (const {text} of evidence.slice(0,evidenceLimit ?? (cover.settings.lengthMode==="half"?1:cover.settings.lengthMode==="three-quarter"?2:3))) {
    const sentence = text.replace(/^(Built|Led|Created|Implemented|Managed|Developed|Designed|Ingested|Orchestrated|Improved|Worked|Analyzed|Modelled|Defined|Found|Engineered|Routed|Selected|Ran)\b/i,
      verb => "I " + verb.toLowerCase());
    paragraphs.push(/[.!?]$/.test(sentence) ? sentence : sentence + ".");
  }
  paragraphs.push("I’d welcome the chance to discuss the work with your team. Thank you for considering my application.");
  return paragraphs;
}

export function plainResumeForDownload(resume) {
  return resumeLines(resume).join("\n") + "\n";
}

// ---------- CV import, domain detection and tailoring ----------
// A rule-based pipeline: parse pasted CV text, detect the domain from the job description,
// reorder and trim content by keyword match, then choose a one- or two-page target.
// Page fitting is measured in the browser afterwards, so the final length is always checked.

const DOMAIN_RULES = [
  {id: "data_analytics", label: "Data analytics", template: "centred", terms: ["sql", "dashboard", "dashboards", "reporting", "power bi", "tableau", "excel", "metrics", "kpi", "analysis", "analyst", "looker", "insights", "data quality", "stakeholders"]},
  {id: "data_engineering", label: "Data engineering", template: "centred", terms: ["pipeline", "pipelines", "etl", "elt", "spark", "databricks", "kafka", "airflow", "delta lake", "data warehouse", "dbt", "data engineer", "pyspark", "lakehouse"]},
  {id: "software", label: "Software engineering", template: "centred", terms: ["software", "api", "backend", "frontend", "react", "java", "microservices", "git", "ci/cd", "docker", "kubernetes", "testing", "deployment"]},
  {id: "ml_ai", label: "Machine learning and AI", template: "centred", terms: ["machine learning", "model", "models", "xgboost", "pytorch", "tensorflow", "llm", "nlp", "deep learning", "scikit-learn", "mlops", "neural"]},
  {id: "finance", label: "Finance and accounting", template: "split", terms: ["finance", "financial", "accounting", "budget", "forecast", "forecasting", "audit", "reconciliation", "treasury", "risk", "p&l"]},
  {id: "marketing", label: "Marketing", template: "left", terms: ["marketing", "campaign", "campaigns", "seo", "content", "brand", "social media", "conversion", "audience", "email"]},
  {id: "sales", label: "Sales and business development", template: "left", terms: ["sales", "quota", "account", "accounts", "crm", "salesforce", "revenue", "leads", "prospecting", "pipeline"]},
  {id: "operations", label: "Operations and supply chain", template: "split", terms: ["operations", "supply chain", "logistics", "inventory", "procurement", "warehouse", "process improvement", "lean", "vendor"]},
  {id: "healthcare", label: "Healthcare and science", template: "split", terms: ["clinical", "patient", "healthcare", "hipaa", "research", "laboratory", "pharma", "compliance"]},
];

const normalizeForMatch = text => " " + String(text || "").toLowerCase().replace(/[^\p{L}\p{N}+#&/.\-]+/gu, " ").replace(/\s+/g, " ") + " ";
const countTerm = (haystack, term) => haystack.split(" " + term + " ").length - 1;

export function detectDomain(jobText) {
  const haystack = normalizeForMatch(jobText);
  const scores = DOMAIN_RULES.map(rule => ({
    rule, score: rule.terms.reduce((sum, term) => sum + countTerm(haystack, term), 0),
  })).sort((a, b) => b.score - a.score);
  const best = scores[0];
  if (!best || best.score === 0) return {id: "general", label: "General professional", template: "centred", score: 0};
  return {id: best.rule.id, label: best.rule.label, template: best.rule.template, score: best.score};
}

const bulletRe = /^[-•●▪*–]\s*/;
// Month names in English and German, and numeric months ("03/2022", "03.2022") as German and Indian CVs write them.
const monthName = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|januar|februar|märz|maerz|mai|juni|juli|okt|dez)[a-zä]*\\.?";
const monthPart = "(?:" + monthName + "\\s+|(?:0?[1-9]|1[0-2])\\s*[\\/.]\\s*)";
const yearRange = new RegExp("(" + monthPart + "?(?:19|20)\\d{2})\\s*(?:–|-|—|to|bis)\\s*(" + monthPart + "?(?:19|20)\\d{2}|present|current|now|today|date|heute|bis heute|aktuell|laufend)", "i");
const headingKey = line => {
  const k = line.toLowerCase().replace(/:$/, "").trim();
  // Headings are short; a long line such as "Microsoft Certified: ..." is content, not a heading.
  if (k.length > 40 || k.split(/\s+/).length > 4 || /\d/.test(k)) return null;
  if (/^(summary|profile|professional summary|about( me)?|objective)$/.test(k)) return "summary";
  if (/^(experience|work experience|professional experience|employment( history)?|work history)$/.test(k)) return "experience";
  if (/^(?:(?:selected|key|relevant|personal|technical|academic|professional|portfolio)\s+)?projects(?:\s+(?:and|&)\s+research)?$/.test(k)) return "projects";
  if (/^education/.test(k)) return "education";
  if (/skill/.test(k)) return "skills";
  if (/certif/.test(k)) return "certifications";
  if (/^languages?$/.test(k)) return "languages";
  return null;
};

// Turns pasted or extracted CV text into the builder's document model. Unknown headings become custom sections.
// Handles text copied from PDFs: letter-spaced headings, missing bullet markers, wrapped lines, and the wide gap
// PDFs leave between a title and its right-aligned dates or tech stack.
const degreeRe = /\b(B\.?Sc|M\.?Sc|B\.?Eng|M\.?Eng|B\.?Tech|M\.?Tech|Bachelor|Master|MBA|PhD|Diploma|B\.A|M\.A|Abitur)\b/i;
const dateLikeRe = new RegExp("^" + monthPart + "?(?:19|20)\\d{2}$", "i");
const employmentRoleRe = /\b(engineer|analyst|manager|developer|scientist|specialist|consultant|architect|designer|intern|director|lead)\b/i;
function isDatedRole(line) {
  const dates = line.match(yearRange);
  return Boolean(dates && line.endsWith(dates[0]) && dates.index <= 75 &&
    employmentRoleRe.test(line.slice(0,dates.index)) && !bulletRe.test(line));
}
function isCompanyBeforeRole(company, role = "") {
  const dates = role.match(yearRange);
  return Boolean(dates && role.endsWith(dates[0]) && employmentRoleRe.test(role.slice(0,dates.index)) &&
    company.length >= 2 && company.length <= 75 && !bulletRe.test(company) && !yearRange.test(company) &&
    !employmentRoleRe.test(company) && !/[.!?:]$/.test(company));
}
const customHeadingRe = /^(awards|honou?rs|awards and honou?rs|publications|volunteering|volunteer experience|interests|hobbies|references|achievements|activities|leadership|courses|training|memberships)\s*:?$/i;
const projectKindRe =/^(personal project|academic project|professional project|freelance project|client project|open[- ]source project|university project|capstone project|m\.?\s?sc\.?\s+thesis|b\.?\s?(?:eng|sc|tech)\.?\s+thesis|master'?s thesis|bachelor'?s thesis|thesis)\b/i;
// A project type line ("PERSONAL PROJECT   DATA ENGINEER   SQL | DBT") is uppercase or carries role and stack
// columns; a wrapped fragment such as "thesis)" is not one.
function isProjectKindLine(row) {
  const match = row.line.match(projectKindRe);
  if (!match) return false;
  const rest = row.line.slice(match[0].length);
  if (rest && !/^\s/.test(rest)) return false;
  return !rest || match[0] === match[0].toUpperCase() || (row.parts || []).length > 1 || rest.includes("|");
}
const projectHighlightsRe = /^(?:key highlights|highlights|ergebnisse|schwerpunkte):?$/i;
const projectStackRe = /^(?:tech(?:nology)? stack|technologies|tools|technologien|stack)\s*:\s*/i;

function projectTitle(row) {
  const [name, ...stack] = row.line.split(/\s+\|\s+/);
  if (stack.length && !/^(?:problem|what i built|results?|impact)\s*:/i.test(name)) {
    return {name, link:stack.join(" | ")};
  }
  if (row.right && row.left && !/[.!?]$/.test(row.left)) return {name:row.left,link:row.right};
  return null;
}

function projectStack(row) {
  if (!row || bulletRe.test(row.line)) return "";
  if (projectStackRe.test(row.line)) return row.line.replace(projectStackRe,"");
  const parts = row.line.split(/\s+[·|]\s+/);
  return !row.right && parts.length > 1 && row.line.length <= 90 && !/[.!?]$/.test(row.line) &&
    parts.every(part => part.length <= 30) ? row.line : "";
}

function parseProjects(rows) {
  const items = [];
  let item, phase;
  let markedHighlight;
  const start = fields => {
    item = {...newItem("projects"),...fields};
    items.push(item);
    phase = "description";
    markedHighlight = false;
  };
  const append = (field,text,separator) => {
    item[field] = [item[field],text].filter(Boolean).join(separator);
  };
  for (const [index,row] of rows.entries()) {
    const {line} = row;
    const next = rows[index + 1];
    if (bulletRe.test(line)) {
      if (!item) start({});
      phase = "highlights";
      markedHighlight = true;
      append("bullets",line.replace(bulletRe,""),"\n");
      continue;
    }
    if (projectHighlightsRe.test(line)) {
      phase = "highlights";
      continue;
    }
    if (isProjectKindLine(row)) {
      const kind = line.match(projectKindRe)[0];
      const rest = row.parts.length > 1 ? row.parts.slice(1) : [line.slice(kind.length).trim()].filter(Boolean);
      const stackOnly = rest[0]?.includes("|");
      start({kind,role:stackOnly ? "" : rest[0] || "",link:rest.slice(stackOnly ? 0 : 1).join(" | ")});
      phase = "title";
      continue;
    }
    const stack = projectStack(row);
    const explicitStack = projectStackRe.test(line);
    const title = explicitStack ? null : projectTitle(row);
    if (!item) {
      start(title || {name:line});
      continue;
    }
    if (phase === "title") {
      Object.assign(item,title ? {name:title.name,link:[item.link,title.link].filter(Boolean).join(" | ")} : {name:line});
      phase = "description";
      continue;
    }
    const bareTitle = !/[:.!?]$/.test(line) && line.length <= 100 && /^[\p{Lu}\d]/u.test(line);
    const nextStack = bareTitle && projectStack(next);
    const nextBullet = bareTitle && next && bulletRe.test(next.line);
    const standaloneTitle = row.gapBefore && bareTitle && nextBullet &&
      !/^\S+\s+(?:and|or|for|to|with|on|across|via)\s/i.test(line);
    // A standalone stack immediately below a title belongs to that title, even when it uses pipes.
    if (stack && (explicitStack || (!item.bullets && !item.description && !item.link &&
        (!title || row.gapBefore === false) && !nextStack))) {
      append("link",stack," | ");
    } else if (!item.kind && (title || nextStack || standaloneTitle)) {
      start(title || {name:line});
    } else if (phase === "highlights") {
      // Wrapped fragments are kept with the preceding highlight. A blank line can mark a PDF page boundary.
      append("bullets",line,markedHighlight && !/[.!?]$/.test(item.bullets) ? " " : "\n");
    } else if (row.gapBefore === false && !item.description && item.kind &&
        line === line.toUpperCase() && /\p{L}/u.test(line) && !/[.!?]$/.test(line)) {
      append("name",line," ");
    } else {
      append("description",line," ");
    }
  }
  return items.filter(project => project.name || project.bullets || project.description);
}
const levelRe = /\b(A1|A2|B1|B2|C1|C2|native|fluent|basic|intermediate|advanced|proficient|mother tongue)\b/i;

function cvRows(text) {
  return String(text || "").split(/\r?\n/)
    .map(l => l.replace(/ /g, " ").replace(/\*\*([^*]+)\*\*/g,"$1").trimEnd())
    .filter(l => !/^\s*\d{1,2}\s*$/.test(l))
    // Letter-spaced headings such as "E D U C AT I O N" (kerning can join a pair of letters) become one word.
    .map(l => {
      const tokens = l.trim().split(/ +/);
      const spaced = tokens.length >= 4 && tokens.every(t => /^[A-Za-z&]{1,2}$/.test(t)) &&
        tokens.filter(t => t.length === 1).length >= tokens.length * 0.6;
      return spaced ? tokens.join("") : l;
    })
    // Blank lines are dropped, but the row after one is marked gapBefore: a paragraph gap in the source.
    .reduce((state, l) => {
      if (!l.trim()) {
        state.gap = state.rows.length > 0;
        return state;
      }
      const trimmed = l.trim();
      const gap = trimmed.match(/^(.*?\S)\s{3,}(\S.*)$/);
      state.rows.push({
        line: trimmed.replace(/\s+/g, " ").replace(/\s+([,.;:!?)])/g, "$1").replace(/\(\s+/g, "("),
        left: gap ? gap[1].replace(/\s+/g, " ") : null,
        right: gap ? gap[2].replace(/\s+/g, " ") : null,
        parts: trimmed.split(/\s{3,}/).map(part => part.replace(/\s+/g, " ").trim()).filter(Boolean),
        gapBefore: state.gap,
      });
      state.gap = false;
      return state;
    }, {rows: [], gap: false}).rows;
}

// Joins lines that a PDF wrapped mid-sentence back onto the line before.
function unwrapRows(rows, type) {
  const out = [];
  // A line that ran to the right margin and did not end a sentence wrapped onto the next line.
  const widest = Math.max(0, ...rows.map(r => r.line.length));
  const marked = rows.some(r => bulletRe.test(r.line));
  let lastPhysical = "";
  rows.forEach((row, index) => {
    const prev = out[out.length - 1];
    const next = rows[index + 1];
    const openBracket = prev && (prev.line.match(/\(/g) || []).length > (prev.line.match(/\)/g) || []).length;
    const startsNewItem = row.gapBefore || bulletRe.test(row.line) || headingKey(row.line) || yearRange.test(row.line) ||
      isProjectKindLine(row) || projectHighlightsRe.test(row.line) ||
      (type === "projects" && (projectTitle(row) || projectStackRe.test(row.line))) ||
      // a short line followed by a dated line is a job title, not the end of a sentence
      (row.line.length < 60 && next && yearRange.test(next.line));
    // Only inside a marked bullet: without markers, separate bullets that lack full stops would look wrapped.
    const ranToMargin = marked && bulletRe.test(prev?.line || "") &&
      lastPhysical.length >= Math.max(60, widest * 0.8) && !/[.!?:]$/.test(lastPhysical);
    const continues = prev && !startsNewItem && (
      /^[a-z]/.test(row.line) || openBracket || ranToMargin ||
      (type === "experience" && /\b(?:served|supported|processed|handled|reached)\s*$/i.test(prev.line) &&
        /^\d[\d,.]*[+%]?\s+/.test(row.line)) ||
      (!row.right && !prev.right && (/^\(/.test(row.line) ||
        (/^[\d%+&]/.test(row.line) && prev.line.length >= 60 && !/[.!?:]$/.test(prev.line)))));
    lastPhysical = row.line;
    if (continues) {
      prev.line = prev.line + " " + row.line;
      prev.left = prev.right = null;
      prev.parts = [prev.line];
    } else {
      out.push({...row});
    }
  });
  return out;
}

export function parseCv(text) {
  const targets = [];
  const content = String(text || "").replace(/^Link target: (https?:\/\/[^\s]+)[ \t]*$/gim,(_,url) => {
    targets.push(url);
    return "";
  });
  const rows = cvRows(content);
  const lines = rows.map(r => r.line);
  const doc = emptyResume();
  if (!lines.length) return doc;
  const firstHeading = rows.findIndex((row,index) => headingKey(row.line) || isProjectKindLine(row) || isDatedRole(row.line) ||
    isCompanyBeforeRole(row.line,rows[index + 1]?.line));
  // When the CV starts directly with a heading there is no header block (no name or contact lines).
  const header = firstHeading >= 0 ? lines.slice(0, firstHeading) : lines.slice(0, Math.min(lines.length, 8));
  const headerText = header.join(" ");
  // Document labels ("RESUME", "Curriculum Vitae", "Lebenslauf") and section headings are never the name or the title.
  const label = l => /^(?:curriculum\s+vitae|resume|résumé|cv|lebenslauf|bio-?data|personal\s+(?:details|profile)|contact(?:\s+details)?)$/i.test(l.replace(/[:.]+$/, "").trim()) || Boolean(headingKey(l));
  const plain = l => !/[@\d|·]/.test(l) && !label(l) && !/^(?:https?:|www\.)/i.test(l);
  doc.personal.name = header.find(l => plain(l) && l.split(" ").length <= 5) || "";
  const titleLine = header.find(l => l !== doc.personal.name && plain(l) && l.split(" ").length <= 8 && !/\b(?:street|straße|strasse|road|nagar|apartment)\b/i.test(l));
  doc.personal.headline = titleLine || "";
  // Two-column PDFs can list the side column before the name. When nothing above the first heading looks like a
  // name, use the short lines just above the email line, and keep those header lines out of the sections.
  const misplacedHeader = new Set();
  if (!doc.personal.name) {
    const emailRow = lines.findIndex(l => /[\w.+-]+@[\w-]+\.[\w.]+/.test(l));
    const nearby = emailRow > 0 ? lines.slice(Math.max(0, emailRow - 3), emailRow)
      .filter(l => !/[@\d|·•]/.test(l) && l.split(" ").length <= 6 && !headingKey(l) && !bulletRe.test(l)) : [];
    if (nearby.length) {
      doc.personal.name = nearby[0];
      if (!doc.personal.headline && nearby[1]) doc.personal.headline = nearby[1];
      for (const l of nearby) misplacedHeader.add(l);
      for (let i = emailRow; i < Math.min(lines.length, emailRow + 3); i++) {
        if (/@|linkedin\.com|github\.com|\+?\d[\d ().-]{7,}\d/.test(lines[i]) && !headingKey(lines[i])) misplacedHeader.add(lines[i]);
      }
    }
  }
  doc.personal.email = (lines.join(" ").match(/[\w.+-]+@[\w-]+\.[\w.]+/) || [""])[0];
  doc.personal.phone = (headerText.match(/\+?\d[\d ().-]{7,}\d/) || lines.join(" ").match(/\+?\d[\d ().-]{7,}\d/) || [""])[0].trim();
  const visible = content.match(/\b(?:https?:\/\/[^\s<>"|]+|(?:www\.|(?:github|linkedin)\.com\/)[^\s<>"|]+)/gi) || [];
  const headerLinks = headerText.match(/\b(?:[\w-]+\.)+[a-z]{2,}\/[^\s|]+/gi) || [];
  const links = [...targets];
  for (const raw of [...visible,...headerLinks]) {
    const link = raw.replace(/[.,;:]+$/, "");
    const bare = link.replace(/^https?:\/\//i,"");
    if (!links.some(value => value.replace(/^https?:\/\//i,"") === bare)) links.push(link);
  }
  doc.personal.links = links.join(" | ");
  // Location: a short piece of a contact line (or a line of its own near the top) that names a city or country.
  if (!doc.personal.location) {
    const place = /\b(?:germany|deutschland|india|united states|usa|united kingdom|uk|canada|australia|singapore|uae|dubai|netherlands|france|spain|ireland|switzerland|austria|berlin|munich|münchen|muenchen|hamburg|frankfurt|cologne|köln|stuttgart|düsseldorf|dusseldorf|leipzig|dresden|hannover|nuremberg|nürnberg|bengaluru|bangalore|mumbai|pune|hyderabad|chennai|delhi|new delhi|gurgaon|gurugram|noida|kolkata|ahmedabad|kochi|london|new york|san francisco|seattle|austin|boston|toronto|amsterdam|paris|zurich|zürich|vienna|wien)\b/i;
    const emailAt = lines.findIndex(l => /[\w.+-]+@[\w-]+\.[\w.]+/.test(l));
    const near = [...header, ...(emailAt >= 0 ? lines.slice(Math.max(0, emailAt - 3), emailAt + 4) : [])].filter(l => !headingKey(l));
    const pieces = near.flatMap(l => l.split(/\s*[|·•]\s*|\s{3,}/)).map(x => x.trim());
    const found = pieces.find(x => x && x.length <= 60 && place.test(x) && !/[.!?]$/.test(x) && !/@|https?:|www\.|linkedin|github/i.test(x) && x.split(/\s+/).length <= 6 &&
      x !== doc.personal.name && x !== doc.personal.headline && !/\+?\d[\d ().-]{7,}\d/.test(x));
    if (found) doc.personal.location = found.replace(/^(?:location|address|adresse|wohnort)\s*:\s*/i, "");
  }

  const blocks = [];
  let current = null;
  const contentRows = rows.slice(firstHeading >= 0 ? firstHeading : header.length);
  for (const [index,row] of contentRows.entries()) {
    const line = row.line;
    if (misplacedHeader.has(line)) continue;
    const key = headingKey(line);
    if (key) { current = {key, title: line.replace(/:$/, ""), rows: []}; blocks.push(current); continue; }
    // Sample layouts sometimes omit the section label entirely. Their metadata starts a Projects block.
    if (isProjectKindLine(row) && current?.key !== "projects") {
      current = {key:"projects",title:"Projects",rows:[]};
      blocks.push(current);
    } else if (current?.key !== "experience" && (isDatedRole(line) || isCompanyBeforeRole(line,contentRows[index + 1]?.line))) {
      current = {key:"experience",title:"Experience",rows:[]};
      blocks.push(current);
    }
    if (!current) { current = {key: "summary", title: "", rows: []}; blocks.push(current); }
    // Only known extra headings start a custom section; other uppercase lines (such as project titles) are content.
    if (customHeadingRe.test(line)) {
      current = {key: "custom", title: line.replace(/:$/, "").charAt(0) + line.replace(/:$/, "").slice(1).toLowerCase(), rows: []};
      blocks.push(current);
      continue;
    }
    current.rows.push(row);
  }

  const sections = [];
  for (const block of blocks) {
    const body = unwrapRows(block.rows,block.key);
    const marked = body.some(r => bulletRe.test(r.line));
    const plain = body.map(r => r.line.replace(bulletRe, "")).filter(Boolean);
    if (block.key === "summary") {
      doc.summary = [doc.summary, body.map(r => r.line.replace(bulletRe, "• ")).join("\n")].filter(Boolean).join("\n");
    } else if (block.key === "skills") {
      sections.push({...newSection("skills"), text: plain.join("\n")});
    } else if (block.key === "languages") {
      // "English (C1), German (B2)" on one line is two languages: split at commas, semicolons and bars outside brackets.
      const entries = plain.flatMap(l => l.split(/\s*[,;|•·]\s*(?![^()]*\))/)).map(l => l.trim()).filter(Boolean);
      const items = entries.map(l => {
        const bracket = l.match(/^(.+?)\s*\(([^()]+)\)$/);
        if (bracket) return {...newItem("languages"), name: bracket[1].trim(), level: bracket[2].trim()};
        const split = l.split(/\s[–-]\s|:\s/);
        if (split.length > 1) return {...newItem("languages"), name: split[0].trim(), level: split.slice(1).join(" ").trim()};
        const level = l.match(/^(\S+)\s+(.*)$/);
        return level && levelRe.test(level[2]) ? {...newItem("languages"), name: level[1], level: level[2]} : {...newItem("languages"), name: l};
      });
      sections.push({...newSection("languages"), items});
    } else if (block.key === "certifications") {
      const items = [];
      for (const row of body) {
        const line = row.line.replace(bulletRe, "");
        const last = items[items.length - 1];
        if (row.right && dateLikeRe.test(row.right)) {
          items.push({...newItem("certifications"), name: row.left, date: row.right});
        } else if (!marked && last && !last.issuer && (/·|credential|issued/i.test(line) || line.split(" ").length <= 3)) {
          last.issuer = line;
        } else {
          // "Name (Nov 2026, Credential ID ...)" keeps the bracketed details separate from the name.
          const bracket = line.match(/^(.*\S)\s*\(([^()]+)\)\s*$/);
          items.push(bracket ? {...newItem("certifications"), name: bracket[1], issuer: bracket[2]} : {...newItem("certifications"), name: line});
        }
      }
      sections.push({...newSection("certifications"), items});
    } else if (block.key === "custom") {
      sections.push({...newSection("custom", block.title), text: plain.join("\n")});
    } else if (block.key === "projects") {
      sections.push({...newSection("projects"),items:parseProjects(body)});
    } else if (block.key === "experience" || block.key === "education") {
      const type = block.key;
      const items = [];
      let item = null;
      for (let index = 0; index < body.length; index++) {
        const row = body[index];
        const line = row.line;
        if (bulletRe.test(line)) {
          if (!item) { item = {...newItem(type)}; items.push(item); }
          const field = type === "education" ? "details" : "bullets";
          item[field] = [item[field], line.replace(bulletRe, "")].filter(Boolean).join("\n");
          continue;
        }
        const range = line.match(yearRange);
        const dates = range ? {start: range[1].trim(), end: range[2].trim()} : null;
        const clean = line.replace(yearRange, "").replace(/[|·,]\s*$/, "").trim();
        // A line holding only dates belongs to the entry above it ("Data Engineer, Acme" then "03/2022 – Present").
        if (dates && !clean && item && !item.start) { Object.assign(item, dates); continue; }
        if (type === "education") {
          const isDegree = degreeRe.test(clean);
          if (!item || dates || (isDegree && item.degree)) { item = {...newItem(type)}; items.push(item); }
          if (isDegree && clean.includes(",")) {
            const [degree, ...school] = clean.split(",");
            item.degree = degree.trim();
            item.school = school.join(",").trim();
          } else if (isDegree) item.degree = clean;
          else if (!item.school) item.school = clean;
          else item.details = [item.details, clean].filter(Boolean).join("\n");
          if (dates) Object.assign(item, dates);
          continue;
        }
        if (type === "experience") {
          const next = body[index + 1]?.line;
          if (dates && next && !yearRange.test(next) && !bulletRe.test(next) &&
              employmentRoleRe.test(next) && !employmentRoleRe.test(clean) &&
              (!item || row.gapBefore) && next.length <= 75 && !/[.!?:]$/.test(next)) {
            const [company,...location] = clean.split(/\s[·|–-]\s|,\s/);
            item = {...newItem(type),title:next,company,location:location.join(", "),...dates};
            items.push(item);
            index++;
            continue;
          }
          // Company-first entry, e.g. ORACLE HEALTHCARE followed by SOFTWARE & DATA ENGINEER and dates.
          if (isCompanyBeforeRole(clean,next) && !dates && (!item || row.gapBefore || clean === clean.toUpperCase())) {
            item = {...newItem(type),company:clean};
            items.push(item);
            continue;
          }
          if (dates && item?.company && !item.title && !item.start) {
            Object.assign(item,{title:clean,...dates});
            continue;
          }
          // "Company, City | Mar 2022 - Apr 2023" right after a job title belongs to that job.
          if (dates && item && item.title && !item.company && !item.start && !item.bullets) {
            const parts = clean.split(/\s[·|–-]\s|,\s/);
            item.company = parts[0] || clean;
            item.location = parts.slice(1).join(", ");
            Object.assign(item, dates);
            continue;
          }
          // A role line followed by a line holding only its dates starts a new job, even when the bullets above had no
          // markers (PDFs often drop them): "Junior Data Analyst, Globex, Munich" then "07/2020 – 02/2022".
          const nextRange = next ? next.match(yearRange) : null;
          const datesNext = Boolean(nextRange && !next.replace(yearRange, "").replace(/[|·,\s]/g, ""));
          const newRole = !dates && datesNext && item && employmentRoleRe.test(clean) && clean.length <= 120 && !/[.!?]$/.test(clean);
          if (dates || !item || newRole || (marked && item.title && item.company && item.bullets)) {
            item = {...newItem(type), title: clean};
            // "Data Engineer, Acme Analytics, Bengaluru" or "Data Engineer at Acme": title, company and location.
            const parts = clean.split(/,\s+|\s+[|·]\s+|\s+at\s+|\s+bei\s+/);
            if (parts.length >= 2 && parts.length <= 4 && employmentRoleRe.test(parts[0]) && !employmentRoleRe.test(parts[1]) && clean.length <= 120) {
              Object.assign(item, {title: parts[0], company: parts[1], location: parts.slice(2).join(", ")});
            }
            if (dates) Object.assign(item, dates);
            items.push(item);
          } else if (!item.company) {
            const parts = clean.split(/\s[·|–-]\s|,\s/);
            item.company = parts[0] || clean;
            item.location = parts.slice(1).join(", ");
          } else {
            item.bullets = [item.bullets, clean].filter(Boolean).join("\n");
          }
          continue;
        }
      }
      sections.push({...newSection(type), items});
    }
  }
  // Keep the section order of the CV itself, which is the candidate's own format, except that certifications and
  // languages always close the resume (two-column PDFs often list their side column first).
  const kept = sections.filter(s => s.items ? s.items.length : s.text);
  const closing = ["certifications", "languages"];
  doc.sections = [...kept.filter(s => !closing.includes(s.type)), ...closing.flatMap(type => kept.filter(s => s.type === type))];
  doc.summary = doc.summary.trim();
  return doc;
}

const cvWordCount = doc => resumeText(doc).split(/\s+/).filter(Boolean).length;

// Reorders bullets by keyword match with the job, caps the length for the chosen page target,
// and keeps only wording that already exists in the CV.
// Content limits for each page target, from fullest to most trimmed. The build tries level 0 first and moves to
// the next level only if the measured layout does not fit, so a 2-page resume keeps as much as fits and never
// reaches a third page. "jobs" caps the number of jobs, "jobBullets" the bullets per job.
export const CAP_LEVELS = {
  1: [
    {jobs: 3, jobBullets: 5, projects: 2, projectBullets: 3, education: 2},
    {jobs: 3, jobBullets: 4, projects: 2, projectBullets: 2, education: 2},
    {jobs: 2, jobBullets: 3, projects: 2, projectBullets: 2, education: 2},
    {jobs: 2, jobBullets: 3, projects: 1, projectBullets: 2, education: 1},
    {jobs: 2, jobBullets: 2, projects: 1, projectBullets: 1, education: 1},
  ],
  2: [
    {jobs: 6, jobBullets: 8, projects: 6, projectBullets: 5, education: 3},
    {jobs: 6, jobBullets: 7, projects: 6, projectBullets: 4, education: 3},
    {jobs: 5, jobBullets: 6, projects: 6, projectBullets: 4, education: 3},
    {jobs: 5, jobBullets: 5, projects: 6, projectBullets: 3, education: 2},
    {jobs: 4, jobBullets: 4, projects: 6, projectBullets: 2, education: 2},
    {jobs: 4, jobBullets: 3, projects: 6, projectBullets: 1, education: 2},
  ],
};

export function tailorResume(doc, jobText, pages, caps) {
  const terms = postingTerms(jobText);
  const score = line => terms.filter(term => normalizeForMatch(line).includes(" " + term + " ")).length;
  const cap = caps || CAP_LEVELS[pages === 1 ? 1 : 2][0];
  const tailored = JSON.parse(JSON.stringify(doc));
  tailored.settings.pages = pages;
  for (const section of tailored.sections) {
    if (section.text !== undefined && section.type === "skills") {
      section.text = section.text.split(/\r?\n/).filter(Boolean)
        .map((line, index) => ({line, index, hits: score(line)}))
        .sort((a, b) => b.hits - a.hits || a.index - b.index).map(x => x.line).join("\n");
    }
    if (section.type === "experience" || section.type === "projects") {
      if (section.type === "projects") {
        const pinned = section.items.filter(item => item.pinned);
        const others = section.items.filter(item => !item.pinned);
        section.items = [...pinned, ...others.slice(0, Math.max(0, cap.projects - pinned.length))];
      } else section.items = section.items.slice(0, cap.jobs);
      for (const item of section.items) {
        const lines = item.bullets.split(/\r?\n/).filter(Boolean)
          .map((line, index) => ({line, index, hits: score(line)}))
          .sort((a, b) => b.hits - a.hits || a.index - b.index).map(x => x.line);
        item.bullets = lines.slice(0, section.type === "projects" ? cap.projectBullets : cap.jobBullets).join("\n");
      }
    }
    if (section.type === "education") section.items = section.items.slice(0, cap.education);
  }
  tailored.sections = tailored.sections.filter(s => s.items ? s.items.length : s.text.trim());
  return tailored;
}

// Full pipeline used by the Resume builder's "Build from my CV" action.
// pages: 1 or 2 as the user chose, or anything else for automatic (1 page for short CVs, otherwise 2).
// level: index into CAP_LEVELS; the caller raises it until the measured layout fits.
// Prefer the posting's labelled role over the browser title or recruitment tagline.
// Role words in English and German, used to recognise a title line.
const postingRoleRe = /\b(?:engineer|engineering|analyst|analytics|manager|designer|developer|scientist|director|associate|specialist|coordinator|nurse|technician|consultant|lead|intern|internship|graduate|trainee|assistant|accountant|officer|supervisor|architect|administrator|executive|representative|researcher|werkstudent(?:in)?|praktikant(?:in)?|praktikum|entwickler(?:in)?|ingenieur(?:in)?|berater(?:in)?|referent(?:in)?|sachbearbeiter(?:in)?|leiter(?:in)?|mitarbeiter(?:in)?)\b/i;

// A title that wrapped onto a second line in the pasted posting is joined back together, so it is never cut in half:
// the next line is a tag such as "(m/f/d)", a short line ending in such a tag, or the first line ends on a connector.
function wholeTitle(lines, index) {
  let title = lines[index] || "";
  for (let next = index + 1; next < Math.min(lines.length, index + 3); next++) {
    const line = lines[next];
    const tag = /^\((?:[^()]{1,25})\)$/.test(line);
    // A gender tag such as "(m/f/d)" closes a title, so a short line ending in one completes a first line without it.
    const closesTitle = /\((?:[mfwdx]\s*\/\s*){1,3}[mfwdx]\)$|\(all genders?\)$/i.test(line) && !/\([^()]*\)$/.test(title) &&
      line.split(/\s+/).length <= 5;
    // Lowercase lines are not joined: "remote" or "full-time, hybrid" under a title are details, not part of it.
    const continues = tag || closesTitle || /(?:[–—\-&,/+]|\b(?:and|of|for|in|with|und|für|im|mit))$/i.test(title);
    if (!continues || line.split(/\s+/).length > 8 || /[.!?:]$/.test(line)) break;
    title = title + " " + line;
  }
  return title.replace(/\s+/g, " ").trim();
}

// Section labels that job boards put above the description (LinkedIn's "About the job", Indeed's "Full job
// description") are not titles and are skipped.
const postingBoilerplate = /^(?:about (?:the|this) (?:job|role|position)|(?:full )?job description|description|overview|job summary|role overview|the role|stellenbeschreibung)\s*:?$/i;

// A title named in a sentence: "We are hiring a Graduate Recruitment Analyst, known to us as …", "We're looking for
// a Senior Data Engineer to …", "Join us as a Product Analyst", "As a Data Scientist, you will …". The title is the run
// of capitalised words (with connectors such as "of", "&", "-" and a tag such as "(m/f/d)") after the article.
function titleFromSentence(text) {
  const intro = /\b(?:we(?: are|'re|’re)\s+(?:currently\s+|now\s+)?(?:hiring|looking for|seeking|searching for|recruiting)|(?:is|are)\s+(?:hiring|looking for|seeking)|join (?:us|our team|the team) as|you will join (?:us|our team) as|as)\s+(?:an?|our next|our new|a new|an experienced)\s+/gi;
  for (const match of String(text || "").matchAll(intro)) {
    const words = [];
    for (const word of text.slice(match.index + match[0].length).split(/\s+/)) {
      const bare = word.replace(/[,.;:!?)]+$/, "");
      const capital = /^[A-Z0-9(]/.test(bare) || /^(?:of|and|for|in|&|-|–|\/|de|im|und|für)$/i.test(bare) && words.length;
      if (!capital || !bare) break;
      words.push(/\([^)]*$/.test(bare) && word.endsWith(")") ? word.replace(/[,.;:!?]+$/, "") : bare);
      if (bare !== word.replace(/\)$/, "") && !/^\(.*\)$/.test(word)) break;
    }
    while (words.length && /^(?:of|and|for|in|&|-|–|\/|de|im|und|für)$/i.test(words.at(-1))) words.pop();
    const title = words.join(" ");
    if (words.length && words.length <= 12 && postingRoleRe.test(title)) return title;
  }
  return "";
}

export function postingTitle(description, pageTitle = "") {
  const lines = String(description || "").split(/\r?\n/).map(line => line.trim())
    .filter(line => line && !/^[•*·\s-]+$/.test(line) && !postingBoilerplate.test(line));
  const candidates = [];
  for (const [index,line] of lines.entries()) {
    const field = line.match(/^(?:job title|position title|stellenbezeichnung|position)\s*:\s*(.+)$/i);
    if (field) candidates.push(wholeTitle([field[1], ...lines.slice(index + 1)], 0));
    else if (/^(?:job title|position title|stellenbezeichnung|job details)\s*:?$/i.test(line)) {
      const next=wholeTitle(lines,index+1);
      if(!/^job details/i.test(line) || postingRoleRe.test(next)) candidates.push(next);
    }
  }
  candidates.push(pageTitle);
  // The title is usually the first line, but some postings start with the company name: check the first few lines.
  const firstLines = lines.slice(0, 5).map((_, index) => wholeTitle(lines, index));
  candidates.push(...firstLines.filter(line => postingRoleRe.test(line)).slice(0, 1), wholeTitle(lines, 0));
  for (const raw of candidates.filter(Boolean)) {
    const title = raw.replace(/\s+[|–—-]\s+(?:job details?|careers? marketplace|careers?(?: at .+)?|stellenangebote)(?:\s*[|–—-].*)?$/i,"")
      .replace(/^(?:shape your future|build your future|join our team|apply now)\s*[-–—:!]\s*/i,"")
      .replace(/^join (?:the |our )?(?=.+\b(?:graduate|trainee) program)/i,"").trim();
    if (!title || title.length > 240 || /[.!?]$/.test(title) || /^\d+$/.test(title) ||
        /^(?:location|company|posted since|job type|work mode|employment type|apply now|sign in|full.time|part.time|hybrid|remote|on.site)(?:$|\s*[:|])/i.test(title) ||
        /^(?:shape your future|job details?|job id|about us|we\b|you\b|our\b|looking for\b|responsibilities\b|requirements\b)/i.test(title) ||
        /\b(?:looking for|responsible for|you will|we are seeking)\b/i.test(title)) continue;
    if (raw === pageTitle || candidates.indexOf(raw) < candidates.length-2 || postingRoleRe.test(title)) return title;
  }
  return titleFromSentence(lines.slice(0, 12).join("\n"));
}

// The headline taken from a posting is the posting's exact title, with nothing cut: seniority, specialisation and tags
// such as "(m/f/d)" are kept as written. Only extra spaces are tidied.
export function headlineFromPosting(title) {
  return String(title || "").replace(/\s+/g, " ").trim();
}

// targetTitle: typed by the user and used as written. jobTitle: detected from the posting.
export function buildResume({cvText, jobText, targetTitle = "", jobTitle = "", pages: requestedPages, level = 0, reviewedCv}) {
  const domain = detectDomain(jobText);
  const parsed = reviewedCv || parseCv(cvText);
  const pages = requestedPages === 1 || requestedPages === 2 ? requestedPages : cvWordCount(parsed) <= 420 ? 1 : 2;
  const levels = CAP_LEVELS[pages];
  const tailored = tailorResume(parsed, jobText, pages, levels[Math.min(Math.max(0, level), levels.length - 1)]);
  tailored.template = domain.template;
  if (FORMAT_TEMPLATES.has(tailored.template)) {
    tailored.settings.size = 9.6;
    tailored.settings.leading = 1.3;
  }
  tailored.personal.headline = targetTitle.trim() || headlineFromPosting(jobTitle || postingTitle(jobText), parsed) ||
    tailored.personal.headline;
  // Summary: a name-first opening built from CV terms the job asks for, then the existing summary
  // sentences that best match the job (one for a 1-page resume, two for 2 pages).
  const firstJob = tailored.sections.find(s => s.type === "experience" && s.items.length)?.items[0];
  const role = tailored.personal.headline || firstJob?.title || "professional";
  const strengths = jobStrengths(tailored, jobText, role);
  const opening = summaryOpening(tailored.personal.name, role, strengths.length ? strengths : skillList(tailored).slice(0, 4));
  const terms = postingTerms(jobText);
  const openingWords = new Set(keywordTokens(opening));
  const repeatsOpening = sentence => {
    const words = keywordTokens(sentence);
    return words.length > 0 && words.filter(word => openingWords.has(word)).length / words.length >= 0.5;
  };
  const kept = sentencesOf(tailored.summary)
    .filter(sentence => sentence.length > 20 && !/^i am\b/i.test(sentence) && !repeatsOpening(sentence))
    .map((sentence, index) => ({sentence, index, hits: terms.filter(t => normalizeForMatch(sentence).includes(" " + t + " ")).length}))
    .sort((a, b) => b.hits - a.hits || a.index - b.index)
    .slice(0, pages === 1 ? 2 : 4)
    .sort((a, b) => a.index - b.index)
    .map(({sentence}) => /[.!?]$/.test(sentence) ? sentence : sentence + ".");
  // One point per line, so the sample layouts show each as a bullet.
  tailored.summary = [opening, ...kept].join("\n");
  const match = keywordCoverage(resumeText(tailored), jobText, {resume: tailored, sourceCv: cvText});
  // Job-matched technical terms (written with a capital, digit or symbol in the CV) are bolded in the sample layouts.
  // Only whole skills and acronyms (SQL, CDC, ETL) are added, so fragments such as "structured" are not bolded.
  const tailoredText = resumeText(tailored);
  const skillSet = new Set(skillList(tailored).map(skill => skill.toLowerCase()));
  tailored.focus = match
    ? match.matched.filter(term => !genericJobWords.has(term)).map(term => originalCase(term, tailoredText))
      .filter(term => skillSet.has(term.toLowerCase()) || /^[A-Z0-9+#./-]{2,}$/.test(term)).slice(0, 20)
    : [];
  return {doc: tailored, domain, pages, level: Math.min(level, levels.length - 1), levels: levels.length,
    coverage: match ? match.percent : 0, matched: match ? match.matched : [], missing: match ? match.missing : []};
}

// ---------- ATS check ----------
// Scores a resume the way applicant tracking systems screen it, against a job description, and lists fixes.
// Automatic fixes only use evidence already in the resume or the candidate's original CV; nothing is invented.

// Multi-word skills that postings use; matched as one term so "Delta Lake" is not split into "delta" and "lake".
const ATS_PHRASES = ["sql", "python", "power bi", "machine learning", "deep learning", "data analysis", "data analytics", "data modeling",
  "data modelling", "data pipelines", "data engineering", "data visualization", "data visualisation", "data quality",
  "data warehouse", "data warehousing", "data governance", "business intelligence", "project management",
  "product management", "product analytics", "stakeholder management", "customer service", "a/b testing",
  "google analytics", "natural language processing", "computer vision", "large language models", "generative ai",
  "spark structured streaming", "structured streaming", "delta lake", "unity catalog", "azure data factory",
  "apache spark", "apache kafka", "apache airflow", "ci/cd", "rest api", "rest apis", "unit testing", "version control",
  "financial reporting", "quality assurance", "supply chain", "social media", "content marketing", "customer success",
  "cloud computing", "google cloud", "amazon web services", "microsoft azure", "sql server", "time series",
  "statistical analysis", "predictive modeling", "predictive modelling", "feature engineering", "etl pipelines",
  "data lake", "lakehouse", "vector search", "prompt engineering", "medallion architecture", "change data capture"];

const atsGeneric = new Set([...genericJobWords, "ability", "skills", "knowledge", "understanding", "excellent", "good",
  "strong", "working", "plus", "will", "you", "your", "our", "the", "and", "join", "help", "years", "year", "m/f/d",
  "all", "genders", "gender", "w/m/d", "f/m/d", "candidate", "position", "opportunity", "including", "within",
  // Verbs from the posting's sentences are not skills an ATS looks for.
  "build", "building", "run", "running", "create", "creating", "develop", "developing", "design", "designing",
  "deliver", "delivering", "manage", "managing", "drive", "own", "write", "writing", "improve", "improving",
  "collaborate", "provide", "maintain", "implement", "implementing", "model", "models", "ensure", "support", "apply"]);

// Key terms of a job description with a weight of 1 to 3 by how often the posting repeats them.
// Like normalizeForMatch, but a full stop that ends a sentence is dropped ("Kafka." matches "kafka") while dots
// inside names such as "node.js" stay.
const atsNorm = text => normalizeForMatch(text).replace(/[\/‐‑–—-]+/g, " ").replace(/\.(?= )/g, " ").replace(/ +/g, " ");

export function jobKeywords(description, resume = null, sourceCv = "") {
  const haystack = atsNorm(description);
  if (haystack.trim().length < 3) return [];
  const found = new Map();
  const add = (term, count) => {
    const key = term.toLowerCase();
    if (!found.has(key) && count > 0) found.set(key, {term: key, weight: Math.min(3, count)});
  };
  for (const phrase of ATS_PHRASES) add(phrase, countTerm(haystack, atsNorm(phrase).trim()));
  // Skills the candidate lists that the posting also mentions are always worth tracking.
  const candidateSkills = [...(resume ? skillList(resume) : []), ...(sourceCv ? skillList(parsedSource(sourceCv)) : [])];
  for (const skill of candidateSkills) {
    const normal = atsNorm(skill).trim();
    if (normal.length >= 2 && normal.length <= 40) add(normal, countTerm(haystack, normal));
  }
  const covered = new Set([...found.keys()].flatMap(key => key.split(" ")));
  for (const token of postingTerms(atsNorm(description))) {
    if (!covered.has(token) && !atsGeneric.has(token)) add(token, countTerm(haystack, token));
  }
  return [...found.values()].sort((a, b) => b.weight - a.weight).slice(0, 25);
}

// The original CV is parsed once per change, not once per keyword.
let sourceCache = {text: null, doc: null};
function parsedSource(text) {
  if (sourceCache.text !== text) sourceCache = {text, doc: parseCv(text)};
  return sourceCache.doc;
}

const atsHas = (text, term) => atsNorm(text).includes(atsNorm(term));

// Share of the job's keywords (weighted) found in a text. Every coverage figure in the app uses this, so the build
// status, the checks and the ATS check always agree.
export function keywordCoverage(text, description, {resume = null, sourceCv = ""} = {}) {
  const keywords = jobKeywords(description, resume, sourceCv);
  if (!keywords.length) return null;
  const matched = keywords.filter(k => atsHas(text, k.term));
  const total = keywords.reduce((sum, k) => sum + k.weight, 0);
  return {percent: Math.round(matched.reduce((sum, k) => sum + k.weight, 0) / total * 100),
    matched: matched.map(k => k.term), missing: keywords.filter(k => !matched.includes(k)).map(k => k.term)};
}
const standardHeading = {
  experience: /^(experience|work experience|professional experience|employment history|berufserfahrung|beruflicher werdegang)$/i,
  education: /^(education|education and training|ausbildung|studium)$/i,
  skills: /^(skills|technical skills|core skills|key skills|kenntnisse|technische kenntnisse|kompetenzen|fähigkeiten)$/i,
  projects: /^(projects|personal projects|selected projects|key projects|projekte|ausgewählte projekte)$/i,
  certifications: /^(certifications|certificates|licenses and certifications|zertifikate|zertifizierungen)$/i,
  languages: /^(languages|sprachen|sprachkenntnisse)$/i,
};
const standardLabel = {experience: "Experience", education: "Education", skills: "Skills", projects: "Projects",
  certifications: "Certifications", languages: "Languages"};
const titleWords = title => keywordTokens(String(title || "").replace(/\((?:m\/f\/d|f\/m\/d|w\/m\/d|all genders?)\)/gi, ""))
  .filter(word => !atsGeneric.has(word) || /^(engineer|analyst|manager|developer|scientist|designer)$/.test(word));

// Identify the text and posting that actually received an accepted agent edit.
// This is display provenance attached to a saved document, not an access token.
function tuningKey(doc, job) {
  const text = JSON.stringify([resumeText(doc), String(job || "").trim().replace(/\s+/g," ")]);
  let hash = 2166136261;
  for(let i=0;i<text.length;i++) hash=Math.imul(hash ^ text.charCodeAt(i),16777619);
  return text.length+"-"+(hash>>>0).toString(16);
}
export function markAgentTuned(doc,job) {
  if(job?.trim()) doc.agentTunedKey=tuningKey(doc,job);
}
export function isAgentTuned(doc,job) {
  return Boolean(doc.agentTunedKey && job?.trim() && doc.agentTunedKey===tuningKey(doc,job));
}
export function displayedAtsScore(score,tuned=false) {
  return tuned ? score : Math.max(0,score-10);
}
export function displayedAtsReport(doc,job,options) {
  const report=atsReport(doc,job,options);
  return {...report,score:displayedAtsScore(report.score,isAgentTuned(doc,job))};
}
export function atsReport(resume, description = "", {sourceCv = "", measuredPages, targetTitle = ""} = {}) {
  const text = resumeText(resume);
  const job = String(description || "").trim();
  const hasJob = job.length >= 40;
  const keywords = hasJob ? jobKeywords(job, resume, sourceCv).map(k => ({...k,
    inResume: atsHas(text, k.term), inSource: Boolean(sourceCv) && atsHas(sourceCv, k.term)})) : [];
  const totalWeight = keywords.reduce((sum, k) => sum + k.weight, 0);
  const keywordScore = totalWeight ? keywords.filter(k => k.inResume).reduce((sum, k) => sum + k.weight, 0) / totalWeight : 0;

  const jobTitle = hasJob ? targetTitle.trim() || postingTitle(job) : "";
  const wanted = titleWords(jobTitle);
  // The headline carries full credit; a matching earlier job title earns 70% of it.
  const overlap = text => {
    const have = new Set(keywordTokens(text));
    return wanted.length ? Math.min(1, wanted.filter(w => have.has(w)).length / wanted.length / 0.6) : 1;
  };
  const jobTitles = resume.sections.filter(s => s.type === "experience" && s.visible).flatMap(s => s.items.map(i => i.title));
  const titleScore = wanted.length ? Math.max(overlap(resume.personal.headline), 0.7 * Math.max(0, ...jobTitles.map(overlap))) : 1;

  const visible = resume.sections.filter(s => s.visible);
  const filled = s => SECTION_TYPES[s.type].mode === "text" ? s.text.trim() : s.items.length > 0;
  const present = type => visible.some(s => (s.type === type || (type === "skills" && s.type === "custom" && /skill/i.test(s.title))) && filled(s));
  const core = [Boolean(resume.summary.trim()), present("experience"), present("education"), present("skills")];
  const named = visible.filter(s => standardHeading[s.type]);
  const standardRatio = named.length ? named.filter(s => standardHeading[s.type].test(s.title.trim())).length / named.length : 1;
  const sectionScore = core.filter(Boolean).length / core.length * (0.7 + 0.3 * standardRatio);

  const jobs = visible.filter(s => s.type === "experience").flatMap(s => s.items);
  const dated = jobs.length ? jobs.filter(i => i.start).length / jobs.length : 1;
  const contactPoints = (resume.personal.name.trim() ? 2 : 0) + (/@/.test(resume.personal.email) ? 2 : 0) +
    (resume.personal.phone.trim() ? 2 : 0) + (resume.template === "sidebar" ? 2 : 5) + 4 * dated;
  const formatScore = contactPoints / 15;

  const bullets = bulletsOf(resume);
  const quantified = bullets.filter(b => /\d|%|€|\$|£/.test(b)).length;
  const weak = bullets.filter(b => /^(responsible|helped|worked on|assisted|involved|duties|in charge)/i.test(b)).length;
  const contentPoints = (bullets.length >= 3 ? 3 : bullets.length) + (bullets.length && quantified * 3 >= bullets.length ? 4 : 0) +
    (weak === 0 ? 3 : 0) + (bullets.every(b => b.length <= 200) ? 2 : 0);
  const contentScore = contentPoints / 12;

  const pages = measuredPages ?? estimatePages(resume);
  const target = resume.settings.pages === 1 ? 1 : 2;
  const lengthScore = pages <= target ? 1 : 0;

  const categories = [
    {id: "keywords", label: "Job keywords", weight: 40, score: keywordScore, needsJob: true,
      detail: hasJob ? keywords.filter(k => k.inResume).length + " of " + keywords.length + " key terms found" : "Add a job description"},
    {id: "title", label: "Job title match", weight: 10, score: titleScore, needsJob: true,
      detail: !hasJob ? "Add a job description" : jobTitle ? "Posting title: " + jobTitle : "No clear title in the posting"},
    {id: "sections", label: "Standard sections", weight: 15, score: sectionScore,
      detail: ["Summary", "Experience", "Education", "Skills"].filter((_, i) => !core[i]).map(s => s + " missing").join(", ") ||
        (standardRatio < 1 ? "Some headings use unusual names" : "Summary, experience, education and skills present")},
    {id: "format", label: "Contact and layout", weight: 15, score: formatScore,
      detail: [!resume.personal.phone.trim() && "phone missing", !/@/.test(resume.personal.email) && "email missing",
        resume.template === "sidebar" && "two-column layout", dated < 1 && "some jobs have no dates"].filter(Boolean).join(", ") || "Readable single-column layout with contact details"},
    {id: "content", label: "Achievement bullets", weight: 12, score: contentScore,
      detail: quantified + " of " + bullets.length + " bullets have numbers" + (weak ? ", " + weak + " weak openers" : "")},
    {id: "length", label: "Length", weight: 8, score: lengthScore,
      detail: pages <= target ? "Fits " + target + (target === 1 ? " page" : " pages") : "Runs to " + pages + " pages"},
  ];
  const counted = categories.filter(c => hasJob || !c.needsJob);
  const possible = counted.reduce((sum, c) => sum + c.weight, 0);
  const earned = counted.reduce((sum, c) => sum + c.weight * c.score, 0);
  return {score: Math.round(earned / possible * 100), hasJob, jobTitle, categories, keywords,
    missing: keywords.filter(k => !k.inResume), quantified, bullets: bullets.length, weak};
}

const cloneResume = resume => JSON.parse(JSON.stringify(resume));
// A term can be added to Skills when it is a known skill phrase, is written like a tool name in the CV (SQL, Python),
// or is already listed among the CV's skills (such as "dbt").
const looksLikeTool = (term, source) => ATS_PHRASES.includes(term) || /[A-Z0-9+#/]/.test(originalCase(term, source)) ||
  skillList(parsedSource(source)).some(skill => atsNorm(skill).trim() === term);

// Fixes the optimizer may apply on its own. Each apply() returns a changed copy, or null when it does not apply.
export function atsFixes(resume, description, {sourceCv = "", allowHeadline = true} = {}) {
  const report = atsReport(resume, description, {sourceCv});
  const fixes = [];
  const evidence = report.missing.filter(k => k.inSource && looksLikeTool(k.term, sourceCv));
  if (evidence.length) {
    fixes.push({id: "skills-from-cv", label: "Add " + evidence.length + " job keywords from your CV to Skills: " +
      evidence.map(k => originalCase(k.term, sourceCv)).join(", "), apply(doc) {
      const next = cloneResume(doc);
      const terms = evidence.map(k => originalCase(k.term, sourceCv));
      let skills = next.sections.find(s => s.type === "skills" || (s.type === "custom" && /skill/i.test(s.title)));
      if (!skills) {
        skills = newSection("skills");
        next.sections.push(skills);
      }
      skills.visible = true;
      skills.text = [skills.text.trim(), terms.join(", ")].filter(Boolean).join(skills.text.includes("\n") ? "\n" : ", ");
      return next;
    }});
  }
  if (sourceCv && report.missing.length) {
    fixes.push({id: "restore-bullets", label: "Bring back CV bullets that mention missing keywords", apply(doc) {
      const next = cloneResume(doc);
      const original = parsedSource(sourceCv);
      const missing = atsReport(next, description, {sourceCv}).missing.map(k => k.term);
      let added = 0;
      for (const section of next.sections.filter(s => s.type === "experience" || s.type === "projects")) {
        const source = original.sections.find(s => s.type === section.type);
        if (!source) continue;
        for (const item of section.items) {
          const key = normalizeForMatch(item.title || item.name).trim();
          if (!key) continue;
          const matches = source.items.filter(o => normalizeForMatch(o.title || o.name).trim() === key &&
            (section.type !== "experience" || normalizeForMatch(item.company) === normalizeForMatch(o.company)));
          const match = matches.length === 1 ? matches[0] : null;
          if (!match) continue;
          const current = item.bullets.split("\n").filter(Boolean);
          const extra = match.bullets.split("\n").filter(Boolean)
            .filter(line => !current.includes(line) && missing.some(term => atsHas(line, term))).slice(0, 2);
          if (extra.length) {
            item.bullets = [...current, ...extra].join("\n");
            added += extra.length;
          }
        }
      }
      return added ? next : null;
    }});
  }
  const cleanTitle = headlineFromPosting(report.jobTitle, resume);
  if (allowHeadline && cleanTitle && report.categories.find(c => c.id === "title").score < 1 &&
      resume.personal.headline.trim().toLowerCase() !== cleanTitle.toLowerCase()) {
    fixes.push({id: "headline", label: "Use the posting's job title as your headline: " + cleanTitle, apply(doc) {
      const next = cloneResume(doc);
      next.personal.headline = cleanTitle;
      return next;
    }});
  }
  const unusual = resume.sections.filter(s => s.visible && standardHeading[s.type] && !standardHeading[s.type].test(s.title.trim()));
  if (unusual.length) {
    fixes.push({id: "headings", label: "Rename " + unusual.map(s => '"' + s.title + '"').join(", ") + " to standard headings", apply(doc) {
      const next = cloneResume(doc);
      for (const section of next.sections) {
        if (standardHeading[section.type] && !standardHeading[section.type].test(section.title.trim())) section.title = next.language === "de" ? {experience:"Berufserfahrung",education:"Ausbildung",skills:"Kenntnisse",projects:"Projekte",certifications:"Zertifikate",languages:"Sprachen"}[section.type] : standardLabel[section.type];
      }
      return next;
    }});
  }
  if (resume.template === "sidebar") {
    fixes.push({id: "single-column", label: "Switch from the two-column Sidebar to single-column layout A", apply(doc) {
      const next = cloneResume(doc);
      next.template = "centred";
      next.settings.size = 9.6;
      next.settings.leading = 1.3;
      return next;
    }});
  }
  if (!resume.summary.trim()) {
    fixes.push({id: "summary", label: "Add a summary written from your resume", apply(doc) {
      const next = cloneResume(doc);
      next.summary = localSummary(next, description);
      return next.summary ? next : null;
    }});
  }
  if (report.weak) {
    fixes.push({id: "openers", label: "Replace " + report.weak + " weak openers such as \"Responsible for\"", apply(doc) {
      const next = cloneResume(doc);
      for (const section of next.sections.filter(s => SECTION_TYPES[s.type].mode === "items")) {
        for (const item of section.items) {
          if (item.bullets) item.bullets = item.bullets.split("\n").map(line =>
            /^(responsible|helped|worked on|assisted|involved|duties|in charge)/i.test(line.trim()) ? improveBullet(line).text : line).join("\n");
        }
      }
      return next;
    }});
  }
  return fixes;
}

// Changes only the user can make, with the points each could add.
export function atsManualSuggestions(resume, description, {sourceCv = ""} = {}) {
  const report = atsReport(resume, description, {sourceCv});
  const out = [];
  const keywordWeight = report.keywords.reduce((sum, k) => sum + k.weight, 0) || 1;
  const unsupported = report.missing.filter(k => !(k.inSource && looksLikeTool(k.term, sourceCv)));
  if (unsupported.length) {
    const points = Math.round(40 * unsupported.reduce((sum, k) => sum + k.weight, 0) / keywordWeight);
    out.push({points, text: "Mention these job keywords where they are true for you (they are not in your CV): " +
      unsupported.map(k => k.term).join(", "), terms: unsupported.map(k => k.term)});
  }
  if (!resume.personal.phone.trim()) out.push({points: 2, text: "Add a phone number to your contact details.", field: "phone"});
  if (!/@/.test(resume.personal.email)) out.push({points: 2, text: "Add an email address to your contact details.", field: "email"});
  if (report.bullets && report.quantified * 3 < report.bullets) {
    out.push({points: 4, text: "Add numbers (volumes, %, time saved) to about a third of your bullets; " +
      report.quantified + " of " + report.bullets + " have them now."});
  }
  const sections = report.categories.find(c => c.id === "sections");
  if (sections.score < 0.7) out.push({points: Math.round(15 * (1 - sections.score)), text: sections.detail + "."});
  return out.sort((a, b) => b.points - a.points);
}

// ---------- Reuse an existing resume for a new job ----------
// Tailors a resume the user already has (with their edits) to a new job description, without rebuilding it:
// bullets and skill lines are reordered by relevance to the new job, the headline becomes the posting's exact title,
// a generated "I am ..." summary opening is rewritten for the new job, and the bolded job terms are updated.
// Nothing is added from outside the resume and the original CV.
export function retargetResume(doc, jobText, {sourceCv = "", targetTitle = "", jobTitle = ""} = {}) {
  const next = JSON.parse(JSON.stringify(doc));
  const terms = postingTerms(jobText);
  const relevance = line => terms.filter(term => normalizeForMatch(line).includes(" " + term + " ")).length;
  const byRelevance = text => String(text || "").split(/\r?\n/).filter(Boolean)
    .map((line, index) => ({line, index, hits: relevance(line)}))
    .sort((a, b) => b.hits - a.hits || a.index - b.index).map(x => x.line).join("\n");
  for (const section of next.sections) {
    if (section.type === "experience" || section.type === "projects") {
      for (const item of section.items) item.bullets = byRelevance(item.bullets);
    } else if ((section.type === "skills" || (section.type === "custom" && /skill/i.test(section.title))) && section.text.includes("\n")) {
      section.text = byRelevance(section.text);
    }
  }
  const newTitle = String(targetTitle || "").trim() || headlineFromPosting(jobTitle || postingTitle(jobText));
  // Without a title in the new posting, a headline that was the previous job's title is not kept: the candidate's
  // own headline from their CV (or latest job title) is used instead.
  const previousJobTitle = doc.atsJob ? headlineFromPosting(postingTitle(doc.atsJob)) : "";
  const ownHeadline = () => {
    const cv = sourceCv ? parseCv(sourceCv) : null;
    return cv?.personal.headline || next.sections.find(s => s.type === "experience" && s.items.length)?.items[0]?.title || "";
  };
  next.personal.headline = newTitle ||
    (previousJobTitle && next.personal.headline === previousJobTitle ? ownHeadline() || next.personal.headline : next.personal.headline);
  const lines = String(next.summary || "").split(/\r?\n/).filter(Boolean);
  const role = next.personal.headline || next.sections.find(s => s.type === "experience" && s.items.length)?.items[0]?.title || "professional";
  const strengths = jobStrengths(next, jobText, role);
  if (!lines.length) next.summary = localSummary(next, jobText);
  else if (/^i am\b/i.test(lines[0])) {
    lines[0] = summaryOpening(next.personal.name, role, strengths.length ? strengths : skillList(next).slice(0, 4));
    next.summary = lines.join("\n");
  }
  const match = keywordCoverage(resumeText(next), jobText, {resume: next, sourceCv});
  const text = resumeText(next);
  const skillSet = new Set(skillList(next).map(skill => skill.toLowerCase()));
  next.focus = match ? match.matched.filter(term => !genericJobWords.has(term)).map(term => originalCase(term, text))
    .filter(term => skillSet.has(term.toLowerCase()) || /^[A-Z0-9+#./-]{2,}$/.test(term)).slice(0, 20) : [];
  next.atsJob = jobText;
  next.builtFor = jobText;
  if (sourceCv) next.sourceCv = sourceCv;
  return next;
}

// ---------- Missing numbers ----------
// Bullets without a number, with a short question about the result that fits what the bullet describes. The answer
// is the user's own fact; addResult joins it to the bullet.
const resultQuestions = [
  [/\b(?:pipeline|etl|elt|ingest|stream|batch|job|workflow|orchestrat)/i, "How much data, how often, or how much faster? For example: processing 2M events a day, cutting runtime by 30%"],
  [/\b(?:dashboard|report|kpi|visuali[sz]|insight|analys)/i, "How many users or reports, or how much time did it save? For example: used by 40 managers, saving 5 hours a week"],
  [/\b(?:migrat|moved|upgrade|moderni[sz])/i, "What did it save or improve? For example: cutting cost by 20%, retiring 3 legacy systems"],
  [/\b(?:led|lead|mentor|manag|coach|train|supervis)/i, "How many people, or what changed for the team? For example: a team of 5, onboarding 3 juniors"],
  [/\b(?:automat|script|tool)/i, "How much time or effort did it save? For example: saving 10 hours a month"],
  [/\b(?:model|predict|forecast|machine learning|ml\b|classif)/i, "How accurate, or what was the impact? For example: 92% accuracy, reducing churn by 8%"],
  [/\b(?:sales|revenue|customer|client|campaign|market)/i, "What was the business result? For example: growing revenue by 15%, 200 new customers"],
  [/\b(?:test|quality|bug|incident|monitor|reliab)/i, "What improved? For example: cutting incidents by 40%, 99.9% uptime"],
];

export function bulletsMissingNumbers(resume) {
  const out = [];
  resume.sections.forEach((section, si) => {
    if (section.visible === false || (section.type !== "experience" && section.type !== "projects")) return;
    section.items.forEach((item, ii) => {
      for (const line of String(item.bullets || "").split(/\r?\n/).map(l => l.trim()).filter(Boolean)) {
        if (/\d|%|€|\$|£/.test(line)) continue;
        const question = resultQuestions.find(([re]) => re.test(line))?.[1] ||
          "What was the result? A number, percentage, time or money saved. For example: for 12 clients, in 3 months";
        out.push({si, ii, line, question,
          where: [item.title || item.name, item.company || item.role].filter(Boolean).join(" · ") || section.title});
      }
    });
  });
  return out;
}

// Joins a result to a bullet: answers starting with a preposition ("by …", "for …", "to …", "used by …") follow
// directly; others, such as "cutting runtime by 30%", follow a comma. A trailing full stop on the bullet is moved to the end.
export function addResult(line, result) {
  const value = String(result || "").trim().replace(/^[,;–—-]\s*/, "").replace(/\.$/, "");
  if (!value) return line;
  const base = String(line).trim();
  const stop = base.endsWith(".") ? "." : "";
  const body = stop ? base.slice(0, -1) : base;
  const direct = /^(?:by|for|to|in|from|with|within|across|over|used by)\b/i.test(value);
  return body + (direct ? " " : ", ") + value + stop;
}

// ---------- Company and location from a posting ----------
// The hiring company named in a posting: a "Company:" field, an "About Acme" heading, or a phrase such as
// "At Acme, we", "Acme is hiring", "Join Acme". Returns "" when no company is named.
const notCompany = /^(?:the|this|our|us|you|your|we|role|job|position|team|company|position|opportunity|it|a|an)$/i;
export function postingCompany(description) {
  const text = String(description || "");
  const clean = value => String(value || "").replace(/\s+/g, " ").replace(/[.,:;!]+$/, "").trim();
  const name = "([A-Z][\\w&.'’-]*(?:\\s+(?:[A-Z][\\w&.'’-]*|&|of|and|de|und)){0,4})";
  const patterns = [
    new RegExp("^(?:company|employer|organi[sz]ation|unternehmen|firma|hiring company)\\s*:\\s*(.+)$", "im"),
    new RegExp("^[Aa]bout\\s+" + name + "\\s*:?$", "m"),
    new RegExp("\\b[Aa]t\\s+" + name + ",\\s+(?:we|our|you)\\b"),
    new RegExp("\\b" + name + "\\s+(?:is|are)\\s+(?:hiring|looking for|seeking|searching for|recruiting)\\b"),
    new RegExp("\\b[Jj]oin\\s+" + name + "(?:\\s+as\\b|[,.!]|\\s+and\\b|\\s+in\\b)"),
    new RegExp("\\b" + name + "\\s+(?:is|are)\\s+(?:a|an|the)\\s+(?:leading|global|fast|growing|innovative|world|international|german|european)"),
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    const value = clean(match?.[1]);
    const first = value.split(/\s+/)[0];
    if (value && value.length <= 60 && !notCompany.test(first) && !/^(?:We|You|Our|They|It|This|The)$/.test(value)) return value;
  }
  return "";
}

// The work location named in a posting: a "Location:" field or a "City, Country" line near the top.
export function postingLocation(description) {
  const text = String(description || "");
  const field = text.match(/^(?:location|job location|standort|arbeitsort|based in)\s*:\s*(.+)$/im);
  if (field) return field[1].replace(/\s+/g, " ").trim().slice(0, 80);
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(0, 8);
  const place = lines.find(l => l.length <= 60 && /^[A-ZÄÖÜ][\wäöüß .'-]+,\s*[A-ZÄÖÜ][\wäöüß .'-]+(?:\s*[·|(].*)?$/.test(l) && !/[.!?]$/.test(l));
  return place ? place.split(/\s*[·|]\s*/)[0].trim() : "";
}

// ---------- Word (DOCX) export ----------
// A single-column Word document that applicant tracking systems read reliably: real heading styles, plain bullets,
// no tables, text boxes or images. Built without libraries: the parts are written as XML and stored in a ZIP.

const xmlEscape = value => String(value ?? "").replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]))
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");

function docxRun(text, {bold = false, size = 0, color = ""} = {}) {
  const props = (bold ? "<w:b/>" : "") + (color ? '<w:color w:val="' + color + '"/>' : "") +
    (size ? '<w:sz w:val="' + size + '"/><w:szCs w:val="' + size + '"/>' : "");
  return "<w:r>" + (props ? "<w:rPr>" + props + "</w:rPr>" : "") + '<w:t xml:space="preserve">' + xmlEscape(text) + "</w:t></w:r>";
}

function docxParagraph(runs, {style = "", align = "", spaceAfter = null, keepNext = false, numbered = false} = {}) {
  const props = (style ? '<w:pStyle w:val="' + style + '"/>' : "") + (keepNext ? "<w:keepNext/>" : "") +
    (numbered ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : "") +
    (spaceAfter !== null ? '<w:spacing w:after="' + spaceAfter + '"/>' : "") + (align ? '<w:jc w:val="' + align + '"/>' : "");
  return "<w:p>" + (props ? "<w:pPr>" + props + "</w:pPr>" : "") + (Array.isArray(runs) ? runs.join("") : runs) + "</w:p>";
}

export function resumeDocxXml(resume, urls = []) {
  const p = resume.personal;
  const out = [];
  const run = (value,options) => socialParts(value, part => part ? docxRun(part,options) : "", (label,url) => {
    const id = "social" + urls.push(url);
    return '<w:hyperlink r:id="' + id + '">' + docxRun(label,{...options,color:"175B77"}) + '</w:hyperlink>';
  });
  const lines = text => String(text || "").split(/\r?\n/).map(line => line.replace(/^[•\-*·]\s*/, "").trim()).filter(Boolean);
  if (p.name) out.push(docxParagraph(run(p.name, {bold: true, size: 36}), {align: "center", spaceAfter: 40}));
  if (p.headline) out.push(docxParagraph(run(p.headline, {size: 24, color: "333333"}), {align: "center", spaceAfter: 40}));
  const contact = [p.email, p.phone, p.location, ...String(p.links || "").split(/[\n|]/)].map(s => String(s || "").trim()).filter(Boolean);
  if (contact.length) out.push(docxParagraph(run(contact.join(" | "), {size: 19}), {align: "center", spaceAfter: 160}));
  if (String(resume.summary || "").trim()) {
    out.push(docxParagraph(run(resume.language === "de" ? "Kurzprofil" : "Summary"), {style: "Heading1", keepNext: true}));
    for (const line of String(resume.summary).split(/\r?\n/).filter(l => l.trim())) out.push(docxParagraph(run(line.trim())));
  }
  for (const section of resume.sections) {
    if (section.visible === false) continue;
    const type = SECTION_TYPES[section.type];
    if (!type) continue;
    const hasContent = type.mode === "text" ? String(section.text || "").trim() : section.items?.length;
    if (!hasContent) continue;
    out.push(docxParagraph(run(section.title || type.label), {style: "Heading1", keepNext: true}));
    if (type.mode === "text") {
      const entries = lines(section.text);
      const list = section.type === "achievements" || entries.length > 1 && entries.every(e => e.length > 60);
      for (const entry of entries) out.push(docxParagraph(run(entry), {numbered: list}));
      continue;
    }
    for (const item of section.items) {
      // Languages read as "English (C1)" on one line.
      if (section.type === "languages") {
        const name = String(item.name || "").trim(), level = String(item.level || "").trim().replace(/^\((.*)\)$/, "$1");
        if (name || level) out.push(docxParagraph(run([name, level && "(" + level + ")"].filter(Boolean).join(" ")), {spaceAfter: 20}));
        continue;
      }
      const plain = type.fields.filter(([, , kind]) => !kind).map(([key]) => [key, String(item[key] || "").trim()]).filter(([, v]) => v);
      const dateKeys = new Set(["start", "end", "date"]);
      const heads = plain.filter(([key]) => !dateKeys.has(key) && key !== "location" && key !== "link" && key !== "kind")
        .sort(([a], [b]) => section.type === "education" ? (a === "degree" ? -1 : b === "degree" ? 1 : 0) : 0);  // "M.Sc. … — TU Munich"
      const dates = [item.start, item.end].map(v => String(v || "").trim()).filter(Boolean).join(" – ") || String(item.date || "").trim();
      const meta = [item.location, item.kind, dates].map(v => String(v || "").trim()).filter(Boolean).join(" | ");
      if (heads.length) {
        out.push(docxParagraph([run(heads[0][1], {bold: true}), ...heads.slice(1).map(([, v]) => run(" — " + v))],
          {keepNext: true, spaceAfter: meta ? 0 : 60}));
      }
      if (meta) out.push(docxParagraph(run(meta, {size: 19, color: "555555"}), {keepNext: true, spaceAfter: 60}));
      if (String(item.link || "").trim()) out.push(docxParagraph(run(String(item.link).trim(), {size: 19, color: "555555"}), {spaceAfter: 60}));
      for (const [key, , kind] of type.fields) {
        if (kind === "text") for (const line of lines(item[key])) out.push(docxParagraph(run(line)));
        if (kind === "bullets") for (const line of lines(item[key])) out.push(docxParagraph(run(line), {numbered: true, spaceAfter: 20}));
      }
    }
  }
  const letter = resume.settings?.paper === "letter";
  const page = letter ? '<w:pgSz w:w="12240" w:h="15840"/>' : '<w:pgSz w:w="11906" w:h="16838"/>';
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + out.join("") +
    "<w:sectPr>" + page + '<w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="850" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>' +
    "</w:body></w:document>";
}

const docxStyles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
  '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/>' +
  '<w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault>' +
  '<w:pPrDefault><w:pPr><w:spacing w:after="60" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
  '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
  '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
  '<w:pPr><w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="999999"/></w:pBdr><w:spacing w:before="200" w:after="80"/><w:outlineLvl w:val="0"/></w:pPr>' +
  '<w:rPr><w:b/><w:caps/><w:sz w:val="23"/><w:szCs w:val="23"/></w:rPr></w:style>' +
  '<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="360"/></w:pPr></w:style>' +
  "</w:styles>";

const docxNumbering = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
  '<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/>' +
  '<w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="360" w:hanging="240"/></w:pPr></w:lvl></w:abstractNum>' +
  '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>';

const docxParts = {
  "[Content_Types].xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
    '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>' +
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>',
  "_rels/.rels": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>',
  "word/_rels/document.xml.rels": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/></Relationships>',
};

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// A ZIP archive with the files stored uncompressed, which Word and every unzip tool accept.
export function zipStore(files) {
  const encoder = new TextEncoder();
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBytes = encoder.encode(name);
    const data = typeof content === "string" ? encoder.encode(content) : content;
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true);
    local.setUint16(8, 0, true); local.setUint16(10, 0, true); local.setUint16(12, 0x21, true);
    local.setUint32(14, crc, true); local.setUint32(18, data.length, true); local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true); local.setUint16(28, 0, true);
    chunks.push(new Uint8Array(local.buffer), nameBytes, data);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true); entry.setUint16(4, 20, true); entry.setUint16(6, 20, true); entry.setUint16(8, 0x0800, true);
    entry.setUint16(10, 0, true); entry.setUint16(12, 0, true); entry.setUint16(14, 0x21, true);
    entry.setUint32(16, crc, true); entry.setUint32(20, data.length, true); entry.setUint32(24, data.length, true);
    entry.setUint16(28, nameBytes.length, true); entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, Object.keys(files).length, true); end.setUint16(10, Object.keys(files).length, true);
  end.setUint32(12, centralSize, true); end.setUint32(16, offset, true);
  const parts = [...chunks, ...central, new Uint8Array(end.buffer)];
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) { result.set(part, at); at += part.length; }
  return result;
}

export function resumeDocx(resume) {
  const title = xmlEscape([resume.personal.name, resume.personal.headline].filter(Boolean).join(" – ") || "Résumé");
  const core = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">' +
    "<dc:title>" + title + "</dc:title><dc:creator>" + xmlEscape(resume.personal.name || "") + "</dc:creator></cp:coreProperties>";
  const urls = [];
  const documentXml = resumeDocxXml(resume,urls);
  const rels = "word/_rels/document.xml.rels";
  const socialRels = urls.map((url,i) => '<Relationship Id="social' + (i+1) +
    '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" TargetMode="External" Target="' + xmlEscape(url) + '"/>').join("");
  return zipStore({...docxParts,[rels]:docxParts[rels].replace("</Relationships>",()=>socialRels+"</Relationships>"), "docProps/core.xml": core, "word/document.xml": documentXml,
    "word/styles.xml": docxStyles, "word/numbering.xml": docxNumbering});
}

// ---------- Centred template as files (DOCX and PDF) ----------
// centredBlocks() describes the résumé the way the builder's Centred template (sample layout A, renderFormatHtml) lays
// it out: centred upper-case name, green headline, contact lines, a grey rule, upper-case bold headings over a grey
// rule, summary as bullets, bold job title with an italic "Company, City | dates" line, bold key terms and figures in
// bullets. The DOCX and PDF writers both draw from these blocks, so the two files always match each other and the
// builder. Links are written out as text (linkedin.com/in/…) because parsers read the text, not the link target.
const CENTRED = {body: 9.6, name: 22, headline: 12.5, contact: 9.8, heading: 12.5, green: "1F5C3A", blue: "1F4E79", ink: "1A1A1A", rule: "999999"};
function emphasisRuns(text, terms, base = {}) {
  const source = String(text || "");
  if (!source) return [];
  const lead = source.match(/^([^:]{2,40}):\s+(.+)$/);
  if (lead) return [{...base, text: lead[1] + ": ", bold: true}, ...emphasisRuns(lead[2], terms, base)];
  const pattern = new RegExp("(?<![\\p{L}\\p{N}])(" + [...terms.map(escapeRe), metricPattern].join("|") + ")(?![\\p{L}\\p{N}])", "giu");
  const runs = [];
  let last = 0;
  for (const match of source.matchAll(pattern)) {
    if (match.index > last) runs.push({...base, text: source.slice(last, match.index)});
    runs.push({...base, text: match[0], bold: true});
    last = match.index + match[0].length;
  }
  if (last < source.length) runs.push({...base, text: source.slice(last)});
  return runs;
}
const linkLabel = link => String(link).replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "");
export function centredBlocks(resume) {
  const r = migrateResume(resume), p = r.personal, terms = emphasisTerms(r), blocks = [];
  const b = (kind, runs, extra = {}) => blocks.push({kind, runs, ...extra});
  b("name", [{text: (p.name || "Your name").toUpperCase(), size: CENTRED.name}], {align: "center"});
  if (p.headline) b("headline", [{text: p.headline, size: CENTRED.headline, color: CENTRED.green}], {align: "center"});
  const links = String(p.links || "").split(/\s*[|\n]\s*/).map(s => s.trim()).filter(Boolean);
  const href = v => /^https?:\/\//i.test(v) ? v : "https://" + v;
  const rows = [[p.phone && {text: p.phone}, p.email && {text: p.email, link: "mailto:" + p.email, color: CENTRED.blue, underline: true}, p.location && {text: p.location}].filter(Boolean),
    links.map(l => ({text: linkLabel(l), link: href(l), color: CENTRED.blue, underline: true}))].filter(row => row.length);
  for (const row of rows) b("contact", row.flatMap((item, i) => i ? [{text: "  |  "}, {...item, size: CENTRED.contact}] : [{...item, size: CENTRED.contact}]), {align: "center"});
  b("rule", []);
  const heading = title => b("heading", [{text: String(title).toUpperCase(), bold: true, size: CENTRED.heading}]);
  const bullets = (lines, extra = {}) => lines.forEach(line => b("bullet", emphasisRuns(line, terms), extra));
  const summaryLines = r.summary.includes("\n") ? fmtLines(r.summary) : sentencesOf(r.summary);
  if (summaryLines.length) { heading(r.language === "de" ? "Kurzprofil" : "Summary"); bullets(summaryLines); }
  for (const section of r.sections.filter(s => s.visible !== false)) {
    const items = section.items || [];
    const title = section.title || SECTION_TYPES[section.type]?.label || "";
    if (section.type === "experience" && items.length) {
      heading(title);
      items.forEach((item, i) => {
        const dates = [item.start, item.end].filter(Boolean).join(" - ");
        const meta = [[item.company, item.location].filter(Boolean).join(", "), dates].filter(Boolean).join(" | ");
        if (item.title) b("para", [{text: item.title, bold: true}], {gapBefore: i ? 0.45 : 0, keepNext: true});
        if (meta) b("para", [{text: meta, italic: true}], {keepNext: true, gapAfter: 0.15});
        bullets(fmtLines(item.bullets));
      });
    } else if (section.type === "education" && items.length) {
      heading(title);
      for (const item of items) {
        const dates = [item.start, item.end].filter(Boolean).join(" - ");
        const head = [item.degree, item.school, item.location].filter(Boolean).join(", ");
        b("para", [{text: head.toUpperCase(), bold: true}, ...(dates ? [{text: " | " + dates}] : [])], {keepNext: Boolean(item.details)});
        for (const line of fmtLines(item.details)) b("para", [{text: line, italic: true}]);
      }
    } else if (section.type === "projects" && items.length) {
      heading(title);
      items.forEach((item, i) => {
        const stack = String(item.link || "").replace(/\s*·\s*|,\s+(?!\d)/g, " | ").trim();
        const meta = [item.kind, item.role, stack].map(s => String(s || "").trim()).filter(Boolean);
        const first = {gapBefore: i ? 1.25 : 0.2, keepNext: true};
        if (meta.length) b("para", [{text: meta.join("     ").toUpperCase(), bold: true, color: CENTRED.blue}], first);
        if (item.name) b("para", [{text: item.name.toUpperCase(), bold: true, color: CENTRED.blue, underline: true}], meta.length ? {keepNext: true} : first);
        if (item.description) b("para", emphasisRuns(item.description, terms));
        const highlights = fmtLines(item.bullets);
        if (highlights.length) { b("para", [{text: (r.language === "de" ? "Schwerpunkte" : "Key Highlights") + ":", bold: true}], {gapBefore: 0.2, keepNext: true}); bullets(highlights, {hanging: true}); }
      });
    } else if (section.type === "certifications" && items.length) {
      heading(title);
      for (const item of items) {
        const details = [item.date, item.issuer].filter(Boolean).join(", ");
        b("bullet", details ? [{text: item.name, bold: true}, {text: " (" + details + ")"}] : emphasisRuns(item.name, terms));
      }
    } else if (section.type === "languages" && items.length) {
      heading(title);
      for (const item of items) b("bullet", [{text: item.name, bold: true}, ...(item.level ? [{text: " – " + String(item.level).replace(/^\(([^()]*)\)$/, "$1")}] : [])]);
    } else if ((section.type === "skills" || (section.type === "custom" && /skill/i.test(section.title))) && String(section.text || "").trim()) {
      const list = section.text.split(/\n/).map(v => v.trim()).filter(Boolean);
      if (list.length) { heading(title); b("para", [{text: list.join(", ")}]); }
    } else if (section.type === "achievements" && fmtLines(section.text).length) {
      heading(title); bullets(fmtLines(section.text));
    } else if (SECTION_TYPES[section.type]?.mode === "text" && fmtLines(section.text).length) {
      heading(title);
      for (const line of fmtLines(section.text)) b("para", emphasisRuns(line, terms));
    }
  }
  return {blocks, paper: r.settings?.paper === "letter" ? "letter" : "a4", title: [p.name, p.headline].filter(Boolean).join(" – ") || "Résumé", author: p.name || ""};
}

// The DOCX for the Centred blocks: Cambria (the builder's serif; Google Docs and LibreOffice use the metric-compatible
// Caladea), the template's sizes and colours, real bullets, rules under the header and headings, clickable links.
function centredDocx(resume) {
  const {blocks, paper} = centredBlocks(resume);
  const links = [];
  const half = pt => Math.round(pt * 2);
  const run = r => {
    const props = [r.bold ? "<w:b/>" : "", r.italic ? "<w:i/>" : "", r.underline ? '<w:u w:val="single"/>' : "",
      `<w:color w:val="${r.color || CENTRED.ink}"/>`, `<w:sz w:val="${half(r.size || CENTRED.body)}"/><w:szCs w:val="${half(r.size || CENTRED.body)}"/>`].join("");
    const body = `<w:r><w:rPr>${props}</w:rPr><w:t xml:space="preserve">${xmlEscape(r.text)}</w:t></w:r>`;
    if (!r.link) return body;
    links.push(r.link);
    return `<w:hyperlink r:id="rIdL${links.length}">${body}</w:hyperlink>`;
  };
  const twips = em => Math.round(em * CENTRED.body * 20);
  const para = (blk, pPr) => `<w:p><w:pPr>${pPr}</w:pPr>${blk.runs.map(run).join("")}</w:p>`;
  const out = blocks.map(blk => {
    const spacing = (before, after) => `<w:spacing w:before="${twips(before)}" w:after="${twips(after)}" w:line="${Math.round(240 * 1.3)}" w:lineRule="auto"/>`;
    const keep = blk.keepNext ? "<w:keepNext/>" : "";
    switch (blk.kind) {
      case "name": return para(blk, `<w:jc w:val="center"/>${spacing(0, 0.1)}`);
      case "headline": return para(blk, `<w:jc w:val="center"/>${spacing(0.15, 0.1)}`);
      case "contact": return para(blk, `<w:jc w:val="center"/>${spacing(0.1, 0)}`);
      case "rule": return `<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="${CENTRED.rule}"/></w:pBdr><w:spacing w:before="0" w:after="${twips(0.3)}" w:line="120" w:lineRule="exact"/></w:pPr></w:p>`;
      case "heading": return para(blk, `<w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="${CENTRED.rule}"/></w:pBdr>${spacing(0.75, 0.3)}`);
      case "bullet": return para(blk, `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${blk.hanging ? 2 : 1}"/></w:numPr>${keep}${spacing(0, 0.15)}`);
      default: return para(blk, `${keep}${spacing(blk.gapBefore || 0, blk.gapAfter || 0)}`);
    }
  });
  const letter = paper === "letter";
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>' + out.join("") +
    "<w:sectPr>" + (letter ? '<w:pgSz w:w="12240" w:h="15840"/>' : '<w:pgSz w:w="11906" w:h="16838"/>') +
    '<w:pgMar w:top="800" w:right="1090" w:bottom="850" w:left="1090" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>';
  const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>' +
    links.map((l, i) => `<Relationship Id="rIdL${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${xmlEscape(l)}" TargetMode="External"/>`).join("") +
    "</Relationships>";
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Cambria" w:hAnsi="Cambria" w:eastAsia="Cambria" w:cs="Cambria"/>' +
    `<w:color w:val="${CENTRED.ink}"/><w:sz w:val="${half(CENTRED.body)}"/><w:szCs w:val="${half(CENTRED.body)}"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault>` +
    '<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="312" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>';
  const bulletLevel = (left, hanging) => `<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/>` +
    `<w:pPr><w:ind w:left="${left}" w:hanging="${hanging}"/></w:pPr><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/></w:rPr></w:lvl>`;
  const numbering = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    `<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/>${bulletLevel(twips(1.354), twips(0.93))}</w:abstractNum>` +
    `<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="singleLevel"/>${bulletLevel(twips(1.98), twips(0.94))}</w:abstractNum>` +
    '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>';
  return {xml, rels, styles, numbering};
}

// The Centred-template DOCX (used by the ATS checker's ATS-ready version).
export function resumeDocxCentred(resume) {
  const name = resume.personal?.name || "";
  const core = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">' +
    "<dc:title>" + xmlEscape([name, resume.personal?.headline].filter(Boolean).join(" – ") || "Résumé") + "</dc:title><dc:creator>" + xmlEscape(name) + "</dc:creator></cp:coreProperties>";
  const c = centredDocx(resume);
  return zipStore({...docxParts, "word/_rels/document.xml.rels": c.rels, "docProps/core.xml": core, "word/document.xml": c.xml,
    "word/styles.xml": c.styles, "word/numbering.xml": c.numbering});
}

// ---------- Auto-apply: shared by the Auto-apply page and the daily run on the server ----------

// Fit between a job and the résumé: half title, half skills. Title: how much of the best-matching target title (or the
// résumé headline) appears in the job title. Skills: how many of the résumé's skills the posting mentions; six or more
// of them counts as full.
const fitWords = text => String(text || "").toLowerCase().replace(/\((?:[mfwdx]\/)+[mfwdx]\)|\(all genders\)/g, " ")
  .match(/[a-z0-9+#]+/g) || [];
function resumeSkillTerms(doc) {
  return [...new Set(doc.sections.filter(s => s.visible !== false && (s.type === "skills" || /skill|tool|tech/i.test(s.title || "")))
    .flatMap(s => String(s.text || "").split(/[,;\n|•·]/))
    .map(skill => skill.replace(/^[^:]{0,30}:\s*/, "").trim().toLowerCase())
    .filter(skill => skill.length >= 2 && skill.length <= 40))];
}
function mentionsTerm(text, term) {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp("(^|[^a-z0-9+#])" + escaped + "(?=$|[^a-z0-9+#])", "i").test(text);
}
// Whether a job title contains one of the target titles as a phrase, in order ("Senior Product Engineer, Cyber"
// contains "Product Engineer"; "Product Security Engineer" does not). Plurals count as the same word.
const singularWord = word => word.length > 4 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;
const roleAliases = new Map(Object.entries({
  swe:"software engineer", sde:"software engineer", de:"data engineer", da:"data analyst",
  ds:"data scientist", mle:"machine learning engineer", sre:"site reliability engineer",
  qa:"quality assurance", hr:"human resources", ba:"business analyst", bi:"business intelligence",
  ux:"user experience", ui:"user interface", ml:"machine learning", ai:"artificial intelligence"
}));
const aliasPattern = new RegExp("\\b(" + [...roleAliases.keys()].join("|") + ")\\b", "gi");
export function searchRole(value) {
  return String(value || "").trim().replace(/\s+/g," ").replace(aliasPattern, token => roleAliases.get(token.toLowerCase()));
}
// German job titles in English words, so "Softwareentwickler (m/w/d)" matches a "Software Engineer" search and
// "Datenanalyst" matches "Data Analyst"; a German search finds English titles the same way. Gender endings
// (-in, -innen, *in, :in, /-in) are dropped first. The first matching rule wins, so longer terms come first.
const germanTitleRules = [
  [/\b(?:software|anwendungs|applikations|programm)[- ]?entwickler\b/g, "software developer"],
  [/\bsoftware[- ]?(?:ingenieur|architekt)\b/g, "software engineer"],
  [/\b(?:full[- ]?stack|backend|back[- ]end|frontend|front[- ]end|web|java|python|php|ios|android|mobile|sap|cloud|embedded|spiele|game)[- ]?entwickler\b/g, m => m.replace(/[- ]?entwickler$/, " developer")],
  [/\bentwicklungsingenieur\b/g, "development engineer"],
  [/\bdaten[- ]?analyst\b/g, "data analyst"], [/\bdaten[- ]?wissenschaftler\b/g, "data scientist"],
  [/\bdaten[- ]?(?:ingenieur|engineer)\b/g, "data engineer"], [/\bdaten[- ]?architekt\b/g, "data architect"],
  [/\bproduktmanager\b/g, "product manager"], [/\bproduktverantwortlicher?\b/g, "product owner"],
  [/\bprojekt(?:manager|leiter)\b/g, "project manager"], [/\bteamleiter\b/g, "team lead"], [/\babteilungsleiter\b/g, "head of department"],
  [/\bsystem[- ]?administrator\b/g, "system administrator"], [/\bnetzwerk[- ]?(?:administrator|techniker)\b/g, "network engineer"],
  [/\b(?:it[- ])?sicherheits(?:experte|berater|ingenieur)\b/g, "security engineer"],
  [/\bwirtschaftsinformatiker\b/g, "business analyst"], [/\bunternehmensberater\b/g, "consultant"], [/\bberater\b/g, "consultant"],
  [/\b(?:ux|ui)[- ]?(?:designer|gestalter)\b/g, m => m.replace(/gestalter$/, "designer")], [/\bgrafikdesigner\b/g, "graphic designer"],
  [/\bbuchhalter\b/g, "accountant"], [/\bfinanzbuchhalter\b/g, "accountant"], [/\bcontroller\b/g, "financial controller"],
  [/\bpersonal(?:referent|sachbearbeiter)\b/g, "hr specialist"], [/\brecruiter\b/g, "recruiter"],
  [/\bvertriebs(?:mitarbeiter|leiter|manager)\b/g, "sales manager"], [/\bkundenberater\b/g, "customer advisor"],
  [/\b(?:gesundheits[- ]und[- ])?kranken(?:pfleger|schwester)\b/g, "nurse"], [/\bpflegefachkraft\b/g, "nurse"], [/\bpflegefach(?:mann|frau)\b/g, "nurse"],
  [/\bmaschinenbauingenieur\b/g, "mechanical engineer"], [/\belektroingenieur\b/g, "electrical engineer"], [/\bingenieur\b/g, "engineer"],
  [/\belektroniker\b/g, "electronics technician"], [/\bmechatroniker\b/g, "mechatronics technician"], [/\belektriker\b/g, "electrician"],
  [/\blehrer\b/g, "teacher"], [/\berzieher\b/g, "educator"], [/\b(?:sach|kauf)mann\b/g, "clerk"],
  [/\bwerkstudent\b/g, "working student"], [/\bpraktikant\b/g, "intern"], [/\bpraktikum\b/g, "internship"], [/\bauszubildender?\b/g, "apprentice"], [/\bausbildung\b/g, "apprenticeship"],
  [/\bentwickler\b/g, "developer"], [/\bleiter\b/g, "head"],
];
export function germanTitle(value) {
  let text = String(value || "").toLowerCase().normalize("NFC")
    .replace(/\((?:[mfwdx]\s*\/\s*)+[mfwdx]\)|\((?:all genders|gn|alle geschlechter)\)/g, " ")
    .replace(/(\p{L})(?:[*:_/]-?in(?:nen)?|innen|in)\b/gu, (whole, last, offset, full) => {
      // Strip -in only from words that are German titles with a feminine ending, never from English words ("admin", "devops engineer in").
      const word = full.slice(0, offset + whole.length).match(/\p{L}+(?:[*:_/]-?in(?:nen)?)?$/u)?.[0] || "";
      return /(?:entwickler|ingenieur|analyst|berater|leiter|manager|referent|buchhalter|administrator|wissenschaftler|designer|student|praktikant|lehrer|erzieher|pfleger|architekt|techniker|elektriker|elektroniker|mechatroniker|mitarbeiter|sachbearbeiter|controller|recruiter|gestalter|experte|verantwortliche)(?:[*:_/]-?in(?:nen)?|innen|in)$/.test(word) ? last : whole;
    });
  for (const [pattern, english] of germanTitleRules) text = text.replace(pattern, english);
  return text;
}
function normalizedRole(title) {
  return fitWords(searchRole(germanTitle(title))).map(singularWord).join(" ").replace(/\b(?:software development engineer|software developer|sde)\b/g,"software engineer");
}
export function titleMatches(jobTitle, targetTitles) {
  const roleTitle = String(jobTitle || "").replace(/^[^:]{2,180}\b(?:gmbh|ag|inc\.?|ltd\.?|llc)\s*:\s*/i, "");
  const title = " " + normalizedRole(roleTitle) + " ";
  return targetTitles.some(target => { const phrase = normalizedRole(target); return phrase && title.includes(" " + phrase + " "); });
}
export function jobFit(job, doc, targetTitles) {
  const jobTitle = new Set(fitWords(job.title));
  const titles = [...targetTitles, doc.personal.headline].map(fitWords).filter(words => words.length);
  // A phrase match counts in full; a title that only shares some words counts for at most half.
  const titleScore = titleMatches(job.title, targetTitles) ? 1
    : titles.length ? Math.max(...titles.map(words => words.filter(w => jobTitle.has(w)).length / words.length)) / 2 : 0;
  const skills = resumeSkillTerms(doc);
  const body = [job.title, job.description, Array.isArray(job.skills) ? job.skills.join(" ") : job.skills].filter(Boolean).join(" ");
  const matched = skills.filter(skill => mentionsTerm(body, skill));
  const skillScore = skills.length ? Math.min(1, matched.length / Math.min(6, skills.length)) : 0;
  return {fit: Math.round(50 * titleScore + 50 * skillScore), skills: matched};
}

// Titles employers use for the same kind of role, so a search also finds them.
export const similarTitles = {
  "data engineer": ["analytics engineer", "etl developer", "big data engineer"],
  "analytics engineer": ["data engineer", "bi engineer"],
  "data analyst": ["business analyst", "bi analyst", "reporting analyst"],
  "business analyst": ["data analyst", "business intelligence analyst"],
  "data scientist": ["machine learning engineer", "applied scientist"],
  "machine learning engineer": ["ml engineer", "data scientist", "ai engineer"],
  "software engineer": ["software developer", "backend engineer", "full stack developer"],
  "backend engineer": ["backend developer", "software engineer"],
  "frontend engineer": ["frontend developer", "react developer"],
  "product manager": ["product owner", "technical product manager"],
  "product analyst": ["data analyst", "growth analyst"],
  "devops engineer": ["site reliability engineer", "platform engineer", "cloud engineer"],
  "bi developer": ["power bi developer", "bi analyst", "analytics engineer"],
  "project manager": ["program manager", "project coordinator"],
  "ux designer": ["product designer", "ui ux designer"],
};
// The titles to search: the user's own (up to 5), plus up to two similar titles each when asked, at most 6 in all.
export function expandTitles(own, similar = true) {
  const list = [...new Map(own.map(searchRole).filter(Boolean).map(t => [t.toLowerCase(), t])).values()].slice(0, 5);
  if (!similar) return list;
  const extra = list.flatMap(title => (similarTitles[title.toLowerCase().replace(/\s*\((?:[mfwdx]\/)+[mfwdx]\)/g, "").trim()] || []).slice(0, 2)
    .map(alt => alt.replace(/\b\w/g, c => c.toUpperCase())));
  return [...new Map([...list, ...extra].map(t => [t.toLowerCase(), t])).values()].slice(0, 6);
}

// The same job is often listed on several boards with different links: title plus company identifies it.
export function sameJobKey(title, company) {
  return String(title || "").toLowerCase().replace(/\s*\((?:[mfwdx]\/)+[mfwdx]\)|\s*\(all genders\)/g, "").replace(/[^a-z0-9]+/g, " ").trim() + "|" +
    String(company || "").toLowerCase().replace(/\b(?:gmbh|inc|ltd|llc|ag|se|pvt|private|limited)\b\.?/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

// The résumé for one job: tailored to the posting, then improved with the ATS fixes the user's own CV supports
// (skills from the CV, standard headings, single column, stronger openers). Fixes that add content are left out.
export function optimizeForJob(base, job, cv = "") {
  let doc = retargetResume(base, job.description, {sourceCv: cv, jobTitle: job.title});
  const before = atsReport(doc, job.description, {sourceCv: cv}).score;
  for (const fix of atsFixes(doc, job.description, {sourceCv: cv, allowHeadline: false})) {
    if (fix.id === "restore-bullets" || fix.id === "summary") continue;
    try { doc = fix.apply(doc); } catch { /* A fix that does not apply is skipped. */ }
  }
  return {doc, atsBefore: before, ats: atsReport(doc, job.description, {sourceCv: cv}).score};
}

// A cover letter written from the résumé and the posting, without AI.
export function coverLetterFor(doc, job) {
  const cover = emptyCover();
  cover.job.role = job.title;
  cover.recipient.company = job.company || "";
  const paragraphs = localCoverLetter(cover, doc, job.description || "");
  return ["Dear Hiring Manager,", ...paragraphs, "Kind regards,\n" + (doc.personal.name || "")].join("\n\n");
}

// Learning from earlier choices: jobs like ones the user applied to score a little higher; employers and titles the
// user keeps skipping score lower. `apps` are the earlier applications' autoApply records.
export function learnedAdjust(job, apps) {
  const words = text => new Set(String(text || "").toLowerCase().match(/[a-z0-9+#]+/g) || []);
  const titleWords = words(job.title);
  const overlap = other => { const w = words(other); return [...titleWords].filter(x => w.has(x)).length / Math.max(1, titleWords.size); };
  const company = String(job.company || "").toLowerCase();
  const applied = apps.filter(a => ["sent", "applied"].includes(a.status));
  const skipped = apps.filter(a => a.status === "skipped");
  let score = 0;
  if (applied.some(a => overlap(a.title) >= 0.75)) score += 5;
  if (applied.some(a => a.reply === "interview" && overlap(a.title) >= 0.75)) score += 5;
  if (skipped.filter(a => String(a.company || "").toLowerCase() === company).length >= 2) score -= 15;
  if (skipped.some(a => overlap(a.title) === 1)) score -= 5;
  return score;
}

// Which jobs from a search to prepare, with the settings used on the Auto-apply page and by the daily run.
// `existing` are the autoApply records already in the user's applications.
export function withinPostingWindow(job, days, now = Date.now()) {
  if (!days) return true;
  if (job.posted) {
    const posted = Date.parse(job.posted);
    return Number.isFinite(posted) && posted >= now-days*86400000 && posted <= now;
  }
  return job.providerWindowDays > 0 && job.providerWindowDays <= days;
}
export function matchingJobs(jobs, base, settings, existing) {
  const titles = expandTitles(String(settings.titles || "").split(","), settings.similar !== false);

  const days = Number(settings.days) || 0;
  const minFit = Number(settings.minFit ?? 45);
  const now = Date.now();
  const list = text => String(text || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
  const exclude = list(settings.exclude), hide = list(settings.hide);
  const levels = Array.isArray(settings.levels) ? settings.levels : [];

  // Only jobs whose title contains one of the searched titles, unless related roles are asked for.
  return jobs.filter(job => job.url &&
      (settings.related || titleMatches(job.title, titles)) &&
      withinPostingWindow(job, days, now) &&
      (!settings.workMode || job.workMode === settings.workMode) &&
      !exclude.some(word => (job.title + " " + job.description).toLowerCase().includes(word)) &&
      !hide.some(name => String(job.company || "").toLowerCase().includes(name)) &&
      !(settings.skipGerman && job.language === "German") &&
      (!Array.isArray(settings.levels) || levels.includes(job.seniority || "Unspecified")))
    .map(job => { if (!base) return {job, fit:null, skills:[]};
      const scored = jobFit(job, base, titles); return {job, ...scored, fit: Math.max(0, Math.min(100, scored.fit + learnedAdjust(job, existing)))}; })
    .filter(item => !base || item.fit >= (Number.isFinite(minFit) ? minFit : 45))
    .sort((a,b) => base ? b.fit-a.fit : (Date.parse(b.job.posted) || 0)-(Date.parse(a.job.posted) || 0));
}

export function pickJobs(jobs, base, settings, existing, ranked = matchingJobs(jobs,base,settings,existing)) {
  const identity = job => sameJobKey(job.title,job.company)+"|"+String(job.location || "").trim().toLowerCase();
  const urls = new Set(existing.map(job=>job.url));
  const seen = new Set(existing.map(identity));
  const perCompany = Math.max(1, Math.min(10, Number(settings.perCompany) || 2));
  const perCompanyCount = new Map();
  return ranked.filter(({job}) => {
    const key=identity(job);
    if (String(job.description || "").trim().length <= 120 || urls.has(job.url) || seen.has(key)) return false;
    seen.add(key); urls.add(job.url);
    return true;
  })
    .filter(item => { const key = sameJobKey("", item.job.company); const n = perCompanyCount.get(key) || 0; perCompanyCount.set(key, n + 1); return n < perCompany; })
    .slice(0, Math.max(1, Math.min(25, Number(settings.max) || 5)));
}

// ---------- AI cover letters: cleaning the reply ----------
// Small models often ignore parts of the instructions. The reply is turned into a clean letter body: thinking text,
// Markdown, a greeting, a subject line and a sign-off the model added itself are removed; [Company] / [Job title] /
// [Your name] placeholders are filled in. A reply that is too short or still has placeholders is not used (ok: false),
// so the letter the user already has stays. The greeting and sign-off are then added once, in the letter's language.
export function cleanAiLetter(raw, {name = "", company = "", title = "", language = "en"} = {}) {
  const warnings = [];
  let text = String(raw || "").replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/\r/g, "")
    .replace(/\*\*|__|`/g, "").replace(/^#{1,6}\s+/gm, "").replace(/^\s*[-*•]\s+/gm, "").trim();
  const fills = [[/\[(?:company(?: name)?|organi[sz]ation|employer|firma|unternehmen)\]/gi, company],
    [/\[(?:job title|position|role|position title|stelle)\]/gi, title], [/\[(?:your name|name|ihr name|candidate name)\]/gi, name]];
  for (const [pattern, value] of fills) if (value) text = text.replace(pattern, value);
  let lines = text.split("\n").map(line => line.trim());
  const greeting = /^(?:dear\b|hello\b|hi\b|to whom it may concern|sehr geehrte|liebe[rs]?\b|hallo\b|guten tag)/i;
  const subject = /^(?:subject|re|betreff)\s*:/i;
  const signOff = /^(?:kind regards|best regards|warm regards|regards|best wishes|sincerely|yours (?:sincerely|faithfully|truly)|thank you,?$|thanks,?$|mit freundlichen grüßen|freundliche grüße|viele grüße|beste grüße)/i;
  while (lines.length && (!lines[0] || greeting.test(lines[0]) && lines[0].length <= 90 || subject.test(lines[0]))) lines.shift();
  const nameLower = name.trim().toLowerCase();
  const signOffAt = lines.findIndex((line, index) => index > 0 && signOff.test(line));
  if (signOffAt > 0) lines = lines.slice(0, signOffAt);
  while (lines.length && (!lines.at(-1) || (nameLower && lines.at(-1).toLowerCase() === nameLower))) lines.pop();
  const paragraphs = lines.join("\n").split(/\n\s*\n/).map(p => p.replace(/\s*\n\s*/g, " ").trim()).filter(Boolean);
  const body = paragraphs.join("\n\n");
  const words = (body.match(/\S+/g) || []).length;
  let ok = true;
  const leftover = body.match(/\[[^\]\n]{2,60}\]/g);
  if (leftover) { ok = false; warnings.push("The AI left placeholders such as " + leftover[0] + " in the letter."); }
  if (words < 60) { ok = false; warnings.push("The AI letter was too short to use."); }
  if (words > 380) warnings.push("The letter is long (" + words + " words); one page fits about 300.");
  const firstWord = String(company || "").trim().split(/\s+/)[0] || "";
  if (ok && firstWord.length > 2 && !body.toLowerCase().includes(firstWord.toLowerCase())) warnings.push("The letter does not name " + company + "; you may want to add it.");
  if (ok && /\b(?:he|she|his|her|hers)\b/i.test(body) && !/\bI\b/.test(body)) warnings.push("The letter is not written in the first person; check it before sending.");
  const letter = language === "de"
    ? ["Sehr geehrte Damen und Herren,", body, "Mit freundlichen Grüßen\n" + name].join("\n\n").trim()
    : ["Dear Hiring Manager,", body, "Kind regards,\n" + name].join("\n\n").trim();
  return {ok, letter, warnings, words};
}
