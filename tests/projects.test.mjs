import assert from "node:assert/strict";
import {test} from "node:test";
import {buildResume, parseCv, renderResumeHtml} from "../studio-core.mjs";

const projects = doc => doc.sections.filter(section => section.type === "projects")
  .flatMap(section => section.items);

const cvText = `Example Candidate

Projects
First Platform | Python, SQL
- Evaluated the model with
SHAP to rank drivers
- Presented the findings.

Second Platform
Tech stack: Scala, Spark
- Built an ingestion pipeline.`;

test("wrapped highlights stay with their project and stacks stay out of titles", () => {
  const [first, second, ...extra] = projects(parseCv(cvText));
  assert.equal(extra.length, 0);
  assert.equal(first.name, "First Platform");
  assert.equal(first.link, "Python, SQL");
  assert.deepEqual(first.bullets.split("\n"), ["Evaluated the model with SHAP to rank drivers", "Presented the findings."]);
  assert.equal(second.name, "Second Platform");
  assert.equal(second.link, "Scala, Spark");
});

test("sample-format descriptions and unmarked highlights stay together", () => {
  const text = `Projects
PERSONAL PROJECT   DATA ENGINEER   SQL | SPARK
RETENTION ANALYTICS
Analyzed churn for customer cohorts.
Key Highlights:
Built churn metrics
Presented insights
M.SC. THESIS   DATA ANALYST   PYTHON | SHAP
EXPLAINABLE CREDIT RISK
Used SHAP to examine feature effects.`;
  const items = projects(parseCv(text));
  assert.equal(items.length, 2);
  assert.equal(items[0].description, "Analyzed churn for customer cohorts.");
  assert.equal(items[0].bullets, "Built churn metrics\nPresented insights");
  assert.equal(items[1].kind, "M.SC. THESIS");
});

test("the builder renders one block per project in each sample layout", () => {
  const {doc} = buildResume({cvText, jobText:"Data engineer with Python, Spark and SQL.", pages:2});
  for (const template of ["centred", "left", "split"]) {
    const html = renderResumeHtml({...doc,template});
    assert.equal((html.match(/class="fproj"/g) || []).length, 2);
    assert.match(html, /class="fptitle">First Platform</);
    assert.match(html, /class="fptitle">Second Platform</);
  }
});

test("company-first Oracle experience stays separate from six projects without a Projects heading", () => {
  const source = `Example Candidate
**ORACLE HEALTHCARE**
SOFTWARE & DATA ENGINEER MAR 2022 – APR 2023
**HIPAA-COMPLIANT HEALTHCARE PLATFORM, DATA RELIABILITY & PERFORMANCE**
**The platform served**
50,000+ daily active users and fed business-critical reporting, so late or wrong data was visible
**to the business immediately. Owned data quality and pipeline stability.**

PERSONAL PROJECT     DATA ENGINEER     DATABRICKS | KAFKA | SPARK STRUCTURED STREAMING
REAL-TIME FRAUD DETECTION PLATFORM (FINGUARD)
Built a streaming platform to flag suspicious activity within
seconds.
Key Highlights:
• Ingested live transactions from Kafka via Spark Structured Streaming
• Built a Bronze/Silver/Gold medallion architecture
1
PERSONAL PROJECT     DATA ENGINEER     DBT | DATABRICKS | UNITY CATALOG | ASSET BUNDLES
RETAIL LAKEHOUSE: DBT MODELS, GOVERNED KPIS AND AI/BI
Built an end-to-end lakehouse for business users.
Key Highlights:
• Ingested the source incrementally with Lakeflow Connect
PERSONAL PROJECT     CLOUD     AZURE DATA FACTORY | ADLS GEN2 | DELTA LAKE | CI/CD
CLOUD ETL PIPELINES ON AZURE
Built ETL pipelines on Azure with version control.
Key Highlights:
• Orchestrated ingestion with Azure Data Factory
PERSONAL PROJECT     AI ENGINEER     LANGGRAPH | PYTHON | POSTGRESQL
AI DATA AGENT: MULTI-AGENT ANALYTICS ASSISTANT
Built a multi-agent application with LangGraph.
Key Highlights:
• Routed requests with structured output
PERSONAL PROJECT     GENERATIVE AI     DATABRICKS | VECTOR SEARCH | PYSPARK
GENERATIVE AI ASSISTANT ON DATABRICKS (RAG)
Ingested 509 product PDFs into a Delta table.
M.SC. THESIS     DATA SCIENCE     PYTHON | PANDAS | XGBOOST | SHAP
EXPLAINABLE ML FOR CREDIT DEFAULT PREDICTION
Built a feature pipeline and model on 30,000+ records.`;
  const parsed = parseCv(source);
  const [work] = parsed.sections.find(section => section.type === "experience").items;
  assert.equal(work.company, "ORACLE HEALTHCARE");
  assert.equal(work.title, "SOFTWARE & DATA ENGINEER");
  assert.match(work.bullets, /50,000\+ daily active users/);
  assert.equal(projects(parsed).length, 6);
  assert.ok(projects(parsed).every(project => project.kind && project.role && project.link && project.description));
  assert.match(projects(parsed)[0].description, /within seconds/);
  assert.equal(projects(parsed)[0].bullets.split("\n").length, 2);
  assert.doesNotMatch(JSON.stringify(projects(parsed)), /Oracle Healthcare|HIPAA-COMPLIANT/i);
  const alternate = source.replace("**ORACLE HEALTHCARE**\nSOFTWARE & DATA ENGINEER MAR 2022 – APR 2023",
    "Professional Experience\nOracle Healthcare | Bengaluru, India | Mar 2022 - Apr 2023\nSoftware and Data Engineer");
  const [datedCompany] = parseCv(alternate).sections.find(section => section.type === "experience").items;
  assert.equal(datedCompany.company, "Oracle Healthcare");
  assert.equal(datedCompany.title, "Software and Data Engineer");
  assert.equal(datedCompany.location, "Bengaluru, India");
  const roleFirst = source.replace("**ORACLE HEALTHCARE**\nSOFTWARE & DATA ENGINEER MAR 2022 – APR 2023",
    "Projects\nSOFTWARE & DATA ENGINEER MAR 2022 – APR 2023\nORACLE HEALTHCARE")
    .replace("Built a streaming platform", "Built   a streaming platform");
  const imported = parseCv(roleFirst);
  const role = imported.sections.find(section => section.type === "experience").items[0];
  assert.equal(role.company, "ORACLE HEALTHCARE");
  assert.equal(role.title, "SOFTWARE & DATA ENGINEER");
  assert.match(role.bullets, /The platform served 50,000\+ daily active users/);
  assert.deepEqual(projects(imported), projects(parsed));
  for (const level of [0,1,2,3,4,5]) {
    const {doc} = buildResume({cvText:source,jobText:"Data engineering with Kafka, SQL, and Spark.",pages:2,level});
    assert.equal(projects(doc).length, 6);
    for (const template of ["centred","left","split"]) {
      const html = renderResumeHtml({...doc,template});
      assert.equal((html.match(/class="fproj"/g) || []).length, 6);
      assert.match(html, /class="fptitle">REAL-TIME FRAUD DETECTION PLATFORM/);
    }
  }
});
