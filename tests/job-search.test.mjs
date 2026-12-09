import test from "node:test";
import assert from "node:assert/strict";
import {postingDetails, parseSalary} from "../worker.mjs";

test("salaries are read as the lowest yearly figure with their currency", () => {
  assert.deepEqual(parseSalary("€55,000 – €70,000 per year"), {min: 55000, currency: "EUR"});
  assert.deepEqual(parseSalary("55k-70k EUR"), {min: 55000, currency: "EUR"});
  assert.deepEqual(parseSalary("$120K"), {min: 120000, currency: "USD"});
  assert.deepEqual(parseSalary("₹12 LPA"), {min: 1200000, currency: "INR"});
  assert.deepEqual(parseSalary("12-18 Lakhs"), {min: 1200000, currency: "INR"});
  assert.deepEqual(parseSalary("4.500 € pro Monat"), {min: 54000, currency: "EUR"});
  assert.deepEqual(parseSalary("$45 per hour"), {min: 93600, currency: "USD"});
  assert.deepEqual(parseSalary("Competitive"), {min: 0, currency: ""});
});

test("posting language, visa support and an apply-by-email address are detected", () => {
  const en = postingDetails({description: "We are looking for a data engineer. You will work with our team on pipelines and you will report to the head of data. We offer visa sponsorship and relocation support. Send your CV to jobs@acme.de by Friday."});
  assert.equal(en.language, "English");
  assert.equal(en.visa, "Offered");
  assert.equal(en.applyEmail, "jobs@acme.de");
  const de = postingDetails({description: "Wir suchen eine Datenanalystin für unser Team in Berlin. Sie arbeiten mit SQL und Python und sind für die Berichte der Abteilung verantwortlich. Ihre Bewerbung mit Lebenslauf senden Sie bitte an karriere@firma.de, wir freuen uns auf die Unterlagen von Ihnen und Ihre Erfahrung."});
  assert.equal(de.language, "German");
  assert.equal(de.applyEmail, "karriere@firma.de");
  const no = postingDetails({description: "Please note we are unable to sponsor visas for this role. Questions? Contact privacy@acme.com or noreply@acme.com."});
  assert.equal(no.visa, "Not offered");
  assert.equal(no.applyEmail, "");
});

test("a city search can widen to its metro area or state, and stays inside the country", async () => {
  const {matchedPlaces} = await import("../worker.mjs");
  const at = location => ({location});
  const where = (job, country, query, area) => matchedPlaces(job, country, query, area).length > 0;
  assert.ok(where(at("Munich, Germany"), "germany", "München", "city"));
  assert.ok(where(at("Frankfurt, Germany"),"germany","Frankfurt am Main","city"));
  assert.ok(where(at("New York, NY, United States"),"us","New York City","city"));
  assert.ok(where(at("Portland, ME, United States"),"us","Portland, Maine","city"));
  assert.ok(!where(at("Portland, ME, United States"),"us","Portland, Oregon","city"));
  assert.ok(!where(at("Garching, Germany"), "germany", "Munich", "city"), "city only: nearby towns are not included");
  assert.ok(where(at("Garching, Germany"), "germany", "Munich", "metro"));
  assert.ok(!where(at("Nuremberg, Germany"), "germany", "Munich", "metro"));
  assert.ok(where(at("Nuremberg, Germany"), "germany", "Munich", "state"), "Nuremberg is in Bavaria");
  assert.ok(where(at("Regensburg, Bayern, Germany"), "germany", "Bavaria", "state"));
  assert.ok(!where(at("Berlin, Germany"), "germany", "Munich", "state"));
  assert.ok(where(at("Palo Alto, CA, United States"), "us", "San Francisco", "metro"));
  assert.ok(where(at("Los Angeles, CA, United States"), "us", "San Francisco", "state"));
  assert.ok(!where(at("Seattle, WA, United States"), "us", "San Francisco", "state"));
  assert.ok(where(at("Whitefield, Bengaluru, India"), "india", "Bangalore", "metro"));
  assert.ok(where(at("Hinjewadi, Pune, India"), "india", "Mumbai", "state"), "Pune is in Maharashtra");
  assert.ok(!where(at("Munich, Germany"), "us", "", "city"), "another country never matches");
  assert.ok(!where(at("New York, NY"), "germany", "", "city"));
});

test("only titles containing the searched title as a phrase are title matches", async () => {
  const {titleMatches, pickJobs} = await import("../studio-core.mjs");
  const yes = ["Product Engineer", "Senior / Staff Product Engineer", "Product Engineer, Cyber", "AI Product Engineer", "Senior Product Engineers"];
  const no = ["Product Security Engineer", "Product Designer, Physical Engineering", "Senior Software Engineer, Product Foundations", "Software Engineering Manager"];
  for (const title of yes) assert.ok(titleMatches(title, ["Product Engineer"]), title);
  for (const title of no) assert.ok(!titleMatches(title, ["Product Engineer"]), title);
  assert.ok(titleMatches("Robotics Software Engineer (m/f/d)", ["Software Engineer"]));
  const doc = {personal: {headline: ""}, sections: [{type: "skills", visible: true, title: "Skills", text: "Python, SQL"}]};
  const job = (title, url) => ({title, url, company: "Co " + url, description: "Python and SQL every day. ".repeat(10), posted: new Date().toISOString()});
  const picked = pickJobs([job("Product Engineer", "u1"), job("Product Security Engineer", "u2")], doc, {titles: "Product Engineer", minFit: 0, max: 10}, []).map(x => x.job.title);
  assert.deepEqual(picked, ["Product Engineer"]);
  const withRelated = pickJobs([job("Product Engineer", "u1"), job("Product Security Engineer", "u2")], doc, {titles: "Product Engineer", minFit: 0, max: 10, related: true}, []).length;
  assert.equal(withRelated, 2);
});
test("city matches never borrow a state or a neighbouring metro, and listing dates must satisfy the selected time window", async () => {
  const {matchedPlaces}=await import("../job-geo.mjs");
  const {matchingJobs,emptyResume}=await import("../studio-core.mjs");
  const matches=(location,country,query,area="city")=>matchedPlaces({location},country,query,area).length;
  assert.equal(matches("Noida, India","india","New Delhi"),0);
  assert.equal(matches("Buffalo, New York, United States","us","New York"),0);
  assert.equal(matches("Bangalore, Karnataka, India","india","Bengaluru, Karnataka"),1);
  assert.equal(matches("Fresno, CA, United States","us","California","state"),1);
  assert.equal(matches("Bengaluru, Karnataka, India","india","Bangalore, Maharashtra"),0);
  const prototype={title:"Data Engineer",company:"Example",description:"Data engineering with Python and SQL. ".repeat(8),workMode:"Remote",seniority:"Mid-level"};
  const list=["",new Date(Date.now()+86400000).toISOString(), new Date().toISOString()].map((posted,i)=>({...prototype,url:"https://example.com/"+i,posted}));
  const settings={titles:"Data Engineer",days:2,minFit:1,levels:["Mid-level"],workMode:"Remote"};
  assert.deepEqual(matchingJobs(list,emptyResume(),settings,[]).map(x=>x.job.url),["https://example.com/2"]);
});
test("short job listings are visible in search without entering the application queue", async () => {
  const {matchingJobs,pickJobs,emptyResume}=await import("../studio-core.mjs");
  const jobs=[{title:"Data Engineer",company:"Example",location:"Mumbai, India",
    description:"",skills:["SQL"],posted:new Date().toISOString(),url:"https://example.com/role"}];
  const options={titles:"Data Engineer",days:7,minFit:45};
  const base=emptyResume();
  assert.equal(matchingJobs(jobs,base,options,[]).length,1);
  assert.equal(pickJobs(jobs,base,options,[]).length,0);
});
test("entry-level filtering uses experience requirements while respecting senior job titles", async () => {
  const {jobSeniority}=await import("../worker.mjs");
  assert.equal(jobSeniority({title:"Data Engineer",experience:"1-4 Yrs"}),"Entry / associate");
  assert.equal(jobSeniority({title:"Data Engineer",experienceRange:{min:0,max:2}}),"Entry / associate");
  assert.equal(jobSeniority({title:"Data Engineer",description:"We ask for 0–2 years of relevant experience."}),"Entry / associate");
  assert.equal(jobSeniority({title:"Senior Data Engineer",experience:"2-7 Yrs"}),"Senior / lead");
  assert.notEqual(jobSeniority({title:"Data Engineer",experience:"6-11 Yrs"}),"Entry / associate");
});
test("Mumbai software developer listings from the week-filtered feed respect stricter date windows", async () => {
  const {matchingJobs,emptyResume} = await import("../studio-core.mjs");
  const job = {url:"https://example.com/role",title:"Software Developer",seniority:"Entry / associate",providerWindowDays:7};
  const filters = {titles:"software engineer",days:7,minFit:45,levels:["Entry / associate"]};
  const count = (listing, days) => matchingJobs([listing],emptyResume(),{...filters,days},[]).length;
  assert.equal(count(job,7),1);
  assert.equal(count(job,2),0);
  assert.equal(count({...job,posted:"2020-01-01"},7),0);
  assert.equal(count({...job,providerWindowDays:undefined},7),0);
});
test("Indian fresher descriptions qualify while senior titles and unrelated uses do not", async () => {
  const {jobSeniority} = await import("../worker.mjs");
  const level = (title, description) => jobSeniority({title, description});
  assert.equal(level("Software Developer", "Fresh graduates can apply."), "Entry / associate");
  assert.equal(level("Developer", "Open to freshers."), "Entry / associate");
  assert.equal(level("Senior Developer", "Mentor freshers."), "Senior / lead");
  assert.equal(level("Developer", "Help us train freshers."), "Unspecified");
});
test("date evidence cannot override an invalid, stale or future posting date", async () => {
  const {withinPostingWindow} = await import("../studio-core.mjs");
  const now = Date.parse("2026-12-06T12:00:00Z");
  for (const posted of ["invalid","2026-11-29T11:59:59Z","2026-12-07"]) {
    assert.equal(withinPostingWindow({posted,providerWindowDays:7},7,now),false);
  }
  assert.equal(withinPostingWindow({posted:"2026-11-29T12:00:00Z"},7,now),true);
  assert.equal(withinPostingWindow({providerWindowDays:7},2,now),false);
});
