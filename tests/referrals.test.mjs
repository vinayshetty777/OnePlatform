import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash,randomUUID} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {readFileSync,readdirSync} from "node:fs";
import worker from "../dist/server/index.js";
import * as referrals from "../referrals.mjs";
import {paidThrough,accessEnd} from "../prepaid.mjs";
import {renderPricing} from "../tool-overview.mjs";

test("public pricing sends guests to registration and back to the referral panel",async()=>{
  for(const path of ["/","/enhance-cv"]){
    const response=await worker.fetch(new Request("https://oneplatformcareers.com"+path),{PUBLIC_LAUNCH:"open",STRIPE_MODE:"live"});
    assert.equal(response.status,200);
    const html=await response.text();
    const banners=html.match(/<aside class="pricing-referral"[\s\S]*?<\/aside>/g);
    assert.equal(banners?.length,1);
    assert.ok(banners[0].includes(referrals.required+" new friends"));
    assert.match(banners[0],/verify their email/);
    const link=new URL(banners[0].match(/href="([^"]+)"/)[1]);
    assert.equal(link.origin+link.pathname,"https://app.oneplatformcareers.com/register");
    assert.equal(link.searchParams.get("next"),"/profile#referrals");
    assert.equal(link.searchParams.has("ref"),false);
  }
});

test("members can reach referrals even when regional checkout is paused",()=>{
  for(const country of ["germany","india"]){
    const html=renderPricing(country,{signedIn:true,indiaPaused:true});
    assert.ok(html.includes('href="/profile#referrals"'));
    assert.ok(!html.includes("/register"));
    assert.equal(html.includes("/plans?market="),country==="germany");
  }
});

const hash=value=>createHash("sha256").update(value).digest("hex");
function identity(email){
  const userId="email:"+randomUUID();
  return {key:hash(userId),userId,email};
}

function setup(t){
  const db=new DatabaseSync(":memory:");
  t.after(()=>db.close());
  const dir=new URL("../drizzle/",import.meta.url);
  for(const name of readdirSync(dir).filter(f=>f.endsWith(".sql")).sort())
    db.exec(readFileSync(new URL(name,dir),"utf8"));
  const env={DB:{
    prepare(sql){
      const stmt=db.prepare(sql);
      return {bind:(...args)=>({first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)}),run:()=>stmt.run(...args)})};
    },
    batch(writes){
      db.exec("BEGIN");
      try{for(const write of writes)write.run();db.exec("COMMIT");}
      catch(e){db.exec("ROLLBACK");throw e;}
    }
  }};
  const member=email=>{
    const person=identity(email);
    db.prepare("INSERT INTO accounts(user_id,display_name,country) VALUES(?,'Test member','germany')").run(person.userId);
    db.prepare("INSERT INTO account_contacts(user_id,email) VALUES(?,?)").run(person.userId,email);
    return person;
  };
  const host=member("a.lex@gmail.com");
  const codeFor=person=>referrals.getOrCreate(env,person.key,person.userId);
  async function invite(email,by=host){
    const friend=identity(email),{code}=await codeFor(by);
    await referrals.recordSignup(env,{...friend,code});
    return friend;
  }
  async function prepareVerification(friend){
    return [...await referrals.verificationWrites(env,friend),
      env.DB.prepare("INSERT OR IGNORE INTO accounts(user_id,display_name,country) VALUES(?,'Friend','us')").bind(friend.userId)];
  }
  const verify=async friend=>env.DB.batch(await prepareVerification(friend));
  return {db,env,host,member,codeFor,invite,prepareVerification,verify};
}

test("codes are stable under concurrent reads and self, existing, alias and unverified referrals do not count",async t=>{
  const {db,env,host,member,codeFor,invite,verify}=setup(t);
  const [{code},again]=await Promise.all([codeFor(host),codeFor(host)]);
  assert.match(code,/^[A-Z0-9]{10}$/);
  assert.equal(again.code,code);
  assert.equal(await referrals.validCode(env,code),true);
  assert.equal(await referrals.validCode(env,"INVALID"),false);
  await verify(await invite("Alex+owner@googlemail.com"));
  assert.equal((await codeFor(host)).verified,0);
  const other=member("other@example.org");
  await referrals.recordSignup(env,{...other,code});
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM referral_signups").get().n,0);
  const friend=await invite("first.friend@gmail.com");
  await referrals.recordSignup(env,{...friend,code:(await codeFor(other)).code});
  assert.equal((await codeFor(host)).verified,0);
  await verify(friend);
  await verify(friend);
  await verify(await invite("firstfriend+again@googlemail.com"));
  await verify({...await invite("person@example.org"),email:"different@example.org"});
  const expired=await invite("expired@example.org");
  db.prepare("UPDATE referral_signups SET created_at=1 WHERE account_key=?").run(expired.key);
  await verify(expired);
  assert.equal((await codeFor(host)).verified,1);
  assert.equal((await codeFor(other)).verified,0);
  assert.equal(await paidThrough(env,host.key),0);
});

test("concurrent final confirmations and retries award exactly one calendar month on top of current time",async t=>{
  const {db,env,host,codeFor,invite,verify,prepareVerification}=setup(t);
  const paid=Date.now()-10000;
  db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,currency,amount,created,paid,payment_mode) VALUES('pass',?,'INTL',1,'EUR',1499,?,?,'test')").run(host.key,paid,paid);
  for(let n=0;n<6;n++)await verify(await invite("friend"+n+"@example.org"));
  assert.equal((await codeFor(host)).verified,6);
  assert.equal(await paidThrough(env,host.key),accessEnd([{months:1,paid}]));
  const friends=await Promise.all([invite("seven@example.org"),invite("eight@example.org")]);
  const [a,b]=await Promise.all(friends.map(prepareVerification));
  assert.throws(()=>env.DB.batch([...a,{run(){throw Error("transaction failed");}}]));
  assert.equal((await codeFor(host)).rewarded,false);
  env.DB.batch(b);
  const grant=await codeFor(host);
  env.DB.batch(a);env.DB.batch(b);
  await verify(await invite("nine@example.org"));
  assert.equal(grant.verified,7);
  assert.ok(grant.earnedAt>=paid);
  assert.deepEqual(await codeFor(host),grant);
  assert.equal(await paidThrough(env,host.key),accessEnd([{months:1,paid},{months:1,paid:grant.earnedAt}]));
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM prepaid_orders").get().n,1);
  db.exec("UPDATE prepaid_orders SET refunded=1");
  assert.equal(await paidThrough(env,host.key),accessEnd([{months:1,paid:grant.earnedAt}]));
  db.prepare("UPDATE referral_codes SET earned_at=?").run(Date.UTC(2028,0,31,12));
  assert.equal(await paidThrough(env,host.key),Date.UTC(2028,1,29,12));
  assert.equal(await paidThrough(env,friends[0].key),0);
});

test("hosted confirmation in a different browser credits only a server-bound registration",async t=>{
  const {env,host,codeFor}=setup(t);
  const {code}=await codeFor(host);
  const origin="https://example.org";
  const signup={id:randomUUID(),email:"new@example.invalid",identities:[{}],user_metadata:{country:"germany"}};
  env.localAuth={request:async path=>{
    if(path.startsWith("signup?"))return {ok:true,status:200,data:{user:signup}};
    assert.equal(path,"verify");
    return {ok:true,status:200,data:{user:{...signup,email_confirmed_at:"2026-10-01T00:00:00Z"}}};
  }};
  const submit=async(path,values)=>{
    const page=await worker.fetch(new Request(origin+path),env);
    const cookie=page.headers.get("set-cookie").split(";")[0];
    return worker.fetch(new Request(origin+path,{method:"POST",headers:{origin,cookie},
      body:new URLSearchParams({auth_form:cookie.split("=")[1],...values})}),env);
  };
  const response=await submit("/register",{ref:code.toLowerCase(),country:"germany",display_name:"Sample",email:signup.email,password:"Sample-verify-123"});
  assert.match(await response.text(),/Check your email/);
  assert.equal((await codeFor(host)).verified,0);
  const confirm=()=>submit("/confirm-email",{token_hash:"synthetic-confirmation-proof"});
  assert.equal((await confirm()).status,200);
  assert.equal((await codeFor(host)).verified,1);
  assert.equal((await confirm()).status,200);
  signup.id=randomUUID();signup.email="other@example.invalid";signup.user_metadata.ref=code;
  assert.equal((await confirm()).status,200);
  assert.equal((await codeFor(host)).verified,1);
});
