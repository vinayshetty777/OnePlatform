import test from "node:test";
import assert from "node:assert/strict";
import {editions,focusQueries,guidesFor} from "../weekly-examples.mjs";
import {guideCatalog,releaseAt} from "../search-guides.mjs";
import {site} from "../search-visibility.mjs";
import {review} from "../scripts/open-seo.mjs";
import app from "../dist/server/index.js";

const days=[...new Set(editions.map(e=>e.date))];
const get=path=>app.fetch(new Request(site+path),{PUBLIC_LAUNCH:"open",STRIPE_MODE:"live"});
test("Friday examples release at nine Berlin time through both UTC offsets",()=>{
  assert.equal(days.length,25);
  assert.equal(editions.length,50);
  assert.equal(days[0],"2026-12-25");
  assert.equal(days.at(-1),"2027-06-11");
  assert.equal(focusQueries.length,4);
  for(const [i,day] of days.entries()){
    const epoch=Date.parse(day+(day<"2027-03-28"?"T08:00:00Z":"T07:00:00Z"));
    assert.equal(new Date(epoch).getUTCDay(),5);
    assert.equal(releaseAt(epoch-1),days[i-1]||"");
    assert.equal(releaseAt(epoch),day);
    assert.equal(editions.filter(e=>e.date===day).length,2);
    const {pages,index}=guideCatalog(epoch);
    const active=guidesFor(day);
    for(const entry of active){
      assert.ok(pages["/guides"].html.includes('href="'+entry.path+'"'));
      assert.ok(index.some(x=>x.path===entry.path&&x.modified===entry.modified));
      const html=pages[entry.path].html;
      assert.ok(html.includes('href="/tools/ats-checker"'));
      assert.equal(new Set(entry.sections.map(s=>s[0])).size,entry.sections.length);
      for(const [anchor] of entry.sections)assert.ok(html.includes('id="'+anchor+'"'));
      assert.doesNotMatch(html,/<script[ >]|javascript:/i);
    }
    assert.equal(active.filter(entry=>entry.modified===day).length,2);
  }
  assert.equal(guidesFor(days.at(-1)).length,4);
  assert.ok(focusQueries.every(([path])=>!guideCatalog(0).pages[path]));
});

test("long-lived Worker updates the public sitemap, metadata, guide links and internal navigation without exposing future editions",async t=>{
  const original=Date.now;t.after(()=>Date.now=original);
  Date.now=()=>Date.parse("2026-12-25T07:59:59Z");
  for (const [path] of focusQueries)assert.equal((await get(path+"?date=2027-06-18")).status,404);
  for(const day of days){
    Date.now=()=>Date.parse(day+"T09:05:00Z");
    const xml=await (await get("/sitemap.xml")).text();
    const directory=await (await get("/guides")).text();
    const active=guidesFor(day);
    for(const [path] of focusQueries){
      const article=active.find(g=>g.path===path);
      assert.equal(xml.includes(site+path),!!article);
      assert.equal(directory.includes('href="'+path+'"'),!!article);
      if(!article)continue;
      assert.ok(xml.includes(site+path+"</loc><lastmod>"+article.modified+"</lastmod>"));
      const response=await get(path);
      assert.equal(response.status,200);
      const html=await response.text();
      assert.ok(html.includes('"dateModified":"'+article.modified+'"'));
      assert.ok(html.includes('rel="canonical" href="'+site+path+'"'));
      for(const source of article.sources)assert.ok(html.includes('href="'+source.url+'"'),source.url);
      for(const future of editions.filter(x=>x.date>day))assert.ok(!html.includes('id="'+future.slug+'"'));
    }
  }
  for(const day of [days[0],days[2],days.at(-1)]){
    Date.now=()=>Date.parse(day+"T09:05:00Z");
    const {pages,findings}=await review(get);
    assert.deepEqual(findings,[]);
    assert.ok(pages.every(p=>p.words>=150&&p.query&&p.depth<=2));
  }
});
