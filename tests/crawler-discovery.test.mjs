import test from "node:test";
import assert from "node:assert/strict";
import app from "../dist/server/index.js";
import {site,appOrigin} from "../search-visibility.mjs";

const live={PUBLIC_LAUNCH:"open",STRIPE_MODE:"live"};
const get=(path,{origin=site,env=live,...init}={})=>app.fetch(new Request(origin+path,init),env);

test("public URL variants resolve in one permanent hop for both GET and HEAD",async()=>{
  for(const origin of [site,"http://www.oneplatformcareers.com"]) {
    for(const [from,to] of [
      ["/Guides//UK-CV///?utm_source=careers&ref=library","/guides/uk-cv?utm_source=careers&ref=library"],
      ["/tools/ats-checker/","/tools/ats-checker"],
      ["/Robots.TXT/","/robots.txt"],
      ["/Sitemap.XML/?utm_source=feed","/sitemap.xml"],
      ["/sitemap.xml?path=private","/sitemap.xml"]
    ])for(const method of ["GET","HEAD"]){
      const r=await get(from,{origin,method});
      assert.equal(r.status,301,from);
      assert.equal(r.headers.get("location"),site+to);
      assert.equal(r.headers.get("x-robots-tag"),null);
      assert.equal(await r.text(),"");
    }
  }
  for(const path of ["//guides/uk-cv","/api//account","/guides/unknown/","/PROFILE/"]){
    const r=await get(path);
    assert.equal(r.status,404,path);
    assert.equal(r.headers.get("location"),null);
    assert.match(r.headers.get("x-robots-tag"),/noindex/);
  }
});

test("the HTTP canonical matches the HTML canonical and excludes non-indexable responses",async()=>{
  const xml=await (await get("/sitemap.xml")).text();
  for(const [,url] of xml.matchAll(/<loc>([^<]+)<\/loc>/g)){
    const r=await app.fetch(new Request(url,{method:"HEAD"}),live);
    assert.equal(r.status,200,url);
    assert.equal(r.headers.get("link"),"<"+url+'>; rel="canonical"');
  }
  const path="/guides/uk-cv";
  for(const origin of [site,appOrigin])for(const method of ["HEAD","GET"]){
    const r=await get(path+"?utm_medium=referral",{origin,method});
    assert.equal(r.status,200);
    assert.equal(r.headers.get("link"),"<"+site+path+'>; rel="canonical"');
    const body=await r.text();
    if(method==="GET")assert.ok(body.includes('rel="canonical" href="'+site+path+'"'));
    else assert.equal(body,"");
  }
  for(const r of [await get("/login"),await get(path+"?visitor=unknown"),await get(path,{origin:"https://preview.example"})]){
    assert.match(r.headers.get("x-robots-tag"),/noindex/);
    assert.equal(r.headers.get("link"),null);
  }
});

test("discovery files support conditional fetches without reusing public content on staging or during launch closure",async()=>{
  const tags=new Set();
  for(const path of ["/robots.txt","/sitemap.xml"]){
    const r=await get(path);
    const tag=r.headers.get("etag");
    assert.match(tag,/^W\/"[^"]+"$/);
    tags.add(tag);
    assert.equal((await get(path,{method:"HEAD"})).headers.get("etag"),tag);
    for(const method of ["GET","HEAD"])for(const match of [tag,'"old", '+tag.slice(2),"*"]){
      const cached=await get(path,{method,headers:{"If-None-Match":match}});
      assert.equal(cached.status,304);
      assert.equal(cached.headers.get("etag"),tag);
      assert.equal(await cached.text(),"");
    }
    const stale=await get(path,{headers:{"If-None-Match":'"obsolete"'}});
    assert.equal(stale.status,200);
    const preview=await get(path,{origin:"https://preview.example",headers:{"If-None-Match":tag}});
    assert.equal(preview.headers.get("cache-control"),"no-store");
    assert.equal(preview.headers.get("etag"),null);
    assert.match(preview.headers.get("x-robots-tag"),/noindex/);
    const closed=await get(path,{env:{STRIPE_MODE:"live"},headers:{"If-None-Match":tag}});
    if(path==="/robots.txt")assert.match(await closed.text(),/Disallow: \/\n/);
    else assert.equal(closed.status,503);
  }
  assert.equal(tags.size,2);
});

test("sitemap revisions change on release, with directory dates tied to new regional cards",async t=>{
  const now=Date.now;
  t.after(()=>{Date.now=now;});
  let tag="";
  for(const [time,directory] of [
    ["2026-12-25T07:59:59Z","2026-12-19"],
    ["2026-12-25T08:00:00Z","2026-12-25"],
    ["2027-01-01T08:00:00Z","2027-01-01"],
    ["2027-01-08T08:00:00Z","2027-01-08"],
    ["2027-01-15T08:00:00Z","2027-01-08"]
  ]){
    Date.now=()=>Date.parse(time);
    const r=await get("/sitemap.xml",{headers:{"If-None-Match":tag}});
    assert.equal(r.status,200,time);
    assert.notEqual(r.headers.get("etag"),tag);
    tag=r.headers.get("etag");
    const xml=await r.text();
    const revisions=new Map(Array.from(xml.matchAll(/<loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod>/g),m=>[m[1],m[2]]));
    assert.equal(revisions.get(site+"/guides"),directory);
    assert.equal(revisions.get(site+"/tools/ats-checker"),"2026-12-19");
    assert.ok([...revisions.values()].every(date=>date<=time.slice(0,10)));
    Date.now=()=>Date.parse(time)+500;
    assert.equal((await get("/sitemap.xml",{headers:{"If-None-Match":tag}})).status,304);
  }
});
