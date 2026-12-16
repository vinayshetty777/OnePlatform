import {test} from "node:test";
import assert from "node:assert/strict";
import {jobKeywords, keywordCoverage, keywordMatch, parseCv, atsReport, listingAtsMatch, postingCompany} from "../studio-core.mjs";

const terms=(posting,...args)=>jobKeywords(posting,...args).map(row=>row.term).sort();
test("only advertised requirements survive employer, location, exclusions and benefits",()=>{
  const job = [
    "Platform Engineer (m/f/d)", "Acme Consulting GmbH", "Munich, Germany",
    "About us", "Our company runs SAP and Android.",
    "What you’ll need", "- Experience with Python, Snowflake and Databricks.",
    "- No prior knowledge of Java is required.", "Nice-to-have", "Kubernetes and Terraform",
    "Benefits", "Free AWS training, yoga and lunch.", "Contact: go@example.org"
  ].join("\n");
  assert.deepEqual(terms(job),["databricks","kubernetes","python","snowflake","terraform"]);
  const found=jobKeywords(job);
  assert.deepEqual(found.filter(term=>term.optional).map(k=>k.term).sort(),["kubernetes","terraform"]);
  for(const term of found)assert.ok(job.includes(term.excerpt) && term.excerpt.toLowerCase().includes(term.term));
  const doc=parseCv("Robin Example\nEngineer\nSkills\nPython, Java, SAP, AWS");
  const listing=listingAtsMatch({title:"Platform Engineer",description:job},doc,["Python","Java","SAP","AWS"]);
  assert.deepEqual(listing.matched,["Python"]);
});

test("a named tool in a headline or branded product survives without including employer and role words",()=>{
  const intro="Platform Engineer\nNorthwind GmbH\nMunich, Germany\nWe are looking for engineers with SQL experience.";
  assert.equal(postingCompany(intro),"Northwind GmbH");
  assert.deepEqual(terms(intro),["sql"]);
  assert.deepEqual(terms("Senior Java Engineer (m/f/d)\nRequirements: Spring Boot, REST APIs and SQL."),["java","rest apis","spring boot","sql"]);
  assert.deepEqual(terms("Data Engineer\nCompany: Google\nLocation: Berlin\nSkills: Google Cloud Platform, BigQuery, dbt."),["bigquery","dbt","google cloud platform"]);
  assert.deepEqual(terms("About Us: We are a fintech company. Responsibilities: maintain reports using SQL. Requirements: Python & Tableau. Benefits: travel."),["python","sql","tableau"]);
});

test("technical punctuation, alternatives, brand names and single-letter languages are preserved",()=>{
  const job="Required skills: Python, C++/C#, .NET, Node.js, R, Go, SAP S/4HANA, Azure Data Factory, CI/CD.";
  assert.deepEqual(terms(job),["python","c++","c#",".net","node.js","r","go","sap s/4hana","azure data factory","ci/cd"].sort());
  assert.deepEqual(terms("Requirements: JavaScript, NoSQL, Apache Kafka and Power BI."),["apache kafka","javascript","nosql","power bi"]);
  assert.deepEqual(terms("Requirements: Apache Spark, Spark, Power BI and SQL."),["apache spark","power bi","spark","sql"]);
});

test("changing the résumé changes matches, never the posting's vocabulary or weights",()=>{
  const job="Required skills: risk management, monthly reconciliation, financial reporting and Excel.";
  const cv="Casey Lee\nFinancial Analyst\nSkills\nRisk, Excel, monthly, reporting, financial, Word";
  const doc=parseCv(cv);
  const reference=jobKeywords(job);
  assert.deepEqual(jobKeywords(job,doc,cv),reference);
  assert.deepEqual(terms(job),["excel","financial reporting","monthly reconciliation","risk management"]);
  assert.deepEqual(atsReport(doc,job,{sourceCv:cv}).keywords.map(k=>k.term),reference.map(k=>k.term));
  assert.deepEqual(keywordCoverage(cv,job).matched,["excel"]);
  assert.deepEqual(keywordMatch(cv,job),keywordCoverage(cv,job));
});

test("German, French and Spanish requirement sections resume after company copy",()=>{
  assert.deepEqual(terms("Über uns\nUnser Team nutzt SAP.\nDas bringst du mit\nErfahrung mit Jenkins, Cypress und Selenium.\nKenntnisse in WCAG und BITV sind von Vorteil.\nWir bieten\nYoga"),["bitv","cypress","jenkins","selenium","wcag"]);
  assert.deepEqual(terms("À propos de nous\nSAP\nCompétences requises\nMaîtrise de Python et Tableau.\nAvantages\nJava"),["python","tableau"]);
  assert.deepEqual(terms("Beneficios\nAWS\nRequisitos\nExperiencia con Selenium y Python.\nBeneficios\nYoga"),["python","selenium"]);
});

test("empty, short or uninformative copy never creates fake requirements",()=>{
  for(const job of ["","Data Engineer\nWe offer free lunches. Contact hr@example.org for more details.",
    "Benefits: Free Python training", "No experience with SAP required.", "Requirements: Java is not required."]){
    assert.deepEqual(terms(job),[],job);
    assert.equal(keywordCoverage("Python",job),null);
  }
  assert.deepEqual(terms("Data Engineer\nPython, SQL"),["python","sql"]);
  assert.deepEqual(terms("Requirements: Java is required, Python is not required. Kubernetes experience is optional."),["java","kubernetes"]);
  assert.deepEqual(terms("Required skills:\nJava, AWS/Azure\nFull-time, permanent, remote\nHealth insurance, pension and paid holidays"),["aws","azure","java"]);
});

test("a comma between requirements in prose is not a company and city separator",()=>{
  const posting="Reporting Analyst\nNorthwind, London\nWe need Power BI dashboards, SQL reporting and stakeholder communication for our growth team.";
  const skills=terms(posting);
  assert.ok(skills.includes("power bi") && skills.includes("stakeholder communication"));
  assert.ok(!skills.some(term=>/northwind|london|we need/.test(term)));
});

test("non-technical duties, certifications and distinctive tool names stay together",()=>{
  assert.deepEqual(terms("Staff Nurse\nRequirements: Wound care, medication administration, patient safety, BLS certification."),["bls certification","medication administration","patient safety","wound care"]);
  assert.deepEqual(terms("Marketing Manager\nYou will manage paid search, Google Ads and Meta Ads, analyse campaign performance with Google Analytics 4 and report on ROI."),["campaign performance","google ads","google analytics 4","meta ads","paid search","roi"]);
  assert.deepEqual(terms("Requirements: Experience with NicheTool, PathWorks and Borealis Cloud."),["borealis cloud","nichetool","pathworks"]);
});
