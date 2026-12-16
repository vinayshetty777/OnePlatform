import test from "node:test";
import assert from "node:assert/strict";
import {review,report} from "../scripts/open-seo.mjs";
import {site,publicPaths} from "../search-visibility.mjs";
import app from "../dist/server/index.js";

const get=path=>app.fetch(new Request(site+path),{PUBLIC_LAUNCH:"open",STRIPE_MODE:"live"});
const modify=(target,edit)=>async path=>{
  const response=await get(path);
  if(path!==target)return response;
  return new Response(edit(await response.text()),{headers:response.headers});
};

test("OpenSEO checks every public page, with followable links and distinct research queries",async()=>{
  const {pages,findings}=await review(get);
  assert.deepEqual(new Set(pages.map(p=>p.path)),new Set(publicPaths));
  assert.ok(pages.every(p=>p.depth<=2 && p.query && p.words>=150));
  assert.equal(new Set(pages.map(p=>p.query)).size,pages.length);
  assert.deepEqual(findings,[]);
});

test("the imported reporters flag long titles, missing alt text and heading jumps",async()=>{
  const {findings}=await review(modify("/guides",html=>html
    .replace("<title>","<title>"+"x".repeat(61))
    .replace("</h1>",'</h1><h4>Test</h4><img src="/fixture.jpg">')));
  const codes=findings.map(f=>f.code);
  for(const key of ["title-too-long","images-missing-alt","heading-order-skip"])assert.ok(codes.includes(key),key);
  const output=report({pages:[],findings},"<script>");
  assert.ok(!output.includes("<script>"));
});

test("sitemap injection cannot send the auditor into private projects",async()=>{
  const checked=[];
  const read=modify("/sitemap.xml",xml=>xml.replace("</urlset>","<url><loc>"+site+"/profile</loc></url></urlset>"));
  await assert.rejects(review(path=>{checked.push(path);return read(path);}),/Unexpected public URL/);
  assert.deepEqual(checked,["/robots.txt","/sitemap.xml"]);
});

test("the guide directory and Article metadata agree with every visible guide heading",async()=>{
  const graph=html=>JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])["@graph"];
  const html=await (await get("/guides")).text();
  const list=graph(html).find(node=>node["@type"]==="ItemList");
  assert.equal(list.numberOfItems,publicPaths.filter(path=>path.startsWith("/guides/")).length);
  assert.deepEqual(list.itemListElement.map(item=>item.url),[...html.matchAll(/<a href="(\/guides\/[^"]+)" class="card">/g)].map(m=>site+m[1]));
  for(const {url,name} of list.itemListElement){
    const body=await (await get(new URL(url).pathname)).text();
    const article=graph(body).find(node=>node["@type"]==="Article");
    assert.equal(article.url,url);
    assert.equal(article.headline,name);
    assert.ok(body.includes("<h1>"+name+"</h1>"));
  }
});
