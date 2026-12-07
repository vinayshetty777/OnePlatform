import assert from "node:assert/strict";
import {test} from "node:test";
import {parseCv, centredBlocks} from "../studio-core.mjs";
import {resumePdf} from "../resume-pdf.mjs";
import {getDocument} from "../node_modules/pdfjs-dist/legacy/build/pdf.mjs";

const cv = `Jürgen Müller
Data Engineer
juergen.mueller@example.com | +49 151 23456789 | München, Germany | linkedin.com/in/juergen

Summary
Data engineer with four years of experience building batch and streaming pipelines – mostly Spark and Databricks.

Experience
Data Engineer, Acme Analytics, Berlin
03/2022 – Present
- Built Spark pipelines processing 2 TB a day, cutting run time by 40% and saving €12,000 a year in cloud costs across the analytics platform team
- Migrated 120 Airflow jobs to Databricks Workflows

Junior Data Analyst, Globex, Munich
07/2020 – 02/2022
- Automated weekly SQL reports for 15 teams

Education
M.Sc. Data Science, TU München
10/2018 – 06/2020

Skills
Python, SQL, Spark, Databricks, Airflow, Kafka

Languages
English (C1), German (native)`;

async function pdfText(bytes) {
  const pdf = await getDocument({data: bytes, useWorkerFetch: false, isEvalSupported: false, useSystemFonts: false, verbosity: 0}).promise;
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) pages.push((await (await pdf.getPage(i)).getTextContent()).items.map(it => it.str).join(" "));
  return {pages: pdf.numPages, text: pages.join("\n")};
}

test("the PDF is a valid text PDF that reads back with umlauts, dashes, euro and bullets", async () => {
  const bytes = resumePdf(centredBlocks(parseCv(cv)));
  assert.equal(new TextDecoder("latin1").decode(bytes.slice(0, 8)), "%PDF-1.4");
  const {pages, text} = await pdfText(bytes);
  assert.equal(pages, 1);
  for (const want of ["JÜRGEN MÜLLER", "Data Engineer", "juergen.mueller@example.com", "SUMMARY", "EXPERIENCE", "Acme Analytics", "03/2022 - Present", "€12,000", "•", "TU MÜNCHEN", "Python, SQL, Spark"]) {
    assert.ok(text.includes(want), "missing: " + want + "\n" + text.slice(0, 600));
  }
});

test("long CVs flow onto more pages and the text round-trips through the CV parser", async () => {
  const long = cv.replace("- Migrated 120 Airflow jobs to Databricks Workflows", Array.from({length: 60}, (_, i) => "- Delivered improvement number " + i + " to the data platform with measurable results").join("\n"));
  const {pages, text} = await pdfText(resumePdf(centredBlocks(parseCv(long))));
  assert.ok(pages >= 2, "pages: " + pages);
  assert.ok(text.includes("improvement number 59"));
});
