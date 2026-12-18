// Run against the deployed endpoints without logging in, making a purchase or sending any email.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {appOrigin,site,publicPaths} from "../search-visibility.mjs";
const staging=process.argv.includes("--staging");
const root=staging?"https://one-platform-testing.vinayshetty7899.workers.dev":site;
const application=staging?root:appOrigin;
async function check(origin,path,expected=200,options={}){
  const res=await fetch(origin+path,{redirect:"manual",signal:AbortSignal.timeout(20000),...options});
  assert.equal(res.status,expected,origin+path+" HTTP "+res.status);
  return res;
}
const sitemap=await (await check(root,"/sitemap.xml")).text();
const paths=[...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(([,value])=>{
  const u=new URL(value);assert.equal(u.origin,site);return u.pathname;
});
assert.deepEqual([...paths].sort(),[...publicPaths].sort());
const robots=await (await check(root,"/robots.txt")).text();
if(staging)assert.match(robots,/Disallow: \/\s*$/);
else assert.ok(robots.includes("Sitemap: "+site+"/sitemap.xml"));
for(const path of paths){
  const r=await check(root,path);
  const html=await r.text();
  assert.ok(html.includes('rel="canonical" href="'+site+path+'"'),"Canonical on "+path);
  assert.equal(/noindex/.test(r.headers.get("x-robots-tag")||""),staging,path);
  assert.ok(html.includes("one-platform-icon-64.png?v=mono1"),"Favicon on "+path);
  assert.ok(html.includes((path.startsWith("/guides")?"one-platform-guides":"one-platform-next-move")+".jpg?v=mono1"),path);
  if(path==="/" && !staging)assert.ok(html.includes(appOrigin+"/register?next=%2Fresume-builder"));
}
console.log(root,paths.length+" canonical pages, robots and sitemap passed.");
if(!staging){
  for(const origin of ["https://www.oneplatformcareers.com","http://www.oneplatformcareers.com"]){
    for (const path of ["/","/guides/uk-cv?utm_source=careers","/sitemap.xml"]){
      assert.equal((await check(origin,path,301)).headers.get("location"),site+path);
    }
    await check(origin,"/api/account",404);
  }
  console.log("Both www protocols redirect public links and reject account APIs.");
}
for(const origin of new Set([root,application])){
  for(const name of ["favicon.ico","one-platform-icon-64.png","one-platform-icon-180.png","one-platform-next-move.jpg","one-platform-guides.jpg"]){
    const res=await check(origin,(name==="favicon.ico"?"/":"/media/")+name+"?v=mono1");
    const sha=value=>createHash("sha256").update(value).digest("hex");
    assert.equal(sha(Buffer.from(await res.arrayBuffer())),sha(await readFile(new URL("../public/"+name,import.meta.url))),name);
  }
  console.log(origin,"5 matching brand assets.");
}
for(const path of ["/login","/register","/confirm-email","/resend-confirmation","/forgot-password"]){
  const r=await check(application,path);
  assert.match(r.headers.get("x-robots-tag")||"",/noindex/,path);
  if(!staging)assert.equal((await check(root,path,302)).headers.get("location"),appOrigin+path);
}
const inviteForm=await check(application,"/register?ref=ABCD234567");
assert.match(await inviteForm.text(), /name="ref" value="ABCD234567"/);
for(const path of ["/","/enhance-cv"]){
  const page=await (await check(root,path)).text();
  const offer=page.match(/<aside class="pricing-referral"[\s\S]*?<\/aside>/)?.[0];
  assert.ok(offer?.includes("7 new friends") && offer.includes("Once per account"),path+" referral terms");
  assert.ok(offer.includes('href="'+(staging?"":appOrigin)+'/register?next=%2Fprofile%23referrals"'),path+" referral signup");
}
console.log("Referral pricing links and invitation form passed.");
for(const path of ["/api/plan","/api/account","/api/referrals"]){
  await check(application,path,401);
  if(!staging)await check(root,path,404);
}
for(const path of ["/plans","/profile"]){
  const r=await check(application,path,302);
  assert.equal(new URL(r.headers.get("location"),application).pathname,"/login");
}
console.log("Account, verification, recovery and signed-out data checks passed.");
const now=Date.now();
const christmas=now>=Date.parse("2026-12-16T00:00:00+01:00") && now<Date.parse("2026-12-27T00:00:00+01:00");
const euro=christmas ? ["3.99","14.99","35.97","59.94"] : now>=Date.parse("2026-12-27T00:00:00+01:00")
  ? ["3.99","24.99","65.97","114.00"] : ["3.99","19.99","50.97","89.94"];
for(const [country,prices] of [["germany",euro],["india",[]],["fr",euro],["gb",[]],["au",[]],["nl",euro],["us",["19.99"]]]){
  const res=await check(root,"/",303,{method:"POST",headers:{Origin:root},body:new URLSearchParams({country})});
  const price=res.headers.get("set-cookie").split(";")[0];
  const html=await (await check(root,"/",200,{headers:{cookie:price,"Accept-Language":"en-US"}})).text();
  assert.equal(html.includes("Christmas offer"),christmas && prices===euro,country+" offer visibility");
  if(!prices.length){
    assert.match(html,country==="india"?/temporarily paused in India/:/temporarily paused for this billing country/);
    assert.ok(!html.includes("/plans?market="),country+" checkout link still present");
    continue;
  }
  for(const amount of prices)assert.ok(html.includes(amount),country+" pricing "+amount);
  assert.ok(html.includes((staging?"":appOrigin)+"/plans?market="),country+" plan link");
}
console.log("European and US plan links passed. UK, Australia and India checkout holds passed.");
