// ---------- ATS checker: how each applicant tracking system reads a CV ----------
// Pure functions shared by the ATS checker page and the tests. Input: facts about the uploaded file (from the browser),
// the CV parsed into a résumé (parseCv) and the general ATS report (atsReport in studio-core.mjs). Output: the same
// checks for every system, weighted by what each system is known to be sensitive to, plus what its parser would fill
// in. These are estimates from how the systems parse and search CVs; no checker can see an employer's own settings.

// Status values: pass = 1, warn = 0.5, fail = 0; "skip" checks (no job description given) do not count.
const value = {pass: 1, warn: 0.5, fail: 0};

export const ATS_SYSTEMS = [
  {id: "workday", name: "Workday", used: "Large companies worldwide (SAP, Siemens, Accenture, Amazon…)", prefers: "docx", strict: true,
    weights: {readable: 10, format: 6, contact: 9, name: 4, links: 2, headings: 8, dates: 9, layout: 9, graphics: 5, length: 3, fileName: 1, keywords: 10, title: 5, bullets: 3, languages: 1},
    notes: ["Workday fills its application form from your CV (“Autofill with résumé”). Anything missing in the preview below is typed by hand, or left empty.",
      "Text in page headers and footers is often skipped, so keep your name and contact details in the main body.",
      "Dates need month and year (for example 03/2022) for the job history to fill in correctly.",
      "Some employers switch on AI matching (HiredScore), which compares your titles and skills with the job."]},
  {id: "greenhouse", name: "Greenhouse", used: "Tech scale-ups (N26, HelloFresh, Stripe, Celonis…)", prefers: "", strict: false,
    weights: {readable: 10, format: 3, contact: 6, name: 4, links: 5, headings: 5, dates: 4, layout: 4, graphics: 3, length: 3, fileName: 2, keywords: 9, title: 6, bullets: 6, languages: 1},
    notes: ["Greenhouse does not reject CVs by score. Recruiters search applicants by keyword and then read your CV as a document, so it has to read well for a person.",
      "Your LinkedIn and portfolio links are shown on your applicant profile."]},
  {id: "lever", name: "Lever", used: "Start-ups and scale-ups (Meesho, Paytm, CRED…)", prefers: "", strict: false,
    weights: {readable: 10, format: 3, contact: 7, name: 4, links: 6, headings: 5, dates: 4, layout: 5, graphics: 3, length: 3, fileName: 2, keywords: 9, title: 6, bullets: 6, languages: 1},
    notes: ["Lever turns your CV into a searchable profile and fills the form's name, email, phone and links from it.",
      "Recruiters find applicants by searching keywords, so use the job's own words for skills you have."]},
  {id: "ashby", name: "Ashby", used: "Newer tech companies (OpenAI, Notion, n8n, Parloa…)", prefers: "", strict: false,
    weights: {readable: 10, format: 3, contact: 6, name: 4, links: 6, headings: 5, dates: 5, layout: 4, graphics: 3, length: 3, fileName: 2, keywords: 9, title: 7, bullets: 6, languages: 1},
    notes: ["Ashby can use AI-assisted review on some plans; a clear job title and skills that match the posting help most.",
      "Links (LinkedIn, GitHub, portfolio) are read and shown to the hiring team."]},
  {id: "smartrecruiters", name: "SmartRecruiters", used: "Bosch, Delivery Hero, Visa, Swiggy, Freshworks…", prefers: "", strict: false,
    weights: {readable: 10, format: 4, contact: 7, name: 4, links: 3, headings: 6, dates: 6, layout: 6, graphics: 4, length: 3, fileName: 1, keywords: 12, title: 8, bullets: 4, languages: 1},
    notes: ["SmartRecruiters' SmartAssistant can score how well you match the job. Keywords and your job titles carry the most weight.",
      "Your profile is filled from the CV, so standard headings and dates matter."]},
  {id: "icims", name: "iCIMS", used: "Large US employers and retailers", prefers: "docx", strict: true,
    weights: {readable: 10, format: 6, contact: 9, name: 4, links: 2, headings: 8, dates: 7, layout: 9, graphics: 6, length: 3, fileName: 1, keywords: 11, title: 6, bullets: 3, languages: 1},
    notes: ["iCIMS's parser is easily confused by tables, columns and text boxes; these are the most common cause of a scrambled profile.",
      "Role-fit ranking uses the job's keywords."]},
  {id: "taleo", name: "Oracle Taleo", used: "Banks, consultancies and older enterprise systems", prefers: "docx", strict: true,
    weights: {readable: 10, format: 7, contact: 9, name: 4, links: 1, headings: 8, dates: 8, layout: 10, graphics: 7, length: 3, fileName: 1, keywords: 12, title: 6, bullets: 2, languages: 1},
    notes: ["Taleo ranks applicants by exact keyword matches: use the posting's wording, including abbreviations and their full form (for example “CI/CD” and “continuous integration”).",
      "Keep the layout plain: one column, no tables, no text boxes, no icons."]},
  {id: "successfactors", name: "SAP SuccessFactors", used: "DAX companies and large Indian employers", prefers: "docx", strict: true,
    weights: {readable: 10, format: 6, contact: 8, name: 4, links: 2, headings: 8, dates: 8, layout: 8, graphics: 5, length: 3, fileName: 1, keywords: 10, title: 6, bullets: 3, languages: 2},
    notes: ["SuccessFactors fills your candidate profile from the CV; a DOCX with standard headings parses most reliably.",
      "Dates with month and year are needed for the work history to fill in."]},
  {id: "personio", name: "Personio", used: "German small and mid-sized companies", prefers: "", strict: false, region: "Germany",
    weights: {readable: 10, format: 3, contact: 6, name: 4, links: 3, headings: 6, dates: 7, layout: 3, graphics: 2, length: 5, fileName: 2, keywords: 7, title: 6, bullets: 5, languages: 6},
    notes: ["Personio keeps your documents for recruiters to read; there is no automatic ranking. Your CV is judged by a person.",
      "German employers expect month/year dates (MM/YYYY), a clear timeline without gaps, and a languages section with levels (for example German B2)."]},
  {id: "darwinbox", name: "Darwinbox", used: "Indian employers (many unicorns and large groups)", prefers: "", strict: true, region: "India",
    weights: {readable: 10, format: 5, contact: 8, name: 4, links: 2, headings: 7, dates: 6, layout: 7, graphics: 5, length: 4, fileName: 1, keywords: 10, title: 6, bullets: 4, languages: 1},
    notes: ["Darwinbox fills your profile from the CV, so a single column and standard headings matter.",
      "Indian employers often ask for total experience and notice period; state them clearly (for example in your summary)."]},
];

const genericFile = /^(?:resume|résumé|cv|lebenslauf|curriculum[ _-]?vitae|document|untitled|new|final|my[ _-]?(?:cv|resume))(?:[ _-]?(?:final|new|v?\d+|\(\d+\)|copy))*\.[a-z]+$/i;
const monthYear = /\b(?:0?[1-9]|1[0-2])[\/.-](?:19|20)\d{2}\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|januar|februar|märz|maerz|mai|juni|juli|okt|dez)[a-z]*\.?\s+(?:19|20)\d{2}\b/i;

// The checks, the same for every system. `facts` describes the file; `resume` is the parsed CV; `report` is atsReport.
export function cvChecks({facts, text, resume, report}) {
  const t = String(text || "");
  const p = resume.personal || {};
  const visible = (resume.sections || []).filter(s => s.visible !== false);
  const jobs = visible.filter(s => s.type === "experience").flatMap(s => s.items || []);
  const email = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/.test(t), phone = /(?:\+|\b00)?\d[\d ()\/.-]{7,}\d/.test(t.replace(/\b(?:19|20)\d{2}\s*[-–]\s*(?:19|20)\d{2}\b/g, ""));
  const headerContact = /@|\+\d|\d{3}[ -]?\d{3}/.test(facts.headerFooterText || "");
  const out = [];
  const add = (id, label, status, detail, fix = "") => out.push({id, label, status, detail, fix});

  add("readable", "Text can be read", facts.chars < 200 || facts.scanned ? "fail" : "pass",
    facts.chars < 200 || facts.scanned ? "Little or no text could be read from the file. It is probably a scanned image or a picture saved as PDF." : facts.chars.toLocaleString("en") + " characters of text read" + (facts.pages ? " from " + facts.pages + " page" + (facts.pages === 1 ? "" : "s") : "") + ".",
    "Export the CV from Word or Google Docs as a text PDF or DOCX instead of scanning or photographing it.");
  add("format", "File type", facts.type === "txt" ? "warn" : "pass",
    facts.type === "txt" ? "Plain text loses headings and layout." : facts.type.toUpperCase() + " file.", "Upload a DOCX or a text-based PDF.");
  add("contact", "Contact details in the body", !email || !phone ? "fail" : "pass",
    !email && !phone ? (headerContact ? "Your email and phone are only in the page header or footer, which many parsers skip." : "No email address or phone number found.")
      : !email ? "No email address found in the main text." : !phone ? "No phone number found in the main text." : "Email and phone found in the main text.",
    "Put your email and phone (with country code) as plain text under your name, not in a header, footer, text box or icon row.");
  add("name", "Your name", p.name ? "pass" : "fail", p.name ? "Read as “" + p.name + "”." : "Your name could not be identified at the top of the CV.",
    "Put your full name alone on the first line, as normal text.");
  const linkedin = /linkedin\.com\/in\//i.test(t + " " + (p.links || ""));
  add("links", "LinkedIn and links", linkedin ? "pass" : "warn", linkedin ? "LinkedIn profile found." : "No LinkedIn profile link found.",
    "Add your full LinkedIn URL (linkedin.com/in/…) as text next to your contact details.");
  const sections = report.categories.find(c => c.id === "sections");
  add("headings", "Standard section headings", sections.score >= 0.9 ? "pass" : sections.score >= 0.6 ? "warn" : "fail", sections.detail + ".",
    "Use the usual headings: Summary, Experience, Education, Skills (or Berufserfahrung, Ausbildung, Kenntnisse).");
  const dated = jobs.length ? jobs.filter(i => String(i.start || "").trim()).length / jobs.length : 0;
  const monthly = monthYear.test(t);
  add("dates", "Dates in the job history", !jobs.length ? "fail" : dated < 0.8 ? "fail" : monthly ? "pass" : "warn",
    !jobs.length ? "No jobs with dates were found in the experience section." : dated < 0.8 ? Math.round(100 * (1 - dated)) + "% of your jobs have no dates."
      : monthly ? "Jobs have dates with month and year." : "Dates give only the year; systems that fill in your work history need the month too.",
    "Write each job's dates as month and year, for example 03/2021 – 08/2024 or Mar 2021 – Aug 2024.");
  const layoutProblems = [facts.tables && "tables", facts.textBoxes && "text boxes", facts.columns && "two columns"].filter(Boolean);
  add("layout", "Single-column layout", layoutProblems.length ? "fail" : "pass",
    layoutProblems.length ? "The CV uses " + layoutProblems.join(", ") + ". Parsers read across columns and cells, mixing up your text." : "One column, no tables or text boxes.",
    "Use one column. Replace tables and text boxes with normal paragraphs and bullet points.");
  const graphics = [facts.images && facts.images + " image" + (facts.images === 1 ? "" : "s"), facts.iconGlyphs && "icon symbols"].filter(Boolean);
  add("graphics", "Images and icons", graphics.length ? "warn" : "pass",
    graphics.length ? "Found " + graphics.join(" and ") + ". Text inside images is not read, and icon fonts turn into stray characters." : "No images or icon symbols.",
    "Write “Email:”, “Phone:” as words instead of icons. Skills bars and logos are not read; list skills as text.");
  const pages = facts.pages || 1;
  add("length", "Length", pages <= 2 ? "pass" : pages === 3 ? "warn" : "fail", pages + " page" + (pages === 1 ? "" : "s") + ".", "Keep it to one or two pages.");
  add("fileName", "File name", genericFile.test(facts.name || "") ? "warn" : "pass",
    genericFile.test(facts.name || "") ? "“" + facts.name + "” does not say whose CV it is." : "“" + facts.name + "”.", "Name the file like Firstname-Lastname-CV.pdf.");
  const languages = visible.some(s => s.type === "languages" || /language|sprach/i.test(s.title || "")) || /\b(?:languages?|sprachen)\b/i.test(t);
  add("languages", "Languages listed", languages ? "pass" : "warn", languages ? "A languages section was found." : "No languages section found.",
    "Add a Languages line with levels, for example English (C1), German (B2).");
  if (report.hasJob) {
    const kw = report.categories.find(c => c.id === "keywords"), title = report.categories.find(c => c.id === "title");
    add("keywords", "Job keywords", kw.score >= 0.7 ? "pass" : kw.score >= 0.45 ? "warn" : "fail", kw.detail + (report.missing.length ? ". Missing: " + report.missing.slice(0, 8).map(k => k.term).join(", ") : "") + ".",
      "Use the posting's wording for skills you really have, in your skills list and in your bullets.");
    add("title", "Job title match", title.score >= 0.8 ? "pass" : title.score >= 0.5 ? "warn" : "fail", title.detail + ".",
      "Use the posting's job title as your headline if it describes you, for example “Data Engineer”.");
  } else {
    add("keywords", "Job keywords", "skip", "Add a job description to check keywords.");
    add("title", "Job title match", "skip", "Add a job description to check your title.");
  }
  const bullets = report.bullets || 0, numbered = report.quantified || 0;
  add("bullets", "Results with numbers", !bullets ? "warn" : numbered * 3 >= bullets ? "pass" : "warn",
    !bullets ? "No bullet points found under your jobs." : numbered + " of " + bullets + " bullets include a number.",
    "Add numbers to about a third of your bullets: volumes, percentages, time or money saved.");
  return out;
}

// One system's view: its weighted score, its checks (with stricter or gentler judgements where it matters) and notes.
export function systemReport(system, checks, facts) {
  const adjusted = checks.map(c => {
    if (c.id === "layout" && c.status === "fail" && !system.strict) return {...c, status: "warn", detail: c.detail + " " + system.name + " copes better than most, but a person still reads a scrambled order."};
    if (c.id === "format" && system.prefers === "docx" && facts.type === "pdf") return {...c, status: "warn", detail: "PDF is accepted, but " + system.name + " parses DOCX more reliably.", fix: "If the form accepts it, upload a DOCX version."};
    return c;
  });
  const counted = adjusted.filter(c => c.status !== "skip" && system.weights[c.id]);
  const total = counted.reduce((s, c) => s + system.weights[c.id], 0);
  const earned = counted.reduce((s, c) => s + system.weights[c.id] * value[c.status], 0);
  // A CV that cannot be read scores at most 15, whatever else is right.
  let score = total ? Math.round(100 * earned / total) : 0;
  if (adjusted.find(c => c.id === "readable")?.status === "fail") score = Math.min(score, 15);
  const problems = counted.filter(c => c.status !== "pass").sort((a, b) => system.weights[b.id] * (1 - value[b.status]) - system.weights[a.id] * (1 - value[a.status]));
  return {id: system.id, name: system.name, used: system.used, region: system.region || "", score, checks: adjusted, problems, notes: system.notes,
    impact: Object.fromEntries(counted.map(c => [c.id, Math.round(100 * system.weights[c.id] * (1 - value[c.status]) / total)]))};
}

export function freeDisplayScore(score) {
  return Math.max(0, score - 10);
}

export function scoreLabel(score) {
  return score >= 85 ? "Parses cleanly" : score >= 70 ? "Mostly fine" : score >= 50 ? "Needs work" : "Likely to fail";
}

// What a form-filling parser (Workday, Lever, SuccessFactors) would take from the CV, field by field.
export function parsePreview(resume) {
  const p = resume.personal || {};
  const visible = (resume.sections || []).filter(s => s.visible !== false);
  const jobs = visible.filter(s => s.type === "experience").flatMap(s => s.items || []).slice(0, 6);
  const schools = visible.filter(s => s.type === "education").flatMap(s => s.items || []).slice(0, 4);
  const skills = visible.filter(s => s.type === "skills" || /skill|kenntnis/i.test(s.title || "")).map(s => s.text || "").join(", ")
    .split(/[,;\n|•·]/).map(x => x.replace(/^[^:]{0,30}:\s*/, "").trim()).filter(x => x && x.length <= 40);
  const link = String(p.links || "").match(/(?:https?:\/\/)?(?:[\w-]+\.)?linkedin\.com\/in\/[\w%-]+/i)?.[0] || "";
  return {
    contact: [["Name", p.name], ["Email", p.email], ["Phone", p.phone], ["Location", p.location], ["LinkedIn", link], ["Headline", p.headline]],
    jobs: jobs.map(j => ({title: j.title || "", company: j.company || "", dates: [j.start, j.end].filter(Boolean).join(" – "), complete: Boolean(j.title && j.company && j.start)})),
    schools: schools.map(s => ({school: s.school || "", degree: s.degree || "", dates: [s.start, s.end].filter(Boolean).join(" – ")})),
    skills: [...new Set(skills)].slice(0, 40),
  };
}
