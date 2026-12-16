import test from "node:test";
import assert from "node:assert/strict";
import app from "../dist/server/index.js";
import {site,appOrigin} from "../search-visibility.mjs";
import {audit} from "../scripts/seo-audit.mjs";

const live={PUBLIC_LAUNCH:"open", STRIPE_MODE:"live"};
const get=(path,env=live,origin=site,init={})=>app.fetch(new Request(origin+path,init),env);

test("public sitemap is reachable from home in raw HTML, with unique metadata and article breadcrumbs",async()=>{
  const rows=await audit(path=>get(path));
  assert.ok(rows.length>=14);
  for(const path of ["/robots.txt","/sitemap.xml",...rows.map(r=>r.path)]){
    const r=await get(path,live,site,{method:"HEAD"});
    assert.equal(r.status,200,path);
    assert.equal(await r.text(),"");
    assert.equal(r.headers.get("X-Robots-Tag"),null,path);
    assert.equal(r.headers.get("X-Public-Document"),null);
  }
});

test("production aliases and campaigns have a single clean canonical URL", async()=>{
  for(const origin of [site,appOrigin]){
    const home=await get("/?utm_source=sample_ad",live,origin);
    const head=(await home.text()).split("</head>")[0];
    assert.ok(head.includes('rel="canonical" href="'+site+'/"'));
    assert.doesNotMatch(head,/sample_ad|noindex/);
    assert.ok((await (await get("/robots.txt",live,origin)).text()).includes("Sitemap: "+site+"/sitemap.xml"));
  }
  const r=await get("/sitemap.xml",live,appOrigin);
  assert.equal(r.status,301);
  assert.equal(r.headers.get("Location"),site+"/sitemap.xml");
});

test("closed launches, development and staging cannot advertise themselves",async()=>{
  for(const [origin,env] of [[site,{STRIPE_MODE:"live"}],["https://stage.example.com",live],["http://127.0.0.1:8777",{}]]){
    const robots=await (await get("/robots.txt",env,origin)).text();
    assert.match(robots,/Disallow: \/\s*$/);
    assert.doesNotMatch(robots,/Sitemap:/);
    for(const path of ["/","/jobs","/guides","/tools/interview-prep","/sitemap.xml"]){
      const response=await get(path,env,origin);
      assert.match(response.headers.get("X-Robots-Tag")||"",/noindex/,path);
      assert.equal(response.status,origin===site?503:200);
    }
  }
});

test("application routes, API, regional duplicates and sensitive query strings stay unlisted",async()=>{
  for(const path of ["/login","/register","/forgot-password","/profile","/plans","/application","/applications","/api/resume-preview","/germany","/guides/missing","/ats-checker","/jobs/prep","/enhance-cv?project=private-example","/?next=/home"]){
    const r=await get(path,live,appOrigin);
    assert.match(r.headers.get("X-Robots-Tag")||"",/noindex/,path);
    if(["/ats-checker","/jobs/prep"].includes(path)) assert.ok([302,303,401].includes(r.status),path);
    if(path==="/guides/missing")assert.equal(r.status,404);
    const head=(await r.text()).split("</head>")[0];
    assert.doesNotMatch(head,/private-example|name="robots" content="index,/);
    if(!path.includes("?")) assert.doesNotMatch(head,/application\/ld\+json|rel="canonical"/);
  }
});

test("site verification tags only appear for valid configured values on the live homepage",async()=>{
  const env={...live,GOOGLE_SITE_VERIFICATION:"example-google-token",BING_SITE_VERIFICATION:"example_bing-token"};
  const head=async(path,e,origin)=> (await (await get(path,e,origin)).text()).split("</head>")[0];
  const home=await head("/",env,site);
  assert.match(home,/name="google-site-verification" content="example-google-token"/);
  assert.match(home,/name="msvalidate.01" content="example_bing-token"/);
  for(const h of [await head("/jobs",env,site),await head("/",env,"http://localhost:8777"),await head("/",{...live,GOOGLE_SITE_VERIFICATION:'x"><script>'},site)]){
    assert.doesNotMatch(h,/google-site-verification|msvalidate\.01/);
  }
});

test("the homepage links to Europe, USA and India campaigns with public examples and private signup paths",async()=>{
  const homepage=await (await get("/")).text();
  for(const [slug,example,count] of [
    ["english-speaking-jobs-europe","tester oprogramowania",6],
    ["career-change-resume-us","inventory export in Excel",3],
    ["off-campus-fresher-resume-india","placement coordinator",3]
  ]){
    const path="/guides/"+slug;
    assert.ok(homepage.includes('href="'+path+'"'));
    for(const origin of [site,appOrigin]){
      const body=await (await get(path+"?utm_source=linkedin&utm_campaign=job_guides",live,origin)).text();
      assert.ok(body.includes('rel="canonical" href="'+site+path+'"'));
      assert.ok(body.includes(example));
      assert.ok(body.includes('href="#worksheet"'));
      assert.match(body, /<section id="worksheet"><h2>[^<]+\?<\/h2>\s*<p>[^<]+<\/p>/);
      assert.equal(body.match(/<details\b/g).length,count);
      assert.ok(body.includes('href="'+(origin===site?appOrigin:"")+'/register?next=%2Fats-checker"'));
      assert.doesNotMatch(body,/utm_source|job_guides|noindex/);
    }
  }
});

test("the student guide sends visitors to ATS registration without passing campaign identifiers to the app",async()=>{
  const path="/guides/english-speaking-jobs-germany";
  for(const origin of [site,appOrigin]){
    const body=await (await get(path+"?utm_source=instagram&utm_campaign=student_jobs",live,origin)).text();
    assert.ok(body.includes('rel="canonical" href="'+site+path+'"'));
    assert.ok(body.includes('href="'+(origin===site?appOrigin:"")+'/register?next=%2Fats-checker"'));
    assert.ok(body.includes('href="'+(origin===site?appOrigin:"")+'/login?next=%2Fats-checker"'));
    assert.doesNotMatch(body,/utm_source|student_jobs|noindex/);
    assert.equal(body.match(/<details\b/g).length,3);
  }
});

test("public host routes sign-in and checkout to the app and never serves account APIs",async()=>{
  for(const path of ["/login?next=%2Fjobs","/register?next=%2Fats-checker","/plans?market=DE&months=3","/confirm-email","/reset-password","/profile"]){
    const res=await get(path);
    assert.equal(res.status,302);
    assert.equal(res.headers.get("location"),appOrigin+path);
    assert.match(res.headers.get("x-robots-tag"),/noindex/);
  }
  for(const path of ["/api/account","/api/plan","/api/resume-preview","/not-a-page"]){
    assert.equal((await get(path)).status,404);
  }
  const main=await get("/",live,site,{headers:{cookie:"__Host-role-desk-session=old-staging-id"}});
  const html=await main.text();
  assert.ok(html.includes('href="'+appOrigin+'/register?next=%2Fresume-builder"'));
  assert.ok(html.includes('href="/guides'));
  assert.doesNotMatch(html,/old-staging-id/);
  const review=await (await get("/guides/ats-resume")).text();
  assert.match(review,/one-platform-guides\.jpg/);
  assert.match(review,/apple-touch-icon/);
  assert.doesNotMatch(review,/green paper airplane/);
  const appHome=await get("/",live,appOrigin);
  assert.ok((await appHome.text()).includes('rel="canonical" href="'+site+'/"'));
});
