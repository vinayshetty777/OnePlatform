import assert from "node:assert/strict";
import {test} from "node:test";
import {atsReport, atsFixes, atsManualSuggestions, jobKeywords, parseCv, resumeText, tailorResume} from "../studio-core.mjs";

const sourceCv = `Jane Doe
jane@example.com
SUMMARY
Data engineer building batch and streaming pipelines.
EXPERIENCE
Data Engineer Jan 2022 – Present
Acme, Berlin
• Built Kafka and Spark Structured Streaming pipelines into Delta Lake for 2M events per day
• Responsible for dashboards in Power BI
• Modelled data in dbt with tests
• Migrated jobs to Azure Data Factory, cutting runtime by 30%
EDUCATION
M.Sc. Computer Science, TU Berlin 2019 – 2021
SKILLS
Python, SQL, Kafka, Delta Lake, dbt, Power BI, Azure Data Factory, Docker`;

const job = `Data Engineer (m/f/d)
We are looking for a Data Engineer to build pipelines with Python, SQL, Kafka and Delta Lake.
You will model data in dbt, run orchestration in Airflow, and work with Azure Data Factory and Docker.
Experience with Kubernetes and Terraform is a plus. Delta Lake and Kafka experience required.`;

// A trimmed resume, as the builder produces for a short page target.
function trimmed() {
  const doc = tailorResume(parseCv(sourceCv), job, 1, {jobs: 1, jobBullets: 1, projects: 0, projectBullets: 0, education: 1});
  doc.sections.find(s => s.type === "skills").text = "Python, SQL";
  doc.personal.phone = "";
  return doc;
}

test("multi-word skills are one keyword and repeated terms weigh more", () => {
  const keywords = jobKeywords(job);
  const delta = keywords.find(k => k.term === "delta lake");
  assert.ok(delta, "delta lake is tracked as one phrase");
  assert.equal(delta.weight, 2);
  assert.ok(!keywords.some(k => k.term === "lake"), "the phrase is not split into single words");
  assert.ok(!keywords.some(k => ["looking", "experience", "m/f/d", "build", "model", "run"].includes(k.term)), "generic words and verbs are ignored");
});

test("the score reflects keywords, title, sections, contact, content and length", () => {
  const report = atsReport(trimmed(), job, {sourceCv});
  assert.ok(report.score > 0 && report.score < 100);
  assert.equal(report.categories.reduce((sum, c) => sum + c.weight, 0), 100);
  assert.ok(report.missing.some(k => k.term === "dbt" && k.inSource), "missing keywords know whether the CV supports them");
  assert.ok(report.missing.some(k => k.term === "kubernetes" && !k.inSource));
  const full = atsReport(parseCv(sourceCv), job, {sourceCv});
  assert.ok(full.score > report.score, "the untrimmed CV scores higher than the trimmed one");
});

test("ATS matches plurals and identifies related qualifications without claiming the posted credential", () => {
  const cv = "Alex Morgan\nFinance Analyst\nExperience\nBuilt dashboards and earned ACA.";
  const posting = "Finance Analyst\nExperience with dashboard reporting and an ACCA qualification.";
  const keywordsFor = () => [{term:"dashboard",weight:1},{term:"acca",weight:1}];
  const report = atsReport(parseCv(cv),posting,{sourceCv:cv,keywordsFor});
  assert.equal(report.keywords.find(k=>k.term==="dashboard").inResume,true);
  const qualification=report.keywords.find(k=>k.term==="acca");
  assert.equal(qualification.inResume,true);
  assert.equal(qualification.related,"aca");
  assert.equal(qualification.inSource,false);
});

test("British qualification qualifiers and Dutch posting verbs stay out of ATS keywords",()=>{
  const british="Finance Analyst\nWe are looking for a finance analyst with experience in budgets. You must be CIMA qualified and have experience with monthly reporting.";
  const dutch="Data-analist\nJe werkt in het financiële team. Je modelleert en analyseert gegevens in SQL en adviseert de organisatie over de resultaten. Ervaring met Python is nodig.";
  const cv=parseCv("Alex Morgan\nFinance Analyst\nSkills\nCIMA qualified, SQL");
  const britishTerms=jobKeywords(british,cv).map(k=>k.term);
  assert.ok(britishTerms.includes("cima"));
  assert.ok(!britishTerms.some(term=>term.includes("qualified")));
  const dutchTerms=jobKeywords(dutch).map(k=>k.term);
  assert.ok(dutchTerms.includes("sql"));
  assert.ok(!dutchTerms.some(term=>/modelleert|analyseert|adviseert/.test(term)));
});

test("German ATS feedback scores role requirements and excludes employer, client, city and recruiting copy",()=>{
  const posting=["Cloud Engineer","Unternehmen: BWI","Standort: Bonn","Über uns","BWI unterstützt die Bundeswehr in Bonn. Werde Teil von uns.",
    "Dein Profil","Erfahrung mit Terraform und OpenShift.","Kenntnisse in Kubernetes und SQL.","Was wir bieten","Bei uns in Bonn gibt es Yoga."].join("\n");
  for (const [ad,skills] of [[posting,["terraform","openshift","kubernetes","sql"]],
      ["Bei der BWI in Bonn betreuen wir die Bundeswehr. Für uns zählen Kenntnisse in Wundversorgung und Pflegeplanung.",["wundversorgung","pflegeplanung"]]]) {
    const terms=jobKeywords(ad).map(k=>k.term);
    for (const skill of skills) assert.ok(terms.includes(skill),JSON.stringify(terms));
    for (const noise of ["bundeswehr","bwi","bonn","uns","yoga","unterstützt"]) assert.ok(!terms.includes(noise));
    const tips=atsManualSuggestions(trimmed(),ad,{sourceCv}).flatMap(s=>s.terms||[]);
    assert.ok(!tips.some(t=>["bundeswehr","bwi","bonn","uns","yoga"].includes(t)));
  }
});

test("without a job description only the job-independent categories count", () => {
  const report = atsReport(trimmed(), "", {sourceCv});
  assert.equal(report.hasJob, false);
  assert.equal(report.keywords.length, 0);
  assert.ok(report.score > 0);
});

test("automatic fixes never add a keyword that is not in the resume or the original CV", () => {
  let doc = trimmed();
  const allowed = (resumeText(doc) + "\n" + sourceCv).toLowerCase();
  for (let step = 0; step < 10; step++) {
    const current = atsReport(doc, job, {sourceCv}).score;
    const options = atsFixes(doc, job, {sourceCv}).map(fix => ({fix, next: fix.apply(doc)})).filter(o => o.next)
      .map(o => ({...o, score: atsReport(o.next, job, {sourceCv}).score})).filter(o => o.score > current)
      .sort((a, b) => b.score - a.score);
    if (!options.length) break;
    doc = options[0].next;
  }
  const after = resumeText(doc).toLowerCase();
  for (const term of ["kubernetes", "terraform", "airflow"]) {
    assert.ok(!after.includes(term), term + " must not be added: it is not in the CV");
  }
  for (const word of after.match(/[a-z][a-z+#.]{3,}/g)) {
    assert.ok(allowed.includes(word) || /^(experience|education|skills|summary|tasked|owned|supported|built|contributed|managed|delivered|engineer)$/.test(word),
      "unexpected word added: " + word);
  }
  const before = atsReport(trimmed(), job, {sourceCv}).score;
  assert.ok(atsReport(doc, job, {sourceCv}).score > before + 10, "the optimizer raises the score");
});

test("the headline fix uses the posting's exact title, and the sidebar switches to one column", () => {
  const doc = {...trimmed(), template: "sidebar"};
  doc.personal.headline = "";
  const fixes = atsFixes(doc, job, {sourceCv});
  const headline = fixes.find(f => f.id === "headline").apply(doc);
  assert.equal(headline.personal.headline, "Data Engineer");
  assert.equal(fixes.find(f => f.id === "single-column").apply(doc).template, "centred");
  assert.ok(!atsFixes(doc, job, {sourceCv, allowHeadline: false}).some(f => f.id === "headline"));
});

test("manual suggestions list unsupported keywords and missing contact details", () => {
  const suggestions = atsManualSuggestions(trimmed(), job, {sourceCv});
  const keywords = suggestions.find(s => s.terms);
  assert.ok(keywords.terms.includes("kubernetes"));
  assert.ok(!keywords.terms.includes("dbt"), "CV-supported keywords are fixed automatically, not listed for the user");
  assert.ok(suggestions.some(s => s.field === "phone"));
});

test("the headline is the posting's exact title, never cut", async () => {
  const {headlineFromPosting} = await import("../studio-core.mjs");
  for (const title of ["Senior Data Engineer (m/f/d)", "Data Analyst (all genders)", "Werkstudent Data Science m/w/d",
    "Lead Data Engineer – Streaming & Real-Time Analytics", "Product Manager, Payments Platform (EMEA)"]) {
    assert.equal(headlineFromPosting(title), title);
  }
  assert.equal(headlineFromPosting("  Senior   Data Engineer  "), "Senior Data Engineer");
});

test("the full title is detected from the posting, including wrapped titles", async () => {
  const {postingTitle, buildResume} = await import("../studio-core.mjs");
  const cases = [
    ["Senior Data Engineer – Streaming & Analytics (m/f/d)\nAbout the role\nYou will build pipelines.", "Senior Data Engineer – Streaming & Analytics (m/f/d)"],
    ["Senior Data Engineer – Streaming\nPlatform (m/f/d)\nAbout the role\nYou will build pipelines.", "Senior Data Engineer – Streaming Platform (m/f/d)"],
    ["Data Analyst\n(all genders)\nWe are hiring.", "Data Analyst (all genders)"],
    ["Acme GmbH\nBerlin, Germany\nBusiness Intelligence Analyst – Finance & Operations (m/w/d)\nYour tasks", "Business Intelligence Analyst – Finance & Operations (m/w/d)"],
    ["Job title: Machine Learning Engineer, Recommendations\nLocation: Remote", "Machine Learning Engineer, Recommendations"],
    ["Werkstudent Data Engineering im Bereich Cloud & AI (m/w/d)\nDeine Aufgaben", "Werkstudent Data Engineering im Bereich Cloud & AI (m/w/d)"],
  ];
  for (const [text, expected] of cases) assert.equal(postingTitle(text), expected);
  assert.equal(postingTitle("Some text", "Senior Data Engineer (m/f/d) | Careers at Acme"), "Senior Data Engineer (m/f/d)");
  const {doc} = buildResume({cvText: sourceCv, jobText: cases[1][0], pages: 1});
  assert.equal(doc.personal.headline, "Senior Data Engineer – Streaming Platform");
  assert.match(doc.summary,/^Data Engineer\b/);
  const input={cvText:sourceCv,jobText:cases[1][0],pages:1};
  assert.equal(buildResume({...input,jobTitle:"Imported Job Title"}).doc.personal.headline,"Senior Data Engineer – Streaming Platform");
  assert.equal(buildResume({...input,jobText:"Responsibilities\nBuild pipelines.",jobTitle:"Imported Job Title"}).doc.personal.headline,"Imported Job Title");
  assert.equal(buildResume({...input,targetTitle:"My custom headline"}).doc.personal.headline,"My custom headline");
  assert.equal(buildResume({...input,jobText:"We are a fast growing company in Berlin."}).doc.personal.headline,"Data Engineer");
});

test("details under a title are not joined into it", async () => {
  const {postingTitle} = await import("../studio-core.mjs");
  assert.equal(postingTitle("Data Engineer\nremote\nAbout us"), "Data Engineer");
  assert.equal(postingTitle("Data Analyst\nfull-time, hybrid\nYour role"), "Data Analyst");
  assert.equal(postingTitle("Data Engineer\nBerlin, Germany · Full-time\nAbout us"), "Data Engineer");
  assert.equal(postingTitle("Senior Data Engineer (m/f/d)\nAcme GmbH · Berlin\nAbout us"), "Senior Data Engineer (m/f/d)");
  assert.equal(postingTitle("Head of Data and\nAnalytics (m/w/d)\nWho we are"), "Head of Data and Analytics (m/w/d)");
});

test("tailoring a typed introduction keeps the writer's facts and detects the source language", async () => {
  const {emptyResume,retargetResume}=await import("../studio-core.mjs");
  const draft=emptyResume();
  draft.personal.name="Riley Chen";
  draft.personal.headline="Reporting Analyst";
  draft.summary="I am a reporting analyst supporting 22 local charities. I have overall Four years of experience validating their financial reports.";
  draft.sections.find(section=>section.type==="skills").text="SQL, Python";
  const tailored=retargetResume(draft,"Data Engineer\nDevelop and run data pipelines with Python and SQL to process financial reports for charity partners.");
  assert.equal(tailored.personal.headline,"Data Engineer");
  assert.equal(tailored.summary,"A reporting analyst supporting 22 local charities. Four years of experience validating their financial reports.");
  assert.equal(tailored.sourceLanguage,"en");
  assert.equal(tailored.postingLanguage,"en");
  assert.equal(draft.personal.headline,"Reporting Analyst");
  assert.ok(draft.summary.startsWith("I am"));
});

test("an existing resume is tailored to a new job without losing edits or adding outside content", async () => {
  const {retargetResume, buildResume, resumeText: text} = await import("../studio-core.mjs");
  const {doc: original} = buildResume({cvText: sourceCv, jobText: job, pages: 2});
  original.sections.find(s => s.type === "experience").items[0].bullets += "\nMy own edit: mentored two juniors";
  const analytics = `Product Data Analyst – Growth (m/f/d)
We need Power BI dashboards, SQL reporting and stakeholder communication for our growth team.`;
  const tailored = retargetResume(original, analytics, {sourceCv});
  assert.equal(tailored.personal.headline, "Product Data Analyst – Growth");
  const bullets = tailored.sections.find(s => s.type === "experience").items[0].bullets.split("\n");
  assert.match(bullets[0], /Power BI/, "the most relevant bullet for the new job comes first");
  assert.ok(bullets.includes("My own edit: mentored two juniors"), "the user's edits are kept");
  assert.match(tailored.summary.split("\n")[0], /^Data Engineer/);
  assert.equal(tailored.atsJob, analytics);
  const words = new Set(text(original).toLowerCase().match(/[a-z]{4,}/g));
  for (const word of text(tailored).toLowerCase().match(/[a-z]{4,}/g)) {
    assert.ok(words.has(word) || /^(product|data|analyst|growth)$/.test(word), "no outside content: " + word);
  }
});

test("titles in LinkedIn-style postings are found in the opening sentence", async () => {
  const {postingTitle} = await import("../studio-core.mjs");
  assert.equal(postingTitle("About the job\nWe are hiring a Graduate Recruitment Analyst, known to us as a Graduate Talent Scientist to enable our business."), "Graduate Recruitment Analyst");
  assert.equal(postingTitle("About the job\nWe're looking for a Senior Data Engineer (m/f/d) to build our platform."), "Senior Data Engineer (m/f/d)");
  assert.equal(postingTitle("Overview\nAs a Machine Learning Engineer, you will design models."), "Machine Learning Engineer");
  assert.equal(postingTitle("About the job\nAcme is hiring an Analytics Engineer – Data Platform. You will build dbt models."), "Analytics Engineer – Data Platform");
  assert.equal(postingTitle("About the job\nWe are a fast growing company in Berlin with a great culture."), "");
});

test("a new job without a title does not keep the previous job's title", async () => {
  const {retargetResume, buildResume} = await import("../studio-core.mjs");
  const {doc} = buildResume({cvText: sourceCv, jobText: job, pages: 1});
  doc.atsJob = job;
  const tailored = retargetResume(doc, "We are a fast growing company. You will work on Power BI dashboards and SQL reporting every day.", {sourceCv});
  assert.equal(tailored.personal.headline, "Data Engineer");
});

test("bullets without numbers get a fitting question, and answers join naturally", async () => {
  const {bulletsMissingNumbers, addResult, buildResume} = await import("../studio-core.mjs");
  const {doc} = buildResume({cvText: sourceCv, jobText: job, pages: 1});
  const missing = bulletsMissingNumbers(doc);
  assert.ok(missing.length >= 1);
  assert.ok(missing.every(m => !/\d/.test(m.line) && m.question.length > 10));
  const dash = missing.find(m => /dashboard/i.test(m.line));
  if (dash) assert.match(dash.question, /users or reports/);
  assert.equal(addResult("Built dashboards in Power BI", "used by 40 managers"), "Built dashboards in Power BI used by 40 managers");
  assert.equal(addResult("Migrated jobs to Azure Data Factory.", "cutting runtime by 30%"), "Migrated jobs to Azure Data Factory, cutting runtime by 30%.");
  assert.equal(addResult("Cut costs", "by 20% in 6 months"), "Cut costs by 20% in 6 months");
  assert.equal(addResult("Owned the reporting stack", "12 reports for finance"), "Owned the reporting stack, 12 reports for finance");
  assert.equal(addResult("Owned the reporting stack", "  "), "Owned the reporting stack");
});

test("the hiring company and location are read from a posting", async () => {
  const {postingCompany, postingLocation} = await import("../studio-core.mjs");
  assert.equal(postingCompany("Company: Acme GmbH\nRole: Data Engineer"), "Acme GmbH");
  assert.equal(postingCompany("About Siemens\nWe are a technology company."), "Siemens");
  assert.equal(postingCompany("At Zalando, we build fashion tech."), "Zalando");
  assert.equal(postingCompany("Join Delivery Hero as a Senior Analyst."), "Delivery Hero");
  assert.equal(postingCompany("Spotify is hiring a Data Engineer."), "Spotify");
  for (const none of ["About the job\nWe are hiring", "Join our team as a Product Analyst.", "At the core, we care.", "About Us\nWe build."]) {
    assert.equal(postingCompany(none), "");
  }
  assert.equal(postingLocation("Data Engineer\nBerlin, Germany · Full-time\nAbout us"), "Berlin, Germany");
  assert.equal(postingLocation("Location: Munich (hybrid)\nAbout"), "Munich (hybrid)");
});

test("the Word export is a valid single-column document with headings and bullets", async () => {
  const {resumeDocx, resumeDocxXml, buildResume} = await import("../studio-core.mjs");
  const {doc} = buildResume({cvText: sourceCv, jobText: job, pages: 1});
  doc.personal.name = "Jane & <Doe>";
  const bytes = resumeDocx(doc);
  assert.equal(String.fromCharCode(bytes[0], bytes[1]), "PK");
  const text = new TextDecoder().decode(bytes);
  for (const part of ["[Content_Types].xml", "word/document.xml", "word/styles.xml", "word/numbering.xml"]) assert.ok(text.includes(part), part);
  const xml = resumeDocxXml(doc);
  assert.match(xml, /Jane &amp; &lt;Doe&gt;/);
  assert.match(xml, /w:pStyle w:val="Heading1"/);
  assert.match(xml, /<w:numPr>/);
  assert.ok(!/<w:tbl>|<w:drawing>|<w:txbxContent>/.test(xml), "no tables, images or text boxes");
  const hidden = {...doc, sections: doc.sections.map(s => s.type === "education" ? {...s, visible: false} : s)};
  assert.ok(!resumeDocxXml(hidden).includes(">Education<"), "hidden sections are left out");
});

test("AI cover letters are cleaned: one greeting and sign-off, no Markdown, placeholders filled or rejected", async () => {
  const {cleanAiLetter} = await import("../studio-core.mjs");
  const body = "I would like to join [Company Name] as a [Job Title]. At Acme I built Kafka and Spark pipelines into Delta Lake that process two million events a day, " +
    "and I modelled the warehouse in dbt with tests and documentation. I also moved our nightly jobs to Azure Data Factory, which cut the runtime noticeably, " +
    "and I containerised the batch jobs with Docker so deployments became repeatable for the whole team.";
  const raw = "<think>plan</think>Dear Hiring Manager,\n\n**" + body + "**\n\nI look forward to hearing from you.\n\nKind regards,\nJane Doe";
  const out = cleanAiLetter(raw, {name: "Jane Doe", company: "Northwind", title: "Data Engineer"});
  assert.equal(out.ok, true, out.warnings.join(" "));
  assert.equal(out.letter.match(/Dear Hiring Manager/g).length, 1);
  assert.equal(out.letter.match(/Kind regards/g).length, 1);
  assert.match(out.letter, /join Northwind as a Data Engineer/);
  assert.ok(!/\*\*|<think>|\[/.test(out.letter));
  assert.ok(out.letter.endsWith("Kind regards,\nJane Doe"));
  const placeholder = cleanAiLetter(body + " In my last role I [insert achievement].", {name: "Jane Doe", company: "Northwind"});
  assert.equal(placeholder.ok, false);
  assert.match(placeholder.warnings.join(" "), /placeholders/);
  assert.equal(cleanAiLetter("I am interested in the role.", {name: "Jane"}).ok, false);
  const german = cleanAiLetter("Sehr geehrte Damen und Herren,\n\n" + body + "\n\nMit freundlichen Grüßen\nJane Doe", {name: "Jane Doe", company: "Northwind", title: "Data Engineer", language: "de"});
  assert.ok(german.letter.startsWith("Sehr geehrte Damen und Herren,") && german.letter.match(/Mit freundlichen Grüßen/g).length === 1);
  assert.match(cleanAiLetter(body.replace(/\[Company Name\]/, "the team"), {name: "Jane", company: "Northwind", title: "Data Engineer"}).warnings.join(" "), /does not name Northwind/);
});
