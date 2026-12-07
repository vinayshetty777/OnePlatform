import test from "node:test";
import assert from "node:assert/strict";
import {jobTextFromHtml} from "../worker.mjs";
import {postingTitle, postingCompany, postingLocation} from "../studio-core.mjs";

test("structured job data gives the title, company and location at the top of the text", () => {
  const html = `<html><head><title>Careers</title><script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org", "@type": "JobPosting", title: "Senior Data Engineer – Streaming (m/f/d)",
    hiringOrganization: {"@type": "Organization", name: "Acme GmbH"},
    jobLocation: [{"@type": "Place", address: {addressLocality: "Berlin", addressCountry: "DE"}}],
    jobLocationType: "TELECOMMUTE",
    description: "<p>You will build <b>Kafka</b> pipelines.</p><ul><li>Python</li><li>SQL</li></ul>"})}</script></head></html>`;
  const page = jobTextFromHtml(html);
  assert.equal(page.title, "Senior Data Engineer – Streaming (m/f/d)");
  assert.equal(page.company, "Acme GmbH");
  assert.equal(page.location, "Berlin, DE (remote possible)");
  assert.equal(postingTitle(page.text), "Senior Data Engineer – Streaming (m/f/d)");
  assert.equal(postingCompany(page.text), "Acme GmbH");
  assert.equal(postingLocation(page.text), "Berlin, DE (remote possible)");
  assert.match(page.text, /Kafka/);
});

test("a LinkedIn-style page title gives the title, company and location", () => {
  const html = `<html><head><title>Zalando hiring Data Analyst in Berlin, Germany | LinkedIn</title>
    <meta property="og:title" content="Zalando hiring Data Analyst in Berlin, Germany | LinkedIn"></head>
    <body><main>About the job. We need SQL and dashboards for our growth team and many other things.</main></body></html>`;
  const page = jobTextFromHtml(html);
  assert.deepEqual([page.title, page.company, page.location], ["Data Analyst", "Zalando", "Berlin, Germany"]);
  assert.equal(postingTitle(page.text), "Data Analyst");
});

test("a plain page keeps its title and text", () => {
  const page = jobTextFromHtml("<html><head><title>Data Engineer</title></head><body><p>Build pipelines.</p></body></html>");
  assert.equal(page.title, "Data Engineer");
  assert.match(page.text, /Build pipelines/);
});
