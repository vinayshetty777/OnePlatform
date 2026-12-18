import test from "node:test";
import assert from "node:assert/strict";
import worker from "../dist/server/index.js";
import {sourceName,sourceField,suggestedSource,recordSignup,firstCheck} from "../signup-source.mjs";
import {reportAtsCheck} from "../ats-handoff.mjs";

const app="https://app.oneplatformcareers.com",site="https://oneplatformcareers.com";
const get=async href=>worker.fetch(new Request(href),{STRIPE_MODE:"live",PUBLIC_LAUNCH:"open"});

test("campaign links reach guest scoring and optional signup with the invite and destination intact",async()=>{
  for(const [tags,bucket] of [["instagram&utm_medium=organic_social","instagram_organic"],["reddit&utm_medium=paid_social","paid"]]){
    for(const path of ["/","/tools/ats-checker"]){
      const body=await (await get(site+path+"?utm_source="+tags+"&fbclid=private-click&ref=BCDEFGH123")).text();
      const checker=app+"/ats-checker?via="+bucket+"&amp;ref=BCDEFGH123";
      assert.ok(body.includes('href="'+checker+'"'));
      assert.doesNotMatch(body,/private-click/);
      if(path==="/")assert.ok(body.includes("/register?next=%2Fprofile%23referrals&amp;via="+bucket+"&amp;ref=BCDEFGH123"));
      const guest=await (await get(checker.replace("&amp;","&"))).text();
      const register="/register?next=%2Fats-checker&amp;via="+bucket+"&amp;ref=BCDEFGH123";
      assert.ok(guest.includes('id="guest-signup" href="'+register+'"'));
      const html=await (await get(app+register.replaceAll("&amp;","&"))).text();
      assert.ok(html.includes('option value="'+bucket+'" selected'));
      assert.match(html,/name="ref" value="BCDEFGH123"/);
      assert.match(html,/name="next" value="\/ats-checker"/);
      assert.match(html,/Prefer not to say/);
    }
  }
});

test("profile and login preserve coarse attribution through the register switch",async()=>{
  const profile=await get(app+"/profile?utm_source=directory&utm_medium=referral");
  const login=await (await get(profile.headers.get("location"))).text();
  assert.match(login,/register\?next=%2Fprofile&amp;via=directory/);
  assert.doesNotMatch(login,/signup_channel/);
  const register=await (await get(app+"/register?via=paid&next="+encodeURIComponent("/ats-checker?gclid=private-click&utm_campaign=special"))).text();
  assert.doesNotMatch(register,/private-click|special/);
  assert.match(register,/name="next" value="\/ats-checker"/);
});

test("measurement failures are isolated from signup and scoring",async t=>{
  const warnings=t.mock.method(console,"warn",()=>{});
  const env={DB:{prepare(){throw Error("unavailable");}}};
  await recordSignup(env,"id","key",{signup_channel:"linkedin"},{meta:{changes:1}});
  await firstCheck(env,"key");
  assert.equal(warnings.mock.calls.length,2);
});

test("paid, ambiguous and skipped responses never default to organic",()=>{
  const url=v=>new URL(app+"/register?"+v);
  for(const [tags,answer] of [
    ["utm_source=ig&utm_medium=paid_social","instagram_paid"],
    ["utm_source=ig","instagram_unspecified"],["utm_source=instagram&utm_medium=social","instagram_unspecified"],
    ["utm_source=linkedin&utm_medium=cpc&ref=ABCDEFGHIJ","paid"],
    ["utm_source=linkedin&utm_medium=organic_social","linkedin"],
    ["utm_source=ai_search&utm_medium=organic","ai_search"],
    ["utm_source=student_community&utm_medium=community","student_community"],
    ["utm_source=reddit&utm_medium=unrecognized","unknown"],
    ["utm_source=reddit&utm_medium=organic&utm_medium=paid","paid"],
    ["utm_source=search&utm_medium=organic&gclid=random","paid"],
    ["utm_source=linkedin","unknown"],["ref=abcdefgh12","referral"],
    ["ref=invalid","unknown"],["via=reddit&utm_medium=paid-social","paid"],
    ["fbclid=abc","unknown"],["utm_source=__proto__&utm_medium=organic","unknown"]
  ])assert.equal(suggestedSource(url(tags)),answer,tags);
  for(const bad of ["__proto__","constructor","<script>",null,[]])assert.equal(sourceName(bad),"unknown");
  const req=new Request(url("via=reddit"),{method:"POST"});
  assert.doesNotMatch(sourceField(req,new URLSearchParams("signup_channel=")),/ selected/);
});

test("only a signed-in check reports one bodyless completion per page",async t=>{
  const send=t.mock.method(globalThis,"fetch",async()=>new Response(null,{status:204}));
  reportAtsCheck(null);
  reportAtsCheck("account");reportAtsCheck("account");
  assert.equal(send.mock.calls.length,1);
  const [path,opts]=send.mock.calls[0].arguments;
  assert.equal(path,"/api/ats-first-completion");
  assert.equal(opts.body,undefined);
  assert.equal(opts.headers["X-Workspace-Account"],"account");
});
