import assert from "node:assert/strict";
import {test} from "node:test";
import {atsReport, parseCv} from "../studio-core.mjs";
import {ATS_SYSTEMS, cvChecks, systemReport, parsePreview, scoreLabel} from "../ats-rules.mjs";

const cv = `Priya Sharma
Data Engineer
priya.sharma@example.com | +91 98765 43210 | Bengaluru, India | linkedin.com/in/priya-sharma

Summary
Data engineer with 4 years building batch and streaming pipelines on Spark and Databricks.

Experience
Data Engineer, Acme Analytics, Bengaluru
03/2022 – Present
- Built Spark pipelines processing 2 TB a day, cutting run time by 40%
- Migrated 120 Airflow jobs to Databricks Workflows

Junior Data Analyst, Globex, Pune
07/2020 – 02/2022
- Automated weekly SQL reports for 15 teams

Education
B.Tech Computer Science, VIT University
2016 – 2020

Skills
Python, SQL, Spark, Databricks, Airflow, Kafka

Languages
English (C1), Hindi (native)`;
const job = `Senior Data Engineer
We are hiring a Data Engineer to build pipelines with Python, SQL, Spark, Kafka and dbt on AWS. Experience with Airflow and Terraform is a plus.`;
const clean = {type: "docx", name: "Priya-Sharma-CV.docx", chars: 900, pages: 1, tables: 0, textBoxes: 0, images: 0, columns: false, iconGlyphs: 0, headerFooterText: "", scanned: false};

function run(text, facts, description = job) {
  const resume = parseCv(text);
  const report = atsReport(resume, description, {sourceCv: text});
  const checks = cvChecks({facts, text, resume, report});
  return {resume, checks, systems: Object.fromEntries(ATS_SYSTEMS.map(s => [s.id, systemReport(s, checks, facts)]))};
}
const status = (checks, id) => checks.find(c => c.id === id).status;

test("a clean single-column CV passes the parsing checks in every system", () => {
  const {checks, systems} = run(cv, clean);
  for (const id of ["readable", "contact", "name", "links", "dates", "layout", "graphics", "languages", "length"]) assert.equal(status(checks, id), "pass", id);
  for (const s of Object.values(systems)) assert.ok(s.score >= 70, s.name + " scored " + s.score);
});

test("tables, header contacts and year-only dates are caught, and strict systems are hit harder", () => {
  const messy = cv.replace("priya.sharma@example.com | +91 98765 43210 | ", "").replace(/(\d{2})\/(\d{4})/g, "$2");
  const facts = {...clean, name: "resume.docx", tables: 2, images: 1, iconGlyphs: 3, headerFooterText: "priya.sharma@example.com +91 98765 43210"};
  const {checks, systems} = run(messy, facts);
  assert.equal(status(checks, "layout"), "fail");
  assert.equal(status(checks, "contact"), "fail");
  assert.match(checks.find(c => c.id === "contact").detail, /header or footer/);
  assert.equal(status(checks, "dates"), "warn");
  assert.equal(status(checks, "graphics"), "warn");
  assert.equal(status(checks, "fileName"), "warn");
  assert.ok(systems.workday.score < systems.greenhouse.score, `Workday ${systems.workday.score} vs Greenhouse ${systems.greenhouse.score}`);
  assert.ok(systems.taleo.score < systems.ashby.score);
  assert.equal(systems.greenhouse.checks.find(c => c.id === "layout").status, "warn");
  assert.ok(systems.workday.problems.length && systems.workday.problems[0].fix);
});

test("a scanned CV scores at most 15", () => {
  const {systems} = run("Priya Sharma", {...clean, chars: 12, scanned: true});
  for (const s of Object.values(systems)) assert.ok(s.score <= 15, s.name);
});

test("keyword checks are skipped without a job description and counted with one", () => {
  assert.equal(status(run(cv, clean, "").checks, "keywords"), "skip");
  const withJob = run(cv, clean).checks.find(c => c.id === "keywords");
  assert.notEqual(withJob.status, "skip");
  assert.match(withJob.detail, /Missing: .*dbt/);
});

test("PDF is marked down only by systems that prefer DOCX", () => {
  const {systems} = run(cv, {...clean, type: "pdf"});
  assert.equal(systems.workday.checks.find(c => c.id === "format").status, "warn");
  assert.equal(systems.lever.checks.find(c => c.id === "format").status, "pass");
});

test("the parse preview shows what a form-filling parser takes", () => {
  const view = parsePreview(parseCv(cv));
  const contact = Object.fromEntries(view.contact);
  assert.equal(contact.Name, "Priya Sharma");
  assert.equal(contact.Email, "priya.sharma@example.com");
  assert.match(contact.LinkedIn, /linkedin\.com\/in\/priya-sharma/);
  assert.ok(view.jobs.length >= 2 && view.jobs[0].complete, JSON.stringify(view.jobs[0]));
  assert.ok(view.skills.includes("Spark"));
  assert.equal(scoreLabel(90), "Parses cleanly");
});
