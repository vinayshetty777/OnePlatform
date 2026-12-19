import test from "node:test";
import assert from "node:assert/strict";
import {cv,job,versions,scores,exercise} from "../ats-example.mjs";
import {bullets} from "../resume-bullets.mjs";
import {parseCv,atsReport} from "../studio-core.mjs";
import {freeDisplayScore} from "../ats-rules.mjs";
import {site,publicPaths} from "../search-visibility.mjs";
import app from "../dist/server/index.js";
const get=async path=>{
  const response=await app.fetch(new Request(site+path),{PUBLIC_LAUNCH:"open",STRIPE_MODE:"live"});
  assert.equal(response.status,200,path);
  return response.text();
};

test("sample text, missing terms and scores reproduce the guest check with four file variants",async()=>{
 const html=await get(exercise.path);
 const download=html.match(/download="operations-analyst.txt" href="data:text\/plain;charset=utf-8,([^"]+)"/)[1];
 assert.equal(decodeURIComponent(download),cv);
 assert(html.includes(job));
 const missing=[["check inventory","sql"],["check inventory"],["check inventory"],[]];
 for(const [i,bullet] of versions.entries()){
  const sourceCv=cv.replace(versions[0],bullet);
  const report=atsReport(parseCv(sourceCv),job,{sourceCv});
  assert.equal(freeDisplayScore(report.score),scores[i]);
  assert.deepEqual(report.missing.map(item=>item.term),missing[i]);
  assert(html.includes(scores[i]+" out of 100"));
  assert(html.includes(bullet));
 }
});

test("each role is shareable, has two different examples and stays accessible without client scripts",async()=>{
 const html=await get(bullets.path);
 const roles=[...html.matchAll(/<div class="role-examples" id="([^"]+)"><h3><a href="#\1">([^<]+)<\/a><\/h3>\s*<ul>(.*?)<\/ul>/gs)];
 assert.equal(roles.length,56);
 assert.equal(new Set(roles.map(m=>m[1])).size,56);
 const examples=roles.flatMap(m=>[...m[3].matchAll(/<li>([^<]+)<\/li>/g)].map(v=>v[1]));
 assert.equal(examples.length,112);
 assert.equal(new Set(examples).size,112);
});

test("every advertised article section exists and all published guide fragments resolve",async()=>{
 const pages=new Map();
 for(const path of publicPaths)pages.set(path,await get(path));
 for(const [path,html] of pages){
  if(path.startsWith("/guides/")){
   const graph=JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])["@graph"];
   const article=graph.find(n=>n["@type"]==="Article");
   assert.equal(article.isAccessibleForFree,true);
   assert(article.hasPart.length>0);
   for(const part of article.hasPart){
    assert.equal(part.url,part["@id"]);
    assert.equal(new URL(part.url).pathname,path);
    assert(html.includes('id="'+new URL(part.url).hash.slice(1)+'"'),part.url);
    assert(!/[<>]/.test(part.name));
   }
  }
  for(const [,href] of html.matchAll(/<a\b[^>]*?href="([^"]*#[^"]+)"/g)){
   const u=new URL(href,site+path);
   if(u.origin===site&&pages.has(u.pathname)&&u.hash)assert(pages.get(u.pathname).includes('id="'+u.hash.slice(1)+'"'),path+" → "+href);
  }
 }
});
