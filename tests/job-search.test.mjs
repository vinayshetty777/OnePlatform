import test from "node:test";
import assert from "node:assert/strict";
import {postingDetails, parseSalary} from "../worker.mjs";

test("Berlin data-engineering titles match across case, seniority, tags, punctuation and translations",async()=>{
  const {searchMatcher}=await import("../dist/server/index.js");
  const score=searchMatcher(["data","engineer"]);
  for(const title of ["Data engineer","DATA ENGINEER","Junior Data Engineer","Senior Data Engineer","Lead Data Engineer",
    "Staff Data Engineer","Principal Data Engineer","Data Engineer (m/w/d)","Data Engineer (f/m/x)",
    "Data Engineer (w/m/d)","Data Engineer - Remote","Data Engineer (Berlin)","Engineer, Data","Data-Engineer",
    "Dateningenieur","Daten-Ingenieur","Daten–Ingenieurin","Data Engineer Big Data","Analytics Engineer",
    "Junior Analytics Engineer","Data & Analytics Engineer","Senior Software/Data Engineer"]){
    assert.ok(score({title})>0,title);
  }
  for(const title of ["Sales Engineer","Data Entry Clerk","Sales Engineer - Data Analytics","Marketing Manager (DE)",
    "NTT DATA GmbH: Operational Support Engineer","Asset Data Manager / EPCI Project Engineer"]){
    assert.equal(score({title,description:"Work with the data engineer.",boardMatch:true}),0,title);
  }
  assert.ok(searchMatcher(["quality","assurance","engineer"])({title:"Sr. Test Automation Engineer - Python"})>0);
});

test("product slashes stay inside a role while separate occupations remain separate",async()=>{
  const {searchMatcher,variantsFor}=await import("../dist/server/index.js");
  const variants=await variantsFor("SAP S/4Hana Consultant","DE",{onJobMatch(){}});
  assert.ok(variants.some(s=>s.includes("Berater")));
  const exact=searchMatcher(["sap","s","4hana","consultant"],[]);
  for(const title of ["SAP S/4HANA Consultant","Senior Consultant SAP S/4 HANA FI/CO (w/m/d)",
      "Consultant SAP S4HANA Cloud","SAP S/4HANA PP/DS Consultant","Berater SAP S/4HANA",
      "SAP Inhouse Consultant SD / S/4HANA (m/w/d)","SAP-Beraterin S4 HANA"]){
    assert.ok(exact({title})>=2,title);
  }
  const related=searchMatcher(["sap","s","4hana","consultant"],variants);
  assert.ok(related({title:"Inhouse-Berater S/4HANA (m/w/d)"}));
  assert.equal(exact({title:"S/4HANA Consultant"}),0);
  for(const title of ["SAP S/4HANA Developer","SAP Basis Consultant","Marketing Consultant","SAP S/4HANA Developer / Business Consultant"]){
    assert.equal(related({title}),0,title);
  }
  assert.ok(searchMatcher(["ci","cd","engineer"],[])({title:"CI/CD Engineer"}));
  assert.equal(searchMatcher(["data","engineer"],[])({title:"Asset Data Manager / EPCI Project Engineer"}),0);
});

test("search uses the known publication date, then the update date, and shows undated jobs",async()=>{
  const {withinJobSearchWindow,withinPostingWindow}=await import("../studio-core.mjs");
  const now=Date.parse("2026-12-10T12:00:00Z");
  assert.ok(withinJobSearchWindow({posted:"2026-11-28"},14,now));
  assert.ok(!withinJobSearchWindow({posted:"2026-11-28"},7,now));
  assert.ok(withinJobSearchWindow({updated:"2026-11-28"},14,now));
  assert.ok(!withinJobSearchWindow({posted:"2026-11-01",updated:"2026-12-03"},14,now));
  assert.ok(withinJobSearchWindow({},14,now));
  assert.ok(withinJobSearchWindow({providerWindowDays:30},14,now));
  assert.ok(!withinPostingWindow({},14,now));
});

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

test("TheirStack calendar publications expire at the UTC day boundary without affecting timestamped jobs",async()=>{
  const {withinJobSearchWindow}=await import("../studio-core.mjs");
  const midnight=Date.parse("2026-12-15T00:00:00Z");
  const today={source:"TheirStack",posted:"2026-12-14"};
  assert.ok(withinJobSearchWindow(today,1,midnight-1));
  assert.ok(withinJobSearchWindow({provider:"theirStack",posted:today.posted},"1",midnight-1));
  assert.equal(withinJobSearchWindow(today,1,midnight),false);
  assert.equal(withinJobSearchWindow({...today,posted:"2026-12-15"},1,midnight-1),false);
  assert.equal(withinJobSearchWindow({...today,posted:null,updated:"2026-12-14T23:00:00Z"},1,midnight),false);
  assert.ok(withinJobSearchWindow({...today,posted:"2026-12-14T23:00:00Z"},1,midnight));
});

test("last 24 hours requires publication within the rolling window, including across midnight",async()=>{
  const {withinJobSearchWindow}=await import("../studio-core.mjs");
  const now=Date.parse("2026-12-14T01:00:00Z");
  const matches=job=>withinJobSearchWindow(job,"1",now);
  for(const posted of ["2026-12-13T01:00:00Z","2026-12-13T06:31:00+05:30","2026-12-13T20:00:00-05:00"])
    assert.ok(matches({posted}),posted);
  for(const posted of ["2026-12-13T00:59:59.999Z","2026-12-14T01:00:01Z","2026-12-14",
      "2026-12-13T22:00:00","bad date",undefined])
    assert.equal(matches({posted,updated:new Date(now).toISOString(),agencyWindowDays:1,providerWindowDays:1}),false,String(posted));
  assert.equal(matches({}),false);
  assert.ok(withinJobSearchWindow({},0,now));
});

test("Bundesagentur fetches 300 listings before Load more, delegates details and trusts the search window",async()=>{
  const {bundesagentur}=await import("../dist/server/index.js");
  const {withinJobSearchWindow}=await import("../studio-core.mjs");
  const pages=[];
  const http=async raw=>{
    const url=new URL(raw),page=Number(url.searchParams.get("page"));
    assert.equal(url.pathname.endsWith("/jobs"),true);
    assert.equal(url.searchParams.get("size"),"100");
    assert.equal(url.searchParams.get("umkreis"),"25");
    assert.equal(url.searchParams.get("veroeffentlichtseit"),"30");
    pages.push(page);
    return {maxErgebnisse:315,ergebnisliste:Array.from({length:page===4?15:100},(_,i)=>({
      referenznummer:page+"-"+i,stellenangebotsTitel:"Data Engineer",firma:"Employer",
      datumErsteVeroeffentlichung:"2020-03-04",aenderungsdatum:"2020-04-04",
      stellenlokationen:[{adresse:{land:"Deutschland",ort:"Berlin"}}]}))};
  };
  const first=await bundesagentur("Data Engineer","Berlin","city",30,{},http);
  assert.deepEqual(pages,[1,2,3]);assert.equal(first.jobs.length,300);
  assert.equal(first.jobs[0].posted,"2020-03-04");assert.equal(first.jobs[0].updated,"2020-04-04");assert.ok(first.jobs[0].detailId);
  assert.ok(withinJobSearchWindow(first.jobs[0],30));assert.ok(!withinJobSearchWindow(first.jobs[0],7));
  const next=await bundesagentur("Data Engineer","Berlin","city",30,{cursor:first.next},http);
  assert.equal(next.jobs.length,15);assert.equal(next.next,null);assert.deepEqual(pages,[1,2,3,4]);
});
test("selected market title variants can be removed and unrelated titles stay out",async()=>{
  const {variantsFor,searchMatcher}=await import("../dist/server/index.js");
  const variants=await variantsFor("Quality Assurance Engineer","DE",{});
  assert.equal(await variantsFor("Quality Assurance Engineer","DE",{}),variants);
  assert.ok(variants.includes("Software Tester"));
  const score=terms=>searchMatcher(["Quality","Assurance","Engineer"],terms);
  assert.ok(score(variants)({title:"Senior Software Tester (m/w/d)"})>0);
  assert.equal(score([])({title:"Software Tester"}),0);
  assert.equal(score(variants)({title:"Field and Flight Test Engineer"}),0);
  assert.equal(searchMatcher(["data","analyst"],["Reporting Analyst"])({title:"Analytics & Reporting Engineer"}),0);
  for(const title of ["Data Migration Architect","Operational Support Engineer","Data Center Operations Engineer"]){
    assert.equal(searchMatcher(["Data","Engineer"],[])({title,description:"Data engineer",boardMatch:true}),0);
  }
});
