import test from "node:test";
import assert from "node:assert/strict";
import {tracks,trackFor,practiceCases,listingActivity,readingLinks,interviewLevel} from "../prep-library.mjs";
const now=Date.UTC(2026,11,8,12),day=86400000;
const job=(age,url,title="Junior Data Engineer")=>({title,company:"Example",posted:new Date(now-age*day).toISOString(),url});
test("activity compares dated results, deduplicates listings and honours the search window",()=>{
  const jobs=[job(.5,"a"),job(2,"b"),job(2,"b"),job(9,"c"),job(16,"d"),job(-2,"e"),job(3,"f","Custom Technician"),{title:"Undated"}];
  const full=listingActivity(jobs,{now});
  assert.equal(full.comparable,true);
  assert.deepEqual(full.rows.find(r=>r.role==="Data Engineer"),{role:"Data Engineer",recent:2,previous:1});
  assert.equal(listingActivity(jobs,{now,windowDays:7}).comparable,false);
  assert.equal(listingActivity(jobs.slice(0,3),{now}).comparable,false);
  assert.deepEqual(listingActivity([],{now}).rows,[]);
});
test("role, employer and level produce distinct original exercises and working directory fallbacks",()=>{
  for(const t of tracks) assert.equal(trackFor(t.title).title,t.title);
  assert.equal(trackFor("Senior Agentic AI Engineer").title,"Agentic AI Engineer");
  const cases=practiceCases("Maritime Surveyor","Harbour Co","Entry","Inspect port facilities.");
  assert.match(cases[0][1],/Maritime Surveyor/);assert.match(cases[1][1],/Harbour Co/);
  assert.match(cases[1][6],/Inspect port facilities/);
  assert.notEqual(cases[2][1],practiceCases("Maritime Surveyor","Harbour Co","Senior","")[2][1]);
  assert.ok(readingLinks("Agentic AI Engineer","Microsoft").some(([,url])=>url.endsWith("/roles/agentic-ai-engineer")));
  assert.match(readingLinks("Data Engineer","Microsoft")[0][1],/microsoft\/data-engineer$/);
  assert.equal(interviewLevel("Entry / associate"),"Entry");
  assert.equal(interviewLevel("Senior / lead","Engineering Manager"),"Lead / manager");
  assert.match(readingLinks("Agentic AI Engineer","Unknown company")[1][1],/\/interview-guides$/);
});
