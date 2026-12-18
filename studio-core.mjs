import {detectLanguage,baseLanguage,stopWordsFor,keywordSegments,keywordNoise,localizedHeading,dateRange,singleDate,currentRole,marketDocumentDefaults,formatCvDate,cvDateParts,localizedSection,languageRule,letterSubject,normalizeExperienceSummary,removeSummaryPronoun,regionalEnglish} from "./global-language.mjs";
import {documentLanguage,languageAttributes} from "./document-language.mjs";
import {groupedEntries,experienceSubheading,skillColumns} from "./cv-entry-groups.mjs";
// Shared model, templates, rendering and checks for the Resume Builder and Cover Letter editor.
// Loaded in the browser as /cv-assets/studio-core.js.
import {generatedText,cleanResumeProse,atsLearningGoal} from "./generated-text.mjs";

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
    ["name", "Project name"], ["date", "Project dates"], ["link", "Tech stack, for example Databricks | Kafka"],
    ["description", "Description: one or two sentences on what it does and why", "text"],
    ["bullets", "Key highlights, one per line", "bullets"],
  ]},
  certifications: {label: "Certifications", mode: "items", fields: [
    ["name", "Certification"], ["issuer", "Issuer"], ["date", "Date"],
  ]},
  languages: {label: "Languages", mode: "items", fields: [["name", "Language"], ["level", "Level"]]},
  skills: {label: "Core Competencies", mode: "text", hint: "Separate competencies with commas or new lines. Keep related items together with a label such as “Tools:”."},
  achievements: {label: "Achievements", mode: "text", hint: "One achievement per line"},
  custom: {label: "Custom section", mode: "text", hint: "Any text, one line per entry"},
};

// Matching single-column designs. The existing document tree supplies all text
// in reading order. Keep presentation metadata out of the AI import payload.
const atsPairs = {
  atlas:    {name:"Atlas",    note:"Bold name, broad top rule and open headings", size:25, rule:"top", heading:"plain"},
  quill:    {name:"Quill",    note:"Centred serif name and fine parallel lines", size:24, face:"Georgia", center:true, light:true, rule:"double", heading:"center"},
  meridian: {name:"Meridian", note:"Right-aligned name with a slim accent edge", size:23, end:true, rule:"end", heading:"bottom"},
  forma:    {name:"Forma",    note:"Framed masthead and soft section bands", size:22, rule:"box", heading:"tint"},
  charter:  {name:"Charter",  note:"Traditional serif with italic role and ruled titles", size:26, face:"Times New Roman", body:"Times New Roman", light:true, rule:"bottom", heading:"top"},
  linear:   {name:"Linear",   note:"Compact name and lightly divided contact line", size:19, rule:"contact", heading:"plain"},
  pavilion: {name:"Pavilion", note:"Centred name in a shaded panel and serif titles", size:23, face:"Cambria", center:true, rule:"tint", heading:"bottom"},
  signal:   {name:"Signal",   note:"Vertical name marker and short underlines", size:24, rule:"start", heading:"short"},
  summit:   {name:"Summit",   note:"Centred masthead between two strong rules", size:22, center:true, rule:"pair", heading:"sides"},
  harbor:   {name:"Harbor",   note:"Serif name and a tinted contact strip", size:24, face:"Georgia", rule:"strip", heading:"start"},
  journal:  {name:"Journal",  note:"Editorial serif with a heavy baseline and fine dividers", size:25, face:"Cambria", body:"Cambria", rule:"heavy", heading:"bottom"},
  vector:   {name:"Vector",   note:"Wide name spacing and offset accent rules", size:21, rule:"corner", heading:"top"},
  grove:    {name:"Grove",    note:"Quiet serif header and sentence-case labels", size:23, face:"Georgia", body:"Georgia", light:true, rule:"plain", heading:"short"},
  quartz:   {name:"Quartz",   note:"Right-aligned serif masthead with a double line", size:25, face:"Times New Roman", end:true, light:true, rule:"double", heading:"tint"},
  north:    {name:"North",    note:"Centred sans-serif name with a short accent line", size:26, center:true, rule:"short", heading:"start"},
};
const atsTemplates=Object.entries(atsPairs).map(([id,{name,note}])=>({id,name,note,ats:true}));
function pairedDesign(id){return Object.hasOwn(atsPairs,id)?atsPairs[id]:null;}
function templateClass(id){return "tpl-"+esc(id)+(pairedDesign(id)?" ats-pair":"");}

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
  ...atsTemplates,
];

export const COVER_TEMPLATES = [
  ...RESUME_TEMPLATES.filter(t => t.portrait),
  {id: "classic", name: "Classic", note: "Left-aligned serif letter based on the three reference PDFs"},
  {id: "modern", name: "Modern", note: "Sans-serif letter; pairs with the Modern resume"},
  {id: "minimal", name: "Minimal", note: "Plain letter with no colour; pairs with the Minimal resume"},
  {id: "executive", name: "Executive", note: "Accent band across the top; pairs with the Executive resume"},
  ...atsTemplates,
];

// Only short items go in the sidebar; long certification names wrap badly in a narrow column.
export const SIDE_TYPES = ["skills", "languages"];

export const uid = () => Math.random().toString(36).slice(2, 10);

export const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[c]);

const safeColor = value => /^#[0-9a-fA-F]{6}$/.test(value || "") ? value : "#1f5f5b";

export const RESUME_FONTS = ["Arial", "Calibri", "Cambria", "Georgia", "Times New Roman", "Verdana"];
export const COMPETENCY_FORMATS = {comma:"Comma-separated", bars:"Vertical bars"};
function resumeFontStyle(font) {
  if (!RESUME_FONTS.includes(font)) return "";
  const fallback = ["Georgia", "Cambria", "Times New Roman"].includes(font) ? "serif" : "sans-serif";
  return `font-family:'${font}',${fallback};`;
}

function sectionHeading(type, title) {
  return type === "skills" && /^skills?$/i.test(String(title || "").trim()) ? SECTION_TYPES.skills.label : title;
}

function plainLine(value) {
  return String(value || "").trim().replace(/^(?:(?:[•●▪◦‣∙·]|[-*](?=\s))\s*)+/u, "").trim();
}

function plainParagraph(value) {
  return String(value || "").split(/\r?\n/).map(plainLine).filter(Boolean).join(" ").replace(/\s+[•●▪◦‣∙]\s+/gu, " ");
}

function printFields(resume) {
  resume = consolidateResume(resume);
  const personal = {...resume.personal};
  for (const key of ["name", "headline", "email", "phone", "location"]) personal[key] = plainParagraph(personal[key]);
  personal.links = String(personal.links || "").split(/\r?\n/).map(plainLine).join("\n");
  const summary = String(resume.summary || "").replace(/^[\t ]*\d{1,2}[.)][\t ]+/gm,"");
  const profile=marketDocumentDefaults(resume.settings.marketCountry);
  const detected=resume.language || resume.sourceLanguage || "";
  const locale=detected==="en" && baseLanguage(profile.locale)==="en"?profile.locale:detected;
  return {...resume, personal, summary:plainParagraph(summary), sections:resume.sections.map(section => ({
    ...section,title:(baseLanguage(locale)!=="en" && headingKey(plainLine(section.title))===section.type ? localizedSection(section.type,locale) : "") || sectionHeading(section.type,plainLine(section.title)),
    ...(locale && section.items && {items:section.items.map(item=>({...item,
      ...(item.start && {start:formatCvDate(item.start,locale)}),...(item.end && {end:formatCvDate(item.end,locale)})
    }))})
  }))};
}

const competencyLabel=/^([^:|]{1,60}:)(?:\s+(.+))?$/u;

// A PDF line break can split either a list or a single skill. Reassemble
// categories before tailoring ranks them, while the source order is intact.
function groupedCompetencies(text,source="") {
  const lines=String(text || "").split(/\r?\n/).map(plainLine).filter(Boolean);
  if(!lines.some(line=>competencyLabel.test(line)) || lines.every(line=>competencyLabel.test(line)))return text;
  // Older drafts ranked physical lines independently. Recover their order
  // only when every fragment can be placed uniquely in the original CV.
  if(typeof source==="string" && source && lines.filter(line=>competencyLabel.test(line)).length>1){
    const original=source.replace(/\s+/g," ").toLowerCase();
    const positions=lines.map(line=>{
      const key=line.replace(/\s+/g," ").toLowerCase();
      const at=original.indexOf(key);
      return at===original.lastIndexOf(key)?at:-1;
    });
    if(positions.every(at=>at>=0) && new Set(positions).size===lines.length){
      const ordered=lines.map((line,i)=>({line,at:positions[i]})).sort((a,b)=>a.at-b.at);
      if(competencyLabel.test(ordered[0].line))lines.splice(0,lines.length,...ordered.map(row=>row.line));
    }
  }
  const rows=[];
  let previous="";
  for(const line of lines){
    if(competencyLabel.test(line) || yearRange.test(line) || !competencyLabel.test(rows.at(-1) || ""))rows.push(line);
    else{
      const value=rows.at(-1);
      const open=(value.match(/[(\[]/g)||[]).length>(value.match(/[)\]]/g)||[]).length;
      const wrapped=open || /[:,;|&/·]$/.test(value) || /^[([]/.test(line) ||
        (previous.length>65 && /^[^,;]+[(,;]/.test(line));
      rows[rows.length-1]+=(wrapped?" ":", ")+line;
    }
    previous=line;
  }
  return rows.join("\n");
}

function competencyItems(text) {
  const items = [];
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = plainLine(raw);
    if (!line) continue;
    // Keep source categories and punctuation inside terms such as "SQL (DDL, DML)".
    if (competencyLabel.test(line)) { items.push(line); continue; }
    let start = 0, depth = 0;
    for (let i = 0; i <= line.length; i++) {
      const ch = line[i];
      if (ch === "(" || ch === "[") depth++;
      if (ch === ")" || ch === "]") depth = Math.max(0, depth-1);
      if (i !== line.length && (depth || !",|•·".includes(ch) ||
        (ch === "," && /\d/.test(line[i-1] || "") && /\d/.test(line[i+1] || "")))) continue;
      const item = line.slice(start,i).trim();
      if (item) items.push(item);
      start = i+1;
    }
  }
  return items;
}
export function competencyRows(text, format) {
  const grouped=groupedCompetencies(text);
  const lines=String(grouped || "").split(/\r?\n/).map(plainLine).filter(Boolean);
  const separator=format==="bars"?" | ":", ";
  const categories=lines.filter(line=>competencyLabel.test(line)).length;
  if(!categories || (categories===1 && lines.length>1)){
    const items=competencyItems(grouped);
    return items.length?[items.join(separator)]:[];
  }
  const rows=[];
  for(const line of lines){
    const match=line.match(competencyLabel);
    if(!match){
      const skills=competencyItems(line).join(separator);
      if(rows.length && !competencyLabel.test(rows.at(-1)))rows[rows.length-1]+=separator+skills;
      else rows.push(skills);
      continue;
    }
    const [,label,values]=match;
    rows.push([label,competencyItems(values).join(separator)].filter(Boolean).join(" "));
  }
  return rows;
}

function competencyHtml(section, format, render = esc) {
  const rows=competencyRows(section.text,format);
  return rows.map(row=>{
    const match=rows.length>1 && row.match(competencyLabel);
    const content=match?"<strong>"+esc(match[1])+"</strong> "+esc(match[2] || ""):render(row);
    return "<p>"+content+"</p>";
  }).join("");
}

export function newItem(type) {
  return Object.fromEntries(SECTION_TYPES[type].fields.map(([key]) => [key, ""]));
}

export function newSection(type, title) {
  const def = SECTION_TYPES[type];
  const section = {id: uid(), type, title: sectionHeading(type,title) || def.label, visible: true};
  if (def.mode === "items") section.items = [];
  else section.text = "";
  return section;
}

export function emptyResume() {
  return {
    version: 1,
    template: "centred",
    settings: {accent: "#1f5f5b", size: 9.6, leading: 1.3, paper: "a4", pages: 2, font:"", competencyFormat:"comma"},
    personal: {name: "", headline: "", email: "", phone: "", location: "", links: ""},
    summary: "",
    sections: [newSection("experience"), newSection("education"), newSection("skills")],
  };
}

export function emptyCover() {
  return {
    version: 1,
    template: "classic",
    settings: {accent: "#1f5f5b", size: 10.4, leading: 1.3654, paper: "a4",language:"en"},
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
const cvPlaceNames = /\b(?:benglore|germany|deutschland|india|united states|usa|united kingdom|uk|canada|australia|singapore|uae|dubai|netherlands|france|spain|ireland|switzerland|austria|berlin|munich|münchen|muenchen|hamburg|frankfurt|cologne|köln|stuttgart|karlsruhe|düsseldorf|dusseldorf|leipzig|dresden|hannover|nuremberg|nürnberg|bengaluru|bangalore|mumbai|pune|hyderabad|chennai|new delhi|delhi|gurgaon|gurugram|noida|kolkata|ahmedabad|kochi|london|new york|san francisco|seattle|austin|boston|toronto|amsterdam|paris|zurich|zürich|vienna|wien)\b/gi;
const cvPlaceLabel = /^(?:location|address|adresse|wohnort|ville|ciudad|localidade|所在地|居住地)\s*[:：]\s*/iu;
const locationOrganisation = /\b(?:program(?:me)?s?|graduate|trainee(?:ship)?|internship|services|division|department|automation|digital|solutions|gmbh|ag|se|inc|ltd|llc|university|application|bewerbung|unternehmen)\b/i;
const applicationMarker = /\b(?:application\s+(?:for|to)|bewerbung\b|(?:graduate|trainee|internship|early careers?|training)\s+(?:program(?:me)?|scheme)|(?:program(?:me)?|scheme)\s+(?:for graduates|de formation))\b/i;
const companySuffix = /\b(?:gmbh|ag|se|inc|ltd|llc)\b/i;
const normalisedHeader = value => String(value || "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
const includesHeaderName = (text,name) => Boolean(name) && (" "+normalisedHeader(text)+" ").includes(" "+normalisedHeader(name)+" ");
const experienceCompanies = doc => doc.sections.filter(section=>section.type==="experience")
  .flatMap(section=>section.items.map(item=>item.company)).filter(company=>normalisedHeader(company).length>=2);

function previousApplicationLine(value, companies=[]) {
  return applicationMarker.test(value) || companySuffix.test(value) ||
    companies.some(company=>includesHeaderName(value,company) &&
      !/\b(?:at|bei|chez)\b/i.test(value) && !employmentRoleRe.test(value));
}

export function cvContactLocation(value, companies=[], {unlisted=true}={}) {
  const clean=String(value || "").trim();
  const location=clean.replace(cvPlaceLabel,"").replace(/\bbenglore\b/gi,"Bangalore");
  if(!location || location.length>100 || /[@!?]|https?:|www\.|[\r\n]/i.test(location) ||
    !/^[\p{L}\p{M}\d .'’,()/-]+$/u.test(location) || locationOrganisation.test(location) || employmentRoleRe.test(location) ||
    companies.some(company=>includesHeaderName(location,company)))return "";
  const rest=location.replace(cvPlaceNames," ");
  const known=rest!==location;
  const postcodes=/\b(?:[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}|\d{4,6}(?:-\d{4})?)\b/gi;
  const withoutPostcode=rest.replace(postcodes," ");
  const street=/\b[\p{L}\p{M}]+(?:street|strasse|straße)\b|\b(?:street|strasse|straße|road|avenue|lane|drive|boulevard|platz|nagar)\b/iu;
  // A numbered street address is a valid contact field when it also gives a city or postcode.
  if(street.test(location) && /\d/.test(location) && (known || withoutPostcode!==rest))return location;
  const words=withoutPostcode.match(/[\p{L}\p{M}]+/gu) || [];
  if(/\d/.test(withoutPostcode) || words.length>2 ||
    !(known || withoutPostcode!==rest && words.length || (unlisted || cvPlaceLabel.test(clean)) && words.length))return "";
  return location;
}

export function previousApplicationTargets(doc) {
  const lines=doc.previousApplicationLines || [];
  const names=lines.flatMap(line=>{
    const lead=line.split(/\s+(?=(?:graduate|trainee|internship|early careers?|training)\s+(?:program(?:me)?|scheme))/i)[0];
    const named=line.match(/\b(?:at|bei|chez)\s+([^,;]+?)(?:\s*[-–—]\s+|$)/i)?.[1];
    const programme=lead!==line?line.slice(lead.length).trim().split(/[,;]|\s+[-–—]\s+/)[0]:"";
    return [line,lead,programme,named];
  });
  return [...new Set([...names,...experienceCompanies(doc)].filter(name=>normalisedHeader(name).length>=2))];
}

// An older import could split a role into an empty item containing just
// the heading and a populated item with the same title and date range.
function mergeSplitRoleHeaders(items){
  const key=s=>String(s||"").toLowerCase().replace(/&/gu," and ").replace(/[^\p{L}\d]/gu,"");
  for(let i=items.length-2;i>=0;i--){
    const orphan=items[i], role=items[i+1];
    if(orphan.title || orphan.company || orphan.start || orphan.end || orphan.location ||
      !role.title || !role.start || !role.end || !role.bullets)continue;
    const match=/^([^,\n]+),\s*([^,\n]+?)\s+[-–—]\s+(.+?)\s+[-–—]\s+(.+?)\s+[-–—]\s+(.+)$/u.exec(orphan.bullets);
    if(!match)continue;
    const [,company,location,title,start,end]=match;
    if(key(company+title)!==key(role.title) || key(start)!==key(role.start) || key(end)!==key(role.end) ||
      (role.location && key(location)!==key(role.location)))continue;
    if(role.company && key(role.company)!==key(company))role.bullets=role.company+"\n"+role.bullets;
    Object.assign(role,{company,location,title});
    items.splice(i,1);
  }
}

export function migrateResume(input) {
  const base = emptyResume();
  if (!input || typeof input !== "object" || !Array.isArray(input.sections)) throw new Error("This file is not a résumé export.");
  const sections = input.sections
    .filter(s => s && SECTION_TYPES[s.type])
    .map(s => {
      const section = {...newSection(s.type, s.title), ...s, id: s.id || uid(), visible: s.visible !== false};
      section.title = sectionHeading(s.type, section.title) || SECTION_TYPES[s.type].label;
      if (SECTION_TYPES[s.type].mode === "items") {
        section.items = (Array.isArray(s.items) ? s.items : []).map(item => ({...newItem(s.type), ...item}));
        if(s.type==="experience")mergeSplitRoleHeaders(section.items);
      } else {
        section.text = typeof s.text === "string" ? s.text : "";
      }
      return section;
    });
  const personal={...base.personal,...(input.personal || {})};
  personal.headline=cleanCoverTitle(personal.headline);
  const companies=experienceCompanies({sections});
  personal.location=cvContactLocation(personal.location,companies);
  if(hiringProse.test(personal.headline || "") || /https?:\/\/|\*{2}/i.test(personal.headline || ""))
    personal.headline=documentJobTitle(input.builtFor || input.atsJob,personal.headline);
  if(previousApplicationLine(personal.headline,companies))personal.headline="";
  if(!Array.isArray(input.previousApplicationLines)){
    for(const section of sections.filter(section=>section.type==="custom" && section.title==="Additional details")){
      section.text=section.text.split(/\r?\n/).filter(line=>!previousApplicationLine(line,companies)).join("\n");
    }
  }
  return consolidateResume({
    ...base,
    ...input,
    settings: {...base.settings, ...input.settings, font:RESUME_FONTS.includes(input.settings?.font) ? input.settings.font : "",
      competencyFormat:Object.hasOwn(COMPETENCY_FORMATS,input.settings?.competencyFormat) ? input.settings.competencyFormat : "comma"},
    personal,
    template: RESUME_TEMPLATES.some(t => t.id === input.template) ? input.template : base.template,
    summary: typeof input.summary === "string" ? normalizeExperienceSummary(input.summary,input.language || input.sourceLanguage) : "",
    sections,
  });
}

function coverRole(cover){
  const saved=cover.job?.role || "";
  const prior=/^(?:Application for|Bewerbung als)\s+/iu.test(cover.subject || "")?cover.subject:"";
  return documentJobTitle("", "",saved) || documentJobTitle(cover.sourceJob,prior);
}

export function coverSubjectLine(cover){
  const role=coverRole(cover);
  const subject=cleanCoverTitle(cover.subject);
  if(cover.subjectManual && !hiringProse.test(subject))return subject;
  if(!role)return hiringProse.test(subject)?"":subject;
  // Preserve custom subjects from projects saved before the manual flag.
  if(cover.subjectManual===undefined && subject && !hiringProse.test(subject) && !/^(?:Application(?:\s*:| for\b)|Bewerbung(?:\s*:| als\b))/iu.test(subject))return subject;
  return letterSubject(cover.language || cover.settings?.language || "en",role,subject);
}

export function migrateCover(input) {
  const base = emptyCover();
  if (!input || typeof input !== "object" || !Array.isArray(input.paragraphs)) throw new Error("This file is not a cover letter export.");
  return {
    ...base,
    ...input,
    settings: {...base.settings, ...(input.settings || {}),font:RESUME_FONTS.includes(input.settings?.font)?input.settings.font:""},
    sender: {...base.sender, ...(input.sender || {}),location:cvContactLocation(input.sender?.location)},
    recipient: {...base.recipient, ...(input.recipient || {})},
    job: {...base.job, ...(input.job || {}),role:coverRole(input)},
    subject:coverSubjectLine(input),
    template: COVER_TEMPLATES.some(t => t.id === input.template) ? input.template : base.template,
    paragraphs: input.paragraphs.map(p => cleanCoverTitle(p)).slice(0, 12),
  };
}

// ---------- Text extraction used by checks and AI requests ----------

export function resumeLines(resume) {
  const p = resume.personal;
  const lines = [p.name, p.headline, [p.email, p.phone, p.location, ...resumeHeaderLinks(p).map(link=>link.label)].filter(Boolean).join(" | "), resume.summary];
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

function resumeLabels(doc) {
  const tag=doc.language || doc.sourceLanguage,rule=languageRule(tag);
  const market=marketDocumentDefaults(doc.settings?.marketCountry);
  if(baseLanguage(tag)==="en" && market.summary)return {...doc.documentLabels,summary:market.summary,stack:"Tech stack",highlights:"Key highlights"};
  const local=rule && baseLanguage(tag)!=="en" && baseLanguage(tag)!=="de"?
    {summary:localizedSection("summary",tag),stack:rule.stack,highlights:rule.highlights}:null;
  return doc.documentLabels || local || (baseLanguage(tag)==="de"
    ? {summary:"Kurzprofil",stack:"Technologien",highlights:"Schwerpunkte"}
    : {summary:"Summary",stack:"Tech stack",highlights:"Key Highlights"});
}

export async function translateDoc(doc, language, ask) {
  if (!language) return;
  language=documentLanguage(language);
  if (!language) throw Error("Choose a valid document language.");
  // Stage all replacements so a failed batch never partly translates a saved document.
  const replacements=[];
  const labels=resumeLabels({language});
  const builtIn=language==="en" || language==="de";
  const sourceLanguage=doc.sourceLanguage || detectLanguage([doc.summary,...doc.sections.filter(s=>s.text || s.items?.length).flatMap(s=>
    [s.title,s.text,...(s.items||[]).flatMap(item=>[item.bullets,item.description,item.details])])].filter(Boolean).join(" "));
  const sameLanguage=baseLanguage(doc.language || sourceLanguage)===baseLanguage(language);
  if(sameLanguage && (!doc.language || baseLanguage(doc.language)===baseLanguage(language))){
    doc.language=language;doc.documentLabels=labels;return;
  }
  const fields=[];
  const add=(obj,key)=>{if(obj[key]?.trim()) fields.push([obj,key]);};
  const germanTitles = {experience:"Berufserfahrung",education:"Ausbildung",projects:"Projekte",skills:"Kernkompetenzen",
    achievements:"Erfolge",certifications:"Zertifikate",languages:"Sprachen"};
  // These labels are already in the requested language when a rule exists.
  // Translating them a second time can replace a heading with body text.
  if (!languageRule(language)) for (const key of Object.keys(labels)) add(labels,key);
  add(doc.personal,"headline"); add(doc,"summary");
  for (const section of doc.sections) {
    const standard=[SECTION_TYPES[section.type]?.label,germanTitles[section.type]].filter(Boolean);
    if (section.type === "skills") standard.push("Skills","Kenntnisse");
    if (builtIn && germanTitles[section.type] && standard.some(title=>title.toLowerCase()===section.title.toLowerCase())) {
      replacements.push([section,"title",language==="de"?germanTitles[section.type]:standard[0]]);
    } else add(section,"title");
    add(section,"text");
    for (const item of section.items || []) for (const [key] of SECTION_TYPES[section.type].fields) {
      if (!["company","school","issuer","location","link"].includes(key)) add(item,key);
    }
  }
  for (let i=0;i<fields.length;i+=12) {
    const batch=fields.slice(i,i+12);
    const data=await ask({kind:"translate",language,lines:batch.map(([obj,key])=>obj[key])});
    if (!Array.isArray(data?.lines) || data.lines.length!==batch.length || data.lines.some(line=>typeof line!=="string" || !line.trim()))
      throw Error("The translation was incomplete. Please try again.");
    batch.forEach(([obj,key],index)=>replacements.push([obj,key,data.lines[index]]));
  }
  for (const [obj,key,value] of replacements) obj[key]=value;
  doc.language=language;
  doc.documentLabels=labels;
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

const stopWords = new Set(("what gute guten unserem unsere unserer unseren about after also among and are based been being can career company day days description drive each employer " +
  "employment ensure experience for from full have help hiring including job join looking make more must new offer opportunities " +
  "our preferred qualifications required requirements responsibilities role skills strong support team than that the them their " +
  "these they this through time using use will with work working year years you your und oder der die das den dem des ein eine " +
  "einen einer eines auch auf aus bei bis für hat im in ist mit nach nicht oder sind sie sich sowie über um von vor wir werden " +
  "wird zum zur unser unsere ihnen deine dein suchen erfahrung kenntnisse anforderungen aufgaben mitbringen bieten").split(" "));

export const keywordTokens = (text,language) => keywordSegments(String(text || "").normalize("NFKC").toLowerCase(),language).flatMap(part=>
  part.match(/\.?[\p{L}][\p{L}\p{N}\p{M}]*(?:[./-][\p{L}\p{N}]+)*(?:[+#]+)?/gu) || []);

export function postingTerms(description) {
  const language=detectLanguage(description), localStops=stopWordsFor(language);
  const words = keywordTokens(description,language).map(word=>baseLanguage(language)==="ar"?word.replace(/^و(?=[a-z]{2})/,""):word);
  const counts = new Map();
  for (const word of words) {
    if (!keywordNoise(word,language) && !localStops.has(word) && (!["en","de"].includes(language) || !stopWords.has(word)) && (word.length >= 2 || /[\p{Script=Han}\p{Script=Thai}]/u.test(word) || /^(r|go|c\+\+|c#|ai|ml|ux|ui|sql|bi)$/.test(word))) {
      counts.set(word, (counts.get(word) || 0) + 1);
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([key]) => key);
}

export function keywordMatch(text, description) {
  return keywordCoverage(text,description);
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
      `<div class="sub">${esc([item.company, item.location].filter(Boolean).join(" · "))}</div>${experienceBody(bullets, lines => lines.length ? "<ul>"+lines.map(l=>"<li>"+esc(l)+"</li>").join("")+"</ul>" : "")}</div>`;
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
    return `<div class="entry project-entry"><div class="row"><strong>${esc(item.name)}</strong>${item.date ? `<span class="dates">${esc(item.date)}</span>` : ""}</div>${stack}${description}${list}</div>`;
  }
  if (section.type === "certifications") {
    return `<div class="entry"><div class="row"><strong>${esc(item.name)}</strong><span class="dates">${esc(item.date)}</span></div>` +
      `<div class="sub">${esc(item.issuer)}</div></div>`;
  }
  if (section.type === "languages") {
    return `<div class="entry line"><strong>${esc(item.name)}</strong>${item.level ? ` – <span class="sub">${esc(item.level)}</span>` : ""}</div>`;
  }
  return "";
}

function sectionHtml(section, format) {
  const def = SECTION_TYPES[section.type];
  let body;
  if (section.type === "skills") {
    body = competencyHtml(section,format);
  } else if (def.mode === "text") {
    body = section.text.split(/\r?\n/).map(s => s.trim()).filter(Boolean).map(l => {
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
const cvUrlPattern=/\b(?:https?:\/\/|www\.|(?:linkedin\.com|github\.com|gitlab\.com|xing\.com|stackoverflow\.com|behance\.net|dribbble\.com|(?:docs|drive)\.google\.com|dropbox\.com|1drv\.ms|onedrive\.live\.com|[a-z0-9-]+\.sharepoint\.com|(?:[a-z0-9-]+\.)?box\.com|icloud\.com|we\.tl|wetransfer\.com|mega\.nz|pcloud\.link)\/)[^\s<>"|·•]+/giu;
const hostWithin=(host,domain)=>host===domain || host.endsWith("."+domain);
const privateCvDomains=["docs.google.com","drive.google.com","drive.usercontent.google.com","dropbox.com","dropboxusercontent.com",
  "onedrive.live.com","1drv.ms","sharepoint.com","box.com","icloud.com","wetransfer.com","we.tl","mega.nz","mega.io","mediafire.com","pcloud.link","notion.site"];
export const PRIVATE_CV_LINK_WARNING="A private document link was found and left out";
const privateCvMarker="[Private document link omitted]";
function cvLink(value){
  const raw=String(value || "").trim();
  if(!raw || !/^(?:https?:\/\/|(?:[\p{L}\d-]+\.)+[\p{L}]{2,}(?:[/:?#]|$))/iu.test(raw) || /\s/.test(raw))return null;
  try{
    const url=new URL(/^https?:\/\//i.test(raw)?raw:"https://"+raw);
    return url.username || url.password?null:{url,raw};
  }catch{return null;}
}
export function privateCvLink(value){
  const link=cvLink(value);
  return Boolean(link && privateCvDomains.some(domain=>hostWithin(link.url.hostname.toLowerCase(),domain)));
}
function headerProfile(value,context){
  const link=cvLink(value);
  if(!link || privateCvLink(value))return false;
  const {hostname,pathname}=link.url;
  if(hostWithin(hostname,"linkedin.com"))return /^\/in\/[^/]+/i.test(pathname);
  if(hostWithin(hostname,"github.com") || hostWithin(hostname,"gitlab.com"))return /^\/[\w.-]+\/?$/.test(pathname);
  if(hostWithin(hostname,"xing.com"))return /^\/profile\//i.test(pathname);
  if(hostWithin(hostname,"stackoverflow.com"))return /^\/users\/\d+/i.test(pathname);
  if(hostWithin(hostname,"behance.net") || hostWithin(hostname,"dribbble.com"))return /^\/[\w.-]+\/?$/.test(pathname);
  return /(?:^|[|·•])\s*(?:(?:personal\s+)?website|portfolio|homepage|personal site)\b/i.test(context);
}
export function cvLinkLabel(value){
  const link=cvLink(value);
  if(!link)return "";
  const {hostname,pathname}=link.url;
  const profile=hostWithin(hostname,"linkedin.com") && pathname.match(/^\/in\/[^/]+/i);
  return profile?"linkedin.com"+profile[0]:hostname.replace(/^www\./i,"")+(pathname==="/"?"":pathname.replace(/\/$/,""));
}
export function resumeHeaderLinks(personal){
  const labels=personal.linkLabels || {};
  const links=new Map();
  for(const raw of String(personal.links || "").split(/\s*[|\n]\s*/)){
    const link=cvLink(raw);
    if(!link || privateCvLink(raw) || links.has(link.url.href))continue;
    links.set(link.url.href,{url:link.raw,href:link.url.href,label:String(labels[link.raw] || "").trim().slice(0,80) || cvLinkLabel(link.raw)});
    if(links.size===4)break;
  }
  return [...links.values()];
}
export function setResumeHeaderLinks(personal,items){
  const selected=items.slice(0,4);
  const links=resumeHeaderLinks({links:selected.map(item=>item.url).join(" | "),linkLabels:Object.fromEntries(selected.map(item=>[item.url,item.label]))});
  personal.links=links.map(item=>item.url).join(" | ");
  const labels=links.filter(item=>item.label!==cvLinkLabel(item.url)).map(item=>[item.url,item.label]);
  if(labels.length)personal.linkLabels=Object.fromEntries(labels);
  else delete personal.linkLabels;
}
function contactItems(p) {
  return [
    p.phone && {kind: "phone",html:'<bdi dir="ltr">'+esc(p.phone)+'</bdi>'},
    p.email && {kind: "email",html:'<a href="mailto:'+esc(p.email)+'">'+esc(p.email)+'</a>'},
    p.location && {kind: "location",html:esc(p.location)},
    ...resumeHeaderLinks(p).map(link=>({kind:/linkedin\.com/i.test(link.href)?"linkedin":/github\.com/i.test(link.href)?"github":"web",
      html:socialAnchor(esc(link.label),link.href)})),
  ].filter(Boolean);
}

function portraitTag(settings,round=false){
  if(!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(settings.portrait || ""))return "";
  const shape=settings.portraitShape || (round?"round":"square");
  return `<img class="resume-portrait" data-shape="${shape==="round"?"round":"square"}" alt="" width="68" height="68" src="${settings.portrait}">`;
}

function portraitMasthead(header,photo,settings){
  if(!photo)return header;
  return `<div class="portrait-header" data-side="${settings.portraitSide==="right"?"right":"left"}">${photo}<div>${header}</div></div>`;
}

export function certificateBadges(resume) {
  return resume.sections.filter(s=>s.type==="certifications" && s.visible!==false).flatMap(s=>s.items || [])
    .filter(i=>i.badge?.shown===true && i.name?.trim() && typeof i.badge.image==="string" && i.badge.image.length<=12000 &&
      /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(i.badge.image)).slice(0,3);
}

function formatHeader(resume) {
  const p = resume.personal;
  const name = p.name ? `<h1>${esc(p.name)}</h1>` : "";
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

function formatSection(section, terms, labels, format) {
  if (section.type === "experience") {
    return fmtSection(section.title, section.items.map(item => {
      const dates = [item.start, item.end].filter(Boolean).join(" - ");
      const where = [item.company, item.location].filter(Boolean).join(", ");
      const meta = [where, dates].filter(Boolean).join(" | ");
      return `<div class="fent">${item.title ? `<div class="ftitle">${esc(item.title)}</div>` : ""}` +
        (meta ? `<div class="fmeta">${esc(meta)}</div>` : "") + experienceBody(fmtLines(item.bullets),lines=>fmtBullets(lines,terms)) + "</div>";
    }).join(""), "fexp");
  }
  if (section.type === "education") {
    return fmtSection(section.title, section.items.map(item => {
      const dates = [item.start, item.end].filter(Boolean).join(" - ");
      const head = [item.degree, item.school, item.location].filter(Boolean).join(", ");
      return `<div class="fent"><div><strong class="fup">${esc(head)}</strong>${dates ? ' <span class="fdates">| '+esc(dates)+'</span>' : ""}</div>` +
        fmtLines(item.details).map(line => `<div class="fmeta">${esc(line)}</div>`).join("") + "</div>";
    }).join(""), "fedu");
  }
  if (section.type === "projects") {
    return fmtSection(section.title, section.items.map(item => {
      const stack = String(item.link || "").replace(/\s*·\s*|,\s+(?!\d)/g, " | ").trim();
      const meta = [item.kind, item.role].map(s => String(s || "").trim()).filter(Boolean);
      const highlights = fmtLines(item.bullets);
      return `<div class="fproj">` +
        (meta.length ? `<div class="fpmeta">${meta.map(part => `<span>${linkedText(part)}</span>`).join("")}</div>` : "") +
        (item.name ? `<div class="fptitle">${esc(item.name)}</div>` : "") +
        (item.date ? `<div class="fmeta">${esc(item.date)}</div>` : "") +
        (stack ? `<div class="fmeta">${esc(labels.stack)}: ${linkedText(stack)}</div>` : "") +
        (item.description ? `<p class="fdesc">${emphasize(item.description, terms)}</p>` : "") +
        (highlights.length ? `<div class="fkh">${esc(labels.highlights)}:</div>${fmtBullets(highlights, terms, "fhi")}` : "") + "</div>";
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
  if (section.type === "skills") return fmtSection(section.title, competencyHtml(section,format,line=>leadOrEmphasis(line,terms)));
  if (section.type === "achievements") return fmtSection(section.title, fmtBullets(fmtLines(section.text), terms));
  return fmtSection(section.title, fmtLines(section.text).map(line => `<p>${leadOrEmphasis(line, terms)}</p>`).join(""));
}

const badgeHeader=(header,badges)=>badges?'<div class="credential-heading"><div>'+header+'</div><div class="credential-badges">'+badges+'</div></div>':header;
function renderFormatHtml(resume, overrides = {}, continuation = false, footer="",badges="") {
  const s = {...resume.settings, ...overrides};
  const terms = emphasisTerms(resume);
  const body = fmtSection(resumeLabels(resume).summary, resume.summary && "<p>"+emphasize(resume.summary,terms)+"</p>") +
    resume.sections.filter(section => section.visible).map(section => formatSection(section, terms, resumeLabels(resume),s.competencyFormat)).join("");
  return `<div${languageAttributes(resume.language || resume.sourceLanguage)} class="doc fmt fmt-${esc(resume.template)}${s.pages===1 && Number(s.leading)<=1.25?" fmt-compact":""}${continuation ? " resume-continuation" : ""}${selectedStyle(s)}" style="${resumeFontStyle(s.font)}--accent:${safeColor(s.accent)};font-size:${Number(s.size) || 9.6}pt;line-height:${Number(s.leading) || 1.3}">` +
    (continuation ? "" : badgeHeader(portraitMasthead(formatHeader(resume),portraitTag(s),s),badges)) + body + footer + "</div>";
}

export function renderResumeHtml(resume, overrides = {}) {
  resume=printFields(cleanResumeProse(cloneResume(resume)));
  const badges=certificateBadges(resume);
  const images=badges.map(i=>`<img alt="${esc(i.name)}" width="100" height="58" src="${i.badge.image}">`).join("");
  const header=resume.settings.certificatePlacement==="header"?images:"";
  const footer=!header && images?'<footer class="certificate-footer" aria-label="Certification badges">'+images+'</footer>':"";
  const cut = resume.settings.pages === 2 && resume.pageBreakBefore
    ? resume.sections.findIndex(section => section.id === resume.pageBreakBefore && section.visible) : -1;
  // An old break can become the first visible section after hiding or
  // deleting earlier entries. Never reserve a page for just the masthead.
  const hasBodyBefore=cut>=0 && (resume.summary?.trim() || resume.sections.slice(0,cut).some(s=>
    s.visible && (s.text?.trim() || s.items?.some(item=>Object.entries(item).some(([k,v])=>k!=="id" && typeof v==="string" && v.trim())))));
  return hasBodyBefore ? renderResumePart({...resume,sections:resume.sections.slice(0,cut)},overrides,false,"",header)+
    renderResumePart({...resume,summary:"",sections:resume.sections.slice(cut)},overrides,true,footer) : renderResumePart(resume,overrides,false,footer,header);
}

function renderResumePart(resume, overrides, continuation, footer="",badges="") {
  if (FORMAT_TEMPLATES.has(resume.template)) return renderFormatHtml(resume, overrides, continuation,footer,badges);
  const p = resume.personal;
  const contact = contactItems(p).map(item => item.html);
  const visible = resume.sections.filter(s => s.visible);
  const s = {...resume.settings, ...overrides};
  const renderSection = section => sectionHtml(section,s.competencyFormat);
  const summary = resume.summary
    ? `<section class="rsec" data-type="summary"><h2>${esc(resumeLabels(resume).summary)}</h2><p>${esc(resume.summary)}</p></section>` : "";
  let content;
  if (resume.template === "sidebar") {
    const side = visible.filter(s => SIDE_TYPES.includes(s.type)).map(renderSection).join("");
    const main = visible.filter(s => !SIDE_TYPES.includes(s.type)).map(renderSection).join("");
    content = `<div class="cols"><aside>${side}</aside><main>${summary}${main}</main></div>`;
  } else {
    content = summary + visible.map(renderSection).join("");
  }
  const headline = p.headline ? `<p class="headline">${esc(p.headline)}</p>` : "";
  const photo=portraitTag(s,resume.template==="studio");
  const header = (p.name ? `<h1>${esc(p.name)}</h1>` : "") + headline + `<p class="contact">${contact.join(baseLanguage(resume.language || resume.sourceLanguage)==="ar"?" ، ":" | ")}</p>`;
  return `<div${languageAttributes(resume.language || resume.sourceLanguage)} class="doc resume ${templateClass(resume.template)}${selectedStyle(s)}${continuation ? " resume-continuation" : ""}" style="${resumeFontStyle(s.font)}--accent:${safeColor(s.accent)};font-size:${Number(s.size) || 10.5}pt;line-height:${Number(s.leading) || 1.35}">` +
    (continuation ? "" : badgeHeader(`<header class="rh${photo ? " portrait-header" : ""}" data-side="${s.portraitSide === "right" ? "right" : "left"}">${photo}${photo ? "<div>"+header+"</div>" : header}</header>`,badges)) + content + footer + "</div>";
}

// Shows an ISO date from the date picker as "5 December 2026"; any other text is shown as typed.
function formatLetterDate(value,language) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
  if (!match) return value || "";
  const date=new Date(value+"T00:00:00Z");
  if(!Number.isFinite(date.getTime()))return value;
  return new Intl.DateTimeFormat(language==="en" || !documentLanguage(language) ? "en-GB" : language,{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"}).format(date);
}

export function coverPageFraction(mode) {
  return mode === "half" ? 0.5 : mode === "three-quarter" ? 0.75 : 1;
}

// A4 reference PDFs: body words, paragraph count and signature baseline from the top (points).
export function coverReference(mode) {
  if (mode === "half") return {words:141, blocks:2, baseline:436};
  if (mode === "three-quarter") return {words:294, blocks:3, baseline:596};
  return {words:440, blocks:4, baseline:748};
}

export function coverBlocks(paragraphs,count,language="en"){
  const clean=paragraphs.map(p=>p.trim()).filter(Boolean);
  if(clean.length===count)return clean;
  const segmenter=new Intl.Segmenter(language,{granularity:"sentence"});
  const sentences=clean.flatMap(p=>Array.from(segmenter.segment(p),s=>s.segment.trim()).filter(Boolean));
  const blocks=[];
  for(let left=Math.min(count,sentences.length);left>0;left--){
    const goal=sentences.join(" ").length/left;
    let block=sentences.shift();
    while(sentences.length>=left && (left===1 || block.length+sentences[0].length/2<goal))block+=" "+sentences.shift();
    blocks.push(block);
  }
  return blocks;
}

function selectedStyle(s){
  return (resumeFontStyle(s.font)?" selected-font":"")+
    (s.accentSelected || safeColor(s.accent)!=="#1f5f5b"?" selected-accent":"");
}

export function renderCoverHtml(cover, overrides = {}) {
  const subject=coverSubjectLine(cover);
  const s = {...cover.settings, ...overrides};
  if(!s.leadingSelected && Number.isFinite(cover.fitLeading) && !Object.hasOwn(overrides,"leading"))s.leading=cover.fitLeading;
  const sender = [cover.sender.email, cover.sender.phone, cover.sender.location].filter(Boolean);
  const recipient = [cover.recipient.name, cover.recipient.company, cover.recipient.address].filter(Boolean);
  const paragraphs = cover.paragraphs.map(p => p.trim()).filter(Boolean).map(p => `<p>${linkedText(p)}</p>`).join("");
  const portrait=portraitTag(s,true);
  if (cover.template === "classic") {
    const contactRows = contactItems({...cover.sender,location:""}).map(({kind,html}) =>
      `<div class="ref-contact">${contactIcons[kind]}<span>${html}</span></div>`).join("");
    const date = [(cover.language==="en-US" || cover.settings.marketCountry==="us")?cover.sender.location.replace(/\s+\d{5}(?:-\d{4})?$/,""):cover.sender.location, formatLetterDate(cover.date,cover.language)].filter(Boolean).join(", ");
    return `<div${languageAttributes(cover.language)} class="doc cover ref-letter${selectedStyle(s)}" style="${resumeFontStyle(s.font)}--accent:${safeColor(s.accent)};font-size:${Number(s.size) || 10.4}pt;line-height:${Number(s.leading) || 1.3654}">${portraitMasthead(`<header><h1>${esc(cover.sender.name || "Your name")}</h1><div class="ref-role">${esc(cleanCoverTitle(cover.sender.headline))}</div>${contactRows}</header>`,portrait,s)}<div class="ref-body">` +
      (recipient.length ? `<p class="recipient">${recipient.map(esc).join("<br>")}</p>` : "") +
      `<p class="date">${esc(date)}</p>` + (subject ? `<p class="subject"><strong>${esc(cleanCoverTitle(subject))}</strong></p>` : "") +
      `<p class="greeting">${esc(cover.greeting)}</p><div class="letter-blocks">${paragraphs}</div><p class="closing">${esc(cover.closing)}<strong>${esc(cover.sender.name)}</strong></p></div></div>`;
  }

  return `<div${languageAttributes(cover.language)} class="doc cover ${templateClass(cover.template)}${selectedStyle(s)}" style="${resumeFontStyle(s.font)}--accent:${safeColor(s.accent)};font-size:${Number(s.size) || 11}pt;line-height:${Number(s.leading) || 1.45}">` +
    `<header class="rh${portrait?" portrait-header":""}" data-side="${s.portraitSide==="right"?"right":"left"}">${portrait}<div><h1>${esc(cover.sender.name || "Your name")}</h1>${cover.sender.headline?"<p>"+esc(cleanCoverTitle(cover.sender.headline))+"</p>":""}<p class="contact">${sender.map(esc).join(" · ")}</p></div></header>` +
    `<p class="date">${esc(formatLetterDate(cover.date,cover.language))}</p>` +
    (recipient.length ? `<p class="recipient">${recipient.map(esc).join("<br>")}</p>` : "") +
    (subject ? `<p class="subject"><strong>${esc(subject)}</strong></p>` : "") +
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
      [has("skills"), "Core Competencies listed", "List the skills the role asks for."],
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
  [/^helped to\s+/i, "Helped "],
  [/^involved in\s+/i, "Contributed to "],
  [/^in charge of\s+/i, "Managed "], [/^duties included\s+/i, "Tasks included "],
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
  return {text: generatedText(value), notes};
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

export function originalCase(term, text) {
  const match = String(text).match(new RegExp("(^|[^\\p{L}\\p{N}])(" + escapeRe(term) + ")(?![\\p{L}\\p{N}])", "iu"));
  return match ? match[2] : term;
}

function skillList(resume) {
  return resume.sections
    .filter(s => s.visible !== false && (s.type === "skills" || (s.type === "custom" && /skill/i.test(s.title))))
    .flatMap(s => s.text.split(/[,|\n]/).map(v => v.replace(/^[^:]{1,40}:\s*/, "").trim()).filter(Boolean));
}

const genericJobWords = new Set(["what","gute","guten","unserem","unserer","unseren","deine","dein","data", "junior", "senior", "lead", "team", "teams", "work", "role", "experience", "business",
  "analyst", "analysts", "engineer", "engineering", "years", "year", "skills", "strong", "knowledge", "position", "company"]);

// Job terms that the CV already contains, preferring ones listed as skills, in the CV's own spelling.
function jobStrengths(resume, description, role) {
  if (!String(description || "").trim()) return [];
  // First choice: whole skills from the CV (such as "Delta Lake") that the job mentions, in the job's order.
  const jobHaystack = normalizeForMatch(requirementsText(description,resume.postingCompany,resume.postingLocation));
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
  let text = role || "Professional";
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
  const text=summaryOpening(resume.personal.name,role,strengths.length?strengths:skillList(resume).slice(0,4));
  return generatedText(text);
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
  return paragraphs.map(generatedText);
}

export function plainResumeForDownload(resume) {
  const doc = printFields(resume), format = doc.settings?.competencyFormat;
  for (const section of doc.sections) if (section.type === "skills") {
    section.text = competencyRows(section.text,format).join("\n");
  }
  return resumeLines(doc).join("\n") + "\n";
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

const normalizeForMatch = text => " " + String(text || "").toLowerCase().replace(/[^\p{L}\p{M}\p{N}+#&/.\-]+/gu, " ").replace(/\s+/g, " ") + " ";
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
const yearRange=dateRange;
const headingKey = line => {
  const k = line.normalize("NFKC").toLowerCase().replace(/\s*[:：–—-]+\s*$/u,"").replace(/\s*(?:\((?:continued|fortsetzung)\)|[-–—:]\s*(?:continued|fortsetzung))$/i,"").trim();
  const localized=localizedHeading(k);
  if(localized)return localized;
  // Headings are short; a long line such as "Microsoft Certified: ..." is content, not a heading.
  if (k.length > 40 || k.split(/\s+/).length > 4 || /\d/.test(k)) return null;
  if (/^(summary|profile|professional summary|about( me)?|objective|profil|kurzprofil|über mich)$/.test(k)) return "summary";
  if (/^(experience|work experience|professional experience|employment( history)?|work history|professional (?:background|journey)|career (?:history|experience)|relevant experience|berufserfahrung|beruflicher werdegang)$/.test(k)) return "experience";
  if (/^(?:(?:selected|key|relevant|personal|technical|academic|professional|portfolio)\s+)?projects(?:\s+(?:and|&)\s+research)?$/.test(k)) return "projects";
  if (/^(projekte|ausgewählte projekte)$/.test(k)) return "projects";
  if (/^(education(?:al background)?|(?:academic|educational) (?:background|qualifications)|education (and|&) training|ausbildung|studium|bildung)$/.test(k)) return "education";
  if (/^(?:(?:technical|professional|key|core|relevant|soft|hard|it)\s+)?skills?(?:\s+(?:(?:and|&)\s+)?(?:tools|technologies|competencies|expertise|interests|abilities))?$|^(?:(?:core|key|technical|professional) )?(?:competenc(?:ies|es)|expertise)$|^(kenntnisse|kompetenzen|kernkompetenzen|fachkenntnisse|technische kenntnisse)$/.test(k)) return "skills";
  if (/^(?:(?:professional|relevant|technical)\s+)?certifi(?:cations?|cates?)(?:\s+(?:and|&)\s+(?:training|licen[cs]es|courses))?$|^licen[cs]es\s+(?:and|&)\s+certifications$|^(zertifikate|zertifizierungen)$/.test(k)) return "certifications";
  if (/^(languages?|sprachen|sprachkenntnisse)$/.test(k)) return "languages";
  if (/^(?:achievements|accomplishments|erfolge)$/.test(k)) return "achievements";
  return null;
};

const headingId = value => String(value || "").normalize("NFKC").trim().replace(/[:\s]+$/u,"").replace(/\s+/gu," ").toLowerCase();
export function sectionHeadingKey(title) {
  const normal = headingId(title);
  return headingKey(normal) || "custom:"+normal;
}

// Old documents and multipage imports can contain one section per page or column.
// Group by section type (custom sections by their own heading), preserving the first
// visible block's position, identity and user-selected title.
function consolidateResume(doc) {
  const groups = new Map(), sections = [];
  let summary = doc.summary, changed = false;
  for (let section of doc.sections) {
    const key = section.type === "custom" ? sectionHeadingKey(section.title) : section.type;
    if (section.type === "custom" && key === "summary" && section.visible !== false) {
      summary = [...new Set([summary,section.text].filter(Boolean))].join("\n");
      changed = true;
      continue;
    }
    if (section.type === "custom" && Object.hasOwn(SECTION_TYPES,key)) {
      const {text, ...fields} = section;
      section = {...fields,type:key,title:SECTION_TYPES[key].label};
      if (SECTION_TYPES[key].mode === "text") section.text = text || "";
      else {
        // A legacy free-text block has no trustworthy field assignments. Retain its
        // lines verbatim in a single entry until the user edits them.
        const [first,...rest] = String(text || "").trim().split(/\r?\n/);
        const item = newItem(key), names = SECTION_TYPES[key].fields;
        item[names[0][0]] = first;
        const body = names.find(([, , mode])=>mode==="text" || mode==="bullets") || names[1];
        item[body[0]] = rest.join("\n");
        section.items = first ? [item] : [];
      }
      changed = true;
    }
    if(section.type==="skills"){
      const text=groupedCompetencies(section.text,doc.sourceCv);
      if(text!==section.text){section={...section,text};changed=true;}
    }
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(section);
    sections.push(section);
  }
  const merged = new Map(), removed = new Set(), remap = new Map();
  for (const copies of groups.values()) {
    if (copies.length < 2) continue;
    changed = true;
    const visible = copies.filter(s=>s.visible!==false);
    const included = visible.length ? visible : copies;
    const primary = included[0], combined = {...primary};
    const hidden = copies.flatMap(s=>s.hiddenCopies || []);
    for (const s of copies) {
      if (s !== primary) removed.add(s);
      if (visible.length && s.visible === false) {
        const {hiddenCopies, ...copy} = s;
        hidden.push(copy);
      } else if (s.id !== primary.id) remap.set(s.id,primary.id);
    }
    if (hidden.length) combined.hiddenCopies = hidden;
    if (SECTION_TYPES[primary.type].mode === "items") {
      const seen = new Set();
      combined.items = included.flatMap(s=>s.items || []).filter(item=>{
        const signature = JSON.stringify(SECTION_TYPES[primary.type].fields.map(([name])=>String(item[name] || "").trim()));
        if (seen.has(signature)) return false;
        seen.add(signature);
        return true;
      });
    } else {
      const lines = included.flatMap(s=>primary.type==="skills" ? competencyItems(s.text) : String(s.text || "").split(/\r?\n/));
      const unique = new Map();
      for (const line of lines.map(line=>line.trim()).filter(Boolean)) {
        const id = primary.type==="skills" ? line.toLowerCase() : line;
        if (!unique.has(id)) unique.set(id,line);
      }
      combined.text = [...unique.values()].join("\n");
    }
    merged.set(primary,combined);
  }
  if (!changed) return doc;
  const result = {...doc,summary,sections:sections.filter(s=>!removed.has(s)).map(s=>merged.get(s)||s)};
  if (result.pageBreakBefore && !result.sections.some(s=>s.id===result.pageBreakBefore)) delete result.pageBreakBefore;
  if (result.lengthChanges && remap.size) result.lengthChanges = result.lengthChanges.map(c=>
    remap.has(c.section) ? {...c,section:remap.get(c.section)} : c);
  const tunedPosting=[doc.builtFor,doc.atsJob].find(job=>typeof job==="string" && isAgentTuned(doc,job));
  if (tunedPosting) markAgentTuned(result,tunedPosting);
  return result;
}

// Turns pasted or extracted CV text into the builder's document model. Unknown headings become custom sections.
// Handles text copied from PDFs: letter-spaced headings, missing bullet markers, wrapped lines, and the wide gap
// PDFs leave between a title and its right-aligned dates or tech stack.
const degreeRe = /\b(B\.?Sc|M\.?Sc|B\.?Eng|M\.?Eng|B\.E|M\.E|B\.?Tech|M\.?Tech|Bachelor|Master|MBA|PhD|Diploma|B\.A|M\.A|Abitur)\b/i;
const dateLikeRe=singleDate;
const employmentRoleRe = /\b(engineer|analyst|manager|developer|scientist|specialist|consultant|architect|designer|intern|director|lead|tester|sdet|quality assurance)\b/i;
function roleWithDatedEmployer(title="",metadata=""){
  if(!title || title.length>120 || bulletRe.test(title) || /[.!?:]$/.test(title) || yearRange.test(title) || headingKey(title))return null;
  if(!employmentRoleRe.test(title) && (!/^\p{Lu}[\p{L}\p{M} &/’'-]{2,65}$/u.test(title) ||
    !/^[^|,]+,\s*\S.+\|/u.test(metadata) || universityRe.test(metadata) || degreeRe.test(title)))return null;
  const dateCell=metadata.match(/^(.+?)\s*\|\s*([^|]+)$/u);
  if(!dateCell || bulletRe.test(metadata))return null;
  const dates=standaloneDates(dateCell[2].trim());
  if(!dates)return null;
  const [company,...location]=dateCell[1].split(/,\s+/u).map(part=>part.trim());
  return {title,company,location:location.join(", "),start:dates[1].trim(),end:dates[2].trim()};
}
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
const customHeadingRe = /^(awards|honou?rs|awards and honou?rs|publications|patents|conferences|professional affiliations|community involvement|volunteering|volunteer experience|interests|hobbies|references|referees|achievements|activities|leadership|courses|training|memberships|publikationen|auszeichnungen|ehrenamt|interessen|referenzen)\s*:?$/i;
const universityRe=/\b(?:universit(?:y|ät)|college|hochschule|fachhochschule|institute|polytechnic)\b/i;
function standaloneDates(line=""){
  const range=line.match(yearRange);
  return range?.[0]===line?range:null;
}
function companyAndRole(line){
  const [company,role,...place]=line.split(/,\s+|\s*[:：]\s+/u);
  if(company && role && !employmentRoleRe.test(company) && employmentRoleRe.test(role) && line.length<=120)
    return {company,title:role,location:place.join(", ")};
  return null;
}
function schoolSubject(row,next){
  if(!next || row.right || next.right || !universityRe.test(row.line) || degreeRe.test(row.line) ||
      yearRange.test(row.line) || universityRe.test(next.line) || bulletRe.test(next.line))return null;
  const range=next.line.match(yearRange);
  const degree=next.line.replace(yearRange,"").replace(/[•·|,]\s*$/,"").trim();
  if(!degree || degree.length>90 || /[.!?]$/.test(degree))return null;
  return {school:row.line,degree,start:range?.[1] || "",end:range?.[2] || ""};
}
function startsUnlabelledEducation(row,next){
  const study=schoolSubject(row,next);
  return study && !employmentRoleRe.test(study.degree) && (degreeRe.test(study.degree) ||
    (study.start && /[•·|]/.test(next.line)));
}
function looksLikeOrphanProject(rows,index){
  // Some exporters write an empty employer cell as a leading comma on dated project records.
  const {line}=rows[index];
  if(!/^,\s*\S/.test(line) || !standaloneDates(rows[index+1]?.line) || employmentRoleRe.test(line))return false;
  if(/\b(?:detector|detection|system|platform|dashboard|app|application|website|portal|tool|tracker|assistant|prototype|model|project|projekt|plattform)\b/i.test(line))return true;
  for(let i=index+2;i<rows.length;i++){
    const body=rows[i].line;
    if(headingKey(body) || isProjectKindLine(rows[i]) || yearRange.test(body) || standaloneDates(rows[i+1]?.line))break;
    if(projectStackRe.test(body))return true;
  }
  return false;
}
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
const projectStackRe = /^(?:tech(?:nology)? stack|tech(?:nologies)? used|technologies|tools|technologien|stack)\s*:\s*/i;
function roleTopic(row,next){
  return row && !headingKey(row.line) && !bulletRe.test(row.line) && next && (experienceSubheading(row.line) &&
    (bulletRe.test(next.line) || /^(?:(?:key|main|core) )?(?:responsibilities|contributions|duties|tasks|highlights|achievements|technologies|tools|projects|results):$/iu.test(row.line)));
}
function customHeading(row,next){
  if(customHeadingRe.test(row.line))return true;
  // Keep an unfamiliar, explicitly labelled block. Inline fields and project subheadings stay with their entry.
  if(!row.gapBefore || !next || !/^[\p{Lu}][\p{L} &/-]{1,48}:?$/u.test(row.line) || row.line.split(/\s+/).length>5)return false;
  const heading=row.line.replace(/:$/,"");
  if(/^(?:name|e-?mail|phone|mobile|address|location|role|project|description|(?:key )?responsibilities|results?|impact|degree|school|issuer|kontakt|adresse|telefon|programming(?: languages)?|frameworks|databases|tools|technologies|platforms|methods)$/i.test(heading) ||
      projectHighlightsRe.test(row.line) || projectStackRe.test(row.line))return false;
  return row.line.endsWith(":") || (next.gapBefore && bulletRe.test(next.line) && heading===heading.toUpperCase());
}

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
  if (projectStackRe.test(row.line)) return row.line.replace(projectStackRe,"").replace(/,(?=\p{L})/gu,", ");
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
    if(!line){
      if(item && row.links?.length)append("link",row.links.join(" | ")," | ");
      continue;
    }
    if(row.links?.length && (!item || row.gapBefore && !/[.!?]$/.test(line) && !bulletRe.test(line))){
      start({name:line,link:row.links.join(" | ")});continue;
    }
    if(item && row.links?.length)append("link",row.links.join(" | ")," | ");
    if(standaloneDates(line) && item && !item.date){item.date=line;continue;}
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
    if(standaloneDates(next?.line) && line.length<=120 && !/[.!?:]$/.test(line)){
      const name=line.replace(/^,\s*/,"");
      if(phase==="title"){item.name=name;phase="description";}
      else start({name});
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
    } else if (item.description && /[.!?]$/.test(item.description) && /^(?:built|designed|developed|implemented|created|architected|deployed|integrated|automated|led|reduced|improved)\b/i.test(line)) {
      phase = "highlights";
      append("bullets",line,"\n");
    } else {
      append("description",line," ");
    }
  }
  return items.filter(project => project.name || project.bullets || project.description);
}
const levelRe = /\b(?:[ABC][12]|native|fluent|basic|intermediate|advanced|proficient|professional|mother tongue|muttersprache|IELTS|TOEFL|Goethe|TestDaF|DELF|DALF)\b/i;
const languageLevelStart=/^(?:(?:CEFR\s*)?[ABC][12]\b|native\b|mother tongue\b|muttersprache\b|fluent\b|professional\b|basic\b|intermediate\b|advanced\b|proficient\b|IELTS\b|TOEFL\b|Goethe\b|TestDaF\b|DELF\b|DALF\b|[1-5]\/5$)/iu;
const normalizeCeFr=value=>value.replace(/\b([ABC])\s+([12])\b/gi,(_,letter,digit)=>letter.toUpperCase()+digit);
const splitLanguageNames=value=>value.split(/\s*(?:[,;|•·/]|(?:\band\b|\bund\b))\s*/iu).map(part=>part.trim()).filter(Boolean);
const languageFields=/\s+[–—-]\s+|:\s*/;
function importedLanguages(rows){
  const items=[];
  let uncertain=false;
  function add(name,level=""){
    for(const entry of splitLanguageNames(name)){
      if(languageLevelStart.test(entry)){uncertain=true;continue;}
      if(/^(?:language|level|proficiency|sprache|niveau)$/i.test(entry))continue;
      if(!/^[\p{L}\p{M}][\p{L}\p{M} .’'()-]{1,60}$/u.test(entry))continue;
      const normalized=level.replace(/^(?:mother tongue|muttersprache)(?=$|\s*\()/iu,"Native");
      items.push({...newItem("languages"),name:entry,level:normalized});
      if(!normalized)uncertain=true;
    }
  }
  for(const {line,left,right} of rows){
    const row=normalizeCeFr(line.replace(bulletRe,""));
    if(left && right && languageLevelStart.test(normalizeCeFr(right))){add(left,normalizeCeFr(right));continue;}
    if(left && right && !levelRe.test(row) && !languageFields.test(row)){
      add(left); add(right);continue;
    }
    if(languageLevelStart.test(row)){uncertain=true;continue;}
    const grouped=row.split(languageFields);
    if(grouped.length===2 && !levelRe.test(grouped[0]) && languageLevelStart.test(grouped[1]) &&
      !/[;|•·,]\s*[\p{L}]+\s*(?:[–—-]|\()/u.test(grouped[1])){
      add(grouped[0],grouped[1]);continue;
    }
    const parts=row.split(/\s*(?:[;|•·]|,(?!\s*(?:continuously|currently|still|improving|learning|working toward|in progress|in Wort und Schrift)\b))\s*(?![^()]*\))/iu);
    for(const part of parts.filter(Boolean)){
      const bracket=part.match(/^(.+?)\s*\(([^()]+)\)$/);
      if(bracket && !levelRe.test(bracket[1]) && languageLevelStart.test(bracket[2])){add(bracket[1],bracket[2]);continue;}
      const split=part.split(languageFields);
      if(split.length>1){add(split[0],languageLevelStart.test(split[1])?split[1]:"");continue;}
      const trailing=[...part.matchAll(/\s+/g)].find(match=>languageLevelStart.test(part.slice(match.index+match[0].length)));
      if(trailing)add(part.slice(0,trailing.index),part.slice(trailing.index).trim());
      else add(part);
    }
  }
  return {items,uncertain};
}

// Keep candidate content and meaningful punctuation (C++, .NET, version numbers and links).
const cvEntities={apos:"'",amp:"&",quot:'"',lt:"<",gt:">",nbsp:" "};
export function decodeCvEntities(text){
  return String(text || "").replace(/&(?:([a-z]+)|#(?:(\d+)|x([0-9a-f]+)));/gi,(entity,name,decimal,hex)=>{
    if(name)return Object.hasOwn(cvEntities,name.toLowerCase())?cvEntities[name.toLowerCase()]:entity;
    const point=hex?Number.parseInt(hex,16):Number(decimal);
    if(point===160)return " ";
    return point>0 && point<=0x10ffff && !(point>=0xd800 && point<=0xdfff)?String.fromCodePoint(point):entity;
  });
}
export function cleanCvText(text) {
  let omitted=false;
  const decoded=decodeCvEntities(text).replace(cvUrlPattern,url=>{
    if(!privateCvLink(url.replace(/[.,;!)]+$/,"")))return url;
    omitted=true;
    return "";
  });
  const source=decoded.replace(/^[ \t]*Link target:[ \t]*$/gim,"").replace(/^[\t ]*(?:[\uf0b7\uf0a7\uf076](?=[\t ]|\p{L})|\ufffd(?=[\t ]+\p{L}))/gmu,"• ").replace(/\u00a0/g," ").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u00ad\u200b\ufeff\ufffd\p{Co}]/gu,"")
    .replace(/^[\t ]*(?:[:;,|•·][\t ]*){2,}(?=\p{L})/gmu,"");
  const targets=new Set(Array.from(source.matchAll(/^Link target:\s*(https?:\/\/\S+)[ \t]*$/gim),m=>m[1]));
  const rows = source.replace(/((?:https?:\/\/|www\.)[^\s<>|]+)[ \t]*\r?\n[ \t]*([A-Za-z0-9._~%/?#&=+-]+)(?=\s|$)/gi,
    (original,left,right)=>targets.has(left+right) || (/[-/]$/.test(left) && /^[a-z0-9][\w%-]*[-\d][\w%-]*\/$/.test(right)) ? left+right : original).split(/\r?\n/);
  const publisher = rows.some(l=>/^\s*(?:(?:www\.)?enhancv\.com\s+powered by|powered by\s+(?:www\.)?enhancv\.com|(?:www\.)?enhancv\.com)\s*$/i.test(l));
  const cleaned=rows.filter(l => !l.trim() || (
    /[\p{L}\p{N}]/u.test(l) && !/^\s*(?:(?:page|seite)\s+)?\d{1,2}(?:\s*(?:\/|of|von)\s*\d{1,2})?\s*$/i.test(l) &&
    !/^\s*[\p{L}][\p{L}\p{M} .’'-]{0,80}\s+[-–—|]\s+(?:page|seite)\s+\d+\s*(?:of|von|\/)\s*\d+\s*$/iu.test(l) &&
    !/^\s*(?:(?:www\.)?enhancv\.com\s+powered by|powered by\s+(?:www\.)?enhancv\.com|Link target:\s*https?:\/\/(?:www\.)?enhancv\.com\/resume\/?)\s*$/i.test(l) &&
    !(publisher && /^\s*(?:powered by|www\.enhancv\.com)\s*$/i.test(l))
  )).map(l => l.split(/(https?:\/\/\S+)/i).map((part,i) => i%2 ? part : part
    .replace(/[ \t]+([,.;!?])/g,"$1").replace(/:\s*,\s*/g,": ")
    .replace(/(\([A-Z][A-Z0-9]{1,9}\))\s+\1/g,"$1")
    .replace(/(\p{Ll})\.{2}(?=\p{Lu})/gu,"$1. ")
    .replace(/(\p{Ll})(ETL)\b/gu,"$1 $2")).join("")).join("\n").replace(/\n{3,}/g,"\n\n").trim();
  return omitted && !cleaned.includes(privateCvMarker)?[cleaned,privateCvMarker].filter(Boolean).join("\n"):cleaned;
}

// OCR and text layers can introduce spaces between individual letters or
// small clusters. Try existing heading rules, including the language packs,
// only at breaks the text actually contains. Never join arbitrary body prose.
function recoverSplitHeading(value){
  const line=value.replace(/[:：–—\s-]+$/gu,"");
  if(headingKey(line))return line;
  if(/^anguages?$/iu.test(line))return "Languages";
  if(line.length>86 || !/^[\p{L}\p{M}&\s]+$/u.test(line))return "";
  const parts=line.split(/\s+/u);
  if(parts.length<2 || !parts.some(part=>part.length<4) && line!==line.toUpperCase())return "";
  const compact=parts.join("");
  if(compact.length>40)return "";
  if(headingKey(compact))return compact;
  // A tracked heading normally has only one true word boundary.
  let start=0;
  for(const piece of parts.slice(0,-1)){
    start+=piece.length;
    const candidate=compact.slice(0,start)+" "+compact.slice(start);
    if(headingKey(candidate))return candidate;
  }
  return "";
}
// Distinguish top-level section titles from the date, contact and text cells
// beside them before assigning line numbers for either local or AI mapping.
function splitCvLines(text){
  let active="";
  const result=[];
  for(const raw of String(text || "").split(/\r?\n/)){
    const line=raw.replace(/ /g," ").replace(/\*\*([^*]+)\*\*/g,"$1").trim();
    if(line===privateCvMarker || /^\d{1,2}$/.test(line))continue;
    if(!line){result.push("");continue;}
    const range=line.match(yearRange);
    const prefix=range && range.index>0?line.slice(0,range.index).replace(/[|·\s]+$/gu,""):line;
    const title=recoverSplitHeading(prefix);
    if(title && (!range || line.endsWith(range[0]))){
      active=headingKey(title);
      result.push(title);
      if(range)result.push(range[0]);
      continue;
    }
    const inline=line.match(/^([^:：]{2,50})\s*[:：]\s*(\S.*)$/u);
    const key=inline && headingKey(inline[1]);
    const technicalList=key==="languages" && active==="skills" && !levelRe.test(inline[2]) &&
      (/[#+]|\b[A-Z]{2,}\b/u.test(inline[2]) || /\b(?:python|ruby|java|javascript|php|scala|golang|rust|typescript|swift|kotlin)\b/iu.test(inline[2]));
    if(key && !technicalList){
      active=key;
      result.push(inline[1],inline[2]);
      continue;
    }
    const cells=line.split(/\s{3,}|\t+/u);
    if(!active && cells.length>1 && cells.some(cell=>/@|^(?:phone|mobile|tel|e-?mail|address)\s*:/iu.test(cell)) &&
        cells.some(cell=>/^[\p{L}\p{M} ’'-]{3,76}$/u.test(cell) && /\s/u.test(cell))){
      result.push(...cells);
      continue;
    }
    result.push(line);
  }
  return result;
}
function cvRows(text) {
  const rows=splitCvLines(text)
    // Blank lines are dropped, but the row after one is marked gapBefore: a paragraph gap in the source.
    .reduce((state, l) => {
      if (!l.trim()) {
        state.gap = state.rows.length > 0;
        return state;
      }
      const original=l.trim();
      const listSeparators=original.match(/(?<=\p{L})[ \t]+[lI][ \t]+(?=\p{L})/gu) || [];
      const listText=listSeparators.length>=2 || /^(?:tools|skills|technologies|tech stack|competencies)\s*:/i.test(original)?
        original.replace(/(?<=\p{L})[ \t]+[lI][ \t]+(?=\p{L})/gu," · "):original;
      const links=Array.from(original.matchAll(cvUrlPattern),m=>m[0].replace(/[.,;!)]+$/,"")).filter(value=>cvLink(value) && !privateCvLink(value));
      let trimmed=listText.replace(cvUrlPattern,"").replace(/(?:^|\s)[|·•](?:\s*[|·•])*\s*$/u,"").trim();
      // A one-word label attached to a profile URL isn't a candidate name.
      if(links.some(link=>headerProfile(link,original)) && /^[\p{L}\p{M}._-]{1,24}:?$/u.test(trimmed))trimmed="";
      const gap = trimmed.match(/^(.*?\S)\s{3,}(\S.*)$/);
      state.rows.push({
        original,links,
        line: trimmed.replace(/\s+/g, " ").replace(/\s+([,.;:!?)])/g, "$1").replace(/\(\s+/g, "("),
        left: gap ? gap[1].replace(/\s+/g, " ") : null,
        right: gap ? gap[2].replace(/\s+/g, " ") : null,
        parts: trimmed.split(/\s{3,}/).map(part => part.replace(/\s+/g, " ").trim()).filter(Boolean),
        gapBefore: state.gap,
      });
      state.gap = false;
      return state;
    }, {rows: [], gap: false}).rows;
  // Two credentials can share a baseline and both wrap on the next one.
  // Rebuild these cells before numbering lines for the model or the local parser.
  const ordered=[];
  let section;
  for(let i=0;i<rows.length;i++){
    const row=rows[i],next=rows[i+1];
    section=headingKey(row.line)||section;
    if(section==="certifications" && row.parts.length===2 && next?.parts.length===2 && !next.gapBefore &&
       /\b(?:certif\w*|credential|belt|zertifik\w*)\b/i.test(row.right) &&
       (/\b(?:and|of|in|und|für)\s*$/i.test(row.left) || /^\(/.test(next.right))){
      for(const field of ["left","right"]){
        const line=row[field]+" "+next[field];
        ordered.push({line,parts:[line],left:null,right:null,gapBefore:true});
      }
      i++;
    }else ordered.push(row);
  }
  return ordered;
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
      type==="skills" && /^[^:|]{1,60}:\s+\S/u.test(row.line) ||
      isProjectKindLine(row) || projectHighlightsRe.test(row.line) ||
      (type === "projects" && (projectTitle(row) || projectStackRe.test(row.line))) ||
      // a short line followed by a dated line is a job title, not the end of a sentence
      (row.line.length < 60 && next && yearRange.test(next.line)) || (type==="experience" && roleWithDatedEmployer(row.line,next?.line));
    // Only inside a marked bullet: without markers, separate bullets that lack full stops would look wrapped.
    const ranToMargin = marked && (bulletRe.test(prev?.line || "") ||
      (type==="experience" && prev?.line.length>=80 && !prev.right && !yearRange.test(prev.line))) &&
      lastPhysical.length >= Math.max(60, widest * 0.8) && !/[.!?:]$/.test(lastPhysical);
    const followsRoleDates=type==="experience" && roleWithDatedEmployer(out.at(-2)?.line,prev?.line);
    const continues = prev && !startsNewItem && !standaloneDates(prev.line) && !followsRoleDates && (
      /^[a-z]/.test(row.line) || openBracket || ranToMargin ||
      (!marked && ["experience","projects"].includes(type) && lastPhysical.length>85 &&
        /\b(?:with|and|using|via|in|to|the|of|for)\s*$/i.test(prev.line)) ||
      (type === "skills" && !prev.right && !row.right && (/:$/.test(prev.line) || (lastPhysical.length > 65 && row.line.split(" ").length < 4))) ||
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

const negatedSkill=/\b(?:no experience|never used|not familiar|without experience|have not|would like to|interested in learning|keine erfahrung|nicht verwendet)\b/i;
const unsuitableAtsEvidence=line=>negatedSkill.test(line) || atsLearningGoal(line);
export function importLines(text){
  return cvRows(cleanCvText(text).replace(/^Link target: (https?:\/\/[^\s]+)[ \t]*$/gim,"")).map(row=>row.line);
}
// Materialize template fields from source coordinates, never from model-authored prose.
// An incomplete or conflicting map falls back for that block alone.
function mappedImportSection(block,entries){
  if(!Array.isArray(entries) || !block.rows.length || !Object.hasOwn(SECTION_TYPES,block.key))return null;
  const rows=new Map(block.rows.map(row=>[row.index,row.line]));
  const covered=new Map(block.rows.map(row=>[row.index,new Uint8Array(row.line.length)]));
  const section=newSection(block.key,block.key==="custom"?block.title:undefined);
  const definition=SECTION_TYPES[block.key], allowed=new Set(definition.fields?.map(([key])=>key)||["text"]);
  for(const entry of entries){
    if(entry?.type!==block.key || !Array.isArray(entry.fields) || !entry.fields.some(f=>rows.has(f?.first)))continue;
    const item=section.items?newItem(block.key):section;
    for(const field of entry.fields){
      if(!field || !allowed.has(field.key) || !Number.isInteger(field.first) || !Number.isInteger(field.last) ||
        !rows.has(field.first) || !rows.has(field.last) || field.last<field.first || typeof field.quote!=="string" ||
        (field.quote && field.first!==field.last))return null;
      const parts=[];
      for(let i=field.first;i<=field.last;i++){
        const line=rows.get(i);
        if(!line)return null;
        const value=field.quote || line;
        const start=line.indexOf(value), end=start+value.length, mask=covered.get(i);
        if(start<0 || mask.subarray(start,end).some(Boolean))return null;
        mask.fill(1,start,end);
        parts.push(value.replace(bulletRe,"").trim());
      }
      // A range spanning multiple skill rows is a list, not a wrapped paragraph.
      const value=parts.join(block.key==="skills"?"\n":" ").trim();
      if(!value)continue;
      if(item[field.key] && !["bullets","details","description","text"].includes(field.key))return null;
      item[field.key]=[item[field.key],value].filter(Boolean).join("\n");
    }
    if(section.items)section.items.push(item);
  }
  for(const [index,line] of rows){
    const mask=covered.get(index);
    const unused=line.replace(/./g,(character,pos)=>mask[pos]?" ":character);
    if(/[\p{L}\p{N}+#%]/u.test(unused.replace(/\b(?:to|bis)\b/gi,"")))return null;
  }
  return section.items?.length || section.text ? section : null;
}
export function parseCv(text, plan) {
  const targets = [];
  const content = cleanCvText(text).replace(/^Link target: (https?:\/\/[^\s]+)[ \t]*$/gim,(_,url) => {
    targets.push(url);
    return "";
  });
  const rows = cvRows(content);
  const lines = rows.map((row,index)=>{row.index=index;return row.line;});
  const starts=new Map();
  const explicitRoleRows=new Set(),protectedRows=new Set();
  // Retain high-confidence local boundaries even when the optional model
  // incorrectly marks individual skills, titles or date cells as new sections.
  if(plan?.blocks?.length){
    for(let i=0;i<rows.length;i++){
      const key=headingKey(rows[i].line) || (/^(?:publications|patents|publikationen|patente)\s*:?$/iu.test(rows[i].line)?"citations":null);
      if(!key)continue;
      let end=i+1;
      while(end<rows.length && !headingKey(rows[end].line) && !customHeadingRe.test(rows[end].line))end++;
      const body=rows.slice(i+1,end);
      if(key==="citations")protectedRows.add(i);
      if(key==="citations" || groupedEntries(key,body) || key==="skills" && skillColumns(body)){
        for(const row of body)protectedRows.add(row.index);
      }
      if(key==="experience"){
        if(standaloneDates(body[0]?.line) && body[1])protectedRows.add(body[1].index);
        for(const [j,row] of body.entries()){
          if(roleTopic(row,body[j+1])){
            protectedRows.add(row.index);protectedRows.add(body[j+1].index);
          }
        }
      }
      if(key==="skills")for(const row of body)if(/^[^:|]{1,60}:\s+\S/u.test(row.line))protectedRows.add(row.index);
    }
  }
  for(let i=0;i<lines.length-1;i++)if(roleWithDatedEmployer(lines[i],lines[i+1])){
    explicitRoleRows.add(i);explicitRoleRows.add(i+1);
  }
  for(const entry of Array.isArray(plan?.blocks)?plan.blocks:[]){
    if(!entry || !Number.isInteger(entry.line) || !lines[entry.line] ||
       protectedRows.has(entry.line) || explicitRoleRows.has(entry.line) || !(entry.type==="summary" || Object.hasOwn(SECTION_TYPES,entry.type)))continue;
    const line=lines[entry.line];
    if(headingKey(line) || standaloneDates(line) || roleTopic(rows[entry.line],rows[entry.line+1]) ||
      (entry.heading && bulletRe.test(line)) || line.includes("@") || /^https?:/i.test(line) ||
      (entry.line<8 && applicationMarker.test(line)))continue;
    if(entry.heading && entry.type==="custom" && (line.length>64 || line.split(/\s+/).length>7 || /[.!?]$/.test(line)))continue;
    if(/^(?:key highlights|tech used|technologies|responsibilities|tech stack)\s*:?$/i.test(line))continue;
    const mappedContent=Array.isArray(plan?.entries) && plan.entries.some(e=>Array.isArray(e?.fields) &&
      e.fields.some(f=>f && f.first<=entry.line && f.last>=entry.line));
    starts.set(entry.line,{type:entry.type,heading:!mappedContent && entry.heading===true && line.length<=64 &&
      line.split(/\s+/).length<=7 && !/[.!?\d|@]/.test(line)});
  }
  const excerpt=ref=>ref && Number.isInteger(ref.line) && typeof ref.text==="string" && ref.text.trim() &&
    lines[ref.line]?.includes(ref.text.trim()) ? ref.text.trim() : "";
  const doc = emptyResume();
  if (!lines.length) return doc;
  const firstHeading = rows.findIndex((row,index) => starts.has(index) || headingKey(row.line) || customHeading(row,rows[index+1]) || isProjectKindLine(row) || isDatedRole(row.line) ||
    (companyAndRole(row.line) && standaloneDates(rows[index+1]?.line)) || looksLikeOrphanProject(rows,index) || startsUnlabelledEducation(row,rows[index+1]) ||
    isCompanyBeforeRole(row.line,rows[index + 1]?.line) || roleWithDatedEmployer(row.line,rows[index+1]?.line));
  // When the CV starts directly with a heading there is no header block (no name or contact lines).
  const header = firstHeading >= 0 ? lines.slice(0, firstHeading) : lines.slice(0, Math.min(lines.length, 8));
  const headerText = header.join(" ");
  // Document labels ("RESUME", "Curriculum Vitae", "Lebenslauf") and section headings are never the name or the title.
  const label = l => /^(?:curriculum\s+vitae|resume|résumé|cv|lebenslauf|bio-?data|personal\s+(?:details|profile)|contact(?:\s+details)?|linkedin|github|portfolio|website|xing)$/i.test(l.replace(/[:.]+$/, "").trim()) ||
    /^(?:name|phone|mobile|tel(?:ephone)?|telefon|e-?mail|address|adresse|location)\s*:\s*(?:n\/a|none|[-–])?$/i.test(l) || Boolean(headingKey(l));
  const plain = l => /\p{L}{2}/u.test(l) && !/^(?:in|gh)$/i.test(l) && !/[@\d|·•/:]/.test(l) && !label(l) && !previousApplicationLine(l) && !/^(?:https?:|www\.)/i.test(l);
  const named=header.find(l=>/^(?:full name|name|vollständiger name)\s*:/i.test(l) && plain(l.slice(l.indexOf(":")+1).trim()));
  doc.personal.name = named?named.slice(named.indexOf(":")+1).trim():header.find(l => plain(l) && l.split(" ").length <= 5 && !employmentRoleRe.test(l) && !l.includes(",")) || "";
  const titleLine = header.find(l => l !== doc.personal.name && plain(l) && l.split(" ").length <= 8 && (!l.includes(",") || employmentRoleRe.test(l)) && !cvContactLocation(l,[],{unlisted:false}) && !/\b(?:street|straße|strasse|road|nagar|apartment)\b/i.test(l));
  const pipeHeadline = header.find(line => line.includes("|") && !/[@+\d]|https?:|linkedin|github/i.test(line) && line !== doc.personal.name && !previousApplicationLine(line));
  doc.personal.headline = pipeHeadline || titleLine || "";
  for(const line of header){
    const split=line.match(/^([\p{Lu}][\p{L}’'-]+(?:\s+[\p{Lu}][\p{L}’'-]+){1,4}?)\s+((?:Software|Quality Assurance|QA|Data|Product|Mechanical|Electrical|Senior|Junior)\b.*\b(?:Engineer|Analyst|Developer|Tester|Manager)\b.*)$/u);
    if(split && !previousApplicationLine(line) && (!doc.personal.name || doc.personal.name===line)){
      doc.personal.name=split[1];
      doc.personal.headline=split[2].replace(/\s+[-–—]\s+/g," ");
      break;
    }
  }
  doc.personal.headline=doc.personal.headline.replace(/\s+[-–—]\s+(?=(?:Engineer|Tester|Developer)\b)/i," ");
  // Two-column PDFs can list the side column before the name. When nothing above the first heading looks like a
  // name, use the short lines just above the email line, and keep those header lines out of the sections.
  const misplacedHeader = new Set();
  const referenceAt=lines.findIndex(l=>/^(?:references|referees|referenzen)\s*:?$/i.test(l));
  const candidateLines=referenceAt<0?lines:lines.slice(0,referenceAt);
  const mailbox=/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
  const contactLine=candidateLines.find((line,i)=>mailbox.test(line) &&
    (i<header.length || /^(?:(?:e-?mail|contact|kontakt)\s*:\s*)?[\w.+-]+@/i.test(line) || /[•|·]/.test(line)));
  if (!doc.personal.name) {
    const emailRow = candidateLines.indexOf(contactLine);
    const nearby = emailRow > 0 ? lines.slice(Math.max(0, emailRow - 3), emailRow)
      .filter(l => !/[@\d|·•]/.test(l) && l.split(" ").length <= 6 && !label(l) && !bulletRe.test(l)) : [];
    if(nearby.length && employmentRoleRe.test(nearby[0]))nearby.shift();
    if (nearby.length) {
      doc.personal.name = nearby[0];
      if (!doc.personal.headline && nearby[1]) doc.personal.headline = nearby[1];
      for (const l of nearby) misplacedHeader.add(l);
      for (let i = emailRow; i < Math.min(lines.length, emailRow + 3); i++) {
        if (/@|linkedin\.com|github\.com|\+?\d[\d ().-]{7,}\d/.test(lines[i]) && !headingKey(lines[i])) misplacedHeader.add(lines[i]);
      }
    }
  }
  doc.personal.email = contactLine?.match(mailbox)?.[0] || "";
  for(const field of ["name","headline"]){
    const value=excerpt(plan?.[field]);
    const index=plan?.[field]?.line;
    if(value && index<candidateLines.length && (index<header.length || misplacedHeader.has(lines[index])) &&
       (field!=="headline" || !cvContactLocation(value,[],{unlisted:false})) &&
       value.length<=100 && !/@|https?:/i.test(value) && !label(value) && !previousApplicationLine(lines[index]))doc.personal[field]=value;
  }
  const phoneCells=[...rows.slice(0,header.length).flatMap(r=>r.parts),
    ...candidateLines.filter(l=>/^(?:\+|(?:tel|phone|mobile|mobil)\b)/i.test(l))];
  for (const cell of phoneCells) {
    const phone=cell.replace(/(?:https?:\/\/|www\.)\S+|\S+@\S+/gi,"").match(/(?:\+?\d|\(\d{3}\))[\d ().-]{6,}\d/)?.[0].trim();
    if (phone && !yearRange.test(phone) && phone.replace(/\D/g,"").length>=8) {doc.personal.phone=phone;break;}
  }
  const candidates=[];
  const associate=(value,line)=>{if(headerProfile(value,line))candidates.push(value);};
  const emailIndex=lines.indexOf(contactLine);
  for(const [index,row] of rows.entries()){
    if(index>=header.length && !misplacedHeader.has(row.line) &&
       !(emailIndex>=0 && Math.abs(index-emailIndex)<=3 && (firstHeading<0 || emailIndex>=firstHeading) &&
         !rows.slice(Math.min(index,emailIndex),Math.max(index,emailIndex)+1).some(item=>headingKey(item.line) || isDatedRole(item.line) || bulletRe.test(item.line))))continue;
    for(const url of row.links)associate(url,row.original);
    const website=row.original.match(/(?:^|[|·•])\s*(?:(?:personal\s+)?website|portfolio|homepage|personal site)\s*[:：]\s*([^\s|·•]+)/i);
    if(website)associate(website[1],row.original);
  }
  // Old extracts can contain an unpositioned annotation. Require a visible header reference.
  for(const url of targets){
    if(candidates.includes(url) || headerText.includes(url) ||
       (/\b(?:linkedin|github|gitlab|xing|portfolio)\b/i.test(headerText) && headerProfile(url,headerText)))associate(url,headerText);
  }
  const linkKey=value=>cvLink(value).url.href.replace(/\/$/,"").replace(/^https?:\/\/(?:www\.)?/i,"");
  doc.personal.links=[...new Map(candidates.map(value=>[linkKey(value),value])).values()]
    .sort((a,b)=>Number(/linkedin\.com\/in\//i.test(b))-Number(/linkedin\.com\/in\//i.test(a))).slice(0,3).join(" | ");
  if(content.includes(privateCvMarker))doc.importWarnings=[PRIVATE_CV_LINK_WARNING];
  const blocks = [];
  let current = null;
  const contentRows = rows.slice(firstHeading >= 0 ? firstHeading : header.length);
  for (const [index,row] of contentRows.entries()) {
    const line = row.line;
    if (misplacedHeader.has(line)) continue;
    const topic=current?.key==="experience" && roleTopic(row,contentRows[index+1]);
    const key = !topic && headingKey(line);
    if (key) { current = {key, title: line.replace(/:$/, ""), rows: []}; blocks.push(current); continue; }
    const assigned=starts.get(lines.length-contentRows.length+index);
    if(assigned){
      current={key:assigned.type,title:assigned.heading?line.replace(/:$/,""):assigned.type==="custom"?"Additional details":SECTION_TYPES[assigned.type]?.label||"Summary",rows:[]};
      blocks.push(current);
      if(!assigned.heading)current.rows.push(row);
      continue;
    }
    // Sample layouts sometimes omit the section label entirely. Their metadata starts a Projects block.
    const following=contentRows[index+1];
    if(current?.key!=="education" && startsUnlabelledEducation(row,following)){
      current={key:"education",title:"Education",rows:[]};
      blocks.push(current);
    }else if((!current || ["experience","summary"].includes(current.key)) && looksLikeOrphanProject(contentRows,index)){
      current={key:"projects",title:"Projects",rows:[],inferred:true};
      blocks.push(current);
    } else if (isProjectKindLine(row) && current?.key !== "projects") {
      current = {key:"projects",title:"Projects",rows:[]};
      blocks.push(current);
    } else if (current?.key !== "experience" && (isDatedRole(line) || isCompanyBeforeRole(line,following?.line) || roleWithDatedEmployer(line,following?.line) ||
        ((!current || current.key==="summary" || current.inferred) && standaloneDates(following?.line) && (companyAndRole(line) || employmentRoleRe.test(line))))) {
      current = {key:"experience",title:"Experience",rows:[]};
      blocks.push(current);
    }
    if (!current) { current = {key: "summary", title: "", rows: []}; blocks.push(current); }
    // Only known extra headings start a custom section; other uppercase lines (such as project titles) are content.
    if (!topic && (customHeadingRe.test(line) || ((!["projects","experience"].includes(current.key) || line.endsWith(":")) && customHeading(row,following)))) {
      const title=line.replace(/:$/, "");
      current = {key: "custom", title: title===title.toUpperCase()?title.charAt(0)+title.slice(1).toLowerCase():title, rows: []};
      blocks.push(current);
      continue;
    }
    if(line || (current.key==="projects" && row.links?.length))current.rows.push(row);
  }

  const sections = [];
  const consumedSkills=new Set();
  for (const block of blocks) {
    const categories=block.key==="skills" && skillColumns(block.rows);
    if(categories){
      for(const row of block.rows)consumedSkills.add(row.index);
      sections.push({...newSection("skills"),text:categories.join("\n")});
      continue;
    }
    const grouped=groupedEntries(block.key,block.rows);
    if(grouped){
      sections.push({...newSection(block.key),items:grouped.items.map(fields=>({...newItem(block.key),...fields}))});
      continue;
    }
    const explicitRoles=block.key==="experience" && block.rows.some(row=>explicitRoleRows.has(row.index) || experienceSubheading(row.line));
    const datedRoles=block.key==="experience" && block.rows.filter(row=>isDatedRole(row.line)).length;
    const mapped=explicitRoles || datedRoles>1 || block.key==="experience" && standaloneDates(block.rows[0]?.line) || block.key==="languages" || block.rows.some(row=>row.links?.length)?null:mappedImportSection(block,plan?.entries);
    if(mapped){sections.push(mapped);continue;}
    const body = unwrapRows(block.rows,block.key);
    const marked = body.some(r => bulletRe.test(r.line));
    const plain = body.map(r => r.line.replace(bulletRe, "")).filter(Boolean);
    if (block.key === "summary") {
      doc.summary = [doc.summary, body.map(r => r.line.replace(bulletRe, "• ")).join("\n")].filter(Boolean).join("\n");
    } else if (block.key === "skills") {
      const skills=plain.flatMap(line=>line.replace(/(?<=\p{L})[ \t]+[lI][ \t]+(?=\p{L})/gu," · ").split(/\s*[•·]\s*/)).filter(Boolean);
      sections.push({...newSection("skills"), text: skills.join("\n")});
    } else if (block.key === "languages") {
      const {items,uncertain}=importedLanguages(block.rows);
      if(uncertain && !doc.importWarnings?.includes("Check language levels"))doc.importWarnings=[...(doc.importWarnings || []),"Check language levels"];
      sections.push({...newSection("languages"),items});
    } else if (block.key === "certifications") {
      const items = [];
      for (const row of body) {
        const line = row.line.replace(bulletRe, "");
        const last = items[items.length - 1];
        if (row.right && dateLikeRe.test(row.right)) {
          items.push({...newItem("certifications"), name: row.left, date: row.right});
        } else if (row.right) {
          items.push({...newItem("certifications"), name:row.left, issuer:row.right});
        } else if (!marked && last && !last.issuer && (/^(?:issued by|credential id|issuer)\b/i.test(line) || (!row.gapBefore && line.split(" ").length <= 2 && !/certifi/i.test(line)))) {
          last.issuer = line;
        } else {
          // "Name (Nov 2026, Credential ID ...)" keeps the bracketed details separate from the name.
          const bracket = line.match(/^(.*\S)\s*\(([^()]+)\)\s*$/);
          items.push(bracket ? {...newItem("certifications"), name: bracket[1], issuer: bracket[2]} : {...newItem("certifications"), name: line});
        }
      }
      sections.push({...newSection("certifications"), items});
    } else if (block.key === "custom" || block.key==="achievements") {
      sections.push({...newSection(block.key, block.title), text: plain.join("\n")});
    } else if (block.key === "projects") {
      sections.push({...newSection("projects"),items:parseProjects(body)});
    } else if (block.key === "experience" || block.key === "education") {
      const type = block.key;
      const items = [];
      let item = null;
      for (let index = 0; index < body.length; index++) {
        const row = body[index];
        const line = row.line;
        const following = body[index + 1];
        // A date on the section baseline belongs to the first work entry.
        if(type==="experience" && standaloneDates(line) && following && !bulletRe.test(following.line) &&
          !yearRange.test(following.line) && !item){
          const dates=standaloneDates(line);
          const parts=following.line.split(/\s*[:：]\s*|\s+[|·]\s+|,\s+/u);
          const role=companyAndRole(following.line) || (parts.length>1 && employmentRoleRe.test(parts[0])?
            {title:parts[0],company:parts[1],location:parts.slice(2).join(", ")}:{title:following.line});
          item={...newItem(type),...role,start:dates[1],end:dates[2]};
          items.push(item);index++;continue;
        }
        const paired=type==="experience" && roleWithDatedEmployer(line,following?.line);
        if(paired){
          item={...newItem(type),...paired};items.push(item);index++;continue;
        }
        if (following?.right && row.left && !bulletRe.test(line)) {
          const range = following.right.match(yearRange);
          const dates = range && range[0]===following.right ? {start:range[1],end:range[2]} :
            dateLikeRe.test(following.right) ? {start:following.right,end:""} : null;
          const degree = type === "education" && degreeRe.test(row.left);
          const employer = type === "experience" && employmentRoleRe.test(following.left) && !employmentRoleRe.test(row.left);
          if (dates && (degree || employer)) {
            item = {...newItem(type), location:row.right, ...dates, ...(degree ?
              {degree:row.left,school:following.left} : {company:row.left,title:following.left})};
            items.push(item);
            index++;
            continue;
          }
        }
        if (bulletRe.test(line)) {
          if (!item) { item = {...newItem(type)}; items.push(item); }
          const field = type === "education" ? "details" : "bullets";
          item[field] = [item[field], line.replace(bulletRe, "")].filter(Boolean).join("\n");
          continue;
        }
        const range = line.match(yearRange);
        const dates = range ? {start: range[1].trim(), end: range[2].trim()} : null;
        const clean = line.replace(yearRange, "").replace(/[|·•,]\s*$/, "").replace(/^,\s*/,"").trim();
        // A line holding only dates belongs to the entry above it ("Data Engineer, Acme" then "03/2022 – Present").
        if (dates && !clean && item && !item.start) { Object.assign(item, dates); continue; }
        if (type === "education") {
          // School-first exports often give only a subject, with no degree designation or end date.
          const study=schoolSubject(row,following);
          if(study && !(item?.degree && !item.school)){
            item={...newItem(type),...study};
            items.push(item);
            index++;
            continue;
          }
          const isDegree = degreeRe.test(clean);
          if (!item || dates || (isDegree && item.degree)) { item = {...newItem(type)}; items.push(item); }
          if (isDegree && clean.includes(",")) {
            const [degree, ...school] = clean.split(",");
            item.degree = degree.trim();
            item.school = school.join(",").trim();
          } else if (isDegree) item.degree = clean;
          else if (!item.school) item.school = clean;
          else if(item.degree && !item.location && /^[\p{Lu}][\p{L} .'’-]{0,40},\s*[\p{Lu}][\p{L} .'’-]{1,40}$/u.test(clean))item.location=clean;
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
          if (dates || !item || newRole || (marked && item.title && item.company && item.bullets &&
              employmentRoleRe.test(clean) && clean.length<=80 && !/[.!?:]$/.test(clean) && !/^project\s+\d+\s*:/i.test(clean))) {
            item = {...newItem(type), title: clean};
            // "Data Engineer, Acme Analytics, Bengaluru" or "Data Engineer at Acme": title, company and location.
            const parts = clean.split(/,\s+|\s+[|·]\s+|\s+at\s+|\s+bei\s+/);
            const companyFirst=companyAndRole(clean);
            if(companyFirst)Object.assign(item,companyFirst);
            else if (parts.length >= 2 && parts.length <= 4 && employmentRoleRe.test(parts[0]) && !employmentRoleRe.test(parts[1]) && clean.length <= 120) {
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
  // Lines above the first recognized section can include a portfolio tagline,
  // clearance or additional contact fields. Preserve unassigned header lines.
  const companies=experienceCompanies(doc);
  const headerRows=rows.slice(0,header.length);
  const headerCells=headerRows.flatMap(row=>row.parts).flatMap(cell=>cell.split(/\s*[|·•]\s*/));
  const contactRows=rows.filter(row=>row.line===contactLine ||
    (headerRows.includes(row) && doc.personal.phone && row.line.includes(doc.personal.phone)));
  const contactCells=contactRows.flatMap(row=>row.parts).flatMap(cell=>cell.split(/\s*[|·•]\s*/));
  const wasTarget=line=>previousApplicationLine(line,companies);
  doc.previousApplicationLines=[...new Set(headerCells.filter(wasTarget))];
  if(wasTarget(doc.personal.headline))doc.personal.headline="";
  const potentialLocation=(piece,unlisted)=>piece!==doc.personal.name && piece!==doc.personal.headline &&
    !label(piece) && !headingKey(piece) && !wasTarget(piece) ? cvContactLocation(piece,companies,{unlisted}) : "";
  doc.personal.location=contactCells.map(piece=>potentialLocation(piece,true)).find(Boolean) ||
    [...headerCells,...(emailIndex<0?[]:rows.slice(Math.max(0,emailIndex-3),emailIndex+4)
      .filter(row=>!headingKey(row.line) && !bulletRe.test(row.line)).flatMap(row=>row.parts))]
      .map(piece=>potentialLocation(piece,false)).find(Boolean) || "";
  const accounted=[...Object.values(doc.personal),doc.summary].join(" ").toLowerCase();
  const extra=rows.slice(0,header.length).flatMap(row=>row.parts).map(piece=>piece.replace(/\bbenglore\b/gi,"Bangalore")).filter(line=>! /^(?:date of birth|born|geburtsdatum|fecha de nacimiento|date de naissance|data de nascimento|生年月日|出生日期|تاريخ الميلاد)\s*[:：]/iu.test(line) && line!==named && !label(line) && !/^(?:in|gh|\p{L})$/iu.test(line) && !misplacedHeader.has(line))
    .flatMap(line=>line.split(/\s*[|·•]\s*/)).filter(value=>{
      if(wasTarget(value))return false;
      const pieces=value.replace(/^(?:e-?mai[l]?|address|adresse|location|phone|mobile|telefon|tel)\s*:\s*/i,"")
        .toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];
      return pieces.some(piece=>!accounted.includes(piece));
    });
  if(extra.length)doc.sections.push({...newSection("custom","Additional details"),text:extra.join("\n")});
  doc.summary = doc.summary.trim();
  const professionalEvidence=doc.sections.filter(s=>["experience","projects","achievements","education","skills"].includes(s.type))
    .flatMap(s=>s.items?s.items.flatMap(i=>[i.bullets,i.description,i.details,i.link]):[s.text]).filter(Boolean).join("\n");
  const supported=ref=>{
    const quote=excerpt(ref);
    const line=lines[ref?.line]||"";
    if(!quote || !professionalEvidence.includes(quote.replace(bulletRe,"")) ||
      negatedSkill.test(line))return "";
    return quote;
  };
  const summaryQuote=supported(plan?.summary).replace(bulletRe,"");
  if(!doc.summary && summaryQuote && summaryQuote===lines[plan.summary.line]?.replace(bulletRe,"") && /[.!?。！？]$/.test(summaryQuote))doc.summary=summaryQuote;
  if(!doc.sections.some(s=>s.type==="skills") && Array.isArray(plan?.skills)){
    const terms=[...new Set(plan.skills.map(supported).filter(term=>term && term.length<=60 && term.split(/\s+/).length<=6))];
    if(terms.length)doc.sections.push({...newSection("skills"),text:terms.join(", ")});
  }
  const supplemental={
    achievements:[null,/(?:\d\s*%|\b(?:awarded|won|reduced|increased|saved|erreicht|reduziert)\b)/i],
    languages:["name",levelRe],
    certifications:["name",/\b(?:certified|certification|zertifikat|zertifiziert)\b/i],
    projects:["name",projectKindRe],
    education:["degree",degreeRe],
    experience:["title",yearRange]
  };
  const existingTypes=new Set(doc.sections.map(s=>s.type));
  for(const entry of Array.isArray(plan?.additional)?plan.additional:[]){
    if(!entry || !Object.hasOwn(supplemental,entry.type) || existingTypes.has(entry.type))continue;
    const ref=entry.evidence,quote=excerpt(ref).replace(bulletRe,"");
    if(consumedSkills.has(ref?.line))continue;
    const [field,marker]=supplemental[entry.type];
    if(!quote || quote!==lines[ref.line]?.replace(bulletRe,"") || quote.length>320 || negatedSkill.test(quote) ||
       !marker.test(quote) || (referenceAt>=0 && ref.line>=referenceAt) ||
       (entry.type==="experience" && !employmentRoleRe.test(quote)))continue;
    let section=doc.sections.find(s=>s.type===entry.type);
    if(!section){section=newSection(entry.type);section.suggested=true;doc.sections.push(section);}
    if(field){
      if(!section.items.some(item=>item[field]===quote))section.items.push({...newItem(entry.type),[field]:quote});
    }else if(!section.text.split("\n").includes(quote))section.text=[section.text,quote].filter(Boolean).join("\n");
  }
  const parsed=consolidateResume(doc);
  if(plan?.blocks?.length || plan?.entries?.length){
    const local=parseCv(text);
    const normalize=value=>value.normalize("NFKC").toLowerCase().replace(/[\s•▪●]+/gu," ").trim();
    const mappedHeadings=new Set([...starts].filter(([,block])=>block.type==="custom" && block.heading)
      .map(([index])=>normalize(lines[index].replace(/:$/,""))));
    const explicitCustom=parsed.sections.filter(section=>section.type==="custom" && mappedHeadings.has(normalize(section.title)))
      .map(section=>section.title+" "+section.text);
    for(const type of ["experience","projects"]){
      const evidence=document=>document.sections.filter(section=>section.type===type)
        .flatMap(section=>section.items.flatMap(item=>[item.description,item.bullets])).filter(Boolean);
      const mapped=[...evidence(parsed),...explicitCustom].map(normalize).join(" ");
      const originals=evidence(local).flatMap(value=>value.split(/\r?\n/)).map(normalize).filter(line=>line.length>=20);
      if(originals.some(line=>!mapped.includes(line)))return local;
    }
  }
  return parsed;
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

// A numbered project inside an employment record owns the lines up to the next project.
function experienceGroups(lines) {
  const groups = [{heading:"",lines:[]}];
  for (const line of lines) {
    if (experienceSubheading(line)) groups.push({heading:line,lines:[]});
    else groups.at(-1).lines.push(line);
  }
  return groups.filter(g=>g.heading || g.lines.length);
}
function experienceBody(lines, renderLines) {
  return experienceGroups(lines).map(g=>(g.heading ? "<div class=\"fkh\"><strong>"+esc(g.heading)+"</strong></div>" : "")+renderLines(g.lines)).join("");
}
function selectHighlights(lines, type, count, score, sourceOrder=false) {
  const groups = type==="experience" ? experienceGroups(lines) : [{heading:"",lines}];
  const ranked = groups.map(g=>g.lines.map((line,index)=>({line,index,score:score(line)})).sort((a,b)=>b.score-a.score || a.index-b.index));
  // Give each work project an evidence line before choosing a second from any project.
  const selected = groups.map(()=>[]);
  let used=0;
  for (let rank=0; ranked.some(list=>rank<list.length) && used<Math.max(count,groups.length); rank++) {
    for (const [i,list] of ranked.entries()) {
      if (list[rank] && used<Math.max(count,groups.length)) {selected[i].push(list[rank]);used++;}
    }
  }
  return groups.flatMap((g,i)=>[...(g.heading?[g.heading]:[]),
    ...(sourceOrder?selected[i].sort((a,b)=>a.index-b.index):selected[i]).map(row=>row.line)]);
}

export function tailorResume(doc, jobText, pages, caps) {
  const terms = jobKeywords(jobText,doc).map(k=>k.term);
  const score = line => terms.filter(term => normalizeForMatch(line).includes(" " + term + " ")).length;
  const cap = caps || CAP_LEVELS[pages === 1 ? 1 : 2][0];
  const tailored = JSON.parse(JSON.stringify(doc));
  tailored.settings.pages = pages;
  for (const section of tailored.sections) {
    if (section.text !== undefined && section.type === "skills") {
      section.text = groupedCompetencies(section.text,doc.sourceCv).split(/\r?\n/).filter(Boolean)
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
        const lines = item.bullets.split(/\r?\n/).filter(Boolean);
        const count = section.type === "projects" ? cap.projectBullets : cap.jobBullets;
        item.bullets = selectHighlights(lines,section.type,count,score,count===Infinity).join("\n");
      }
    }
    if (section.type === "education") section.items = section.items.slice(0, cap.education);
  }
  tailored.sections = tailored.sections.filter(s => s.items ? s.items.length : s.text.trim());
  return tailored;
}

// A detailed version can expose individual actions in a compound bullet without adding claims.
export function detailResume(doc) {
  for (const section of doc.sections.filter(s => s.visible && ["experience","projects"].includes(s.type))) {
    for (const item of section.items) {
      item.bullets = String(item.bullets || "").split(/\r?\n/).flatMap(line => {
        const parts = sentencesOf(line);
        return parts.length > 1 && parts.every(p => p.split(/\s+/).length >= 5) ? parts : [line];
      }).join("\n");
    }
  }
}

// Try progressively shorter versions of the same reviewed text, measuring each in the chosen template.
export function compactResume(doc, job, level) {
  const pages = Math.min(2,doc.settings.pages);
  const finalPass = level >= CAP_LEVELS[pages].length;
  const cap = finalPass ? {jobs:2,jobBullets:1,projects:1,projectBullets:1,education:1} : CAP_LEVELS[pages][level];
  const terms = jobKeywords(job,doc).map(k=>k.term);
  const hits = text => terms.filter(term => normalizeForMatch(text).includes(" " + term + " ")).length +
    (/\b\d+(?:[.,]\d+)?\s*(?:%|hours?\b|stunden\b)/i.test(text) ? 1 : 0);
  function best(values, count, textOf = value => value) {
    return values.map((value, index) => ({value, index, score:hits(textOf(value))}))
      .sort((a,b) => b.score - a.score || a.index - b.index).slice(0, count)
      .sort((a,b) => a.index - b.index).map(entry => entry.value);
  }
  const short = structuredClone(doc);
  const concise = text => best(sentencesOf(text || ""), 1).join(" ");
  short.summary = best(sentencesOf(doc.summary), level ? 1 : 2).join(" ");
  for (const section of short.sections.filter(s => s.visible)) {
    if (section.type === "projects" && finalPass) {
      const pinned = section.items.filter(item => item.pinned);
      const others = best(section.items.filter(item => !item.pinned), Math.max(0, cap.projects - pinned.length),
        item => [item.name, item.role, item.description, item.bullets].join(" "));
      section.items = section.items.filter(item => item.pinned || others.includes(item));
    }
    if (finalPass && section.type === "experience") section.items = section.items.slice(0, cap.jobs);
    if (finalPass && section.type === "education") section.items = section.items.slice(0, cap.education);
    if (finalPass && section.type === "certifications")
      section.items = best(section.items, 3, item => [item.name,item.issuer].join(" "));
    for (const item of section.items || []) {
      if (item.bullets) {
        const lines = [...new Set(item.bullets.split(/\r?\n/).map(s => s.trim()).filter(Boolean))];
        const selected = selectHighlights(lines, section.type, section.type === "projects" ? cap.projectBullets : cap.jobBullets, hits, true);
        item.bullets = (finalPass ? selected.map(concise) : selected).join("\n");
      }
      if (level && item.description) item.description = concise(item.description);
      if (level && item.details) item.details = concise(item.details);
    }
    if (level && section.text && ["custom","achievements"].includes(section.type))
      section.text = best(section.text.split(/\r?\n/).filter(Boolean), Math.max(1, 4-level)).join("\n");
  }
  return short;
}

// Remember only omitted material. A later longer version can restore it while retaining manual edits.
export function recordLengthChanges(full, short) {
  const changes = [];
  function field(before, after, key, location) {
    if (before[key] !== after[key]) changes.push({...location, key, full:before[key], short:after[key]});
  }
  field(full, short, "summary", {});
  for (const section of full.sections) {
    const next = short.sections.find(s => s.id === section.id);
    if (!next) continue;
    const location = {section:section.id};
    field(section, next, "text", location);
    for (const [index, item] of (section.items || []).entries()) {
      const kept = next.items.find(i => i.reviewId === item.reviewId);
      if (!kept) changes.push({...location, omitted:item, index});
      else for (const key of ["bullets","description","details"]) field(item, kept, key, {...location,item:item.reviewId});
    }
  }
  return changes;
}
export function restoreLengthChanges(doc) {
  for (const change of doc.lengthChanges || []) {
    const section = change.section && doc.sections.find(s => s.id === change.section);
    if (change.section && !section) continue;
    if (change.omitted) {
      if (!section.items.some(i => i.reviewId === change.omitted.reviewId))
        section.items.splice(change.index, 0, structuredClone(change.omitted));
    } else {
      const owner = change.item ? section.items.find(i => i.reviewId === change.item) : section || doc;
      if (owner && owner[change.key] === change.short) owner[change.key] = change.full;
    }
  }
  delete doc.lengthChanges;
  delete doc.pageBreakBefore;
  return doc;
}

// Full pipeline used by the Resume builder's "Build from my CV" action.
// pages: 1 or 2 as the user chose, or anything else for automatic (1 page for short CVs, otherwise 2).
// level: index into CAP_LEVELS; the caller raises it until the measured layout fits.
// Prefer the posting's labelled role over the browser title or recruitment tagline.
// Role words in English and German, used to recognise a title line.
const postingRoleRe = /\b(?:engineer|engineering|analyst|analytics|manager|designer|developer|tester(?:in)?|scientist|director|associate|specialist|coordinator|nurse|technician|consultant|lead|intern|internship|graduate|trainee|assistant|accountant|officer|supervisor|architect|administrator|executive|representative|researcher|werkstudent(?:in)?|praktikant(?:in)?|praktikum|(?:software)?entwickler(?:in)?|ingenieur(?:in)?|berater(?:in)?|referent(?:in)?|sachbearbeiter(?:in)?|leiter(?:in)?|mitarbeiter(?:in)?)\b/i;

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

// Compare title evidence against visible text, never a link destination or
// formatting delimiter. The original posting stays intact for the writer.
function postingTitleText(value){
  return decodeCvEntities(value).replace(/\\([*_[\]()])/gu,"$1")
    .replace(/\[([^\]\n]*)\]\(\s*https?:\/\/[^\s)]+\)/giu,"$1")
    .replace(/https?:\/\/\S+|<[^>\n]+>/giu," ")
    .replace(/\*{2}|__|^#{1,6}\s+/gu,"").replace(/\s+/gu," ").trim()
    .replace(/^(?:application for|bewerbung als)\s+/iu,"");
}

const hiringProse=/(?:\b(?:suchen|sucht|suchst|verstärke|unterstütze|bewirb|bewerben|wir stellen|du bist|wir möchten)\b|^(?:für unser\p{L}*|als)\s|\b(?:we(?:'re|’re| are) (?:looking|hiring|recruiting|seeking)|you will|join (?:us|our team|the team) as|(?:is|are) hiring)\b)/iu;
function germanVacancy(text){
  // Only accept "als" in a recruitment clause. Experience as a colleague
  // or manager in the requirements is not the position being advertised.
  const after=text.match(/(?:^als|\b(?:suchen|sucht|verstärke|unterstütze|bewirb|bewerben|wir möchten)\b[^.!?;\n]{0,180}?(?<!erfahrung |tätigkeit |praxis )\bals)\s*:?\s+(.+)/iu)
    || text.match(/\b(?:wir suchen|suchen wir)\s+(?:ab sofort\s+)?ein(?:e\/n|en|e)?\s+(.+)/iu);
  if(!after)return "";
  const role=after[1].replace(/^(?:erfahrene[nr]?|engagierte[nr]?|motivierte[nr]?)\s+/iu,"")
    .split(/[.!?;](?:\s|$)|,\s+(?:der|die|das|um|wenn|mit)\b|\s+(?:für (?:unser\p{L}*|dein\p{L}*|den Standort)|bei uns|am Standort|zum nächstmöglichen|in (?:Vollzeit|Teilzeit)|mit (?:Erfahrung|Kenntnissen))\b/iu)[0]
    .split(/\s+\p{Ll}[\p{L}]*\s+(?:du|Sie|ihr)\b/u)[0].trim();
  if(!role || role.split(/\s+/u).length>12 || !/\p{L}/u.test(role) || /\b(?:dich|wir|unser\p{L}*|suchen|sind|bist|du|Sie|und zwar)\b/u.test(role))return "";
  const place=role.match(/\s+in\s+(.+)$/u);
  return place && cvContactLocation(place[1],[],{unlisted:false})?role.slice(0,place.index):role;
}

function vacancyTitle(value){
  const text=postingTitleText(value);
  return hiringProse.test(text)?germanVacancy(text) || titleFromSentence(text):text;
}

export function postingTitle(description, pageTitle = "") {
  const lines = String(description || "").split(/\r?\n/).map(postingTitleText)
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
    const title = vacancyTitle(raw).replace(/\s+(?:[-–—|]\s*)?Stellendetails(?:\s*\|.*)?$/i,"")
      .replace(/\s+[|–—-]\s+(?:job details?|careers? marketplace|careers?(?: at .+)?|stellenangebote)(?:\s*[|–—-].*)?$/i,"")
      .replace(/^(?:shape your future|build your future|join our team|apply now)\s*[-–—:!]\s*/i,"")
      .replace(/^join (?:the |our )?(?=.+\b(?:graduate|trainee) program)/i,"").trim();
    if (!title || title.length > 240 || /[.!?]$/.test(title) || /^\d+$/.test(title) ||
        /^(?:location|company|posted since|job type|work mode|employment type|apply now|sign in|full.time|part.time|hybrid|remote|on.site)(?:$|\s*[:|])/i.test(title) ||
        /^(?:shape your future|job details?|job id|about us|we\b|you\b|our\b|looking for\b|responsibilities\b|requirements\b)/i.test(title) ||
        /\b(?:looking for|responsible for|you will|we are seeking)\b/i.test(title)) continue;
    if (raw === pageTitle || candidates.indexOf(raw) < candidates.length-2 || postingRoleRe.test(title)) return title;
  }
  const intro=lines.slice(0,12);
  return intro.map((line,i)=>germanVacancy(/\bals:?$/iu.test(line) && intro[i+1]?line+" "+intro[i+1]:line)).find(Boolean)
    || titleFromSentence(intro.join("\n"));
}

// Paragraphs also use this helper. Listing metadata is stripped only on title fields.
export function cleanCoverTitle(value){
  return String(value || "").replace(/\s*[（(]\s*(?:gn|all genders|[\p{L}]{1,3}(?:\s*[/／]\s*[\p{L}]{1,3}){1,3})\s*[）)]/giu,(match)=>
    /^(?:\s*[（(]\s*)(?:gn|all genders)\s*[）)]$/iu.test(match) ||
    match.replace(/[()（）\s]/g,"").split(/[/／]/).every(code=>/^(?:[mfwvdxhkn]|div)$/iu.test(code))?"":match).trim();
}
export function headlineFromPosting(title) {
  const raw=vacancyTitle(title);
  const parts=raw.split(/\s+[—–|·-]\s+/u);
  const pay=/(?:\p{Sc}\s*\d|\b(?:USD|GBP|EUR|AUD|INR|CHF|CAD)\s*\d|\d[\d.,]*\s*(?:\p{Sc}|USD|GBP|EUR|AUD|INR|CHF|CAD|LPA\b)|^\d{2,3}k(?:\s*[-–]\s*\d{2,3}k)?$)/iu;
  const mode=/^(?:(?:fully|partly|100%)\s+)?(?:remote|hybrid|on[ -]?site|home[ -]?office|full[ -]?time|part[ -]?time)(?:$|\s+[(\[]|\s+(?:in|within|from|only)\b)/iu;
  const start=parts.findIndex((part,i)=>i>0 && (pay.test(part) || mode.test(part)));
  if(start>0){
    // Drop a list of search tags before a pay/work-mode suffix. Retain
    // genuine specialisations such as "Engineer – Embedded Systems".
    const end=start>1 && parts[start-1].split(/,\s*/).length>=3?start-1:start;
    return raw.slice(0,[...raw.matchAll(/\s+[—–|·-]\s+/gu)][end-1].index);
  }
  const suffix=raw.match(/\s+[(\[]([^()[\]]+)[)\]]$/u);
  if(suffix && (pay.test(suffix[1]) || mode.test(suffix[1])))return headlineFromPosting(raw.slice(0,suffix.index));
  return raw.replace(/\s+(?:(?:up to|from|salary:?|bis zu)\s+)?(?:\p{Sc}\s*\d|\d[\d.,]*\s*(?:\p{Sc}|EUR|USD|GBP|INR|AUD)).*$/iu,"").trim() || raw;
}

// Both editors resolve title evidence before printing or saving a vacancy.
// Keep the full posting available to the writer, including discarded metadata.
export function documentJobTitle(description,listing="",override=""){
  return coverTitleContext(description,listing,override).role;
}

function documentRole(quote){
  const title=cleanCoverTitle(headlineFromPosting(quote))
    .replace(/\s+(?:m\/w\/d|m\/f\/d|w\/m\/d|f\/m\/d)$/iu,"").trim();
  const parts=title.split(/\s+\|\s+/u);
  const role=parts.length>1 ? parts.find(part=>postingRoleRe.test(part)) || parts[0] : title;
  const place=role.match(/\s+(?:in|[-–—·])\s+([^–—|]+)$/u);
  return place && cvContactLocation(place[1],[],{unlisted:false}) ? role.slice(0,place.index) : role;
}

export function coverTitleContext(description,listing="",override="",modelQuote=""){
  const lines=String(description||"").split(/\r?\n/).map(postingTitleText).filter(Boolean);
  const text=lines.join(" ");
  const field=/^(?:job title|position title|title|role|position|stellenbezeichnung|stellentitel|berufsbezeichnung|intitulé (?:du poste|de poste)|poste|puesto|título del puesto|cargo|functietitel|functie|職種|职位名称|職位名稱|المسمى الوظيفي)\s*(?:[:：]|[–—-]\s+)\s*(.*)$/iu;
  const candidate=(value,source)=>{
    const quote=vacancyTitle(value);
    if(!quote || quote.length>240 || !/\p{L}/u.test(quote) || postingBoilerplate.test(quote) ||
       /^(?:we|you|our|your|wir|sie|du|unser|looking for|about us|requirements|responsibilities|job details|apply now)\b|^(?:company|location|salary|employer|job id|department|standort)\s*[:：]|\b(?:you will|we are seeking|responsible for)\b|[.!?]$/iu.test(quote))return null;
    if(source!=="user" && (/^(?:collaborate|coordinate|work|partner|report|reporting to|support the|assist the|working with|join our|as (?:a|an)|als|zusammenarbeit|unterstützung des)\b/iu.test(quote) ||
       /^(?:tasks|duties|benefits|qualifications|skills|aufgaben|anforderungen|responsibilities|requisitos|missions)$/iu.test(quote)))return null;
    const role=documentRole(quote);
    return role?{role,source,quote}:null;
  };
  const manual=candidate(override,"user");
  if(manual)return manual;
  for(let i=0;i<lines.length;i++){
    const match=lines[i].match(field);
    if(!match && !/^(?:job title|position title|stellenbezeichnung|intitulé du poste|functietitel|職種|职位名称)$/iu.test(lines[i]))continue;
    const title=match?.[1]?wholeTitle([match[1],...lines.slice(i+1,i+3)],0):wholeTitle(lines,i+1);
    const explicit=candidate(title,"posting_field");
    if(explicit)return explicit;
  }
  const inferred=postingTitle(lines.join("\n"));
  const advertised=candidate(inferred,"posting");
  const listed=candidate(postingTitle("",postingTitleText(listing)),"listing");
  if(advertised && text.includes(advertised.quote)){
    // A structured listing can retain a longer title than the introductory sentence.
    if(listed && listed.role.toLowerCase().includes(advertised.role.toLowerCase()) &&
       listed.role.length>advertised.role.length && !lines.includes(advertised.quote) && text.includes(listed.quote))return listed;
    return advertised;
  }
  if(listed)return listed;
  const quoted=candidate(modelQuote,"posting_quote");
  if(quoted && text.includes(quoted.quote))return quoted;
  return {role:"",source:"unspecified",quote:""};
}

export function senderHeadline(doc,posting){
  const title=doc.personal?.headline || "";
  const role=cleanCoverTitle(headlineFromPosting(posting));
  if(title && cleanCoverTitle(headlineFromPosting(title)).toLowerCase()!==role.toLowerCase())return headlineFromPosting(title);
  if(!doc.sourceCv)return title;
  const source=parseCv(doc.sourceCv);
  return (source.personal.headline || "").split(/\s+[|·]\s+/u)[0].trim();
}

// targetTitle is an explicit override. jobTitle is a fallback from the listing.
export function buildResume({cvText, jobText, targetTitle = "", jobTitle = "", pages: requestedPages, level = 0, reviewedCv, preserveAll=false, country="", company="", location=""}) {
  const domain = detectDomain(jobText);
  const parsed = reviewedCv ? consolidateResume(reviewedCv) : parseCv(cvText);
  const jobs=parsed.sections.filter(s=>s.type==="experience").flatMap(s=>s.items || []);
  const now=new Date(),currentMonth=now.getFullYear()*12+now.getMonth();
  const experienceMonths=new Set();
  for(const item of jobs){
    const from=cvDateParts(item.start),to=cvDateParts(item.end);
    if(!from.year || (!to.year && !currentRole(item.end)))continue;
    const start=from.year*12+(from.month || 12)-1;
    const end=currentRole(item.end)?currentMonth:to.year*12+(to.month || 1)-1;
    for(let month=start;month<=Math.min(end,currentMonth);month++)experienceMonths.add(month);
  }
  const experienced=experienceMonths.size>=60;
  const onePageUnder=marketDocumentDefaults(country).onePageUnder || 0;
  const pages = [1,2].includes(requestedPages) || (requestedPages===3 && ["au","nz"].includes(country)) ? requestedPages : (experienceMonths.size<onePageUnder || cvWordCount(parsed)<=420) ? 1 : 2;
  const levels = CAP_LEVELS[Math.min(pages,2)];
  const tailored = tailorResume(parsed, jobText, pages, preserveAll ? {projects:Infinity,jobs:Infinity,projectBullets:Infinity,jobBullets:Infinity,education:Infinity} : levels[Math.min(Math.max(0, level), levels.length - 1)]);
  tailored.personal.location=cvContactLocation(tailored.personal.location,experienceCompanies(parsed));
  for(const section of tailored.sections.filter(s=>s.type==="education" || s.type==="experience")){
    for(const entry of section.items)if(entry.location)entry.location=entry.location.replace(/^(?:benglore|banglore)(?=,|$)/iu,"Bangalore");
  }
  tailored.template = domain.template;
  tailored.sourceLanguage=detectLanguage(cvText);
  tailored.postingLanguage=detectLanguage(jobText);
  tailored.postingCompany=company.trim();
  tailored.postingLocation=location.trim();
  if(country){
    const defaults=marketDocumentDefaults(country);
    tailored.settings.paper=defaults.paper;
    tailored.settings.marketCountry=country;
    tailored.settings.minSize=10;
    tailored.settings.preferredPages=experienceMonths.size<onePageUnder?1:undefined;
    if(tailored.sourceLanguage==="en" && baseLanguage(defaults.locale)==="en")tailored.sourceLanguage=defaults.locale;
    if(!defaults.photoDefault)delete tailored.settings.portrait;
    const restricted=defaults.privateFields==="us"?/^(?:date of birth|born|dob|marital status|nationality|citizenship|street address|address)\s*:/iu:
      defaults.privateFields==="uk"?/^(?:date of birth|born|dob)\s*:/iu:null;
    if(restricted){
      const privateRows=cvText.split(/\r?\n/).filter(line=>restricted.test(line.trim()));
      const sensitiveValues=privateRows.map(line=>line.slice(line.indexOf(":")+1).trim().toLowerCase()).filter(Boolean);
      for(const field of ["phone","location","headline"]){
        if(sensitiveValues.includes(String(tailored.personal[field] || "").trim().toLowerCase()))tailored.personal[field]="";
      }
      tailored.marketWarnings=privateRows.length?["Personal details were omitted for this market to keep the application focused on job qualifications. Review your contact details before applying."]:[];
      tailored.sections=tailored.sections.map(section=>section.type==="custom"?{...section,text:section.text.split(/\r?\n/).filter(line=>!restricted.test(line.trim()) && !privateRows.some(row=>row.includes(line) && line.trim())).join("\n")}:section);
      if(defaults.privateFields==="us" && /\d+\s+.+\b(?:street|st|avenue|ave|road|rd|drive|lane|boulevard)\b/i.test(tailored.personal.location)){
        const pieces=tailored.personal.location.split(",");
        tailored.personal.location=pieces.length>=3?pieces.slice(-2).map(p=>p.trim()).join(", "):"";
      }
    }
  }
  if (FORMAT_TEMPLATES.has(tailored.template)) {
    tailored.settings.size = experienced ? 10.5 : 10;
    tailored.settings.leading = 1.3;
  }
  const candidateTitle = parsed.personal.headline || parsed.sections.find(section=>section.type==="experience")?.items?.[0]?.title || "";
  tailored.personal.headline = documentJobTitle(jobText,jobTitle,targetTitle) || candidateTitle;
  // Summary: a name-first opening built from CV terms the job asks for, then the existing summary
  // sentences that best match the job (one for a 1-page resume, two for 2 pages).
  const firstJob = tailored.sections.find(s => s.type === "experience" && s.items.length)?.items[0];
  const role = (targetTitle.trim() && tailored.personal.headline) || candidateTitle || firstJob?.title || "professional";
  const strengths = jobStrengths(tailored, jobText, role);
  const opening = summaryOpening(tailored.personal.name, role, strengths.length ? strengths : skillList(tailored).slice(0, 4));
  const terms = jobKeywords(jobText,tailored).map(k=>k.term);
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
  if(preserveAll){
    const signature=line=>line.toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
    const details=new Set(parsed.sections.filter(s=>["experience","projects"].includes(s.type))
      .flatMap(s=>(s.items||[]).flatMap(i=>[i.description,i.bullets])).filter(Boolean)
      .flatMap(text=>text.split(/\r?\n/)).map(signature));
    tailored.summary=parsed.summary.split(/\r?\n/).filter(line=>!details.has(signature(line)) &&
      !/^(?:core competencies|kernkompetenzen)\s*:/i.test(line)).join("\n").trim();
    const evidenced=skillList(parsed).filter(skill=>atsHas(jobText,skill) && !negatedSkill.test(skill));
    if(!tailored.summary && evidenced.length && role!=="professional"){
      const de=/berufserfahrung|kenntnisse|ausbildung/i.test(cvText);
      tailored.summary=role+(de?" mit Kenntnissen in ":" with experience in ")+new Intl.ListFormat(de?"de":"en").format(evidenced.slice(0,3))+".";
    }
    tailored.summary=tailored.summary.split(/(?<=[.!?])\s+|\n/u).map(line=>
      removeSummaryPronoun(line,tailored.sourceLanguage)).join(" ");
  }else tailored.summary=[opening,...kept].join("\n");
  if(country && baseLanguage(tailored.sourceLanguage)==="en"){
    tailored.summary=regionalEnglish(tailored.summary,tailored.sourceLanguage);
    for(const section of tailored.sections){
      if(section.text && section.type!=="skills")section.text=regionalEnglish(section.text,tailored.sourceLanguage);
      for(const item of section.items || [])for(const field of ["bullets","description","details"])
        if(item[field])item[field]=regionalEnglish(item[field],tailored.sourceLanguage);
    }
  }
  const match = keywordCoverage(resumeText(tailored), jobText, {resume: tailored, sourceCv: cvText});
  // Job-matched technical terms (written with a capital, digit or symbol in the CV) are bolded in the sample layouts.
  // Only whole skills and acronyms (SQL, CDC, ETL) are added, so fragments such as "structured" are not bolded.
  const tailoredText = resumeText(tailored);
  const skillSet = new Set(skillList(tailored).map(skill => skill.toLowerCase()));
  tailored.focus = match
    ? match.matched.filter(term => !genericJobWords.has(term)).map(term => originalCase(term, tailoredText))
      .filter(term => skillSet.has(term.toLowerCase()) || /^[A-Z0-9+#./-]{2,}$/.test(term)).slice(0, 20)
    : [];
  return {doc: cleanResumeProse(tailored), domain, pages, level: Math.min(level, levels.length - 1), levels: levels.length,
    coverage: match ? match.percent : 0, matched: match ? match.matched : [], missing: match ? match.missing : []};
}

// ---------- ATS check ----------
// Scores a resume the way applicant tracking systems screen it, against a job description, and lists fixes.
// Automatic fixes only use evidence already in the resume or the candidate's original CV; nothing is invented.

// Multi-word skills that postings use; matched as one term so "Delta Lake" is not split into "delta" and "lake".
const ATS_PHRASES = ["sql", "python", "power bi", "machine learning", "deep learning", "data analysis", "data analytics", "data modeling",
  "data modelling", "data pipelines", "data engineering", "data visualization", "data visualisation", "data quality",
  "data warehouse", "data warehousing", "data governance", "business intelligence", "project management",
  "computer science", "informatik", "distributed systems", "verteilte systeme", "microsoft fabric",
  "product management", "product analytics", "stakeholder management", "customer service", "a/b testing",
  "google analytics", "natural language processing", "computer vision", "large language models", "generative ai",
  "spark structured streaming", "structured streaming", "delta lake", "unity catalog", "azure data factory",
  "apache spark", "apache kafka", "apache airflow", "ci/cd", "rest api", "rest apis", "unit testing", "version control",
  "financial reporting", "quality assurance", "supply chain", "social media", "content marketing", "customer success",
  "cloud computing", "google cloud", "infrastructure as code", "amazon web services", "microsoft azure", "sql server", "time series",
  "statistical analysis", "predictive modeling", "predictive modelling", "feature engineering", "etl pipelines",
  "data lake", "lakehouse", "vector search", "prompt engineering", "medallion architecture", "change data capture"];

// Only expand abbreviations with a specific, established meaning in the evidence.
const atsAbbreviations = [
    ["EH&S",/\b(?:environmental?|environmental protection),? health (?:and|&) safety\b/i],
    ["GTS",/\bSAP Global Trade Services\b/i],["ETL",/\bextract,? transform,? (?:and|&) load\b/i],
    ["CRM",/\bcustomer relationship management\b/i],["BI",/\bbusiness intelligence\b/i],
    ["GA4",/\bGoogle Analytics 4\b/i],
    ["CI/CD",/\bcontinuous integration (?:and|&) continuous (?:delivery|deployment)\b/i],
  ["IaC",/\binfrastructure as code\b/i],["GCP",/\bGoogle Cloud Platform\b/i],["AWS",/\bAmazon Web Services\b/i],
  ["QA",/\bquality assurance\b/i],["UAT",/\buser acceptance testing\b/i],
];
// Expand a technical abbreviation in place only when the posting asks for its
// long form. Keep the original token and require the technology on that line.
const atsLongForms = [
  ["google analytics 4",/\bGA4\b/i,"Google Analytics 4"],
  ["google cloud",/\bGCP\b/,"Google Cloud Platform"],
  ["amazon web services",/\bAWS\b/,"Amazon Web Services"],
  ["infrastructure as code",/\bIaC\b/,"Infrastructure as Code"],
  ["user acceptance testing",/\bUAT\b/,"user acceptance testing"],
  ["quality assurance",/\bQA\b/,"quality assurance"],
];
export function expandAtsTerm(source,term){
  const entry=atsLongForms.find(([name])=>name===term.toLowerCase());
  if(!entry || !entry[1].test(source) || /https?:\/\/|@/.test(source) || atsHas(source,term) || negatedSkill.test(source) ||
      /\b(?:never|without|neither|not|no|kein\w*|ohne|nicht|learning|planned)\b/i.test(source))return source;
  if(entry[0]==="google cloud" && (/\b(?:clinical|pharmaceutical|ICH|trial|laboratory)\b/i.test(source) ||
      !/\b(?:cloud|pipeline\w*|data|compute|infrastructure|deployed|deployment|cluster\w*|warehouse|server\w*|application\w*|bigquery|kubernetes|azure|aws|devops|terraform|storage|migration|workloads?)\b/i.test(source)))return source;
  return source.replace(entry[1],(abbr,index)=>index===0?
    entry[2][0].toUpperCase()+entry[2].slice(1)+" ("+abbr+")":entry[2]+" ("+abbr+")");
}
const employerSuffix = /\b(?:GmbH(?:\s*&\s*Co\.?\s*KG)?|Inc\.?|Ltd\.?|LLC|LLP|Limited|B\.V\.)$/i;

const atsGeneric = new Set([...genericJobWords, "ability", "skills", "knowledge", "understanding", "excellent", "good",
  "strong", "working", "plus", "will", "you", "your", "our", "the", "and", "join", "help", "years", "year", "m/f/d",
  "all", "genders", "gender", "w/m/d", "f/m/d", "candidate", "position", "opportunity", "including", "within",
  "gmbh", "inc", "ltd", "llc", "llp",
  // Verbs from the posting's sentences are not skills an ATS looks for.
  "build", "building", "run", "running", "create", "creating", "develop", "developing", "design", "designing",
  "deliver", "delivering", "manage", "managing", "drive", "own", "write", "writing", "improve", "improving",
  "collaborate", "provide", "maintain", "implement", "implementing", "model", "models", "ensure", "support", "apply"]);

// Key terms of a job description with a weight of 1 to 3 by how often the posting repeats them.
// Like normalizeForMatch, but a full stop that ends a sentence is dropped ("Kafka." matches "kafka") while dots
// inside names such as "node.js" stay.
const atsNorm = text => normalizeForMatch(text).replace(/[\/‐‑–—-]+/g, " ").replace(/\.(?= )/g, " ").replace(/ +/g, " ");

export function jobKeywords(description, resume = null) {
  const keywords=prepareJobKeywords(description,resume?.postingCompany || undefined,resume?.postingLocation || undefined);
  const lang=baseLanguage(resume?.language || resume?.sourceLanguage || "");
  if(lang!=="en" && lang!=="de")return keywords;
  // Translate concepts once, before both scoring and rewriting. Keep the
  // original posting excerpt for context and count equivalent terms once.
  const localized=new Map();
  for(const entry of keywords){
    const group=skillTranslations.get(entry.term.toLowerCase());
    const term=group ? (lang==="de" ? group[0].toLowerCase() : group[1]) : entry.term;
    const previous=localized.get(term);
    if(previous){
      previous.weight=Math.min(3,previous.weight+entry.weight);
      previous.optional &&= entry.optional;
    }else localized.set(term,{...entry,term,...(group && {equivalents:group})});
  }
  return [...localized.values()];
}

const requirementHeading = /^(?:(?:(?:your|our|key|minimum|required|preferred|technical)\s+)?(?:skills|requirements|qualifications|responsibilities|duties)|what (?:you.ll do|you bring|we need)|dein(?:e)? (?:profil|aufgaben|qualifikationen)|ihr(?:e)? (?:profil|aufgaben|qualifikationen)|(?:das|was) (?:du mitbringst|du bewegst|dich auszeichnet)|anforderungen|voraussetzungen|(?:technische )?kenntnisse|aufgaben|technologien|tech stack|tools)$/i;
const nonRequirementHeading = /^(?:about (?:us|the company|our company)|benefits|perks|what we offer|how to apply|contact(?: us)?|über uns|wer wir sind|was (?:wir bieten|uns auszeichnet|du bekommst)|wir bieten(?: dir)?|(?:deine? |ihre? )?(?:benefits|vorteile|kontakt)|bewerbung|datenschutz|impressum)$/i;
const occupationalTerms = [...new Set([...DOMAIN_RULES.flatMap(rule=>rule.terms), ...(
  "aws|azure|gcp|gitlab|jenkins|typescript|javascript|linux|bash|terraform|ansible|monitoring|etl|postgresql|sap|s4hana|scrum|kanban|datenanalyse|datenmodellierung|datenqualität|datenintegration|datenbanken|datenvisualisierung|projektmanagement|buchhaltung|lohnabrechnung|kundenservice|vertrieb|beschaffung|pflegeplanung|wundversorgung|qualitätsmanagement|patient care|bookkeeping|payroll|patient safety|food safety"
).split("|")])];

// Distinct testing activities with explicit phrases in the posting and in CV evidence.
const atsTestingActivities = [
  {term:"functional testing", pattern:/\b(?<!non[- ]|nicht[- ])(?:functional(?: (?:and|or) (?:integration|integrated|regression|automated|manual|system|non-functional))? (?:testing|tests?|test cases)|funktional(?:e[nsrm]?)?\s+tests?|funktional(?:e[nsrm]?)?\s+testen|test(?:est|en|et)\s+funktional)\b/iu},
  {term:"web application testing", pattern:/\b(?:test\p{L}*.{0,180}\bweb(?:\s+app(?:lication)?s?|\s+anwendungen|anwendungen)|web(?:\s+app(?:lication)?s?|\s+anwendungen|anwendungen)\b.{0,300}\b(?:test\p{L}*|(?:software\s+)?tester(?:in)?))\b/iu},
  {term:"test analysis", pattern:/\b(?:test analysis|testanalyse)\b/iu}
];
const atsActivityInEvidence=(lines,activity)=>lines.some(line=>!negatedSkill.test(line) && activity.pattern.test(line));

// Read the posting once. Only use the résumé later, to decide what matches.
// Preserve the advertised spelling and never join terms across lines or lists.
const preferredHeading=/^(?:nice[- ]to[- ]haves?|preferred(?: (?:qualifications|skills|experience|requirements))?|optional(?: skills)?|bonus(?: points)?|desirable(?: skills)?|wünschenswert|von vorteil|atouts?|un plus|se valorará|préférences|préféré|pluspunten|pré|歓迎スキル)$/iu;
const additionalHeading=/^(?:must[- ]haves?|what you(?:['’]ll| will) need|what we(?:['’]re| are) looking for|who you are|what you bring to the team|your profile|technical requirements|skills required|essential requirements|required|what you need|qualifications and skills|your qualifications|your tasks|responsibilities and duties|essential(?: skills| criteria)?|core competencies|(?:required|key|technical|professional) (?:experience|competencies|skills|qualifications)|skills (?:and|&) experience|das bringst du mit|das erwartet dich|was sie mitbringen|deine? (?:skills|kenntnisse)|profil recherché|compétences(?: requises)?|missions|qualifications requises|requisitos(?: mínimos)?|responsabilidades|funciones|competências|functie-eisen|wat (?:je meebrengt|wij vragen)|wat ga je doen|wymagania|requisiti|المهام|المتطلبات|業務内容|仕事内容|応募資格|必須スキル|任职要求|岗位职责|आवश्यक कौशल)$/iu;
const ignoreHeading=/^(?:about the (?:team|employer)|company description|about our team|who we are|benefits and compensation|additional information|company (?:profile|overview)|our (?:benefits|perks|culture)|(?:salary|pay|compensation)(?: (?:and|&) benefits)?|benefits (?:and|&) perks|what you(?:['’]ll| will) get|equal opportunit(?:y|ies).*|diversity.*|application process|why join us|unser angebot|das bieten wir(?: dir)?|was wir dir bieten|avantages|à propos de nous|nous offrons|beneficios|qué ofrecemos|o que oferecemos|wat wij bieden|福利厚生|福利待遇|المزايا)$/iu;
const skillCue=/(?:\b(?:kenntnisse|erfahrung(?:en)?|umgang|praxis)\s+(?:in|mit|im bereich|im|von)|\b(?:proficien(?:t|cy)|experience|expertise|familiarity|fluency|knowledge|understanding|skilled|competent|comfortable)\s+(?:(?:working|developing)\s+)?(?:in|with|using|of)|\b(?:using|such as|including|technologies like)|\b(?:expérience|maîtrise|connaissance[s]?|experiencia|conocimientos|ervaring|kennis|experiência)\s+(?:en|de|com|avec|met|van|con))\s+/iu;
const qualifier=/\s+(?:(?:is|are|would be)\s+)?(?:a (?:plus|bonus|must)|preferred|required|desired|desirable|optional|essential|mandatory|advantageous|nice to have|(?:ist |sind )?(?:von vorteil|wünschenswert|erforderlich|notwendig)|experience|skills|kenntnisse|qualified)\s*$/iu;
const jobPerks=/^(?:full[ -]time|part[ -]time|permanent|on[ -]site|remote|hybrid|flexible (?:working )?hours|competitive (?:salary|pay)|(?:health|medical|dental|life) insurance|pension|paid (?:holidays|time off|leave)|gym membership|annual leave|vollzeit|teilzeit|unbefristet)(?:$|[ ,:|/])/iu;
const excludedClause=/(?:\bno (?:prior |previous |hands-on )?(?:experience|knowledge|background|expertise)\b|\b(?:not|never) (?:strictly |necessarily |a )?(?:required|needed|necessary|essential|prerequisite|requirement)\b|\bno .{1,65}\b(?:required|needed|necessary)\b|\b(?:nicht (?:zwingend )?(?:notwendig|erforderlich|vorausgesetzt)|keine? .{0,55}(?:erforderlich|notwendig)|pas (?:nécessaire|requis)|no se requiere)\b)/iu;

function postingRequirements(description,company,language,location) {
  const sources=[], metadata=new Set(keywordTokens([company,location].filter(Boolean).join(" "),language));
  let scope="general", nextMetadata=false;
  const lines=String(description||"").normalize("NFKC")
    .replace(/(?:https?:\/\/|www\.)\S+|\S+@\S+\.\S+/giu," ")
    .replace(/(?:^|\s+)((?:(?:required|preferred|technical|minimum|essential|key|your)\s+)?(?:skills|qualifications|requirements|responsibilities)|must[- ]haves?|nice[- ]to[- ]haves?|benefits|about us|how to apply|standort|anforderungen|aufgaben|wir bieten|dein profil|ihr profil)\s*:/giu,"\n$1:")
    .split(/[\r\n•▪●]+/u);
  for (const raw of lines) {
    const line=raw.trim().replace(/^(?:#{1,6}\s*|[-–—*]\s+|\d+[.)]\s+)/u,"").replace(/\*\*/g,"").trim();
    if(!line || jobPerks.test(line))continue;
    const colon=line.search(/[:：]/u);
    const label=(colon<0?line:line.slice(0,colon)).trim().replace(/[\s?]+$/u,"");
    let rest=colon<0?"":line.slice(colon+1).trim();
    if (/^(?:company|employer|client|customer|city|job location|location\(s\)|locations?|arbeitgeber|unternehmen|firma|kunde|einsatzort|standort(?:e)?|arbeitsort|dienstort|entreprise|lieu|société|empresa|ubicación|locatie|bedrijf|勤務地|公司|工作地点|الشركة|الموقع)$/iu.test(label)) {
      for (const word of keywordTokens(rest,language)) metadata.add(word);
      nextMetadata=!rest;
      continue;
    }
    const preferred=preferredHeading.test(label.split(/[,–—]/u)[0].trim());
    const heading=preferred || requirementHeading.test(label) || additionalHeading.test(label);
    if(nonRequirementHeading.test(label) || ignoreHeading.test(label)){scope="ignore";nextMetadata=false;continue;}
    if(heading){scope=preferred?"preferred":"requirements";nextMetadata=false;}
    else {
      if(nextMetadata){for(const word of keywordTokens(line,language))metadata.add(word);nextMetadata=false;continue;}
      if(scope==="ignore")continue;
      if(/^(?:job (?:id|ref|type|title)|ref(?:erence)?|department|salary range|posted|work model|contract type|employment type|arbeitszeit|gehalt|bewerbungsfrist)\s*:/iu.test(line))continue;
      if(line.length<100 && employerSuffix.test(line)){
        for(const word of keywordTokens(line,language))metadata.add(word);
        continue;
      }
      if(scope==="general" && !sources.length && line.length<100 && postingRoleRe.test(line) &&
        !/[,;:!?]|\b(?:with|using|must|experience|required|knowledge|skills|you|we|du|wir)\b/iu.test(line)){
        // Keep named technologies in a headline, but score the role itself
        // only in the title category. Don't treat company or city tags as skills.
        sources.push({text:line,title:true,optional:false});
        continue;
      }
      rest=line;
    }
    const list=heading || scope!=="general";
    if(!list && !skillCue.test(rest)){
      // Do not turn an employer, city pair or introductory sentence into a skill list.
      if(/^(?:contact|apply|send your|please |find out more|visit |bewerben|kontakt)\b/iu.test(rest))continue;
      const pair=rest.split(",").map(part=>part.trim());
      if(pair.length===2 && pair.every(part=>/^\p{Lu}[\p{L}.'’-]*(?:\s+\p{Lu}[\p{L}.'’-]*){0,3}$/u.test(part)) &&
        !pair.some(part=>postingVocabulary().has(atsNorm(part).trim())))continue;
    }
    // Independent requirements can have opposite polarity in one sentence.
    rest=rest.replace(/,\s+(?=[^,;.!?]{1,60}\s+(?:is|are)\s+(?:not\s+)?(?:required|preferred|optional|necessary|mandatory)\b)/giu,"; ");
    for(const sentence of rest.split(/(?<=[.!?。！？])\s+|;|\s+(?:but|however|aber|mais)\s+|,\s+(?=no\b|keine?\b)/iu)){
      const text=sentence.trim().replace(/[.!?。]+$/u,"");
      if(!text || jobPerks.test(text) || excludedClause.test(text) || /^(?:apply (?:now|today|here|at|via)|we (?:are an equal|offer)|please (?:send|submit)|wir bieten|bewirb dich|equal opportunity)\b/iu.test(text))continue;
      const optional=scope==="preferred" || /\b(?:preferred|desirable|optional|a plus|a bonus|nice to have|von vorteil|wünschenswert)\b/iu.test(text);
      sources.push({text,list,optional});
    }
  }
  return {sources,metadata};
}

function requirementsText(description,company,location) {
  const {sources}=postingRequirements(description,company,detectLanguage(description),location);
  return sources.map(row=>row.text).join("\n");
}

function listedSkills({text,list},language,stops,metadata) {
  const cue=skillCue.exec(text);
  if(!cue && !list && !/^[^.!?:]{1,120}[,|]|\b(?:required|preferred|mandatory|essential)\b/i.test(text))return [];
  const clause=(cue?text.slice(cue.index+cue[0].length):text)
    .replace(/\b(?:CI\/CD|A\/B|S\/4HANA|[A-Za-z0-9+#.]+(?:\/[A-Za-z0-9+#.]+)+)/gi,
      pair=>/^(?:ci\/cd|a\/b|(?:s|bw)\/4hana|fi\/co|tcp\/ip|ui\/ux)$/i.test(pair)?pair:pair.replaceAll("/",", "));
  const result=[];
  for(const raw of clause.split(/[,;|()]|\s+\/\s+|\s+(?:und|oder|sowie|and|or|&|et|ou|y|o|e|ve|oraz)\s+/iu)){
    // Never let an incomplete hyphenation or a sentence fragment mask a
    // real skill (e.g. an acronym elsewhere in this requirement).
    const name=raw.trim().replace(/^(?:(?:du|sie|idealerweise|vorzugsweise|insbesondere|beispielsweise|optional|preferably|ideally)\s+)+/iu,"")
      .replace(/^(?:(?:strong|advanced|proven|solid|excellent|good|basic|hands-on|practical|gute|sehr gute|fundierte|mehrjährige)\s+)+/iu,"").replace(qualifier,"").trim();
    if(/[-‑–]$/u.test(name) || /^(?:sind|ist|werden|kannst|sollst|wir|unser\w*)\s/u.test(name) ||
      (/^[\p{Ll}]{4,}st\s/u.test(name) && (baseLanguage(language)==="de" || /\b(?:du|sie|und|oder|idealerweise)\b/iu.test(text))) ||
      /\s(?:sicher|voran|mitbringen|gewünscht|erforderlich|wünschenswert)$/iu.test(name))continue;
    if(preferredHeading.test(name))continue;
    // Commas in German prose often separate predicates, not a skills list.
    if((baseLanguage(language)==="de" || /\b(?:du|deine|kenntnisse|sowie)\b/iu.test(text)) &&
      (/^\p{Ll}{3,}(?:st|ßt|iert|ig|lich|end)(?:\s|$)/u.test(name) ||
       /\s\p{Ll}{3,}(?:iert|ierst|est|ßt)$/u.test(name)))continue;
    if(!name || jobPerks.test(name) || name.length>60 || !/^[\p{L}\p{N}.+#&][\p{L}\p{M}\p{N} .+#&\/\-‑–]*$/u.test(name))continue;
    if(/^(?:C|R|Go)$/.test(name)){result.push(name.toLowerCase());continue;}
    const words=keywordTokens(name,language);
    if(!words.length || words.length>5 || words.some(w=>metadata.has(w) || keywordNoise(w,language) || stops.has(w) ||
        stopWords.has(w) || /^(?:uns|euch|du|standort|stadt|remote|hybrid|location|preferred|mandatory|bonus|optional|salary|benefits|must|nice|hands-on|month[s]?|manager|role|gmbh|ag)$/i.test(w)))continue;
    if(atsGeneric.has(name.toLowerCase()) || /^(?:\d+|[-+]?\d+\+?)\s/u.test(name) || /^(?:build|maintain|write|mentor|collaborate|analyse|analyze|drive|manage|create|design|develop|support|perform|work|lead|provide|ensure|deliver|use|implement)(?:$|\s+)/iu.test(name))continue;
    result.push(name.toLowerCase());
  }
  return result;
}

let keywordVocabulary;
function postingVocabulary(){
  // Reuse the same profession-specific phrases as the job finder. Initialise
  // lazily because the role families are declared further down in this module.
  if(!keywordVocabulary){
    const labels=[...ATS_PHRASES,...skillTranslations.keys(),"advanced analytics","google tag manager",...atsAbbreviations.map(([term])=>term.toLowerCase()),
      ...occupationalTerms,...searchTools.map(t=>t.toLowerCase()),...jobSkillFamilies.flatMap(f=>f.terms.map(term=>term.toLowerCase())),
      ...("c++|c#|.net|asp.net|node.js|vue.js|react.js|github actions|gitlab ci|sap s/4hana|servicenow|snowflake|google analytics 4|data validation|sales dashboards|accessibility|istqb|wcag|bitv|barrierefreiheit|jira|zendesk|openshift|cima|acca|aca|communication skills|analytical skills|backend development|spring boot|unit tests|code reviews|code quality|agile|rust|grpc|sap fi/co|bw/4hana|fiori|nosql|sap s/4hana|s3|aws lambda|pl/sql|tcp/ip|financial modelling|front desk|risk assessment|defect tracking|business analysis|incident management|risk management|testmanagement|confluence|bigquery|django|fastapi|campaign performance|customer relationship management|search engine marketing|budgeting|financial analysis|communication|stakeholder engagement|sales forecasting|stakeholder communication|account management|incident response|network security|cloud security|azure devops|google cloud platform|aws glue|react native|patient safety|customer support").split("|")];
    keywordVocabulary=new Map();
    for(const term of labels){
      const key=atsNorm(term).trim();
      if(key && !atsGeneric.has(term) && term!=="data engineer" && !keywordVocabulary.has(key))keywordVocabulary.set(key,term);
    }
  }
  return keywordVocabulary;
}

function prepareJobKeywords(description,company=postingCompany(description),location) {
  const language=detectLanguage(description), stops=stopWordsFor(language);
  const {sources,metadata}=postingRequirements(description,company,language,location);
  const known=postingVocabulary(), candidates=new Map();
  const add=raw=>{
    const term=raw.toLowerCase().replace(/^(acca|aca|cima)\s+qualified$/i,"$1");
    const key=atsNorm(term).trim();
    if(!key || key.length>80 || candidates.size>=160 || candidates.has(key) || atsGeneric.has(term))return;
    // A company name alone is metadata. A complete named product such as
    // Google Cloud Platform still counts at a job posted by Google.
    const product=known.has(key) && key.includes(" ");
    if(!product && keywordTokens(term,language).some(word=>metadata.has(word)))return;
    candidates.set(key,known.get(key)||term);
  };
  const clean=text=>baseLanguage(language)==="ar"?text.replace(/و(?=[a-z]{2})/gi,""):text;
  const lines=sources.map(s=>({...s,normal:atsNorm(clean(s.text))}));
  const haystack=lines.filter(l=>!l.title).map(l=>l.normal).join("\n");
  for(const [key,term] of known)if(haystack.includes(" "+key+" "))add(term);
  for(const row of sources){
    if(row.title){
      const title=atsNorm(row.text);
      for(const [key,term] of known){
        if(!title.includes(" "+key+" "))continue;
        if(!/^(?:software|sales|marketing|finance|financial|clinical|healthcare|operations|account|content|research|testing|data engineering|data analysis|data analytics|business intelligence|project management|product management|quality assurance)$/u.test(term))
          add(term);
      }
      continue;
    }
    if(/\b(?:using|in|with|kenntnisse in|mit|en|skills?:?)\s+(?:[A-Za-z#+.]+,\s+)*Go(?:\s*(?:[,;.]|$)|\s+(?:and|or|und|oder)\b)/u.test(row.text))add("go");
    if(/(?:\bin|\busing|\bwith|\bmit|,)\s+R(?:[,;.]|$|\s+(?:or|and|und|oder)\b)/u.test(row.text))add("r");
    for(const skill of listedSkills(row,language,stops,metadata))add(skill);
    // Distinctive spellings catch unseen tools in prose, even outside a skills list.
    for(const match of row.text.matchAll(/(?<![\p{L}\p{N}])(?:[A-Z]{2,}[A-Z0-9]*(?:[./-][A-Z0-9]+)*|[A-Za-z]*[a-z][A-Z][A-Za-z0-9]+|[A-Za-z]+[+#]+|[A-Za-z]+\.js)(?![\p{L}\p{N}])/gu)){
      const term=match[0].toLowerCase();
      if(!row.list && !known.has(term) && /(?:^|\s)(?:at|bei|bei der|bei dem|chez|company|employer|für|join)\s*$/iu.test(row.text.slice(0,match.index)))continue;
      if(!row.list && !skillCue.test(row.text) && !known.has(term) && !/\b(?:use|build|manage|develop|write|analyse|analyze|monitor|report|implement|design|perform|work|test|maintain|expert|must|require[d]?|prefer(?:red)?|knowledge|experience|familiar|kenntnisse|erfahrung)\b/i.test(row.text))continue;
      if(!stops.has(term) && !stopWords.has(term) && !keywordNoise(term,language) &&
        !/^(?:eur|usd|gbp|inr|remote|hybrid|full[- ]time|job|de|us|uk|eu|hr|inc|ag|llc|ltd|m\/w\/d|m\/f\/d|w\/m\/d)$/u.test(term))add(term);
    }
  }
  // Prefer a complete technical phrase over its fragments. A shorter term
  // still counts when the posting also names it independently.
  const sorted=[...candidates].sort(([a],[b])=>b.length-a.length);
  const remaining=lines.map(row=>row.normal);
  const found=new Map();
  for(const [key,term] of sorted){
    let hits=0, example=null;
    for(let i=0;i<lines.length;i++){
      if(!remaining[i].includes(" "+key+" "))continue;
      remaining[i]=remaining[i].replace(new RegExp(" "+escapeRe(key)+"(?= )","g"),()=>{
        hits++;
        if(!example || example.title && !lines[i].title || example.optional && !lines[i].optional && !lines[i].title)example=lines[i];
        return " #";
      });
    }
    if(hits)found.set(key,{term,weight:Math.min(3,hits),optional:example.optional,excerpt:example.text});
  }
  for(const {term,pattern} of atsTestingActivities){
    const source=sources.find(s=>!negatedSkill.test(s.text) && pattern.test(s.text));
    if(source && !found.has(term))found.set(term,{term,weight:1,optional:source.optional,excerpt:source.text});
  }
  // Keep the language-aware segmenter for scripts without word boundaries
  // and postings written in languages that use non-Latin scripts.
  if(/[\p{Script=Han}\p{Script=Thai}\p{Script=Hiragana}\p{Script=Devanagari}\p{Script=Arabic}]/u.test(haystack)){
    for(const term of postingTerms(sources.filter(s=>!s.title).map(s=>clean(s.text)).join("\n"))){
      if(atsGeneric.has(term) || metadata.has(term) || [...found.keys()].some(k=>k.split(" ").includes(term)))continue;
      const source=lines.find(s=>s.normal.includes(term));
      if(source)found.set(term,{term,weight:1,optional:source.optional,excerpt:source.text});
    }
  }
  const terms=[...found.values()].sort((a,b)=>Number(a.optional)-Number(b.optional)||b.weight-a.weight);
  return terms;
}

// The original CV is parsed once per change, not once per keyword.
let sourceCache = {text: null, doc: null};
function parsedSource(text) {
  if (sourceCache.text !== text) sourceCache = {text, doc: parseCv(text)};
  return sourceCache.doc;
}

const atsHas=(text,term)=>matchesNormalized(atsNorm(text),atsNorm(term));
function relatedQualification(hay,needle){
  const value=needle.trim();
  if(!/^(?:acca|aca|cima)$/.test(value))return "";
  return hay.match(/\b(?:acca|aca|cima)\b/)?.[0] || "";
}
function matchesNormalized(hay,needle) {
  const skill=needle.trim();
  if(/^[a-z]{4,}(?:s)?$/.test(skill)){
    const variants=skill.endsWith("s")?[skill,skill.slice(0,-1)]:[skill,skill+"s"];
    if(variants.some(word=>hay.includes(" "+word+" ")))return true;
  }
  if(hay.includes(needle))return true;
  return /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(needle) &&
    hay.replace(/\s+/gu,"").includes(needle.replace(/\s+/gu,""));
};

// Keep this explanation separate from the existing result ranking. Only compare named
// skills from this posting against the visible content of the saved résumé.
export function listingSkillEvidence(job,resume) {
  const posting=atsNorm([job.title,requirementsText(job.description || "",job.company,job.location)].filter(Boolean).join(" "));
  const evidence=atsNorm(resumeText(resume));
  const labels=new Map();
  const record=label=>{
    if(typeof label!=="string" || !label.trim() || label.length>90)return;
    const key=atsNorm(label).trim();
    if(key && !labels.has(key))labels.set(key,label.trim());
  };
  for(const label of Array.isArray(job.skills)?job.skills:[])record(label);
  const skills=[...skillList(resume),...ATS_PHRASES,"dbt","Excel","Tableau","AWS","Azure","Java","JavaScript","C++","C#",
    "bookkeeping","payroll","patient care","inventory management","food safety","customer support","quality control",
    "Buchhaltung","Lohnabrechnung","Kundenservice","Qualitätsmanagement","Projektmanagement"];
  for(const skill of skills){
    if(posting.includes(atsNorm(skill)))record(skill);
  }
  const matched=[],missing=[];
  for(const [key,label] of labels)(evidence.includes(" "+key+" ")?matched:missing).push(label);
  return {matched,missing};
}

// Share of the job's keywords (weighted) found in a text. Every coverage figure in the app uses this, so the build
// status, the checks and the ATS check always agree.
export function keywordCoverage(text, description, {resume = null} = {}) {
  const keywords = jobKeywords(description, resume);
  if (!keywords.length) return null;
  const normalized=atsNorm(text);
  const matched = keywords.filter(k => {
    const term=atsNorm(k.term);
    return matchesNormalized(normalized,term) || matchesConcept(normalized,k) || relatedQualification(normalized,term);
  });
  const total = keywords.reduce((sum, k) => sum + k.weight, 0);
  return {percent: Math.round(matched.reduce((sum, k) => sum + k.weight, 0) / total * 100),
    matched: matched.map(k => k.term), missing: keywords.filter(k => !matched.includes(k)).map(k => k.term)};
}
const standardHeading = {
  experience: /^(experience|work experience|professional experience|employment history|berufserfahrung|beruflicher werdegang)$/i,
  education: /^(education|education and training|ausbildung|studium)$/i,
  skills: /^(skills|technical skills|core skills|key skills|core competencies|kenntnisse|technische kenntnisse|kompetenzen|kernkompetenzen|fähigkeiten)$/i,
  projects: /^(projects|personal projects|selected projects|key projects|projekte|ausgewählte projekte)$/i,
  certifications: /^(certifications|certificates|licenses and certifications|zertifikate|zertifizierungen)$/i,
  languages: /^(languages|sprachen|sprachkenntnisse)$/i,
};
const standardLabel = {experience: "Experience", education: "Education", skills: "Core Competencies", projects: "Projects",
  certifications: "Certifications", languages: "Languages"};
const titleWords = title => keywordTokens(String(title || "").replace(/\((?:m\/f\/d|f\/m\/d|w\/m\/d|all genders?)\)/gi, ""))
  .filter(word => !atsGeneric.has(word) || /^(engineer|analyst|manager|developer|scientist|designer)$/.test(word));

// Identify the text and posting that actually received an accepted agent edit.
// This is display provenance attached to a saved document, not an access token.
function tuningKey(doc, job) {
  return textFingerprint(JSON.stringify([resumeText(doc), String(job || "").trim().replace(/\s+/g," ")]));
}
function textFingerprint(text) {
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
  return score;
}
export function displayedAtsReport(doc,job,options) {
  const report=atsReport(doc,job,options);
  return {...report,score:displayedAtsScore(report.score,isAgentTuned(doc,job))};
}
export function atsMissingEvidence(report,job) {
  return report.missing.filter(term=>!term.inSource).sort((a,b)=>b.weight-a.weight)
    .map(({term})=>originalCase(term,job));
}
export function atsReport(resume, description = "", {sourceCv = "", measuredPages, targetTitle = "", keywordsFor, normalizedSource} = {}) {
  const text = resumeText(resume);
  const job = String(description || "").trim();
  const hasJob = job.length >= 40;
  const resumeTerms=atsNorm(text), sourceTerms=normalizedSource ?? atsNorm(sourceCv);
  const resumeLines=text.split(/\r?\n/), sourceLines=sourceCv.split(/\r?\n/);
  const keywords = hasJob ? (keywordsFor ? keywordsFor(resume) : jobKeywords(job, resume)).map(k => {
    const term=atsNorm(k.term);
    const activity=atsTestingActivities.find(entry=>entry.term===k.term);
    const exact=matchesNormalized(resumeTerms,term) || matchesConcept(resumeTerms,k) || Boolean(activity && atsActivityInEvidence(resumeLines,activity));
    const related=exact ? "" : relatedQualification(resumeTerms,term);
    const expansion=atsAbbreviations.find(([abbr])=>atsNorm(abbr)===term)?.[1];
    const inSource=Boolean(sourceCv) && (matchesNormalized(sourceTerms,term) || matchesConcept(sourceTerms,k) ||
      Boolean(expansion?.test(sourceCv)) || (atsLongForms.some(([name])=>name===k.term) &&
        sourceLines.some(line=>expandAtsTerm(line,k.term)!==line)) || Boolean(activity && atsActivityInEvidence(sourceLines,activity)));
    return {...k,inResume:exact || Boolean(related),related,inSource};
  }) : [];
  const totalWeight = keywords.reduce((sum, k) => sum + k.weight, 0);
  const keywordScore = totalWeight ? keywords.filter(k => k.inResume).reduce((sum, k) => sum + k.weight, 0) / totalWeight : 0;

  const jobTitle = hasJob ? targetTitle.trim() || postingTitle(job) : "";
  const wanted = titleWords(atsRoleTitle(jobTitle));
  // The headline carries full credit; a matching earlier job title earns 70% of it.
  const overlap = text => {
    const have = new Set(keywordTokens(atsRoleTitle(text)));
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
      detail: !hasJob ? "Add a job description" : keywords.length ? keywords.filter(k => k.inResume).length + " of " + keywords.length + " key terms found" : "No identifiable skill requirements to score"},
    {id: "title", label: "Job title match", weight: 10, score: titleScore, needsJob: true,
      detail: !hasJob ? "Add a job description" : jobTitle ? "Posting title: " + jobTitle : "No clear title in the posting"},
    {id: "sections", label: "Standard sections", weight: 15, score: sectionScore,
      detail: ["Summary", "Experience", "Education", "Core Competencies"].filter((_, i) => !core[i]).map(s => s + " missing").join(", ") ||
        (standardRatio < 1 ? "Some headings use unusual names" : "Summary, experience, education and skills present")},
    {id: "format", label: "Contact and layout", weight: 15, score: formatScore,
      detail: [!resume.personal.phone.trim() && "phone missing", !/@/.test(resume.personal.email) && "email missing",
        resume.template === "sidebar" && "two-column layout", dated < 1 && "some jobs have no dates"].filter(Boolean).join(", ") || "Readable single-column layout with contact details"},
    {id: "content", label: "Achievement bullets", weight: 12, score: contentScore,
      detail: quantified + " of " + bullets.length + " bullets have numbers" + (weak ? ", " + weak + " weak openers" : "")},
    {id: "length", label: "Length", weight: 8, score: lengthScore,
      detail: pages <= target ? "Fits " + target + (target === 1 ? " page" : " pages") : "Runs to " + pages + " pages"},
  ];
  const counted = categories.filter(c => (hasJob || !c.needsJob) && (c.id!=="keywords" || keywords.length));
  const possible = counted.reduce((sum, c) => sum + c.weight, 0);
  const earned = counted.reduce((sum, c) => sum + c.weight * c.score, 0);
  return {score: Math.round(earned / possible * 100), hasJob, jobTitle, categories, keywords,
    missing: keywords.filter(k => !k.inResume), quantified, bullets: bullets.length, weak};
}

const cloneResume = resume => ({...resume, personal:{...resume.personal}, settings:{...resume.settings},
  sections:resume.sections.map(s=>s.items ? {...s,items:s.items.map(i=>({...i}))} : {...s})});
// A term can be added to Skills when it is a known skill phrase, is written like a tool name in the CV (SQL, Python),
// or is already listed among the CV's skills (such as "dbt").
const looksLikeTool = (term, source) => ATS_PHRASES.includes(term) || /[A-Z0-9+#/]/.test(originalCase(term, source)) ||
  skillList(parsedSource(source)).some(skill => atsNorm(skill).trim() === term);

// Fixes the optimizer may apply on its own. Each apply() returns a changed copy, or null when it does not apply.
// A posting's focus is scored as a skill. It should not be copied as a candidate's credential.
function atsRoleTitle(title) {
  return String(title || "").split(/\s+(?:[-–—]\s+)?(?:mit\s+)?(?:schwerpunkt|fokus|speciali[sz](?:ing|ed)\s+in|with\s+a\s+focus\s+on)\b/i,1)[0].trim();
}
export function atsFixes(resume, description, {sourceCv = "", allowHeadline = true, individualSkills = false, includeAll = false} = {}) {
  const source = sourceCv ? parsedSource(sourceCv) : null;
  const identity = value => String(value || "").trim().replace(/\s+/g," ").toLowerCase();
  if (source && ["name","email"].some(key => resume.personal[key] && source.personal[key] &&
      identity(resume.personal[key]) !== identity(source.personal[key]))) sourceCv = "";
  const report = atsReport(resume, description, {sourceCv});
  const fixes = [];
  const sourceLines=(source?.sections||[]).filter(s=>["experience","projects","skills","education"].includes(s.type))
    .flatMap(s=>s.items?s.items.flatMap(i=>[i.bullets,i.description,i.link,i.details]):[s.text]).filter(Boolean)
    .flatMap(value=>value.split("\n")).filter(line=>!unsuitableAtsEvidence(line));
  const declaredSkills=new Set(sourceCv?skillList(source).filter(s=>!unsuitableAtsEvidence(s)).map(atsNorm):[]);
  const evidence = report.missing.filter(k => k.inSource &&
    (declaredSkills.has(atsNorm(k.term)) || !includeAll && looksLikeTool(k.term, sourceCv)) &&
    sourceLines.some(line=>atsHas(line,k.term)));
  // Keep the candidate's existing technical term alongside the posting's equivalent.
  for(const {term} of report.missing){
    const abbreviation=atsAbbreviations.find(([abbr])=>atsNorm(abbr)===atsNorm(term));
    if(!abbreviation && !atsLongForms.some(([name])=>name===term))continue;
    fixes.push({id:"abbreviation-"+(abbreviation?.[0] || term),label:"Match the posting’s terminology for "+term,apply(doc){
      if(atsHas(resumeText(doc),term))return null;
      const next=cloneResume(doc);
      const fields=[];
      for(const section of next.sections.filter(s=>s.visible)){
        if(["experience","projects"].includes(section.type))
          for(const item of section.items)fields.push([item,"description"],[item,"bullets"]);
      }
      fields.push([next,"summary"]);
      for(const section of next.sections.filter(s=>s.visible && s.type==="skills"))fields.push([section,"text"]);
      for(const [owner,key] of fields){
        if(!owner[key])continue;
        const lines=owner[key].split("\n");
        for(const [index,line] of lines.entries()){
          if(unsafeKeywordLine(line))continue;
          const revised=abbreviation ? line.replace(abbreviation[1],match=>match+" ("+abbreviation[0]+")") : expandAtsTerm(line,term);
          if(revised===line)continue;
          lines[index]=revised;
          owner[key]=lines.join("\n");
          return next;
        }
      }
      return null;
    }});
  }
  const skillSections=resume.sections.filter(s=>s.type==="skills" || (s.type==="custom" && /skill/i.test(s.title)));
  const groups = skillSections.length && !skillSections.some(s=>s.visible) ? [] :
    individualSkills ? evidence.map(k=>[k]) : evidence.length ? [evidence] : [];
  for (const group of groups) {
    const names=group.map(k=>originalCase(k.term,sourceCv));
    fixes.push({id: individualSkills ? "skill-"+group[0].term : "skills-from-cv",
      label: (includeAll ? "Restore in Core Competencies from your CV: " : "Restore in Summary and Core Competencies from your CV: ")+names.join(", "), apply(doc) {
      const current = resumeText(doc);
      const terms = names.filter(term=>!atsHas(current,term));
      if (!terms.length) return null;
      const next = cloneResume(doc);
      let skills = next.sections.find(s => s.visible && (s.type === "skills" || (s.type === "custom" && /skill/i.test(s.title))));
      if (!skills) {
        skills = newSection("skills");
        next.sections.push(skills);
      }
      skills.visible = true;
      skills.text = [skills.text.trim().replace(/[\s,،;·|]+$/u,""), terms.join(", ")].filter(Boolean).join(skills.text.includes("\n") ? "\n" : ", ");
      if(includeAll)return next;
      const line=sourceLines.find(line=>terms.some(term=>atsHas(line,term)) && line.split(/\s+/).length>=5 &&
        line.split(/\s+/).length<=32 && !/[,|].*[,|]/.test(line));
      next.summary=[next.summary,line,terms.filter(t=>!line || !atsHas(line,t)).join(", ")].filter(Boolean).join("\n");
      return next;
    }});
  }
  if (sourceCv) {
    if(includeAll){
      const imported=source.sections.filter(s=>s.type==="certifications").flatMap(s=>s.items);
      const nameKey=item=>atsNorm(item.name).trim();
      const names=new Set(resume.sections.filter(s=>s.type==="certifications").flatMap(s=>s.items.map(nameKey)));
      for(const certificate of imported){
        if(!certificate.name || names.has(nameKey(certificate)) || unsuitableAtsEvidence(certificate.name) ||
          !report.missing.some(term=>atsHas(certificate.name,term.term)))continue;
        fixes.push({id:"restore-certification-"+nameKey(certificate),label:"Restore "+certificate.name+" from your CV",apply(doc){
          const next=cloneResume(doc);
          const sections=next.sections.filter(s=>s.type==="certifications");
          if(sections.length && !sections.some(s=>s.visible) ||
            sections.some(s=>s.items.some(item=>nameKey(item)===nameKey(certificate))))return null;
          let section=sections.find(s=>s.visible);
          if(!section){section=newSection("certifications");next.sections.push(section);}
          section.items.push({...certificate});
          return next;
        }});
      }
    }
    const summaryLines=String(source.summary||"").split(/\n+|(?<=[.!?])\s+(?=[A-ZÄÖÜ])/u)
      .map(line=>line.trim()).filter(line=>line.length>=15 && line.length<=300 && !unsuitableAtsEvidence(line));
    for(const [index,line] of summaryLines.entries()){
      const terms=report.missing.filter(k=>atsHas(line,k.term));
      if(!terms.length)continue;
      fixes.push({id:"restore-summary-"+index,label:"Restore matching summary evidence from the uploaded résumé",apply(doc){
        if(!terms.some(k=>!atsHas(resumeText(doc),k.term)))return null;
        const next=cloneResume(doc);
        next.summary=[next.summary.trim(),line].filter(Boolean).join(" ");
        return next;
      }});
    }
    for (const field of ["email","phone"]) {
      if (resume.personal[field]?.trim() || !source.personal[field]?.trim()) continue;
      fixes.push({id:"contact-"+field,label:"Restore your "+field+" from the uploaded CV",apply(doc){
        const next=cloneResume(doc);
        next.personal[field]=source.personal[field];
        return next;
      }});
    }
    const makeBulletFix=keyword=>({id:keyword?"restore-bullets-"+keyword.term:"restore-bullets",
      label:keyword?"Restore evidence for "+keyword.term:"Restore relevant achievements from the same role or project in your CV", apply(doc) {
      const next = cloneResume(doc);
      const original = parsedSource(sourceCv);
      const terms=keyword?[keyword]:report.missing;
      const keywordMatches=(line,{term})=>atsHas(line,term) ||
        atsTestingActivities.some(activity=>activity.term===term && activity.pattern.test(line));
      const currentLines=resumeText(next).split("\n");
      const missing=terms.filter(term=>!currentLines.some(line=>keywordMatches(line,term)));
      if(keyword && !missing.length)return null;
      let added = 0;
      for (const section of next.sections.filter(s => s.visible && (s.type === "experience" || s.type === "projects"))) {
        const source = original.sections.find(s => s.type === section.type);
        if (!source) continue;
        for (const item of section.items) {
          const key = normalizeForMatch(item.title || item.name).trim();
          if (!key) continue;
          const matches = source.items.filter(o => normalizeForMatch(o.title || o.name).trim() === key &&
            (section.type !== "experience" || normalizeForMatch(item.company) === normalizeForMatch(o.company)));
          const match = matches.length === 1 ? matches[0] : null;
          if (!match) continue;
          if(section.type==="projects" && !item.description?.trim() && match.description &&
             !unsuitableAtsEvidence(match.description) && missing.some(term=>keywordMatches(match.description,term))){
            item.description=match.description;
            added++;
          }
          const current = (item.bullets || "").split("\n").filter(Boolean);
          const groups = lines => section.type === "experience" && lines.length ? experienceGroups(lines) : [{heading:"",lines}];
          const originals = groups((match.bullets || "").split("\n").filter(Boolean));
          const restored = groups(current).flatMap(group => {
            const sameGroup = originals.filter(g=>g.heading===group.heading);
            const extra = sameGroup.length===1 ? sameGroup[0].lines.filter(line=>!current.includes(line) && !unsuitableAtsEvidence(line) &&
              (missing.some(term=>keywordMatches(line,term)) ||
                !keyword && (report.quantified*3<report.bullets || report.bullets<3) &&
                /\d[\d.,]*\s*(?:%|hours?\b|stunden\b|minutes?\b|users?\b)/i.test(line))).slice(0,2) : [];
            added+=extra.length;
            return [group.heading,...group.lines,...extra].filter(Boolean);
          });
          item.bullets=restored.join("\n");
        }
      }
      return added ? next : null;
    }});
    fixes.push(makeBulletFix());
    if(includeAll)for(const keyword of report.missing.filter(term=>term.inSource))fixes.push(makeBulletFix(keyword));
  }
  const cleanTitle = atsRoleTitle(documentJobTitle(description,report.jobTitle));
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
        if (section.visible && standardHeading[section.type] && !standardHeading[section.type].test(section.title.trim())) section.title = next.language === "de" ? {experience:"Berufserfahrung",education:"Ausbildung",skills:"Kernkompetenzen",projects:"Projekte",certifications:"Zertifikate",languages:"Sprachen"}[section.type] : standardLabel[section.type];
      }
      return next;
    }});
  }
  if (resume.template === "sidebar") {
    fixes.push({id: "single-column", label: "Switch from the two-column Sidebar to single-column layout A", apply(doc) {
      const next = cloneResume(doc);
      next.template = "centred";
      if (next.layoutChoice && next.layoutChoice !== "auto") next.layoutChoice = next.template;
      if(!next.settings.sizeSelected)next.settings.size = 9.6;
      if(!next.settings.leadingSelected)next.settings.leading = 1.3;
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
      for (const section of next.sections.filter(s => s.visible && SECTION_TYPES[s.type].mode === "items")) {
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

// Compare with the local requirement, not the whole skills list. A phrase
// such as "Tool (purpose)" is a stronger signal than a shared generic word.
// Narrow a missed multi-word request to the lines with a distinctive
// matching word. A ranking hint only, never permission to add a claim.
export function keywordRetryCandidates(rows,terms,language){
  const roots=value=>keywordTokens(value,language)
    .filter(w=>w.length>=5 && !/^(?:cloud|studio|analytics|management|software|engineering|platform|system|systems)$/iu.test(w))
    .map(w=>w.replace(/(?:l?ing|l?ed|s)$/u,"")).filter(w=>w.length>=5);
  const shortlist=rows.filter(row=>row.source.length<=550 && !unsafeKeywordLine(row.source))
    .map(row=>({row,words:new Set(roots(row.source))}));
  const candidates=new Set(),keywords=[];
  for(const term of terms){
    if(keywords.length===6)break;
    if(keywordTokens(term,language).length<2)continue;
    const anchors=roots(term);
    const matches=shortlist.filter(({words})=>anchors.some(word=>words.has(word)));
    if(!matches.length)continue;
    keywords.push(term);
    for(const {row} of matches.slice(0,2))candidates.add(row);
  }
  return {keywords,rows:[...candidates]};
}

export function rankKeywordLines(rows,term,job,language){
  const lang=baseLanguage(language) || "en";
  const clauses=job.split(/[\n;,،]|(?<=[.!?])\s+/u).filter(line=>atsHas(line,term));
  const stop=stopWordsFor(lang);
  const context=new Set(keywordTokens(clauses.join(" "),lang).filter(w=>!stop.has(w) && !stopWords.has(w)));
  const qualifiers=clauses.flatMap(line=>[...line.matchAll(/\(([^()]{2,80})\)/gu)].map(match=>match[1]));
  const domain=detectDomain(term).id;
  const stems=keywordTokens(term,lang).filter(w=>w.length>=5);
  return rows.map(row=>{
    const line=row.source;
    const overlap=new Set(keywordTokens(line,lang).filter(w=>context.has(w))).size;
    const sameDomain=domain!=="general" && detectDomain(line).id===domain;
    const relates=qualifiers.some(phrase=>atsHas(line,phrase) || expandAtsTerm(line,phrase)!==line);
    const sourceTokens=keywordTokens(line,lang);
    const affinity=stems.some(stem=>sourceTokens.some(w=>w.startsWith(stem.slice(0,5))));
    const rank=overlap+Number(affinity)*6+Number(sameDomain)*4+Number(relates)*10+(expandAtsTerm(line,term)!==line?100:0);
    return {row,rank};
  }).sort((a,b)=>b.rank-a.rank);
}

// Only a candidate-selected keyword draft can propose new work areas.
const workArea=/^(?:marketing|sales|vertrieb|finance|healthcare|logistics|e-commerce|retail|fintech|operations)$/iu;
function workPhrase(labels,lang,area){
  const list=new Intl.ListFormat(lang).format(labels);
  const phrases={
    en:area?"Experience in ":"Worked with ",de:area?"Erfahrung im Bereich ":"Erfahrung mit ",
    fr:area?"Expérience en ":"Expérience avec ",es:"Experiencia en ",
    nl:area?"Ervaring in ":"Ervaring met ",it:"Esperienza con ",pt:"Experiência com ",
    pl:"Doświadczenie w pracy z ",ar:"خبرة في "
  };
  if(lang==="hi")return list+" में काम करने का अनुभव।";
  if(lang==="ja")return list+"の実務経験。";
  if(lang==="zh")return "具备"+list+"相关工作经验。";
  return phrases[lang] ? phrases[lang]+list+"." : list;
}
function appendWork(text,labels,lang){
  const areas=labels.filter(label=>workArea.test(label));
  const tools=labels.filter(label=>!workArea.test(label));
  const prefix=text.trim().replace(/([^.!?。।])$/u,"$1.");
  return [prefix,areas.length && workPhrase(areas,lang,true),tools.length && workPhrase(tools,lang,false)]
    .filter(Boolean).join(" ");
}

// A section choice supplies only the named terms. When the agent is unavailable,
// keep the original action and result, and place the terms in that entry only.
export function assignedKeywordLines(rows,terms,job,language){
  if(!rows.length)return [];
  const lang=baseLanguage(language) || "en";
  const groups=new Map();
  for(const term of terms){
    const ranked=rankKeywordLines(rows,term,job,lang);
    const score=choice=>choice.rank-(groups.get(choice.row)?.length || 0)*2;
    const {row}=ranked.reduce((best,candidate)=>score(candidate)>score(best)?candidate:best);
    if(!groups.has(row))groups.set(row,[]);
    groups.get(row).push(originalCase(term,job));
  }
  return [...groups].map(([row,labels])=>{
    let text=row.source.trim();
    for(const term of labels)text=expandAtsTerm(text,term);
    const additions=labels.filter(term=>!atsHas(text,term));
    if(!additions.length)return {row,text};
    if(row.type==="skills"){
      const sep=text.includes("|")?" | ":text.includes("·")?" · ":lang==="ar"?"، ":", ";
      return {row,text:[text.replace(/[\s,،;·|]+$/u,""),...additions].filter(Boolean).join(sep)};
    }
    if(!text || row.type==="summary" || unsuitableAtsEvidence(text))
      return {row,text:appendWork(text,additions,lang)};
    const list=new Intl.ListFormat(lang).format(additions);
    const tool={de:"mit",fr:"avec",es:"con",it:"con",nl:"met",pt:"com",pl:"z użyciem",ar:"باستخدام"};
    if(lang==="en"){
      // Insert ahead of an outcome or purpose rather than qualifying the result.
      const area=additions.every(t=>DOMAIN_RULES.some(rule=>rule.label.toLowerCase()===t.toLowerCase() ||
        rule.id===t.toLowerCase()) || workArea.test(t) || /^(?:data quality|datenqualität)$/iu.test(t));
      const split=text.search(/,\s+(?:resulting|raising|reducing|increasing|saving|improving|cutting)\b|\s+(?:to\s+(?=[a-z])|across\s+\d|for\s+\d)|[.!?](?=\s|$)/u);
      const head=split<0?text:text.slice(0,split), tail=split<0?"":text.slice(split);
      const connector=area?", with a focus on ":/\bwith\b/i.test(head)?" using ":" with ";
      text=head+connector+list+tail;
    }else if(lang==="de" && row.experienceStyle==="participle"){
      text="Mit "+list+" "+text;
    }else if(tool[lang]){
      text=text.replace(/([.!?]?)$/u,(_,end)=>" "+tool[lang]+" "+list+end);
    }else{
      text=text.replace(/([.!?。]?)$/u,(_,end)=>" ("+list+")"+end);
    }
    return {row,text};
  });
}

// Explicit, reversible translations only. A related tool, general domain
// or similar-sounding word is not proof of an activity or qualification.
const bilingualSkills=[
  ["Analytisches Denkvermögen","analytical thinking"],
  ["Datenmodelle","data models"],["Transaktionsdaten","transaction data"],["Datenplattform","data platform"],
  ["Automatisierung","automation","Automatisierungen"],["Datenprodukt","data product"],["Datenverarbeitung","data processing"],
  ["Berichterstattung","reporting"],["Anforderungsanalyse","requirements analysis"],["Testautomatisierung","test automation"],
  ["Datenqualität","data quality"],["Datenmodellierung","data modeling","data modelling"],
  ["Datenanalyse","data analysis"],["Datenintegration","data integration"],["Datenbanken","databases"],
  ["Datenvisualisierung","data visualization","data visualisation"],["Datenpipelines","data pipelines"],
  ["Informatik","computer science"],["verteilte Systeme","distributed systems"],
  ["Projektmanagement","project management"],["Qualitätsmanagement","quality management"],
  ["Kundenservice","customer service"],["Buchhaltung","bookkeeping"],["Vertrieb","sales"],
  ["Qualitätssicherung","quality assurance"],["Softwareentwicklung","software development"]
];
const skillTranslations=new Map(bilingualSkills.flatMap(group=>group.map(label=>[label.toLowerCase(),group])));
function matchesConcept(haystack,entry){
  if(!entry.equivalents)return false;
  // "Automated checks" is already direct evidence of automation. Forcing
  // a noun into the same line would make the sentence less natural.
  if(entry.equivalents.includes("automation") &&
      /\b(?:automated|automating|automatisiert(?:e[nrsm]?)?)\s+\p{L}/iu.test(haystack))return true;
  return entry.equivalents.some(label=>matchesNormalized(haystack,atsNorm(label)));
}
const unsafeKeywordLine=line=>unsuitableAtsEvidence(line) || /https?:\/\/|@|\b(?:never|without|neither|not|no|kein\w*|ohne|nicht|planned|learning to)\b/i.test(line);

// Selecting terms permits a proposal. Nothing here assigns a tool to a
// particular employer, awards a credential, or changes the stored document.
export function proposableAtsTerm(term){
  return typeof term==="string" && term.trim().length>0 && term.length<=100 &&
    !unsafeKeywordLine(term) && !/[<>\r\n]/u.test(term) &&
    !/\b(?:certifi\p{L}*|accredited|licensed|licence|degree|diploma|zertifikat\p{L}*|abschluss|istqb|cpa|pmp|cfa|acca|cima|phd)\b/iu.test(term);
}

// Keep the full name and acronym together for both the AI and the local
// draft. The scorer still checks every selected term against the result.
export function atsPhraseLabels(selected,job){
  const terms=[...new Set(selected.map(term=>term.toLowerCase()))];
  const pairs=new Map(),skip=new Set();
  for(const [abbr,pattern] of atsAbbreviations){
    const short=abbr.toLowerCase();
    if(!terms.includes(short))continue;
    const full=terms.find(t=>t!==short && pattern.test(t));
    if(!full)continue;
    pairs.set(full,originalCase(full,job)+" ("+abbr+")");
    skip.add(short);
  }
  return terms.filter(term=>!skip.has(term)).map(term=>pairs.get(term)||originalCase(term,job));
}

const practiceTools=[
    [/^(?:data analytics|data analysis|datenanalyse|bi|business intelligence|reporting|data visualization|datenvisualisierung|web analytics)$/iu,
     /^(?:google analytics(?: 4)?(?: \(ga4\))?|ga4|tableau|power bi|looker(?: studio)?|qlik(?: sense)?)$/iu],
    [/^(?:infrastructure as code|iac)$/iu,/^(?:terraform|ansible|pulumi)$/iu],
    [/^(?:test automation|testautomatisierung|web application testing)$/iu,/^(?:selenium|playwright|cypress)$/iu]
  ];
const personalStrength=/^(?:analytical (?:thinking|skills)|analytisches denkvermögen|critical thinking|teamwork|communication skills|problem.solving|attention to detail|teamfähigkeit)$/iu;

// For an unavailable or incomplete phrase response, still express the
// relationship between a selected practice and its tools when unambiguous.
function fallbackSkillPhrases(names,lang){
  const connector={en:"with",de:"mit",fr:"avec",es:"con",it:"con",nl:"met",pt:"com"}[lang];
  if(!connector)return names;
  const left=new Set(names),phrases=[];
  for(const [method,tool] of practiceTools){
    const methods=[...left].filter(n=>method.test(n)),tools=[...left].filter(n=>tool.test(n));
    if(!methods.length || !tools.length)continue;
    const list=new Intl.ListFormat(lang);
    phrases.push(list.format(methods)+" "+connector+" "+list.format(tools));
    for(const n of [...methods,...tools])left.delete(n);
  }
  return [...phrases,...left];
}

export function proposeAtsSkills(doc,job,selected,groups=[]){
  const next=cloneResume(doc);
  const lang=baseLanguage(doc.language || doc.sourceLanguage || detectLanguage(resumeText(doc))) || "en";
  const text=resumeText(doc);
  const names=atsPhraseLabels(selected.filter(t=>proposableAtsTerm(t) && !atsHas(text,t)),job);
  const used=new Set(),skills=[],areas=[];
  let workSentence="";
  const joiners={
    en:"in on for with and using through across via of the as a an to including",
    de:"mit und für in im auf über durch von der dem den als zur zum sowie",
    es:"y e con para en de del el la mediante",fr:"et avec pour sur en de des du la le via",
    nl:"en met in voor van via op",it:"e con in per di su tramite",pt:"e com em para de do da",
    pl:"i z w na dla oraz",ar:"و في عبر على مع باستخدام",hi:"और व में के लिए साथ का से"
  };
  const allowed=new Set((joiners[lang] || "").split(" "));
  const stops=stopWordsFor(lang);
  // A model can return isolated nouns or attach a strength to an unrelated tool.
  // Leave incomplete groups together for the language-specific formatter.
  const linkable=practiceTools.filter(([practice,tool])=>names.some(n=>practice.test(n)) && names.some(n=>tool.test(n)));
  for(const group of Array.isArray(groups)?groups:[]){
    const pattern=group?.pattern;
    if(typeof pattern!=="string" || pattern.length>150 || !["summary","skills"].includes(group.section))continue;
    const ids=[...pattern.matchAll(/\[(\d+)\]/g)].map(m=>Number(m[1]));
    if(!ids.length || ids.length>5 || new Set(ids).size!==ids.length || ids.some(id=>!names[id] || used.has(id)))continue;
    const members=ids.map(id=>names[id]);
    if(members.length>1 && members.some(n=>personalStrength.test(n)))continue;
    if(linkable.some(([practice,tool])=>{
      const first=members.findIndex(n=>practice.test(n));
      const last=members.findIndex(n=>tool.test(n));
      return (first>=0 || last>=0) && (first<0 || last<first);
    }))continue;
    const action=lang==="en" && group.section==="summary" && /^Worked on /u.test(pattern);
    const rest=(action?pattern.slice(10):pattern).replace(/\[\d+\]/g," ");
    if(/^[ ,]*$/.test(pattern) || /,\s*,/u.test(pattern) || !/\[\d+\]$/u.test(pattern))continue;
    if(!/^[\p{L}\p{M} ,、،&()\-]*$/u.test(rest) ||
      (rest.toLowerCase().match(/[\p{L}\p{M}]+/gu)||[]).some(w=>joiners[lang]?!allowed.has(w):!stops.has(w)))continue;
    const phrase=pattern.replace(/\[(\d+)\]/g,(_,id)=>{
      const name=names[Number(id)];
      return lang==="en" && workArea.test(name)?name.toLowerCase():name;
    }).trim();
    if(ids.some(id=>!atsHas(phrase,names[id])) || /[,،]\s*[,،]/u.test(phrase))continue;
    // Domains fit the profile. A disconnected product list does not.
    const domain=ids.some(id=>workArea.test(names[id]));
    if(action){
      if(workSentence || !domain)continue;
      workSentence=phrase+".";
    }else (domain && group.section==="summary" ? areas : skills).push(phrase);
    ids.forEach(id=>used.add(id));
  }
  const leftovers=names.filter((_,id)=>!used.has(id));
  areas.push(...leftovers.filter(name=>workArea.test(name)));
  skills.push(...fallbackSkillPhrases(leftovers.filter(name=>!workArea.test(name)),lang));
  if(areas.length || workSentence){
    const sentence=[workSentence,areas.length && workPhrase(areas,lang,true)].filter(Boolean).join(" ");
    const profile=(next.summary || "").trim();
    const boundary=profile.search(/\s+[•▪●]\s+|(?<=[.!?。])\s+(?=(?:based in|available|languages?|fluent in)\b)/iu);
    if(boundary>0)next.summary=profile.slice(0,boundary)+(/^\s*[•▪●]/u.test(profile.slice(boundary))?" • ":" ")+sentence+profile.slice(boundary);
    else next.summary=[profile.replace(/([^.!?。।])$/u,"$1."),sentence].filter(Boolean).join(" ");
  }
  if(skills.length){
    let block=next.sections.find(s=>s.visible && (s.type==="skills" || s.type==="custom" && /skills?/iu.test(s.title)));
    if(!block){
      block=newSection("skills",localizedSection("skills",lang));
      next.sections.push(block);
    }
    const separator=lang==="ar"?"، ":["zh","ja"].includes(lang)?"、 ":", ";
    const lines=block.text.trim().split(/\r?\n/).map(line=>line.replace(/[\s,،;·|]+$/u,"")).filter(Boolean);
    block.text=[...lines,skills.join(separator)].join("\n");
  }
  return {doc:next,used:used.size};
}

// Keyword drafts may recover evidence from the source CV, but never change
// the template, title, contact fields or introduce other missing requirements.
export function restoreSelectedAtsTerms(doc,job,sourceCv,selected){
  const requested=new Set(selected);
  let next=doc;
  let report=atsReport(next,job,{sourceCv});
  const fixes=atsFixes(doc,job,{sourceCv,allowHeadline:false,individualSkills:true,includeAll:true});
  for(const fix of fixes){
    if(!/^(?:abbreviation-|restore-(?:bullets-|summary-|certification-)|skill-)/.test(fix.id))continue;
    const candidate=fix.apply(next);
    if(!candidate)continue;
    const updated=atsReport(candidate,job,{sourceCv});
    const gains=report.missing.filter(k=>updated.keywords.some(t=>t.term===k.term && t.inResume));
    if(!gains.length || gains.some(k=>!requested.has(k.term)) || updated.score<report.score)continue;
    if(report.keywords.some(k=>k.inResume && !updated.keywords.some(t=>t.term===k.term && t.inResume)))continue;
    next=candidate;
    report=updated;
    if(!report.missing.some(k=>requested.has(k.term)))break;
  }
  return next;
}

// Prefer the exact score, then the smallest excess, then the smallest shortfall.
export const atsTargetDistance=(score,target)=>score>=target ? score-target : 101+target-score;

// Only retain reversible ATS wording. Contacts, restored achievements and
// independently reviewed agent edits always remain in the résumé.
function atsWording(doc) {
  const fields=new Map([["headline",{owner:doc.personal,key:"headline"}],["summary",{owner:doc,key:"summary"}]]);
  for (const section of doc.sections.filter(s=>s.visible)) {
    if (section.type==="skills" || (section.type==="custom" && /skill/i.test(section.title)))
      fields.set("skills/"+section.id,{owner:section,key:"text"});
    const seen=new Set();
    for (const item of section.items || []) {
      if (!item.bullets) continue;
      const identity=item.reviewId || JSON.stringify([item.name,item.title,item.company,item.start,item.end]);
      const id="bullets/"+section.id+"/"+textFingerprint(identity);
      if (seen.has(id)) fields.delete(id);
      else fields.set(id,{owner:item,key:"bullets"});
      seen.add(id);
    }
  }
  return fields;
}
const atsContext=(job,cv)=>textFingerprint(JSON.stringify([job.trim().replace(/\s+/g," "),cv.trim()]));

export function rememberAtsWording(before,after,job,sourceCv,{headlineOnly=false,reviewedProse=false}={}) {
  const context=atsContext(job,sourceCv);
  const previous=before.atsWording?.context===context ? before.atsWording.fields : {};
  const fields={}, original=atsWording(before);
  for (const [id,{owner,key}] of atsWording(after)) {
    if (headlineOnly && id!=="headline") continue;
    const old=original.get(id);
    const from=old?.owner[key] ?? "";
    const previousEdit=previous?.[id];
    const tracked=previousEdit?.after===textFingerprint(from) && typeof previousEdit.before==="string";
    const initial=tracked ? previousEdit.before : from;
    if (initial===owner[key]) continue;
    // A lower target can roll back optional wording, but must not silently
    // restore an older, unreviewed summary or a previous role description.
    if (reviewedProse && owner[key]!==from && (id==="summary" || key==="bullets")) continue;
    if (key==="bullets" && owner[key]!==from) {
      const oldLines=from.split("\n"), newLines=owner[key].split("\n");
      if (oldLines.length!==newLines.length || oldLines.some((line,i)=>
        line!==newLines[i] && improveBullet(line).text!==newLines[i])) continue;
    }
    fields[id]={before:initial,after:textFingerprint(owner[key])};
    if ((!old || (tracked && previousEdit.created)) && key==="text") fields[id].created=owner.title;
  }
  if (Object.keys(fields).length) after.atsWording={context,fields};
  else delete after.atsWording;
}

function beforeOptionalAtsEdits(doc,job,sourceCv,allowHeadline) {
  if (doc.atsWording?.context!==atsContext(job,sourceCv)) return null;
  const base=cloneResume(doc);
  let restored=false;
  for (const [id,{owner,key}] of atsWording(base)) {
    const edit=doc.atsWording.fields?.[id];
    if ((!allowHeadline && id==="headline") || typeof edit?.before!=="string" ||
        edit.after!==textFingerprint(owner[key])) continue;
    if (edit.created===owner.title && !edit.before && key==="text") base.sections=base.sections.filter(s=>s!==owner);
    else owner[key]=edit.before;
    restored=true;
  }
  return restored ? base : null;
}

// Choose a combination for the requested score. Keep alternate compact drafts so a
// larger change that overflows the template cannot displace a fitting alternative.
function raiseAtsTarget(resume, job, {target,sourceCv="",allowHeadline=true,measuredPages,measure,agentFixes=[],includeAll=false}) {
  const tuned=isAgentTuned(resume,job);
  const initial=displayedAtsReport(resume,job,{sourceCv,measuredPages});
  const start=initial.score;
  const matched=report=>new Set(report.keywords.filter(keyword=>keyword.inResume).map(keyword=>keyword.term));
  const baseline={doc:resume,score:start,pages:measuredPages,applied:[],matches:matched(initial)};
  if ((!includeAll && start>=target) || !job?.trim() || !resumeText(resume).trim()) return baseline;
  const fixes=[...agentFixes,...atsFixes(resume,job,{sourceCv,allowHeadline,individualSkills:true,includeAll})];
  const postingKeywords=jobKeywords(job,resume);
  const scoring={sourceCv,measuredPages:resume.settings.pages,targetTitle:postingTitle(job),
    normalizedSource:atsNorm(sourceCv),keywordsFor:()=>postingKeywords};
  const size=doc=>resumeText(doc).length;
  const preservesMatches=(before,after)=>[...before.matches].every(term=>after.matches.has(term));
  const rank=(a,b)=>(includeAll ? b.matches.size-a.matches.size || b.score-a.score :
    atsTargetDistance(a.score,target)-atsTargetDistance(b.score,target)) || a.applied.length-b.applied.length || a.size-b.size;
  let states=[{...baseline,tuned,size:size(resume)}];
  for (const fix of fixes) {
    const candidates=[...states];
    for (const state of states) {
      if (!includeAll && state.score>=target) continue;
      const doc=fix.apply(state.doc);
      if (!doc || (doc.template===state.doc.template && resumeText(doc)===resumeText(state.doc))) continue;
      const reviewed=state.tuned || fix.agent===true;
      // Only fitting candidates may be committed, so evaluate their text with the
      // length credit they would get after a successful measurement.
      const report=atsReport(doc,job,scoring);
      const next={doc,score:displayedAtsScore(report.score,reviewed),matches:matched(report),tuned:reviewed,
        size:size(doc),applied:[...state.applied,fix.label]};
      if(next.score<state.score || includeAll && !preservesMatches(state,next))continue;
      candidates.push(next);
    }
    if (candidates.length<=64) {states=candidates;continue;}
    const byScore=new Map();
    for (const candidate of candidates) {
      const key=candidate.score+":"+candidate.tuned+":"+candidate.doc.template+(includeAll?":"+JSON.stringify([...candidate.matches].sort()):"");
      const pair=byScore.get(key);
      if (!pair) {byScore.set(key,[candidate,candidate]);continue;}
      if (candidate.applied.length<pair[0].applied.length ||
          candidate.applied.length===pair[0].applied.length && candidate.size<pair[0].size) pair[0]=candidate;
      if (candidate.size<pair[1].size) pair[1]=candidate;
    }
    states=[...new Set([...byScore.values()].flat())];
    if(includeAll)states=states.sort(rank).slice(0,64);
  }
  const ordered=states.filter(s=>s.applied.length &&
    (s.score>start || includeAll && s.matches.size>baseline.matches.size)).sort(rank);
  for (const state of ordered) {
    const fit=measure(state.doc);
    if (!fit.fits) continue;
    // Continue an existing agent-tuned revision through these controlled edits.
    // A previously untuned draft needs an actual validated agent replacement.
    if (state.tuned) markAgentTuned(state.doc,job);
    const report=displayedAtsReport(state.doc,job,{sourceCv,measuredPages:fit.pages});
    const result={doc:state.doc,applied:state.applied,pages:fit.pages,score:report.score,matches:matched(report)};
    if (includeAll ? result.score>=start && preservesMatches(baseline,result) &&
      (result.score>start || result.matches.size>baseline.matches.size) : result.score>start)return result;
  }
  return baseline;
}

export function planAtsTarget(resume,job,options) {
  const {target,sourceCv="",allowHeadline=true}=options;
  const direct=raiseAtsTarget(resume,job,options);
  if (!job?.trim()) return direct;
  let result=direct;
  // A one-point change can require a different combination of evidence-backed
  // skills. Re-plan from the wording before those edits, even after reopening.
  const base=options.includeAll || direct.score===target ? null : beforeOptionalAtsEdits(resume,job,sourceCv,allowHeadline);
  if (base) {
    if (isAgentTuned(resume,job)) markAgentTuned(base,job);
    const fit=options.measure(base);
    const alternate=raiseAtsTarget(base,job,{...options,measuredPages:fit.pages});
    if ((alternate.applied.length || fit.fits) &&
        atsTargetDistance(alternate.score,target)<atsTargetDistance(direct.score,target) &&
        (alternate.doc.template!==resume.template || resumeText(alternate.doc)!==resumeText(resume))) {
      result={...alternate,applied:["Adjusted the earlier ATS wording for this target"]};
    }
  }
  if (result.doc!==resume) rememberAtsWording(resume,result.doc,job,sourceCv,{reviewedProse:Boolean(options.agentFixes?.length)});
  return result;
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
// personal wording is cleaned without replacing the writer’s details, and the bolded job terms are updated.
// Nothing is added from outside the resume and the original CV.
export function retargetResume(doc, jobText, {sourceCv = "", targetTitle = "", jobTitle = ""} = {}) {
  const next = JSON.parse(JSON.stringify(doc));
  const terms = jobKeywords(jobText).map(k=>k.term);
  const relevance = line => terms.filter(term => normalizeForMatch(line).includes(" " + term + " ")).length;
  const byRelevance = text => String(text || "").split(/\r?\n/).filter(Boolean)
    .map((line, index) => ({line, index, hits: relevance(line)}))
    .sort((a, b) => b.hits - a.hits || a.index - b.index).map(x => x.line).join("\n");
  for (const section of next.sections) {
    if (section.type === "experience" || section.type === "projects") {
      for (const item of section.items) item.bullets = selectHighlights(fmtLines(item.bullets),section.type,Infinity,relevance).join("\n");
    } else if ((section.type === "skills" || (section.type === "custom" && /skill/i.test(section.title))) && section.text.includes("\n")) {
      section.text = byRelevance(groupedCompetencies(section.text,sourceCv || doc.sourceCv));
    }
  }
  const newTitle = documentJobTitle(jobText,jobTitle,targetTitle);
  // Without a title in the new posting, a headline that was the previous job's title is not kept: the candidate's
  // own headline from their CV (or latest job title) is used instead.
  const previousJobTitle = doc.atsJob ? documentJobTitle(doc.atsJob) : "";
  const ownHeadline = () => {
    const cv = sourceCv ? parseCv(sourceCv) : null;
    return cv?.personal.headline || next.sections.find(s => s.type === "experience" && s.items.length)?.items[0]?.title || "";
  };
  next.personal.headline = newTitle ||
    (previousJobTitle && next.personal.headline === previousJobTitle ? ownHeadline() || next.personal.headline : next.personal.headline);
  next.sourceLanguage ||= detectLanguage(resumeText(doc));
  next.postingLanguage=detectLanguage(jobText);
  // A manually written introduction can include unique facts on its very first line.
  if (!next.summary?.trim()) next.summary=localSummary(next,jobText);
  else next.summary=next.summary.split(/(?<=[.!?])\s+|\n/u)
    .map(line=>removeSummaryPronoun(line,next.language || next.sourceLanguage)).join(" ");
  const match = keywordCoverage(resumeText(next), jobText, {resume: next, sourceCv});
  const text = resumeText(next);
  const skillSet = new Set(skillList(next).map(skill => skill.toLowerCase()));
  next.focus = match ? match.matched.filter(term => !genericJobWords.has(term)).map(term => originalCase(term, text))
    .filter(term => skillSet.has(term.toLowerCase()) || /^[A-Z0-9+#./-]{2,}$/.test(term)).slice(0, 20) : [];
  next.atsJob = jobText;
  next.builtFor = jobText;
  if (sourceCv) next.sourceCv = sourceCv;
  return cleanResumeProse(next);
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
  // Don't merge a location or skill on the previous line with "We are hiring".
  const name = "([A-Z][\\w&.'’-]*(?:[ \\t]+(?:[A-Z][\\w&.'’-]*|&|of|and|de|und)){0,4})";
  const topRows=text.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  const header=topRows[1] || "";
  const employer=header.match(/^([\p{Lu}][\p{L}\d& .’'-]{1,70}?)\s+(?:\([^()]+\)|[–—]\s+.+)$/u);
  if(employer && !postingRoleRe.test(employer[1]) && !/^(?:about|we |you |your |our |dein|wir |what )/i.test(employer[1]))return employer[1].trim();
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
  // Many pasted postings show the employer on a line of its own below the title.
  return topRows.slice(0,4).find(line=>/^[\p{Lu}][\p{L}\p{N} .&’'-]{2,75}$/u.test(line) &&
    employerSuffix.test(line)) || "";
}

// Only accept a postal address attributed to the employer in the posting.
export function postingAddress(description,company=postingCompany(description)){
  const rows=String(description||"").split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  const label=/^(?:employer(?:'s)? address|company address|office address|postal address|registered office|firmenanschrift|unternehmensanschrift|anschrift des (?:unternehmens|arbeitgebers))\s*[:：]\s*(.*)$/i;
  const addressLine=line=>line && line.length<=160 && !/https?:|@|[?!]|\b(?:experience|bewerben|apply|remote|salary|send your)\b/i.test(line);
  const street=line=>addressLine(line) && /\d/u.test(line) && /(?:\b(?:street|st\.?|road|rd\.?|lane|ln\.?|avenue|ave\.?|boulevard|blvd|drive|rue|platz|rue de|calle)\b|(?:straße|strasse|str\.|platz|weg|allee)\s*\d)/iu.test(line);
  const postal=line=>addressLine(line) && line.length<=75 && /^(?:\d{4,6}(?:-\d{4})?\s+[\p{L}][\p{L} .,’'-]*|[\p{L}][\p{L} .,’'-]+(?:\d{4,6}(?:-\d{4})?|[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}))(?:,\s*[\p{L} .'-]+)?$/iu.test(line);
  for(let i=0;i<rows.length;i++){
    const labeled=rows[i].match(label);
    const employer=company && rows[i].replace(/^(?:company|employer|unternehmen|firma)\s*:\s*/i,"").toLowerCase()===company.trim().toLowerCase();
    if(!labeled && !employer)continue;
    const inline=labeled?.[1], first=inline || rows[i+1];
    if(!addressLine(first) || /:/.test(first) || !(street(first) || (labeled && /\d/.test(first) && /\p{L}/u.test(first))))continue;
    const second=rows[i+(inline?1:2)];
    return [first,postal(second)?second:""].filter(Boolean).join(", ");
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

// Word uses real paragraph borders, headings and selectable runs. Keep the
// existing default styles for every document outside the paired collection.
function pairedWord(doc){
  const design=pairedDesign(doc.template);
  if(!design)return null;
  const rtl=languageAttributes(doc.language || doc.sourceLanguage).includes('dir="rtl"');
  const start=rtl?"right":"left",end=rtl?"left":"right";
  const align=design.center?"center":design.end?end:start;
  const accent=safeColor(doc.settings.accent).slice(1);
  const mix=(base,weight)=>base.match(/../g).map((part,i)=>Math.round(
    parseInt(part,16)*(1-weight)+parseInt(accent.slice(2*i,2*i+2),16)*weight
  ).toString(16).padStart(2,"0")).join("");
  const ink=doc.settings.accentSelected?accent:mix("14232c",.7), wash=mix("ffffff",.08);
  const face=doc.settings.font || design.face;
  const rule=(sides,size=6,style="single")=>'<w:pBdr>'+sides.map(side=>
    '<w:'+side+' w:val="'+style+'" w:sz="'+size+'" w:space="4" w:color="'+ink+'"/>').join("")+'</w:pBdr>';
  const tint='<w:shd w:val="clear" w:fill="'+wash+'"/>';
  const header={
    top:rule(["top"],30),double:rule(["bottom"],6,"double"),end:rule([end],22),
    box:rule(["top","left","bottom","right"]),bottom:rule(["bottom"]),contact:"",
    tint,start:rule([start],24),pair:rule(["top","bottom"],12),strip:"",
    heavy:rule(["bottom"],18),corner:rule(["top",start],10),plain:"",short:""
  }[design.rule];
  const heading={
    plain:"",center:"",bottom:rule(["bottom"]),top:rule(["top"]),tint,
    start:rule([start],16),sides:rule(["top","bottom"]),short:rule(["bottom"],4)
  }[design.heading];
  return {align,ink,face,body:design.body,
    name:{bold:!design.light,size:design.size*2,face,color:design.end?ink:"19232c"},
    nameLayout:{align,decoration:header,keepNext:true,spaceAfter:80},
    contactLayout:{align,spaceAfter:160,decoration:design.rule==="strip"?tint:design.rule==="contact"?rule(["top"]):""},
    heading,headingAlign:["center","sides"].includes(design.heading)?"center":"",
    caps:!["charter","grove","journal","signal","pavilion","meridian","harbor"].includes(doc.template)};
}
function pairedLetterBody(cover,design){
  const {sender,recipient}=cover;
  const para=(text,opts,layout)=>text?docxParagraph(docxRun(text,opts),layout):"";
  return [
    para(sender.name,design.name,design.nameLayout),
    para(cleanCoverTitle(sender.headline),{bold:true,color:design.ink},{align:design.align,keepNext:true}),
    para([sender.email,sender.phone,sender.location].filter(Boolean).join(" · "),{size:19},design.contactLayout),
    para(formatLetterDate(cover.date,cover.language),{color:"46525a"},{spaceAfter:140}),
    ...[recipient.name,recipient.company,recipient.address].filter(Boolean).flatMap(s=>s.split(/\r?\n/)).map(s=>para(s,{}, {keepNext:true,spaceAfter:20})),
    para(coverSubjectLine(cover),{bold:true,face:design.face,color:design.ink},{style:"Heading1",keepNext:true}),
    para(cover.greeting,{}, {keepNext:true,spaceAfter:140}),
    ...cover.paragraphs.map(p=>para(p,{}, {spaceAfter:160})),
    para(cover.closing,{}, {keepNext:true,spaceAfter:20}),para(sender.name)
  ].join("");
}

function docxRun(text, {bold = false, size = 0, color = "", face = ""} = {}) {
  const props = (RESUME_FONTS.includes(face) ? '<w:rFonts w:ascii="'+face+'" w:hAnsi="'+face+'"/>' : "") + (bold ? "<w:b/>" : "") + (color ? '<w:color w:val="' + color + '"/>' : "") +
    (size ? '<w:sz w:val="' + size + '"/><w:szCs w:val="' + size + '"/>' : "");
  return "<w:r>" + (props ? "<w:rPr>" + props + "</w:rPr>" : "") + '<w:t xml:space="preserve">' + xmlEscape(text) + "</w:t></w:r>";
}

function docxParagraph(runs, {style = "", align = "", spaceAfter = null, keepNext = false, numbered = false, pageBreakBefore = false, decoration = ""} = {}) {
  const props = (style ? '<w:pStyle w:val="' + style + '"/>' : "") + (keepNext ? "<w:keepNext/>" : "") +
    (pageBreakBefore ? "<w:pageBreakBefore/>" : "") + (numbered ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : "") +
    decoration + (spaceAfter !== null ? '<w:spacing w:after="' + spaceAfter + '"/>' : "") + (align ? '<w:jc w:val="' + align + '"/>' : "");
  return "<w:p>" + (props ? "<w:pPr>" + props + "</w:pPr>" : "") + (Array.isArray(runs) ? runs.join("") : runs) + "</w:p>";
}

export function resumeDocxXml(resume, urls = []) {
  resume = printFields(resume);
  const p = resume.personal;
  const out = [];
  const run = (value,options) => socialParts(value, part => part ? docxRun(part,options) : "", (label,url) => {
    const id = "social" + urls.push(url);
    return '<w:hyperlink r:id="' + id + '">' + docxRun(label,{...options,color:"175B77"}) + '</w:hyperlink>';
  });
  const lines = text => String(text || "").split(/\r?\n/).map(line => line.replace(/^[•\-*·]\s*/, "").trim()).filter(Boolean);
  const pair=pairedWord(resume);
  if (p.name) out.push(docxParagraph(run(p.name, pair?.name || {bold: true, size: 36}), pair?.nameLayout || {align: "center", spaceAfter: 40}));
  if (p.headline) out.push(docxParagraph(run(p.headline, {size: 24, color: pair?.ink || "333333"}), {align: pair?.align || "center", spaceAfter: 40}));
  const contact=[p.email,p.phone,p.location].filter(Boolean).map(value=>run(value,{size:19}));
  for(const link of resumeHeaderLinks(p)){
    const id="social"+urls.push(link.href);
    contact.push('<w:hyperlink r:id="'+id+'">'+docxRun(link.label,{size:19,color:"175B77"})+'</w:hyperlink>');
  }
  if(contact.length)out.push(docxParagraph(contact.join(docxRun(" | ",{size:19})),pair?.contactLayout || {align:"center",spaceAfter:160}));
  groupBadgeHeading(out,resume,out.length);
  if (String(resume.summary || "").trim()) {
    out.push(docxParagraph(run(resumeLabels(resume).summary), {style: "Heading1", keepNext: true}));
    out.push(docxParagraph(run(resume.summary)));
  }
  for (const section of resume.sections) {
    if (section.visible === false) continue;
    const type = SECTION_TYPES[section.type];
    if (!type) continue;
    const hasContent = type.mode === "text" ? String(section.text || "").trim() : section.items?.length;
    if (!hasContent) continue;
    out.push(docxParagraph(run(section.title || type.label), {style: "Heading1", keepNext: true, pageBreakBefore:resume.settings.pages === 2 && resume.pageBreakBefore === section.id}));
    if (section.type === "skills") {
      const format = resume.settings.competencyFormat;
      for (const row of competencyRows(section.text,format)) out.push(docxParagraph(run(row)));
      continue;
    }
    if (type.mode === "text") {
      const entries = lines(section.text);
      const list = section.type === "achievements" || entries.length > 1 && entries.every(e => e.length > 60);
      for (const entry of entries) out.push(docxParagraph(run(entry), {numbered: list}));
      continue;
    }
    for (const item of section.items) {
      // Keep the displayed language/level separator in the Word text layer.
      if (section.type === "languages") {
        const name = String(item.name || "").trim(), level = String(item.level || "").trim().replace(/^\((.*)\)$/, "$1");
        if (name || level) out.push(docxParagraph(run([name, level].filter(Boolean).join(" – ")), {spaceAfter: 20}));
        continue;
      }
      const plain = type.fields.filter(([, , kind]) => !kind).map(([key]) => [key, String(item[key] || "").trim()]).filter(([, v]) => v);
      const dateKeys = new Set(["start", "end", "date"]);
      const heads = plain.filter(([key]) => !dateKeys.has(key) && key !== "location" && key !== "link" && key !== "kind")
        .sort(([a], [b]) => section.type === "education" ? (a === "degree" ? -1 : b === "degree" ? 1 : 0) : 0);  // "M.Sc. … — TU Munich"
      const dates = [item.start, item.end].map(v => String(v || "").trim()).filter(Boolean).join(" – ") || String(item.date || "").trim();
      const meta = [item.location, item.kind, dates].map(v => String(v || "").trim()).filter(Boolean).join(" | ");
      if (heads.length) {
        out.push(docxParagraph([run(heads[0][1], {bold: true}), ...heads.slice(1).map(([, v]) => run(" · " + v))],
          {keepNext: true, spaceAfter: meta ? 0 : 60}));
      }
      if (meta) out.push(docxParagraph(run(meta, {size: 19, color: "555555"}), {keepNext: true, spaceAfter: 60}));
      if (String(item.link || "").trim()) out.push(docxParagraph(run(String(item.link).trim(), {size: 19, color: "555555"}), {spaceAfter: 60}));
      for (const [key, , kind] of type.fields) {
        if (kind === "text") for (const line of lines(item[key])) out.push(docxParagraph(run(line)));
        if (kind === "bullets") for (const line of lines(item[key])){
          const label=section.type==="experience" && experienceSubheading(line);
          out.push(docxParagraph(run(line,{bold:label}), {numbered:!label,keepNext:label,spaceAfter:20}));
        }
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

function docxFonts(font, fallback) {
  const face = RESUME_FONTS.includes(font) ? font : fallback;
  return `<w:rFonts w:ascii="${face}" w:hAnsi="${face}" w:eastAsia="${face}" w:cs="${face}"/>`;
}

function xmlDocumentLanguage(xml,language){
  if(!languageAttributes(language).includes('dir="rtl"'))return xml;
  return xml.replace(/<w:p>(<w:pPr>)?/g,(_,props)=>props?"<w:p><w:pPr><w:bidi/>":"<w:p><w:pPr><w:bidi/></w:pPr>")
    .replace(/<w:r>(<w:rPr>(.*?)<\/w:rPr>)?(<w:t[^>]*>)(.*?)<\/w:t><\/w:r>/gs,
      (_,props,options="",tag,text)=>text.split(/([+\d][\d(). +–-]{5,}\d)/g).filter(Boolean).map(part=>
        "<w:r><w:rPr>"+options+(/[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(part)?'<w:rtl/>':'<w:rtl w:val="0"/>')+"</w:rPr>"+tag+part+"</w:t></w:r>").join(""));
}
function docxStyles(resume) {
  const pair=pairedWord(resume);
  const language=documentLanguage(resume.language || resume.sourceLanguage) || "en";
  const script=new Intl.Locale(language).maximize().script;
  const font=({Arab:"Noto Naskh Arabic",Hebr:"Arial",Deva:"Nirmala UI",Hans:"Microsoft YaHei",Hant:"Microsoft JhengHei",Jpan:"Yu Gothic",Kore:"Malgun Gothic",Thai:"Leelawadee UI"})[script] || "Calibri";
  const concise = resume.lengthChoice === "1" && resume.settings.pages === 1;
  const halfPoints = resume.settings.sizeSelected || resume.settings.autoSize===false
    ? Math.round(2*(Number(resume.settings.size)||10.5))
    : concise ? Math.round(2 * Math.max(9, Math.min(10, Number(resume.settings.size) || 10))) : 21;
  const line=resume.settings.leadingSelected?Math.round(240*(Number(resume.settings.leading)||1.35)):concise?240:264;
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
  '<w:docDefaults><w:rPrDefault><w:rPr>' + docxFonts(resume.settings.font || (script==="Latn" && pair?.body),font) +
  '<w:sz w:val="' + halfPoints + '"/><w:szCs w:val="' + halfPoints + '"/><w:lang w:val="'+language+'" w:eastAsia="'+language+'" w:bidi="'+language+'"/></w:rPr></w:rPrDefault>' +
  '<w:pPrDefault><w:pPr><w:spacing w:after="' + (concise ? 20 : 60) + '" w:line="' + line + '" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
  '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
  '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
  '<w:pPr><w:keepNext/>'+(pair ? pair.heading : '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="999999"/></w:pBdr>')+'<w:spacing w:before="' + (concise ? 90 : 200) + '" w:after="' + (concise ? 40 : 80) + '"/>'+(pair?.headingAlign?'<w:jc w:val="center"/>':'')+'<w:outlineLvl w:val="0"/></w:pPr>' +
  '<w:rPr>'+(pair?.face && RESUME_FONTS.includes(pair.face)?'<w:rFonts w:ascii="'+pair.face+'" w:hAnsi="'+pair.face+'"/>':'')+
  '<w:b/>'+(pair && (!pair.caps || resume.sender)?'':'<w:caps/>')+(resume.settings.accentSelected?'<w:color w:val="'+safeColor(resume.settings.accent).slice(1)+'"/>':pair?'<w:color w:val="'+pair.ink+'"/>':'')+
  '<w:sz w:val="23"/><w:szCs w:val="23"/></w:rPr></w:style>' +
  '<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="360"/></w:pPr></w:style>' +
  "</w:styles>";
}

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

function imageRun(id,name,rel,width,height,shape="rect"){
  return '<w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><wp:extent cx="'+width+'" cy="'+height+'"/><wp:docPr id="'+id+'" name="'+xmlEscape(name)+'"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="'+id+'" name="'+xmlEscape(name)+'"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="'+rel+'"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+width+'" cy="'+height+'"/></a:xfrm><a:prstGeom prst="'+shape+'"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
}

function groupBadgeHeading(paragraphs,resume,count){
  if(resume.settings.certificatePlacement!=="header")return;
  const badges=certificateBadges(resume);
  if(!badges.length)return;
  const runs=badges.map((item,i)=>imageRun(i+2,item.name,"cert"+(i+1),936000,540000)).join("");
  const width=badges.length*1500;
  const cell=(content,w)=>'<w:tc><w:tcPr><w:tcW w:w="'+w+'" w:type="dxa"/></w:tcPr>'+content+'</w:tc>';
  const header=paragraphs.splice(0,count).join("") || "<w:p/>";
  paragraphs.unshift('<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/></w:tblPr><w:tblGrid><w:gridCol w:w="'+(9800-width)+'"/><w:gridCol w:w="'+width+'"/></w:tblGrid><w:tr>'+cell(header,9800-width)+cell(docxParagraph(runs,{align:"right"}),width)+'</w:tr></w:tbl>');
}
function packResumeDocx(files,settings,badges=[]){
  const docRel="word/_rels/document.xml.rels", types="[Content_Types].xml";
  const relationship=(id,kind,target)=>'<Relationship Id="'+id+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/'+kind+'" Target="'+target+'"/>';
  const embed=(path,data)=>{files["word/media/"+path]=Uint8Array.from(atob(data.split(",")[1]),c=>c.charCodeAt(0));};
  if(portraitTag(settings) || badges.length)files[types]=files[types].replace("</Types>",'<Default Extension="jpg" ContentType="image/jpeg"/></Types>');
  if(portraitTag(settings)){
    const drawing=imageRun(1,"Profile photo","portrait",648000,648000,settings.portraitShape==="round"?"ellipse":"rect");
    files["word/document.xml"]=files["word/document.xml"].replace("<w:body>",'<w:body><w:p><w:pPr><w:jc w:val="'+(settings.portraitSide==="right"?"right":"left")+'"/></w:pPr>'+drawing+'</w:p>');
    embed("portrait.jpg",settings.portrait);
    files[docRel]=files[docRel].replace("</Relationships>",relationship("portrait","image","media/portrait.jpg")+"</Relationships>");
  }
  if(badges.length){
    const rels=[], runs=[];
    for(const [i,item] of badges.entries()){
      const id="cert"+(i+1),path=id+".jpg";
      embed(path,item.badge.image);
      rels.push(relationship(id,"image","media/"+path));
      runs.push(imageRun(i+2,item.name,id,936000,540000));
    }
    if(settings.certificatePlacement==="header"){
      files[docRel]=files[docRel].replace("</Relationships>",rels.join("")+"</Relationships>");
      return zipStore(files);
    }
    files["word/footer1.xml"]='<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:p><w:pPr><w:jc w:val="right"/></w:pPr>'+runs.join('<w:r><w:t xml:space="preserve"> </w:t></w:r>')+'</w:p></w:ftr>';
    files["word/_rels/footer1.xml.rels"]='<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+rels.join("")+'</Relationships>';
    files[docRel]=files[docRel].replace("</Relationships>",relationship("certFooter","footer","footer1.xml")+"</Relationships>");
    files[types]=files[types].replace("</Types>",'<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>');
    files["word/document.xml"]=files["word/document.xml"].replace("<w:sectPr>",'<w:sectPr><w:footerReference w:type="default" r:id="certFooter"/>')
      .replace(/(<w:pgMar[^>]* w:bottom=")\d+"/,(_,prefix)=>prefix+'1360"').replace('w:footer="0"','w:footer="280"');
  }
  return zipStore(files);
}

export function coverDocx(cover){
  const sections=[cover.sender.name,cover.sender.headline,cover.sender.email,cover.sender.phone,cover.sender.location,"",
    cover.recipient.company,cover.recipient.address,formatLetterDate(cover.date,cover.language),coverSubjectLine(cover),
    cover.greeting,...cover.paragraphs,cover.closing,cover.sender.name];
  const base=resumeDocxXml({...emptyResume(),settings:cover.settings});
  const pair=pairedWord(cover);
  const body=pair?pairedLetterBody(cover,pair):sections.map((line,i)=>docxParagraph(docxRun(line || "",{bold:i===0 || i===9}))).join("");
  const xml=xmlDocumentLanguage(base.replace(/<w:body>[\s\S]*?<w:sectPr>/,"<w:body>"+body+"<w:sectPr>"),cover.language);
  return packResumeDocx({...docxParts,"word/document.xml":xml,"word/styles.xml":docxStyles(cover),"word/numbering.xml":docxNumbering},cover.settings);
}
export function resumeDocx(resume) {
  const title = xmlEscape([resume.personal.name, resume.personal.headline].filter(Boolean).join(" – ") || "Résumé");
  const core = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">' +
    "<dc:title>" + title + "</dc:title><dc:creator>" + xmlEscape(resume.personal.name || "") + "</dc:creator></cp:coreProperties>";
  const urls = [];
  const documentXml=xmlDocumentLanguage(resumeDocxXml(resume,urls),resume.language || resume.sourceLanguage);
  const rels = "word/_rels/document.xml.rels";
  const socialRels = urls.map((url,i) => '<Relationship Id="social' + (i+1) +
    '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" TargetMode="External" Target="' + xmlEscape(url) + '"/>').join("");
  return packResumeDocx({...docxParts,[rels]:docxParts[rels].replace("</Relationships>",()=>socialRels+"</Relationships>"), "docProps/core.xml": core, "word/document.xml": documentXml,
    "word/styles.xml": docxStyles(resume), "word/numbering.xml": docxNumbering},resume.settings,certificateBadges(resume));
}

// ---------- Centred template as files (DOCX and PDF) ----------
// centredBlocks() describes the résumé the way the builder's Centred template (sample layout A, renderFormatHtml) lays
// it out: centred upper-case name, green headline, contact lines, a grey rule, upper-case bold headings over a grey
// rule, summary paragraph, bold job title with an italic "Company, City | dates" line, bold key terms and figures in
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
  const r = printFields(migrateResume(resume)), p = r.personal, terms = emphasisTerms(r), blocks = [];
  const b = (kind, runs, extra = {}) => blocks.push({kind, runs, ...extra});
  if(p.name)b("name", [{text: p.name.toUpperCase(), size: CENTRED.name}], {align: "center"});
  if (p.headline) b("headline", [{text: p.headline, size: CENTRED.headline, color: CENTRED.green}], {align: "center"});
  const rows = [[p.phone && {text: p.phone}, p.email && {text: p.email, link: "mailto:" + p.email, color: CENTRED.blue, underline: true}, p.location && {text: p.location}].filter(Boolean),
    resumeHeaderLinks(p).map(link=>({text:link.label,link:link.href,color:CENTRED.blue,underline:true}))].filter(row=>row.length);
  for (const row of rows) b("contact", row.flatMap((item, i) => i ? [{text: "  |  "}, {...item, size: CENTRED.contact}] : [{...item, size: CENTRED.contact}]), {align: "center"});
  b("rule", []);
  const heading = title => b("heading", [{text: String(title).toUpperCase(), bold: true, size: CENTRED.heading}]);
  const bullets = (lines, extra = {}) => lines.forEach(line => b("bullet", emphasisRuns(line, terms), extra));
  if (r.summary) { heading(resumeLabels(r).summary); b("para",emphasisRuns(r.summary,terms)); }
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
        for (const group of experienceGroups(fmtLines(item.bullets))) {
          if (group.heading) b("para",[{text:group.heading,bold:true}],{keepNext:!!group.lines.length});
          bullets(group.lines);
        }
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
        const meta = [item.kind, item.role].map(s => String(s || "").trim()).filter(Boolean);
        const first = {gapBefore: i ? 1.25 : 0.2, keepNext: true};
        if (meta.length) b("para", [{text: meta.join("     ").toUpperCase(), bold: true, color: CENTRED.blue}], first);
        if (item.name) b("para", [{text: item.name.toUpperCase(), bold: true, color: CENTRED.blue, underline: true}], meta.length ? {keepNext: true} : first);
        if (item.date) b("para", [{text:item.date,italic:true}], {keepNext:Boolean(item.description || item.bullets)});
        if (stack) b("para", [{text:resumeLabels(r).stack+": "+stack}], {keepNext:Boolean(item.description || item.bullets)});
        if (item.description) b("para", emphasisRuns(item.description, terms));
        const highlights = fmtLines(item.bullets);
        if (highlights.length) { b("para", [{text: resumeLabels(r).highlights + ":", bold: true}], {gapBefore: 0.2, keepNext: true}); bullets(highlights, {hanging: true}); }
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
    } else if (section.type === "skills" && String(section.text || "").trim()) {
      const format = r.settings.competencyFormat, list = competencyRows(section.text,format);
      if (list.length) { heading(title); for (const line of list) b("para",[{text:line}]); }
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
  const firstBody=blocks.findIndex(b=>!["name","headline","contact"].includes(b.kind));
  groupBadgeHeading(out,resume,firstBody<0?blocks.length:firstBody);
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
    '<w:docDefaults><w:rPrDefault><w:rPr>' + docxFonts(resume.settings?.font,"Cambria") +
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
  return packResumeDocx({...docxParts, "word/_rels/document.xml.rels": c.rels, "docProps/core.xml": core, "word/document.xml": c.xml,
    "word/styles.xml": c.styles, "word/numbering.xml": c.numbering},resume.settings,certificateBadges(resume));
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
const aliasPattern = new RegExp("(?<![\\p{L}\\p{N}])(" + [...roleAliases.keys()].join("|") + ")(?![\\p{L}\\p{N}])", "giu");
export function searchRole(value) {
  const title=String(value || "").trim().replace(/\s+/g," ");
  return title.replace(aliasPattern, token => {
    // DE, DA, DS and BA are useful standalone shortcuts. In a full job title
    // they can be prepositions, country codes or product/module names.
    const short=token.toLowerCase();
    if(title.length!==token.length && ["de","da","ds","ba"].includes(short))return token;
    return roleAliases.get(short);
  });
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
  "artificial intelligence engineer": ["machine learning engineer", "mlops engineer", "ai developer"],
  "mlops engineer": ["machine learning engineer", "artificial intelligence engineer", "data scientist"],
  "machine learning engineer": ["ai engineer", "data scientist", "ml engineer"],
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
export function withinJobSearchWindow(job,days,now=Date.now()){
  // Never substitute discovery, update, or a provider query window for publication.
  if(Number(days)===1){
    const stamp=String(job.posted || "").trim();
    // TheirStack reports publication as a calendar day. Use its UTC day
    // convention only for this feed. Never turn yesterday into a fresh timestamp.
    if((job.provider==="theirStack" || job.source==="TheirStack") && /^\d{4}-\d{2}-\d{2}$/.test(stamp))
      return stamp===new Date(now).toISOString().slice(0,10);
    if(!/\d{1,2}:\d{2}.*(?:Z|[+-]\d{2}:?\d{2}|GMT|UTC)$/i.test(stamp))return false;
    return withinPostingWindow(job,1,now);
  }
  if(days && Date.parse(job.posted)>now)return false;
  if(job.agencyWindowDays>0 && job.agencyWindowDays<=days)return true;
  if(!days)return true;
  if(job.posted)return withinPostingWindow(job,days,now);
  if(job.updated && Number.isFinite(Date.parse(job.updated)))return withinPostingWindow({posted:job.updated},days,now);
  return true;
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
  return {ok, letter:generatedText(letter), warnings, words};
}

// Search profile extracted locally from the selected résumé.
const searchLevels=["Entry","Mid","Senior","Lead"];
const searchTools=["SQL","Python","Airflow","ETL","ELT","dbt","Spark","Kafka","Tableau","Power BI","Excel","AWS","Azure","Google Cloud",
  "BigQuery","Snowflake","Databricks","PostgreSQL","Git","Docker","Kubernetes","Terraform","Linux","Java","JavaScript",
  "TypeScript","React","Jenkins","Selenium","Postman","Figma","Salesforce","SAP","AutoCAD","Jira","Looker"];
const searchLanguages={de:"German|Deutsch|Allemand|Alemán",en:"English|Englisch|Anglais|Inglés",
  fr:"French|Französisch|Français|Francés",es:"Spanish|Spanisch|Español|Espagnol",nl:"Dutch|Niederländisch|Nederlands",
  it:"Italian|Italienisch|Italiano",pt:"Portuguese|Portugiesisch|Português",hi:"Hindi|हिन्दी|हिंदी",
  ar:"Arabic|Arabisch|العربية",ja:"Japanese|Japanisch|日本語",zh:"Chinese|Mandarin|Chinesisch|中文"};
const languageCodeFor=name=>Object.keys(searchLanguages).find(code=>new RegExp("^(?:"+searchLanguages[code]+")$","iu").test(name)) || "";

function experienceMonthsFor(roles,now=new Date()){
  const current=now.getFullYear()*12+now.getMonth();
  const months=new Set();
  for(const role of roles){
    const from=cvDateParts(role.start),to=cvDateParts(role.end);
    if(!from.year || (!to.year && !currentRole(role.end)))continue;
    const start=from.year*12+(from.month || 12)-1;
    const end=currentRole(role.end)?current:to.year*12+(to.month || 1)-1;
    for(let month=start;month<=Math.min(end,current);month++)months.add(month);
  }
  return months.size;
}

const dataEngineeringRole=/\b(?:data (?:platform )?engineer|analytics engineer|databricks engineer|etl developer)\b/i;
const explicitSearchRoles=Object.keys(similarTitles).sort((a,b)=>b.length-a.length);

export function cvSearchTitle(value,companies=[]){
  let title=cleanCoverTitle(value).replace(/\((?:full[- ]time|part[- ]time|contract|remote|hybrid|internship)\)/gi," ").trim();
  for(const company of companies.filter(Boolean).sort((a,b)=>b.length-a.length)){
    const prefix=new RegExp("^"+escapeRe(company.trim())+"(?=$|[\\s|&:–—,-])[\\s|&:–—,-]*","iu");
    title=title.replace(prefix,"");
  }
  title=searchRole(title.replace(/\b(ui|ux)\s*\/\s*(ui|ux)\b/gi,"$1 $2")).replace(/^(?:(?:working student|full[- ]time|part[- ]time)\s+)+/i,"");
  const parts=title.split(/\s+[&|]\s+/u).map(part=>part.trim()).filter(Boolean);
  if(parts.length>1){
    const roles=parts.filter(part=>employmentRoleRe.test(part));
    title=roles.find(part=>dataEngineeringRole.test(part)) || roles[0] || parts.at(-1);
  }
  title=title.replace(/\([^)]*\)|\[[^\]]*\]/g," ").replace(/\s+/g," ").trim();
  // Preserve specialisations on both sides of the occupation (Director of
  // Operations, Consultant SAP MM, Chef de projet). Remove work-pattern metadata.
  title=title.replace(/\s+[-–—]\s+(?:hybrid|remote|on[- ]?site|full[- ]time|part[- ]time)\b.*$/iu,"").trim();
  const words=title.match(/[\p{L}\p{N}+#.-]+/gu) || [];
  if(words.length>5){
    const normalized=normalizedRole(title);
    title=explicitSearchRoles.find(role=>(" "+normalized+" ").includes(" "+role+" ")) ||
      words.slice(-5).join(" ");
  }
  const acronyms=new Set(["II","III","IV","AI","API","BI","CNC","ETL","HR","IT","ML","QA","SAP","SEO","SRE","UI","UX","RN","CA","PHP","SQL","ERP","CRM","B2B","B2C","AWS","MM","FI","CO","SD"]);
  const joiners=new Set(["de","da","des","du","di","of","and","und","für","en","et","del"]);
  return title.trim().replace(/\p{L}[\p{L}\p{N}]*/gu,(word,i)=>i && joiners.has(word.toLowerCase())?word.toLowerCase():acronyms.has(word.toUpperCase())?word.toUpperCase():
    word.toUpperCase()===word || word.toLowerCase()===word
      ? word[0].toUpperCase()+word.slice(1).toLowerCase():word).replace(/\bMlops\b/g,"MLOps").replace(/\bDevops\b/g,"DevOps").replace(/\bS\s*\/?\s*4\s*hana\b/ig,"S/4HANA");
}

function cvSearchSkills(cv,roles,cvText,companies,previousSkills,withOccupations){
  const sections=cv.sections.filter(section=>section.visible!==false).filter(section=>section.type==="skills" ||
    section.type==="custom" && /skill|kenntnisse|kompetenzen/i.test(section.title || ""));
  const skills=new Map(),explicit=new Set();
  const employers=companies.map(name=>atsNorm(name).trim()).filter(Boolean);
  for(const {text} of sections){
    for(const line of String(text || "").split(/\r?\n/)){
      const metadata=line.match(/^\s*(?:employer|company|client|project|product)\s*(?:[:：]|[-–—]\s)\s*(.*)$/iu);
      const dates=line.match(yearRange);
      if(metadata || dates){
        const label=metadata?.[1] ?? line.slice(0,dates.index);
        const name=atsNorm(label.split(/[,|]/u,1)[0]).trim();
        if(name)employers.push(name);
        continue;
      }
      const content=line.replace(/^[^,:;()]{1,60}?(?:\s+[-–—]\s+|:\s*)/u,"");
      let depth=0,term="";
      const push=()=>{
        const skill=term.replace(/[()[\]{}]/g," ").replace(/\s+/g," ").trim();
        if(skill)explicit.add(skill);
        term="";
      };
      for(const char of content){
        if(!depth && /[,;|•·]/u.test(char)){push();continue;}
        if(char==="(")depth++;
        if(char===")")depth=Math.max(0,depth-1);
        term+=char;
      }
      push();
    }
  }
  const bullets=[cv.summary,...roles.map(role=>role.bullets),...cv.sections.filter(s=>s.type==="projects")
    .flatMap(s=>s.items || []).flatMap(item=>[item.description,item.bullets,item.link])].filter(Boolean).join(" ");
  const evidence=atsNorm(cvText);
  const isSkill=term=>term && !employers.some(name=>name===term || term.includes(" ") && name.startsWith(term+" "));
  if(Array.isArray(previousSkills))return previousSkills.filter(term=>typeof term==="string" && isSkill(atsNorm(term).trim()));
  const inferred=withOccupations?occupationalTerms.filter(t=>t.length>=3):[];
  for(const term of [...explicit,...searchTools,...inferred]){
    const normalized=atsNorm(term).trim();
    if(!isSkill(normalized) || skills.has(normalized))continue;
    const listed=explicit.has(term);
    if(!listed && ([...explicit].some(value=>atsHas(value,term)) ||
      [...roles.map(r=>r.title),cv.personal.headline].some(title=>atsNorm(title || "").trim()===normalized) ||
      [...skills.keys()].some(value=>value.replace(/s$/,"")===normalized.replace(/s$/,""))))continue;
    const short=normalized.match(/^apache (.+)$/)?.[1];
    const mentions=short && searchTools.some(tool=>tool.toLowerCase()===short)?short:normalized;
    const count=[...evidence.matchAll(new RegExp("(?<![\\p{L}\\p{N}])"+escapeRe(mentions)+"(?![\\p{L}\\p{N}])","gu"))].length;
    if(listed || atsHas(bullets,term))skills.set(normalized,{term:listed ? term : originalCase(term,bullets),count,listed});
  }
  return [...skills.values()].sort((a,b)=>Number(b.listed)-Number(a.listed) || b.count-a.count).slice(0,80).map(({term})=>term);
}

// Distinctive signals, grouped by occupation. Only identifiers from this public
// vocabulary go to the matcher. Free-form CV text and skills stay in the browser.
const jobSkillFamilies=[
  ["ml","Machine Learning Engineer",/\b(?:machine learning|artificial intelligence|ai|ml|data scien\w+|mlops|ki|llm|genai|deep learning|nlp)\b/i,
    ["machine learning","deep learning","PyTorch","TensorFlow","scikit-learn","XGBoost","NLP","computer vision","MLflow","MLOps","model training","model deployment"]],
  ["gen","Generative AI Engineer",/\b(?:machine learning|artificial intelligence|ai|ml|data scien\w+|ki|llm|genai|nlp)\b/i,
    ["LLM","RAG","LangChain","LangGraph","FAISS","transformers","vector search","generative AI","large language models","retrieval augmented generation","embeddings"]],
  ["data","Data Engineer",/\b(?:data|etl|analytics|daten\w*|warehouse developer)\b/i,
    ["ETL","ELT","Airflow","Databricks","Kafka","PySpark","dbt","data warehouse","data pipelines","lakehouse"]],
  ["bi","Data Analyst",/\b(?:analytics|business intelligence|reporting|data|bi|daten\w*)\b/i,
    ["Power BI","Tableau","Looker","dashboards","data visualization","DAX","Power Query","Qlik"]],
  ["qa","Quality Assurance Engineer",/\b(?:quality assurance|qa|test\w*|sdet|softwaretest\w*)\b/i,
    ["Selenium","Cypress","Appium","Playwright","test automation","test cases","regression testing","functional testing","API testing"]],
  ["sap","SAP Consultant",/\b(?:sap|s4hana|erp)\b/i,
    ["S/4HANA","SAP MM","SAP SD","SAP FI","SAP FICO","SAP CO","SAP BW","SAP HANA","SAP ECC","SAP PP","ABAP","SAP Basis","SAP rollout","SAP implementation"]],
  ["cloud","DevOps Engineer",/\b(?:devops|cloud|platform|site reliability|sre|infrastructure)\b/i,
    ["Terraform","Kubernetes","Ansible","Helm","GitOps","Argo CD","Prometheus","infrastructure as code"]],
  ["frontend","Frontend Developer",/\b(?:software|frontend|front end|web|full stack|fullstack|ui)\b/i,
    ["React","Vue","Angular","Next.js","CSS","Redux","Tailwind","HTML5"]],
  ["ux","UX Designer",/\b(?:design\w*|ux|ui|user experience)\b/i,
    ["Figma","wireframing","prototyping","usability testing","user research","design systems"]],
  ["finance","Accountant",/\b(?:account\w*|bookkeep\w*|finance|financial|buchhalt\w*)\b/i,
    ["general ledger","bank reconciliation","accounts payable","accounts receivable","bookkeeping","journal entries","month end close","Buchhaltung"]],
  ["marketing","Digital Marketing Specialist",/\b(?:marketing|seo|paid search|growth|ppc)\b/i,
    ["SEO","Google Ads","Google Analytics","paid search","Meta Ads","email marketing","search engine optimization"]],
  ["supply","Supply Chain Planner",/\b(?:supply chain|logistics|inventory|planner|procurement|disponent\w*)\b/i,
    ["demand forecasting","supply planning","inventory management","material planning","procurement","demand planning"]],
  ["civil","Civil Engineer",/\b(?:site|civil|structural|construction|bauingenieur\w*)\b/i,
    ["structural analysis","site supervision","reinforced concrete","civil engineering","STAAD","Civil 3D"]],
  ["nurse","Registered Nurse",/\b(?:nurs\w*|pflege\w*|rn)\b/i,
    ["nursing care","medication administration","wound care","patient assessment","patient care","Pflegeplanung","Wundversorgung"]]
].map(([id,title,occupation,terms])=>({id,title,occupation,terms,patterns:terms.map(term=>
  new RegExp("(?<![\\p{L}\\p{N}])"+escapeRe(term).replace(/ /g,"[\\s-]+")+"s?(?![\\p{L}\\p{N}])","iu"))}));

function supportsOccupation(family,title){
  return family.occupation.test(title) || (family.hits.length>=3 &&
    ["ml","gen","data","cloud","qa"].includes(family.id) &&
    /\b(?:software|backend|full[ -]?stack|python) (?:engineer|developer)\b/i.test(title));
}

function cvOccupationSignals(text){
  return jobSkillFamilies.map(family=>{
    const hits=family.patterns.flatMap((pattern,i)=>pattern.test(text)?[i]:[]);
    return {...family,hits};
  }).filter(({hits})=>hits.length>=2).sort((a,b)=>b.hits.length-a.hits.length);
}

// Use additional title families only when the listing itself backs the
// relationship. A generic "Engineer" or a single shared tool is insufficient.
export function cvListingMatcher(role,signals){
  if(!signals)return null;
  const groups=[];
  for(const family of jobSkillFamilies){
    const patterns=family.patterns.filter((_,i)=>signals.includes(family.id+i));
    if(patterns.length>=2 && supportsOccupation({...family,hits:patterns},role))groups.push({family,patterns});
  }
  if(!groups.length)return null;
  return (title,description)=>{
    if(!/\b(?:engineers?|developers?|architects?|scientists?|analysts?|specialists?|consultants?|designers?|testers?|accountants?|planners?|nurses?|entwickler\w*|ingenieur\w*|berater\w*|fachkr[aä]ft\w*)\b/i.test(title))return false;
    const body=title+" "+String(description || "").slice(0,6000);
    return groups.some(({family,patterns})=>{
      const sameField=family.occupation.test(title);
      if(!sameField && !(["gen","ml"].includes(family.id) && /\b(?:software|python|backend|research|applied|computer vision|deep learning)\b/i.test(title)))return false;
      let hits=0;
      for(const pattern of patterns)if(pattern.test(body) && ++hits>=(sameField?2:3))return true;
      return false;
    });
  };
}

const cvSearchInstitution=/\b(?:university|universit[äa]t|hochschule|college|institute|school|academy|akademie|srh|iit|nit|bits|tu|lmu|rwth|kit)\b/iu;
const cvSearchTraineeRole=/\b(?:intern|internship|praktikant(?:in)?|praktikum|werkstudent(?:in)?|working student|trainee|apprentice)\b/iu;

export function searchProfileFromCv(cvText,documentOrSavedProfile) {
  // The local finder works from a mapped document. The original saved-search
  // API accepts a previous profile with user-edited skill chips and filters.
  const mapped=Array.isArray(documentOrSavedProfile?.sections);
  const cv=mapped?documentOrSavedProfile:parseCv(cvText);
  const previousProfile=mapped?null:documentOrSavedProfile;
  const roles=cv.sections.filter(section=>section.visible!==false && section.type==="experience").flatMap(section=>section.items || []);
  const recency=role=>{
    const date=cvDateParts(role.end || role.start);
    return currentRole(role.end)?Infinity:(date.year || 0)*12+(date.month || 0);
  };
  const companies=experienceCompanies(cv);
  // A dated employment field can identify a profession even when the general
  // CV parser does not recognise its language or occupation. Never use free prose,
  // contact details, school names or the employer as an outbound search title.
  const searchable=(title,structured=false)=>{
    if(!title || !/\p{L}/u.test(title) || title.length>80 ||
       /@|https?:|www\.|\d{5}|[!?;]|(?:^|\s)\d{4}(?:$|\s)/iu.test(title))return false;
    if((title.match(/[\p{L}\p{M}\p{N}+#.-]+/gu) || []).length>7)return false;
    if(!employmentRoleRe.test(title) && (!structured || /\b(?:system|platform|prototype|framework|model|project|application|thesis|dissertation)\s*$/iu.test(title)))return false;
    if(degreeRe.test(title) || cvSearchInstitution.test(title) ||
       /\b(?:gmbh|inc|llc|ltd|plc|pvt|corp|corporation|limited|linkedin|github)\b/i.test(title) ||
       /^(?:summary|profile|experience|professional experience|skills|about me|curriculum vitae|résumé|resume)$/iu.test(title))return false;
    cvPlaceNames.lastIndex=0;
    return !cvPlaceNames.test(title) && !companies.some(name=>name.toLowerCase()===title.toLowerCase());
  };
  const cleanField=raw=>String(raw || "").split(/\s*[,|•·]\s*|\s+(?:at|bei|chez)\s+/iu)[0].trim();
  const ownAll=[...roles].sort((a,b)=>recency(b)-recency(a)).flatMap(role=>{
    const field=cleanField(role.title);
    if(bulletRe.test(field) || /[.!?]$/.test(field) || field.length>120)return [];
    const title=cvSearchTitle(field,[role.company,...companies]);
    const structured=Boolean(role.company || role.start || role.end);
    return searchable(title,structured)?[title]:[];
  });
  const headlineTitle=cvSearchTitle(cleanField(cv.personal.headline),companies);
  const headline=searchable(headlineTitle,!ownAll.length || ownAll.includes(headlineTitle))?headlineTitle:"";
  // Past internships only lead the search when the CV has no other role to search for.
  const career=[...ownAll,headline].filter(title=>title && !cvSearchTraineeRole.test(title));
  const own=(career.length?ownAll.filter(title=>!cvSearchTraineeRole.test(title)):ownAll).slice(0,2);
  const signals=cvOccupationSignals(companies.filter(Boolean).reduce((s,c)=>s.replaceAll(c," "),cvText));
  const primary=(own[0] && !(headline && cvSearchTraineeRole.test(own[0]))?own[0]:"") || headline || own[0] || signals[0]?.title || "";
  const evidence=atsNorm(cvText);
  const related=primary && normalizedRole(primary)==="data engineer"
    ? ["Big Data Engineer",...(atsHas(evidence,"Databricks")?["Databricks Engineer"]:[]),...(atsHas(evidence,"Azure")?["Azure Data Engineer"]:[])]
    : [];
  const variants=(similarTitles[normalizedRole(primary)] || []).filter(title=>!["databricks engineer","azure data engineer"].includes(title));
  const supported=signals.filter(f=>supportsOccupation(f,primary)).map(f=>f.title);
  const titles=expandTitles([primary,...own.slice(1),...related,...supported,headline,...variants.map(title=>cvSearchTitle(title)),
    ...signals.map(f=>f.title)],false).slice(0,4).map(title=>
      title.replace(/^Generative artificial intelligence Engineer$/i,"Generative AI Engineer"));
  const relatedTitles=Object.fromEntries(titles.map(title=>{
    const family=normalizedRole(title);
    const alternatives=similarTitles[family] || [];
    const equivalent=new Set(alternatives.map(normalizedRole));
    if(title===primary)for(const value of related)equivalent.add(normalizedRole(value));
    for(const f of signals)if(supportsOccupation(f,title))equivalent.add(normalizedRole(f.title));
    return [title,titles.filter(other=>other!==title && equivalent.has(normalizedRole(other)))];
  }));
  const months=experienceMonthsFor(roles);
  const years=months?Math.floor(months/12):null;
  const level=months?searchLevels[months<24?0:months<60?1:months<96?2:3]:"";
  const languages=cv.sections.filter(section=>section.type==="languages").flatMap(section=>section.items || [])
    .map(({name,level})=>({name,level,code:languageCodeFor(name)})).filter(({name})=>name);
  const skillSignals=signals.flatMap(f=>f.hits.map(i=>f.id+i));
  const skills=cvSearchSkills(cv,roles,cvText,companies,previousProfile?.skills,mapped);
  if(mapped)for(const f of signals)for(const i of f.hits){
    const term=f.terms[i];
    if(!skills.some(s=>s.toLowerCase()===term.toLowerCase()))skills.push(term);
  }
  // Automatic searches may use known job names only. Unrecognised free-form
  // titles stay editable and require an explicit submission.
  const knownTitles=new Set([...Object.keys(similarTitles),...Object.values(similarTitles).flat(),
    ...jobSkillFamilies.map(f=>f.title),"SAP S/4HANA Consultant","Test Engineer","Registered Nurse",
    "Warehouse Associate","Site Engineer","Civil Engineer","Accountant","Financial Analyst","Business Analyst",
    "Marketing Manager","Human Resources Business Partner","Customer Service Representative","Cloud Engineer",
    "Sales Executive","Backend Developer","Full Stack Developer","Software Tester","Automation Test Engineer"
  ].map(normalizedRole));
  const autoTitles=titles.filter(title=>knownTitles.has(normalizedRole(title).replace(/^(?:senior|junior|lead|principal|staff) /,"")) ||
    /^(?:(?:senior|junior|lead|principal|staff) )?(?:(?:artificial intelligence|machine learning|ai|ml)(?:\s*(?:\/|&|and)\s*(?:machine learning|artificial intelligence|ai|ml))?|genai|mlops|llm) (?:engineer|developer)$/i.test(title));
  const previousLevel=previousProfile?.level;
  const estimatedPrevious=searchLevels[previousProfile?.years<2?0:previousProfile?.years<5?1:previousProfile?.years<8?2:3];
  const manualLevel=searchLevels.includes(previousLevel) && previousLevel!==estimatedPrevious;
  return {titles:previousProfile?.titles || titles,relatedTitles,skillSignals,autoTitles,
    canonicalTitle:previousProfile?.canonicalTitle || primary,revision:4,
    years,level:manualLevel?previousLevel:level,skills:skills.slice(0,80),
    languages,location:cvContactLocation(cv.personal.location,companies)};
}

export function jobMatchLevel(job) {
  const title=String(job.title || ""),label=String(job.seniority || job.level || "");
  if(/\b(?:lead|head of|director|principal|staff|executive)\b/i.test(title+" "+label.replace("Senior / lead","Senior")))return "Lead";
  if(/\b(?:senior|sr)\b/i.test(title+" "+label))return "Senior";
  if(/\b(?:junior|jr|entry|intern|graduate|trainee|associate|werkstudent)\b/i.test(title+" "+label))return "Entry";
  if(/\bmid\b/i.test(title+" "+label))return "Mid";
  const minimum=String(job.experience || job.description || "").match(/\b(\d{1,2})(?:\s*[-–]\s*\d{1,2})?\s*\+?\s*(?:years?|yrs?|jahre?n?)\s*(?:of|experience|professional|Berufserfahrung|$)/i);
  if(minimum){
    const years=Number(minimum[1]);
    return searchLevels[years<2?0:years<5?1:years<8?2:3];
  }
  return "";
}

// Exact skills stay local. Technical punctuation is significant (e.g. C# and C++),
// while spelling variants of the same product can still match.
export function jobMatch(job, profile, cvText) {
  const text=[job.title,requirementsText(job.description || "",job.company,job.location)].filter(Boolean).join("\n");
  const evidence=atsNorm(cvText),profileSkills=atsNorm((profile.skills || []).join(" · "));
  const coverage=keywordCoverage(cvText,job.description || "",{sourceCv:cvText});
  const terms=new Map();
  for(const term of [...(Array.isArray(job.skills)?job.skills:[]),...searchTools.filter(skill=>atsHas(text,skill)),...(profile.skills || []).filter(skill=>atsHas(text,skill))]){
    const key=atsNorm(term);
    if(key.trim() && !terms.has(key))terms.set(key,term);
  }
  if(!terms.size)for(const term of [...(coverage?.matched || []),...(coverage?.missing || [])])terms.set(atsNorm(term),term);
  const matched=[],missing=[];
  for(const [key,term] of terms)(matchesNormalized(evidence,key) || matchesNormalized(profileSkills,key)?matched:missing).push(term);
  const skillRatio=terms.size?matched.length/terms.size:0;
  const coverageRatio=Math.max(0,Math.min(1,coverage?coverage.percent/100:skillRatio));
  const keywordRatio=terms.size?(skillRatio*.65+coverageRatio*.35):coverageRatio;
  const words=value=>new Set(titleWords(cleanCoverTitle(value)).filter(word=>!/^(?:junior|jr|senior|sr|lead|staff|principal|remote|hybrid|mid)$/.test(word)));
  const jobWords=words(job.title);
  const titleScore=Math.max(0,...expandTitles(profile.titles || [],true).map(title=>{
    const target=words(title);
    return [...target].filter(word=>jobWords.has(word)).length / (new Set([...target,...jobWords]).size || 1);
  }));
  const level=jobMatchLevel(job);
  const candidateLevel=searchLevels.indexOf(profile.level);
  const difference=Math.abs(searchLevels.indexOf(level)-candidateLevel);
  const seniority=!level || candidateLevel<0?.5:difference===0?1:difference===1?.5:0;
  const languageMap={A1:1,A2:2,B1:3,B2:4,C1:5,C2:6};
  const requiredLanguages=Object.entries(searchLanguages).filter(([,names])=>{
    const language="(?:"+names+")";
    return new RegExp("(?:fluent|business fluent|native|professional|fließend(?:e|es)?|verhandlungssicher(?:e|es)?)\\s+"+language+
      "|"+language+"\\s*(?::|at)?\\s*(?:required|fluent|B2|C1|C2|fließend|verhandlungssicher)|(?:B2|C1|C2)\\s+"+language,"iu").test(text);
  });
  const blocked=requiredLanguages.filter(([code])=>!(profile.languages || []).some(language=>language.code===code &&
    (languageMap[language.level?.toUpperCase().match(/^[ABC][12]\b/)?.[0]]>=4 || /native|mother tongue|muttersprache|fluent|fließend/i.test(language.level || ""))));
  const age=Math.max(0,Math.floor((Date.now()-Date.parse(job.posted || job.updated))/86400000));
  const recent=Number.isFinite(age)?Math.max(0,(30-age)/30):0;
  const score=Math.round(keywordRatio*45+titleScore*25+seniority*15+(blocked.length?0:10)+recent*5);
  const reasons=[titleScore>=.75?"Title matches your CV":titleScore>=.4?"Related title":"",
    level?level+" level":"",
    ...blocked.map(([,names])=>names.split("|")[0]+" requirement needs evidence"),
    Number.isFinite(age)?age===0?"Posted today":"Posted "+age+" day"+(age===1?"":"s")+" ago":""].filter(Boolean);
  return {score:!titleScore && keywordRatio<.2?Math.min(score,19):score,matched,missing,reasons};
}

function skillKey(value){
  return atsNorm(String(value).normalize("NFKC").replace(/\bs[\s/-]*4[\s-]*hana\b/gi,"s4hana")).trim();
}
// Score actual postings with the editor evaluator. Never score a title-only stub.
export function listingAtsMatch(job,doc,skills=[]) {
  const description=String(job.description || "").trim();
  if(!doc || description.length<40 || job.detailId && !job.fullText)return null;
  const report=displayedAtsReport({...doc,postingCompany:job.company || "",postingLocation:job.location || ""},
    description,{targetTitle:job.title || "",sourceCv:doc.sourceCv || ""});
  const terms=items=>items.slice(0,12).map(k=>originalCase(k.term,description));
  const supplied=Array.isArray(job.skills)?job.skills.filter(s=>typeof s==="string" && s.trim() && s.length<=90):[];
  const hay=" "+skillKey([job.title,requirementsText(description,job.company,job.location),...supplied].join(" "))+" ";
  const exact=skills.filter(skill=>{
    const term=skillKey(skill);
    return term.length>=2 && hay.includes(" "+term+" ");
  });
  const hits=new Map();
  // Board tags can give a more precise explanation. Keep the numerical score
  // on the same posting text as the résumé editor.
  const evidence=supplied.length ? listingSkillEvidence({...job,skills:supplied},doc) : {matched:[],missing:[]};
  for(const term of [...exact,...evidence.matched,...terms(report.keywords.filter(k=>k.inResume))]){
    if(!hits.has(skillKey(term)))hits.set(skillKey(term),term);
  }
  return {score:report.score,exactSkills:exact.length,matched:[...hits.values()].slice(0,12),
    missing:[...new Map([...evidence.missing,...terms(report.missing)].map(t=>[skillKey(t),t])).values()]
      .filter(term=>!hits.has(skillKey(term))).slice(0,12)};
}

// Short board previews can expose real requirements even before the full
// description arrives. Explain those terms without inventing an ATS score.
export function listingComparison(job,doc,skills=[]) {
  if(!doc)return null;
  const full=listingAtsMatch(job,doc,skills);
  if(full)return full;
  const {matched,missing}=listingSkillEvidence(job,doc);
  return {score:null,exactSkills:0,matched:matched.slice(0,12),missing:missing.slice(0,12)};
}
