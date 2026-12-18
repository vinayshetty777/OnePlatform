import {freeDisplayScore} from "../ats-rules.mjs";
import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readdirSync,readFileSync} from "node:fs";
import {createHash,createHmac,randomUUID} from "node:crypto";
import worker from "../dist/server/index.js";
import {offer,accessEnd,enabled} from "../prepaid.mjs";
import {reserveCall,flushAlerts,mailEvent,alertSlowBuild} from "../service-ops.mjs";
import {reconcilePayments,maintainBilling,settleForErasure,indiaCheckout} from "../prepaid.mjs";
test("billing clears spent checkout links and delivery addresses without losing pending receipts or evidence",async()=>{
  const {db,env}=setup();
  const now=Date.now();
  for(const [id,paid,refund,expired] of [["pending",null,null,0],["expired",null,null,1],["retry",now,null,0],["past",now-8*86400000,null,0],["refund",now,now,0]]){
    db.prepare(`INSERT INTO prepaid_orders(id,account_key,market,months,currency,amount,created,payment_mode,paid,refunded,settled_unpaid,checkout_url)
      VALUES(?, 'owner','IN',1,'INR',45900,?,'test',?,?,?,'https://checkout.stripe.com/example')`).run(id,now-9*86400000,paid,refund,expired);
    db.prepare("INSERT INTO payment_confirmations(order_id,email) VALUES(?,'test@example.org')").run(id);
  }
  await maintainBilling(env);
  const rows=db.prepare("SELECT id,amount,checkout_url,email FROM prepaid_orders JOIN payment_confirmations ON order_id=id").all();
  assert.equal(rows.length,5);
  for(const row of rows){
    assert.equal(row.amount,45900);
    assert.equal(Boolean(row.checkout_url),row.id==="pending");
    assert.equal(Boolean(row.email),["pending","retry"].includes(row.id));
  }
  db.close();
});
import {buildModelStats,checkModelHealth,completeDraft} from "../ai-drafting.mjs";

test("AI account and platform allowances reserve together",async()=>{
  const {env}=setup();
  const budget={...env,AI_DAILY_CALL_LIMIT:"3",AI_USER_DAILY_CALL_LIMIT:"2"};
  const request=aiAccount=>reserveCall({...budget,aiAccount},"ai");
  const results=await Promise.allSettled([request("first"),request("first"),request("first")]);
  assert.equal(results.filter(r=>r.status==="fulfilled").length,2);
  await request("second");
  await assert.rejects(request("second"),/limit/);
  const row=await env.DB.prepare("SELECT calls FROM service_usage WHERE service=?").bind("ai:second").first();
  assert.equal(row.calls,1);
});
test("tier, account and global daily AI limits reserve atomically",async()=>{
  const {db,env}=setup();
  const budget={...env,AI_DAILY_CALL_LIMIT:"4",AI_USER_DAILY_CALL_LIMIT:"2",AI_DAILY_LIMIT_FAST:"1",AI_DAILY_LIMIT_PREMIUM:"3"};
  const call=(aiAccount,tier)=>reserveCall({...budget,aiAccount},"ai",tier);
  const fast=await Promise.allSettled([call("a","FAST"),call("b","FAST"),call("c","FAST")]);
  assert.equal(fast.filter(row=>row.status==="fulfilled").length,1);
  await call("a","PREMIUM");
  await assert.rejects(call("a","PREMIUM"),/limit/);
  await call("b","PREMIUM");await call("c","PREMIUM");
  await assert.rejects(call("d","STANDARD"),/limit/);
  const calls=service=>db.prepare("SELECT calls FROM service_usage WHERE service=?").get(service)?.calls;
  assert.equal(calls("ai"),4);assert.equal(calls("ai:tier:FAST"),1);assert.equal(calls("ai:tier:PREMIUM"),3);
  assert.equal(calls("ai:d"),undefined);
});
test("slow-build alerts allow one event per account per rolling ten minutes",async()=>{
  const {db,env}=setup();
  const alert=aiAccount=>alertSlowBuild({...env,OPS_MONITORING:"1",aiAccount});
  await Promise.all([alert("first"),alert("first"),alert("second")]);
  const count=()=>db.prepare("SELECT occurrences FROM service_alerts WHERE event='ai_resume_build_slow'").get().occurrences;
  assert.equal(count(),2);
  db.prepare("UPDATE service_usage SET day=date('now','-1 day'),calls=unixepoch()-100 WHERE service=?").run("ai_resume_build_slow:first");
  await alert("first");
  assert.equal(count(),2);
  db.prepare("UPDATE service_usage SET calls=unixepoch()-601 WHERE service=?").run("ai_resume_build_slow:first");
  await alert("first");
  assert.equal(count(),3);
});
test("only accepted retries recover timeouts, including fallback, without hiding other errors or usage",async t=>{
  const {db,env}=setup();
  t.after(()=>db.close());
  Object.assign(env,{OPS_MONITORING:"1",DRAFT_PROVIDER:"api",MODEL_API_KEY:"fixture",MODEL_API_BASE_URL:"https://stub.invalid",
    MODEL_API_MODEL:"test-standard",AI_DAILY_CALL_LIMIT:"40",AI_USER_DAILY_CALL_LIMIT:"40",aiAccount:"retry"});
  const draft=(sequence,options={},assessment={})=>completeDraft({...env,...options,modelTransport:async()=>{
    const code=sequence.shift();
    if(code==="timeout")throw new DOMException("Test timeout","TimeoutError");
    if(code!==200)return new Response("",{status:code});
    return Response.json({usage:{prompt_tokens:120,completion_tokens:10},choices:[{message:{content:'{"ok":true}'}}]});
  }},{task:"resume_import",buildId:"same",schema:{type:"object",properties:{ok:{type:"boolean"}},required:["ok"]},
    messages:[{role:"user",content:"fixture"}],...assessment});
  const failures=()=>db.prepare("SELECT count(*) AS calls,sum(failed) AS raw,sum(recovered_timeout) AS recovered FROM ai_model_attempts").get();
  const alerts=()=>db.prepare("SELECT count(*) n FROM service_alerts WHERE event='ai_tier_standard_error_rate'").get().n;
  assert.deepEqual(await draft(["timeout",200]),{ok:true});
  assert.deepEqual({...failures()},{calls:2,raw:1,recovered:1});
  assert.deepEqual(await draft(["timeout","timeout",200],{AI_FALLBACK_STANDARD:"test-backup"}),{ok:true});
  assert.deepEqual({...failures()},{calls:5,raw:3,recovered:3});
  const stats=await buildModelStats(env,"same");
  assert.equal(stats.inputTokens,240);
  assert.equal(stats.models.reduce((n,r)=>n+r.calls,0),5);
  await checkModelHealth(env);
  assert.equal(alerts(),0);
  await Promise.all([assert.rejects(draft(["timeout","timeout"],{MODEL_API_MODEL:"exhausted"}),{name:"TimeoutError"}),draft([200])]);
  assert.deepEqual({...failures()},{calls:8,raw:5,recovered:3});
  await checkModelHealth(env);
  assert.equal(alerts(),1);
  await assert.rejects(draft(["timeout",401],{MODEL_API_MODEL:"unauthorized"}),{status:401});
  assert.deepEqual(await draft([503,200],{MODEL_API_MODEL:"badgateway",AI_FALLBACK_STANDARD:"test-backup"}),{ok:true});
  assert.deepEqual({...failures()},{calls:12,raw:8,recovered:3});
  await draft(["timeout",200],{MODEL_API_MODEL:"rejected"},{attemptLimit:2,assess:async value=>({value,issue:"quality"})});
  assert.deepEqual({...failures()},{calls:14,raw:9,recovered:3});
});

test("build metrics aggregate cost and tier alerts use a rolling p95 and error rate",async()=>{
  const {db,env}=setup();
  env.OPS_MONITORING="1";
  const insert=db.prepare("INSERT INTO ai_model_attempts(at,build_id,tier,model,escalated,fallback,elapsed_ms,failed,input_tokens,output_tokens,cached_tokens,cost_usd) VALUES(unixepoch(),?,?,?,?,?,?,?,?,?,?,?)");
  insert.run("one","FAST","review",0,0,500,0,100,20,0,.001);
  insert.run("one","STANDARD","editor",1,1,16000,1,200,30,10,.002);
  const rolled=await buildModelStats(env,"one");
  assert.deepEqual(rolled.tier,["FAST","STANDARD"]);
  assert.equal(rolled.inputTokens,300);
  assert.equal(rolled.estimatedCostUsd,.003);
  assert.ok(rolled.escalated && rolled.fallbackUsed);
  await checkModelHealth(env);await checkModelHealth(env);
  const alerts=db.prepare("SELECT event,occurrences FROM service_alerts ORDER BY event").all().map(row=>({...row}));
  assert.deepEqual(alerts,[{event:"ai_tier_standard_error_rate",occurrences:1},{event:"ai_tier_standard_latency",occurrences:1}]);
});
test("24 concurrent signed-in customers share a hard AI budget and retain individual account access",async t=>{
  const {db,env}=setup();
  Object.assign(env,{AI_DAILY_CALL_LIMIT:"12",JOB_API_DAILY_CALL_LIMIT:"8",OPS_MONITORING:"1",DRAFT_PROVIDER:"openai",MODEL_API_KEY:"fixture",MODEL_API_MODEL:"fixture"});
  const hash=s=>createHash("sha256").update(s).digest("hex");
  let upstream=0;
  t.mock.method(globalThis,"fetch",async()=>{
    upstream++;
    await new Promise(resolve=>setTimeout(resolve,8));
    return Response.json({choices:[{message:{content:JSON.stringify({lines:["Daten"]})}}]});
  });
  const results=await Promise.all(Array.from({length:24},async(_,i)=>{
    const user="load-"+i,token=hash("session"+i);
    db.prepare("INSERT INTO accounts(user_id,display_name,country) VALUES(?,?,?)").run(user,user,"germany");
    db.prepare("INSERT INTO email_sessions VALUES(?,?,unixepoch()+600)").run(hash(token),user);
    db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) VALUES(?,?,'DE',1,2299,'EUR',?,?)").run(user,hash(user),Date.now(),Date.now());
    const options={method:"POST",headers:{cookie:"__Host-role-desk-session="+token,origin:"https://local.example","content-type":"application/json"},body:JSON.stringify({kind:"translate",language:"de",lines:["Data"]})};
    const response=await worker.fetch(new Request("https://local.example/api/draft",options),env);
    const account=await worker.fetch(new Request("https://local.example/api/account",{headers:options.headers}),env);
    assert.equal((await account.json()).displayName,user);
    return response.status;
  }));
  assert.equal(upstream,12);
  assert.equal(results.filter(s=>s===200).length,12);
  assert.equal(results.filter(s=>s===429).length,12);
  const jobs=await Promise.allSettled(Array.from({length:24},()=>reserveCall(env,"jobs")));
  assert.equal(jobs.filter(r=>r.status==="fulfilled").length,8);
  const notices=[];
  await flushAlerts(env,async row=>{notices.push(row.event);return "accepted";});
  await flushAlerts(env,async()=>assert.fail("duplicate alert"));
  assert.deepEqual(notices.sort(),["ai_daily_80_percent","ai_daily_limit","jobs_daily_80_percent","jobs_daily_limit"]);
});

test("closed launch serves legal pages and accepts an idempotent bilingual withdrawal",async()=>{
  const {request,db,env}=setup();
  Object.assign(env,{STRIPE_MODE:"live",LOCAL_CV_PREVIEW:true,PREVIEW_MAIL_SINK:true});
  assert.equal((await request("/register")).status,503);
  for(const path of ["/terms?lang=en","/impressum","/terms","/withdraw"])assert.equal((await request(path)).status,200);
  const form=await request("/withdraw?lang=en");
  const cookie=form.headers.get("set-cookie").split(";")[0],token=cookie.split("=")[1];
  const body=new URLSearchParams({token,customer:"Example",contract:"March pass",email:"test@example.invalid"}).toString();
  const headers={cookie,"content-type":"application/x-www-form-urlencoded"};
  assert.equal((await request("/withdraw?lang=en",body,{...headers,origin:"https://other.invalid"})).status,403);
  for(let i=0;i<2;i++)assert.match(await (await request("/withdraw?lang=en",body,headers)).text(),/Withdrawal received/);
  assert.deepEqual({...db.prepare("SELECT COUNT(*) AS n,acknowledged,forwarded FROM withdrawal_requests").get()},{n:1,acknowledged:1,forwarded:1});
});

test("signed Resend failure events alert without keeping message or recipient",async()=>{
  const {db,env}=setup();
  const key=Buffer.from("synthetic webhook secret"),ts=Math.floor(Date.now()/1000),body=JSON.stringify({type:"email.bounced",data:{to:["private@example.invalid"]}});
  Object.assign(env,{RESEND_WEBHOOK_SECRET:"whsec_"+key.toString("base64"),OPS_MONITORING:"1"});
  const signature=createHmac("sha256",key).update("test."+ts+"."+body).digest("base64");
  const event=sig=>mailEvent(new Request("https://local.example/api/webhooks/resend",{method:"POST",headers:{"svix-id":"test","svix-timestamp":String(ts),"svix-signature":sig},body}),env);
  assert.equal((await event("v1,invalid")).status,400);
  assert.equal((await event("v1,"+signature)).status,200);
  assert.deepEqual(db.prepare("SELECT event FROM service_alerts").all().map(row=>row.event),["email_bounced"]);
});

test("tax-inclusive checkout preserves totals and cron recovers a paid order missing its webhook",async t=>{
  const {request,db,env}=setup("ca"),id=randomUUID(),origin="https://local.example";
  Object.assign(env,{STRIPE_LIVE_ORIGIN:origin,STRIPE_AUTOMATIC_TAX:"1",OPS_MONITORING:"1"});
  const order={id:"cs_fixture",url:"https://checkout.stripe.com/example",client_reference_id:id,mode:"payment",amount_total:1999,currency:"eur",livemode:false,payment_status:"paid",automatic_tax:{enabled:true,status:"complete"}};
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    if(opts.method==="POST"){
      assert.equal(opts.body.get("automatic_tax[enabled]"),"true");
      assert.equal(opts.body.get("line_items[0][price_data][tax_behavior]"),"inclusive");
      assert.equal(opts.body.get("billing_address_collection"),"required");
    }
    return Response.json(order);
  });
  assert.equal((await request("/api/checkout",{id,market:"INTL",months:1})).status,200);
  db.prepare("UPDATE prepaid_orders SET created=created-3600000").run();
  await reconcilePayments(env);
  assert.ok(db.prepare("SELECT paid FROM prepaid_orders WHERE id=?").get(id).paid);
  assert.equal((await (await request("/api/offers")).json()).active,true);
});

for(const scenario of ["partial","refund-first","full-discount"])test("EUR promotion checkout and signed events: "+scenario,async t=>{
  const {request,db,env}=setup("germany"),id=randomUUID(),full=scenario==="full-discount";
  const discount=full?1999:500,total=1999-discount;
  const session={id:"cs_promo",url:"https://checkout.stripe.com/fixture",mode:"payment",status:"complete",livemode:false,
    client_reference_id:id,currency:"eur",allow_promotion_codes:true,amount_subtotal:1999,amount_total:total,
    total_details:{amount_discount:discount,amount_shipping:0},payment_status:full?"no_payment_required":"paid",payment_intent:full?null:"pi_promo"};
  const event=async(type,object)=>{
    const body=JSON.stringify({type,livemode:false,data:{object}}),time=Math.floor(Date.now()/1000);
    const signature=createHmac("sha256",env.STRIPE_WEBHOOK_SECRET).update(time+"."+body).digest("hex");
    return request("/api/webhooks/stripe",body,{"stripe-signature":"t="+time+",v1="+signature});
  };
  const info=async()=>(await request("/api/offers?order="+id)).json();
  let retrieved=session;
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    if(opts.method==="POST"){
      assert.equal(opts.body.get("allow_promotion_codes"),"true");
      assert.equal(opts.body.get("line_items[0][price_data][unit_amount]"),"1999");
      return Response.json({id:session.id,url:session.url,livemode:false});
    }
    assert.ok(url.endsWith("/checkout/sessions/cs_promo"));
    return Response.json(retrieved);
  });
  assert.equal((await request("/api/checkout",{id,market:"DE",months:1,expectedAmount:2199})).status,409);
  assert.equal((await request("/api/checkout",{id,market:"DE",months:1,expectedAmount:1999})).status,200);
  for(const invalid of [{allow_promotion_codes:false},{amount_subtotal:999},{total_details:{amount_discount:discount-1}},
    {status:"open"},{payment_status:"unpaid"},{currency:"usd"},{amount_total:-1,total_details:{amount_discount:2000}}]){
    retrieved={...session,...invalid};
    assert.equal((await info()).active,false);
  }
  retrieved=session;
  const charge={payment_intent:session.payment_intent,amount:total,amount_refunded:total,refunded:true,currency:"eur",metadata:{oneplatform_order_id:id}};
  if(scenario==="refund-first"){
    assert.equal((await event("charge.refunded",{...charge,amount:1,amount_refunded:1})).status,503);
    assert.equal(db.prepare("SELECT refunded FROM prepaid_orders").get().refunded,null);
    assert.equal((await event("charge.refunded",charge)).status,200);
  }
  assert.equal((await event("checkout.session.completed",session)).status,200);
  const order=db.prepare("SELECT * FROM prepaid_orders WHERE id=?").get(id);
  assert.equal(order.amount,1999);
  assert.equal(order.charged_amount,total);
  if(scenario!=="refund-first"){
    const {active,receipt}=await info();
    assert.equal(active,true);
    assert.equal(receipt.subtotal,1999);
    assert.equal(receipt.amount,total);
    if(!full)assert.equal((await event("charge.refunded",charge)).status,200);
  }
  if(!full)assert.equal((await info()).active,false);
});

test("US checkout adds verified tax and records the amount charged",async t=>{
  const {request,db,env}=setup("us"),id=randomUUID();
  env.STRIPE_AUTOMATIC_TAX="1";
  env.STRIPE_PAYMENT_CONFIGURATION_US="pmc_TestUS";
  const session={id:"cs_us",url:"https://checkout.stripe.com/example",currency:"usd",livemode:false,mode:"payment",client_reference_id:id,
    amount_subtotal:1999,amount_total:2164,total_details:{amount_tax:165},automatic_tax:{enabled:true,status:"complete"},
    payment_status:"paid",payment_intent:"pi_us"};
  t.mock.method(globalThis,"fetch",async(_url,opts)=>{
    if(opts.method==="POST"){
      assert.equal(opts.body.get("line_items[0][price_data][tax_behavior]"),"exclusive");
      assert.equal(opts.body.get("line_items[0][price_data][unit_amount]"),"1999");
      assert.equal(opts.body.get("payment_method_configuration"),"pmc_TestUS");
    }
    return Response.json(session);
  });
  assert.equal((await request("/api/checkout",{id,market:"US",months:1})).status,200);
  assert.equal((await (await request("/api/offers?order="+id)).json()).receipt.amount,2164);
  const paid=db.prepare("SELECT amount,charged_amount FROM prepaid_orders WHERE id=?").get(id);
  assert.equal(paid.amount,1999);assert.equal(paid.charged_amount,2164);
});

test("US refunds with a missing charged amount must match the Checkout session even with a known intent",async t=>{
  const {request,db,env}=setup("us"),id=randomUUID(),key=createHash("sha256").update("u").digest("hex");
  db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid,provider_id,stripe_intent) VALUES(?,?,'US',1,1999,'USD',?,?,'cs_us_refund','pi_us_refund')").run(id,key,Date.now(),Date.now());
  const fetcher=t.mock.method(globalThis,"fetch",async()=>Response.json({id:"cs_us_refund",client_reference_id:id,payment_intent:"pi_us_refund",
    livemode:false,currency:"usd",amount_subtotal:1999,amount_total:2164,total_details:{amount_tax:165},automatic_tax:{enabled:true,status:"complete"}}));
  const refund=async amount=>{
    const body=JSON.stringify({type:"charge.refunded",livemode:false,data:{object:{refunded:true,currency:"usd",amount,amount_refunded:amount,payment_intent:"pi_us_refund"}}});
    const stamp=Math.floor(Date.now()/1000);
    const signature=createHmac("sha256",env.STRIPE_WEBHOOK_SECRET).update(stamp+"."+body).digest("hex");
    return request("/api/webhooks/stripe",body,{"stripe-signature":"t="+stamp+",v1="+signature});
  };
  assert.equal((await refund(5000)).status,503);
  assert.equal(db.prepare("SELECT refunded FROM prepaid_orders WHERE id=?").get(id).refunded,null);
  assert.equal((await refund(2164)).status,200);
  assert.equal(db.prepare("SELECT charged_amount FROM prepaid_orders WHERE id=?").get(id).charged_amount,2164);
  assert.equal(fetcher.mock.callCount(),2);
});

test("active prepaid customers see their end date and extend at the market rate",async t=>{
  const {request,db}=setup("germany");
  const key=createHash("sha256").update("u").digest("hex");
  db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) VALUES(?,?,'DE',1,200,'EUR',?,?)").run("prior",key,Date.now(),Date.now());
  const billing=await (await request("/api/profile/billing")).json();
  assert.equal(billing.action,"extend");
  const {offers,active,until}=await (await request("/api/offers?extend=1")).json();
  assert.ok(active && until>Date.now());
  assert.equal(offers.find(o=>o.months===1).amount,1999);
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    assert.equal(opts.body.get("line_items[0][price_data][unit_amount]"),"1999");
    return Response.json({id:"cs_extension",url:"https://checkout.stripe.com/example",livemode:false});
  });
  assert.equal((await request("/api/checkout",{id:randomUUID(),months:1,market:"DE",extend:true})).status,200);
});

test("Germany checkout accepts sandbox secret and restricted keys",()=>{
  for(const key of ["sk_test_example","rk_test_example"])assert.equal(enabled({STRIPE_SECRET_KEY:key},"DE"),true);
  for(const key of ["pk_test_example","rk_live_example","sk_live_example",""])assert.equal(enabled({STRIPE_SECRET_KEY:key},"DE"),false);
});

test("free display deducts ten points with a floor of zero",()=>{
  assert.deepEqual([0,5,10,11,85,100].map(freeDisplayScore),[0,5,10,11,85,100]);
});

test("upfront catalog and calendar terms",()=>{
  assert.deepEqual([1,3,6].map(m=>offer("IN",m).amount),[45900,113700,209400]);
  assert.deepEqual([1,3,6].map(m=>offer("DE",m).amount),[1999,5097,8994]);
  for(const months of [4,8,12]) assert.equal(offer("IN",months),null);
  assert.equal(new Date(accessEnd([{paid:Date.UTC(2028,0,31),months:1}])).toISOString(),"2028-02-29T00:00:00.000Z");
});
test("weekly access lasts exactly seven days and extends an existing month across year end",()=>{
  const start=Date.UTC(2026,10,29,19,45);
  const weekly=offer("IN",0,7);
  assert.equal(weekly.amount,16900);
  assert.equal(offer("INTL",0,7).amount,399);
  for(const market of ["US","GB","AU"])assert.equal(offer(market,0,7),null);
  for(const [months,days] of [[0,0],[1,7],[0,-1],[0,8],[0,"7"]])assert.equal(offer("DE",months,days),null);
  assert.equal(accessEnd([{...weekly,paid:start}]),start+7*86400000);
  assert.equal(accessEnd([{months:1,paid:start},{...weekly,paid:start+1000}]),Date.UTC(2027,0,5,19,45));
});

test("Germany validates weekly checkout and the paid receipt reflects seven days",async t=>{
  const {request,db}=setup("germany");
  const id=randomUUID(),input={market:"DE",months:0,days:7,id,expectedAmount:399};
  const calls=t.mock.method(globalThis,"fetch",async(url,options)=>{
    if(options.method==="POST"){
      assert.equal(options.body.get("line_items[0][price_data][product_data][name]"),"One Platform Pro - 1 week");
      assert.equal(options.body.get("line_items[0][price_data][unit_amount]"),"399");
    }
    return Response.json({id:"cs_week",url:"https://checkout.stripe.com/fixture",client_reference_id:id,mode:"payment",
      payment_status:"paid",currency:"eur",amount_total:399,livemode:false,payment_intent:"pi_week"});
  });
  assert.equal((await request("/api/checkout",{...input,months:1})).status,400);
  assert.equal((await request("/api/checkout",{...input,expectedAmount:299})).status,409);
  assert.equal((await request("/api/checkout",{...input,expectedAmount:699})).status,409);
  assert.equal((await request("/api/checkout",{...input,expectedAmount:1})).status,409);
  assert.equal(calls.mock.callCount(),0);
  assert.equal((await request("/api/checkout",input)).status,200);
  const {receipt,until,active}=await (await request("/api/offers?order="+id)).json();
  assert.ok(active);
  assert.equal(receipt.days,7);
  assert.equal(receipt.amount,399);
  const row=db.prepare("SELECT paid FROM prepaid_orders WHERE id=?").get(id);
  assert.equal(until,row.paid+7*86400000);
});
test("global account migration preserves identity, sessions, contacts and previous plan purchases",()=>{
  const db=new DatabaseSync(":memory:");
  const migrations=new URL("../drizzle/",import.meta.url);
  for(const name of readdirSync(migrations).filter(n=>n.endsWith(".sql") && n<"0022").sort()){
    db.exec(readFileSync(new URL(name,migrations),"utf8"));
  }
  db.exec("PRAGMA foreign_keys=ON");
  db.exec("CREATE TABLE local_pro_grant(user_id TEXT REFERENCES accounts(user_id) ON DELETE CASCADE)");
  db.exec("INSERT INTO accounts(user_id,display_name,country) VALUES('u','Example','india')");
  db.exec("INSERT INTO email_sessions VALUES('session','u',2000000000)");
  db.exec("INSERT INTO account_contacts(user_id,email) VALUES('u','name@example.invalid')");
  db.exec("INSERT INTO local_pro_grant VALUES('u')");
  db.exec("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) VALUES('order','account','IN',1,39900,'INR',1,2)");
  db.exec("BEGIN;"+readFileSync(new URL("0022_global_account_country.sql",migrations),"utf8")+";COMMIT;");
  assert.equal(db.prepare("SELECT country FROM accounts").get().country,"india");
  db.exec("UPDATE accounts SET country='gh' WHERE user_id='u'");
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM accounts JOIN email_sessions USING(user_id) JOIN account_contacts USING(user_id) JOIN local_pro_grant USING(user_id)").get().n,1);
  assert.equal(db.prepare("SELECT paid FROM prepaid_orders").get().paid,2);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(),[]);
  db.close();
});
function setup(country="india"){
  const db=new DatabaseSync(":memory:"), token="f".repeat(64);
  for(const file of readdirSync(new URL("../drizzle/",import.meta.url)).filter(s=>s.endsWith(".sql")).sort())
    db.exec(readFileSync(new URL("../drizzle/"+file,import.meta.url),"utf8"));
  db.prepare("INSERT INTO accounts(user_id,display_name,country) VALUES(?,?,?)").run("u","Example",country);
  db.prepare("INSERT INTO email_sessions(token_hash,user_id,expires_at) VALUES(?,?,?)").run(createHash("sha256").update(token).digest("hex"),"u",2e9);
  const env={DB:{prepare:q=>({bind:(...args)=>({first:()=>db.prepare(q).get(...args),all:()=>({results:db.prepare(q).all(...args)}),run:()=>db.prepare(q).run(...args)})}),
    batch(writes){db.exec("BEGIN");try{for(const write of writes)write.run();db.exec("COMMIT");}catch(error){db.exec("ROLLBACK");throw error;}}},
    STRIPE_SECRET_KEY:"sk_test_fixture",STRIPE_WEBHOOK_SECRET:"stripe_fixture",RAZORPAY_KEY_ID:"rzp_test_fixture",RAZORPAY_KEY_SECRET:"fixture",RAZORPAY_WEBHOOK_SECRET:"rz_fixture"};
  const request=(path,body,headers={},method=body?"POST":"GET")=>worker.fetch(new Request("https://local.example"+path,{method,headers:{cookie:"__Host-role-desk-session="+token,origin:"https://local.example",...headers},body:typeof body==="string"?body:JSON.stringify(body)}),env);
  return {request,db,env};
}

function indiaFixture(t,{live=false}={}){
  const {request,db,env}=setup();
  Object.assign(env,{INDIA_PAYMENT_PROVIDER:"razorpay",RAZORPAY_ACCOUNT_ID:"acc_example",RESEND_API_KEY:"fixture"});
  db.prepare("INSERT INTO account_contacts(user_id,email) VALUES('u','buyer@example.com')").run();
  if(live){
    // Use the fixture database for both bindings. No remote services are contacted.
    for(const file of readdirSync(new URL("../finance-migrations/",import.meta.url)).filter(s=>s.endsWith(".sql")).sort())
      db.exec(readFileSync(new URL("../finance-migrations/"+file,import.meta.url),"utf8"));
    Object.assign(env,{STRIPE_MODE:"live",PUBLIC_LAUNCH:"open",STRIPE_LIVE_ORIGIN:"https://local.example",FINANCE_DB:env.DB,
      STRIPE_INVOICE_PDFS:"1",RAZORPAY_KEY_ID:"rzp_live_fixture",RAZORPAY_LIVE_APPROVED:"1"});
  }
  const link={id:"plink_India",short_url:"https://rzp.io/i/abc",status:"created",amount_paid:0};
  const payment={id:"pay_India",currency:"INR",status:"captured",captured:true,amount_refunded:0};
  const calls={links:0,mail:0,stripe:0};
  const id=randomUUID();
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    if(url==="https://api.resend.com/emails"){
      calls.mail++;
      assert.match(JSON.parse(opts.body).text,/₹459/);
      return Response.json({id:"message"});
    }
    if(url==="https://api.stripe.com/v1/checkout/sessions"){
      calls.stripe++;
      assert.equal(opts.body.get("allowed_payment_method_types[0]"),"card");
      return Response.json({id:"cs_india",url:"https://checkout.stripe.com/example",payment_method_types:["card"],livemode:false});
    }
    assert.equal(opts.headers.Authorization,"Basic "+btoa(env.RAZORPAY_KEY_ID+":fixture"));
    assert.equal(opts.redirect,"manual");
    assert.equal(new URL(url).origin,"https://api.razorpay.com");
    if(url.endsWith("?reference_id="+id))return Response.json({payment_links:calls.links?[link]:[]});
    if(url.endsWith("/payment_links")){
      calls.links++;
      const body=JSON.parse(opts.body);
      assert.equal(body.reference_id,id);
      assert.equal(body.currency,"INR");
      assert.equal(body.accept_partial,false);
      assert.equal(body.callback_url,"https://local.example/plans?order="+id);
      assert.doesNotMatch(opts.body,/buyer@example/);
      Object.assign(link,body);
      payment.amount=link.amount;
      return Response.json(link);
    }
    if(url.endsWith("/payments/pay_India"))return Response.json(payment);
    if(url.endsWith("/plink_India/cancel"))link.status="cancelled";
    else assert.ok(url.endsWith("/payment_links/plink_India"));
    return Response.json(link);
  });
  const buy=(overrides={})=>request("/api/checkout",{market:"IN",months:1,id,paymentMethod:"razorpay",...overrides});
  const pay=()=>Object.assign(link,{status:"paid",amount_paid:link.amount,payments:[{payment_id:payment.id,status:"captured"}]});
  const hook=(event="payment_link.paid",item=link,account=env.RAZORPAY_ACCOUNT_ID)=>{
    const type=event.startsWith("refund")?"refund":event.startsWith("payment.dispute")?"dispute":"payment_link";
    const body=JSON.stringify({event,account_id:account,created_at:Math.floor(Date.now()/1000),payload:{[type]:{entity:item}}});
    return request("/api/webhooks/razorpay",body,{"x-razorpay-signature":createHmac("sha256",env.RAZORPAY_WEBHOOK_SECRET).update(body).digest("hex")});
  };
  const info=async()=>(await request("/api/offers?order="+id)).json();
  return {request,db,env,buy,pay,link,payment,calls,id,hook,info};
}

test("Razorpay requires India, explicit opt-in, mode-matched credentials, archive and approval for live purchases",async()=>{
  const {env,request}=setup("germany");
  const origin="https://local.example";
  assert.equal(indiaCheckout(env,"IN",origin),null);
  env.INDIA_PAYMENT_PROVIDER="razorpay";
  for(const market of ["DE","GB","US","AU","INTL"])assert.equal(indiaCheckout(env,market,origin),null);
  assert.equal((await request("/api/checkout",{market:"DE",months:1,paymentMethod:"razorpay",id:randomUUID()})).status,409);
  assert.equal((await request("/api/checkout",{market:"IN",months:1,id:randomUUID()})).status,409);
  assert.equal(indiaCheckout({...env,RAZORPAY_WEBHOOK_SECRET:""},"IN",origin),null);
  const live={...env,STRIPE_MODE:"live",STRIPE_LIVE_ORIGIN:origin,RAZORPAY_KEY_ID:"rzp_live_fixture",RAZORPAY_ACCOUNT_ID:"acc_example",FINANCE_DB:env.DB,RAZORPAY_LIVE_APPROVED:"1"};
  assert.ok(indiaCheckout(live,"IN",origin));
  for(const override of [{RAZORPAY_LIVE_APPROVED:"0"},{RAZORPAY_ACCOUNT_ID:""},{RAZORPAY_KEY_ID:"rzp_test_fixture"},{FINANCE_DB:null},{localAuth:{}}])
    assert.equal(indiaCheckout({...live,...override},"IN",origin),null);
  assert.equal(indiaCheckout(live,"IN","http://localhost"),null);
});

for(const [months,days,total] of [[0,7,16900],[1,0,45900],[3,0,113700],[6,0,209400]])
test("Razorpay India charges the server total "+total+" once per checkout attempt",async t=>{
  const {buy,info,request,link,calls}=indiaFixture(t);
  const offers=await (await request("/api/offers")).json();
  assert.equal(offers.indiaCheckout.cardFallback,true);
  for(let i=0;i<2;i++)assert.equal((await (await buy({months,days,amount:1})).json()).url,link.short_url);
  assert.equal(link.amount,total);
  assert.equal(calls.links,1);
  assert.equal((await info()).active,false);
  assert.equal((await buy({months,days,paymentMethod:"card"})).status,409);
  assert.equal((await buy({months,days,paymentMethod:"card",id:randomUUID()})).status,200);
  assert.equal(calls.stripe,1);
});

test("Razorpay rejects mismatched captures, confirms once, suspends disputed access and archives refunds after rollback",async t=>{
  const {buy,info,request,link,calls,payment,pay,hook,db,env}=indiaFixture(t,{live:true});
  assert.equal((await buy()).status,200);
  assert.equal((await request("/api/webhooks/razorpay","{}")).status,400);
  pay();
  assert.equal((await hook(undefined,link,"acc_wrong")).status,400);
  payment.amount=1;
  assert.ok((await hook()).status>=500);
  assert.equal(db.prepare("SELECT paid FROM prepaid_orders").get().paid,null);
  payment.amount=link.amount;
  env.INDIA_PAYMENT_PROVIDER="stripe";
  for(let i=0;i<2;i++)assert.equal((await hook()).status,200);
  assert.equal(calls.mail,1);
  assert.equal((await info()).active,true);
  assert.equal(db.prepare("SELECT intent FROM billing_evidence").get().intent,payment.id);
  const item={id:"disp_1",payment_id:payment.id,amount:payment.amount,currency:"INR",status:"open"};
  assert.equal((await hook("payment.dispute.created",item)).status,200);
  assert.equal((await info()).active,false);
  assert.equal((await info()).paymentStatus,"disputed");
  assert.equal((await hook("payment.dispute.won",{...item,status:"won"})).status,200);
  await hook("payment.dispute.created",item);
  assert.equal((await info()).active,true);
  const refund={...item,id:"rfnd_1",amount:100,status:"processed"};
  payment.amount_refunded=100;
  assert.equal((await hook("refund.processed",refund)).status,200);
  assert.equal((await info()).active,true);
  payment.amount_refunded=payment.amount;
  payment.status="refunded";
  for(let i=0;i<2;i++)assert.equal((await hook("refund.processed",{...refund,id:"rfnd_2",amount:payment.amount-100})).status,200);
  await hook();
  assert.equal((await info()).active,false);
  assert.equal((await info()).paymentStatus,"refunded");
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM billing_adjustments").get().n,4);
  assert.equal(calls.mail,1);
});

test("A Razorpay reference cannot restore a paid pass after workspace erasure",async t=>{
  const {buy,db,pay,hook,info,calls}=indiaFixture(t,{live:true});
  await buy();pay();
  assert.equal((await hook()).status,200);
  db.prepare("DELETE FROM prepaid_orders").run();
  assert.equal((await info()).active,false);
  assert.equal((await buy()).status,409);
  assert.equal((await info()).active,false);
  assert.equal(calls.links,1);
});

test("A lost Razorpay dispute remains inactive even if a stale open event follows",async t=>{
  const {buy,db,pay,hook,info,payment}=indiaFixture(t);
  await buy();pay();
  await hook();
  const item={id:"disp_lost",payment_id:payment.id,amount:payment.amount,currency:"INR"};
  assert.equal((await hook("payment.dispute.lost",{...item,status:"lost"})).status,200);
  await hook("payment.dispute.created",{...item,status:"open"});
  assert.equal(db.prepare("SELECT dispute_status FROM prepaid_orders").get().dispute_status,"lost");
  assert.equal((await info()).active,false);
});

test("Razorpay cannot grant access after a refund that beats the paid webhook",async t=>{
  const {buy,info,calls,payment,pay,hook}=indiaFixture(t);
  await buy();
  pay();
  payment.amount_refunded=payment.amount;
  payment.status="refunded";
  const refund=()=>hook("refund.processed",{id:"rfnd_1",status:"processed",amount:payment.amount,payment_id:payment.id,currency:"INR"});
  assert.equal((await refund()).status,503);
  assert.equal((await hook()).status,200);
  assert.equal((await refund()).status,200);
  assert.equal((await info()).paymentStatus,"refunded");
  assert.equal(calls.mail,0);
});

test("Razorpay recovers a missing checkout reference and missed webhook on schedule",async t=>{
  const {db,buy,pay,env,info,calls}=indiaFixture(t);
  await buy();pay();
  db.prepare("UPDATE prepaid_orders SET created=?,provider_id=NULL,checkout_url=NULL").run(Date.now()-3600000);
  await reconcilePayments(env);
  assert.equal((await info()).active,true);
  assert.equal(calls.links,1);
  assert.equal(calls.mail,1);
});

test("Erasure cancels pending Razorpay links before removing their account association",async t=>{
  const {db,buy,env,link}=indiaFixture(t);
  await buy();
  assert.equal(await settleForErasure(env,db.prepare("SELECT * FROM prepaid_orders").get()),true);
  assert.equal(link.status,"cancelled");
});

test("a stale UPI selection can switch to a new card checkout, but an expired order cannot reopen",async t=>{
  const {request,db,env}=setup();
  env.STRIPE_INDIA_UPI_CONFIGURATION="pmc_Stale";
  let created=0;
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    if(opts.method==="GET")return Response.json({id:"pmc_Stale",active:true,livemode:false,card:{available:true},upi:{available:false}});
    created++;
    return Response.json({id:"cs_test_card",livemode:false,url:"https://checkout.stripe.com/example",payment_method_types:["card"]});
  });
  const input={market:"IN",months:1,id:randomUUID(),paymentMethod:"card"};
  const stale=await request("/api/checkout",{...input,paymentMethod:"upi"});
  assert.equal(stale.status,409);
  assert.equal((await stale.json()).paymentChoiceUnavailable,true);
  assert.equal((await request("/api/checkout",input)).status,200);
  db.prepare("UPDATE prepaid_orders SET settled_unpaid=1 WHERE id=?").run(input.id);
  assert.equal((await request("/api/checkout",input)).status,409);
  assert.equal(created,1);
  db.close();
});
test("India checkout isolates UPI and card for each term, retries one order and verifies charged INR",async t=>{
  const {request,db,env}=setup("india");
  env.STRIPE_AUTOMATIC_TAX="1";
  env.STRIPE_INDIA_UPI_CONFIGURATION="pmc_TestIndia";
  const sessions=new Map();
  let lookups=0,posts=0;
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    if(url.endsWith("/payment_method_configurations/pmc_TestIndia")){
      lookups++;
      return Response.json({id:"pmc_TestIndia",active:true,livemode:false,upi:{available:true},card:{available:true}});
    }
    if(opts.method==="GET")return Response.json(sessions.get(url.split("/").at(-1)));
    posts++;
    const get=key=>opts.body.get(key);
    const id=get("client_reference_id"),amount=Number(get("line_items[0][price_data][unit_amount]"));
    assert.equal(opts.headers["Idempotency-Key"],id);
    assert.equal(get("payment_method_configuration"),"pmc_TestIndia");
    assert.equal(get("allowed_payment_method_types[0]"),null);
    assert.equal(get("line_items[0][price_data][currency]"),"inr");
    assert.equal(get("line_items[0][price_data][tax_behavior]"),"inclusive");
    assert.equal(get("automatic_tax[enabled]"),"true");
    const excluded=get("excluded_payment_method_types[0]");
    assert.ok(["card","upi"].includes(excluded));
    const method=excluded==="upi"?"card":"upi";
    const session={id:"cs_"+id,client_reference_id:id,mode:"payment",payment_status:"unpaid",status:"open",
      amount_total:amount,amount_subtotal:amount,automatic_tax:{enabled:true,status:"complete"},
      payment_method_types:[method],currency:"inr",livemode:false,url:"https://checkout.stripe.com/"+method};
    sessions.set(session.id,session);
    return Response.json(session);
  });
  assert.equal((await (await request("/api/offers")).json()).upiAvailable,true);
  for(const [months,amount,days] of [[0,16900,7],[1,45900],[3,113700],[6,209400]])for(const paymentMethod of ["card","upi"]){
    const id=randomUUID(),input={id,market:"IN",months,days,paymentMethod,amount:1};
    for(let i=0;i<2;i++){
      const res=await request("/api/checkout",input);
      assert.equal(res.status,200);
      assert.equal((await res.json()).url,"https://checkout.stripe.com/"+paymentMethod);
    }
    assert.equal((await request("/api/checkout",{...input,paymentMethod:paymentMethod==="upi"?"card":"upi"})).status,409);
    assert.equal(sessions.get("cs_"+id).amount_total,amount);
  }
  assert.equal(posts,8);
  assert.equal(lookups,1);
  assert.equal(db.prepare("SELECT count(*) n FROM prepaid_orders").get().n,8);
  const last=[...sessions.values()].at(-1);
  const verify=async()=>(await request("/api/offers?order="+last.client_reference_id)).json();
  assert.equal((await verify()).active,false);
  Object.assign(last,{payment_status:"paid",status:"complete",payment_intent:"pi_upi"});
  const result=await verify();
  assert.equal(result.active,true);
  assert.equal(result.receipt.amount,209400);
  assert.equal(result.receipt.currency,"INR");
  assert.equal(result.receipt.months,6);
});

test("UPI requires Stripe availability in the right mode and never prevents standard card checkout",async t=>{
  const {request,db,env}=setup();
  let config,posts=0;
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    if(opts.method==="GET")return config?Response.json(config):new Response("",{status:403});
    posts++;
    assert.equal(opts.body.get("payment_method_configuration"),null);
    assert.equal(opts.body.get("allowed_payment_method_types[0]"),"card");
    assert.equal(opts.body.get("excluded_payment_method_types[0]"),null);
    return Response.json({id:"cs_default",livemode:false,url:"https://checkout.stripe.com/card",payment_method_types:["card"]});
  });
  const start=paymentMethod=>request("/api/checkout",{market:"IN",months:1,id:randomUUID(),paymentMethod});
  assert.equal((await start("upi")).status,409);
  for(const [key,overrides] of [["inactive",{active:false}],["wrongmode",{livemode:true}],
    ["preference",{upi:{available:false,display_preference:{value:"on"}}}],["unreadable",null]]){
    const id=env.STRIPE_INDIA_UPI_CONFIGURATION="pmc_"+key;
    config=overrides && {id,livemode:false,active:true,card:{available:true},upi:{available:true},...overrides};
    const offers=await (await request("/api/offers")).json();
    assert.equal(offers.upiAvailable,false);
    assert.ok(offers.offers.every(o=>o.available));
    assert.equal((await start("upi")).status,409);
  }
  assert.equal((await start("cash")).status,409);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM prepaid_orders").get().n,0);
  assert.equal((await start()).status,200);
  assert.equal(posts,1);
});

test("Europe and US keep regional payment methods, totals and tax behavior and reject forced UPI",async t=>{
  const calls=[];
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    calls.push(opts.body);
    return Response.json({id:"cs_generic",livemode:false,url:"https://checkout.stripe.com/pay"});
  });
  for(const [country,market,currency,amount] of [["germany","DE","eur",1999],["fr","INTL","eur",1999],
    ["nl","INTL","eur",1999],["gb","GB","gbp",1699],["us","US","usd",1999]]){
    const {request,env}=setup(country);
    Object.assign(env,{STRIPE_INDIA_UPI_CONFIGURATION:"pmc_TestIndia",STRIPE_AUTOMATIC_TAX:"1"});
    const offers=await (await request("/api/offers")).json();
    assert.equal(offers.upiAvailable,false);
    const input={market,months:1,id:randomUUID()};
    assert.equal((await request("/api/checkout",{...input,paymentMethod:"upi"})).status,409);
    assert.equal((await request("/api/checkout",input)).status,200);
    const body=calls.at(-1);
    assert.equal(body.get("payment_method_configuration"),null);
    assert.equal(body.get("excluded_payment_method_types[0]"),null);
    assert.equal(body.get("line_items[0][price_data][currency]"),currency);
    assert.equal(body.get("line_items[0][price_data][unit_amount]"),String(amount));
    assert.equal(body.get("line_items[0][price_data][tax_behavior]"),market==="US"?"exclusive":"inclusive");
  }
  assert.equal(calls.length,5);
});

test("signed-in home and profile declare the site icon without publishing share metadata",async()=>{
  const {request}=setup();
  for(const path of ["/home","/profile"]){
    const response=await request(path);
    assert.equal(response.status,200);
    const head=(await response.text()).split("</head>")[0];
    assert.match(head,/<link rel="icon"[^>]+one-platform-icon-64\.png/);
    assert.doesNotMatch(head,/property="og:/);
  }
});
test("launch markets restrict signup and new purchases without changing legacy access",async t=>{
  const {countryNames}=await import("../countries.mjs");
  const {marketForCountry}=await import("../prepaid.mjs");
  const settings={LAUNCH_COUNTRIES:"ad al am at ax az ba be bg by ch cy cz dk ee es fi fo fr gb ge germany gg gi gr hr hu ie im is it je li lt lu lv mc md me mk mt nl no pl pt ro rs ru se si sj sk sm tr ua va xk us au india",INDIA_PAYMENTS_PAUSED:"1"};
  for(const country of settings.LAUNCH_COUNTRIES.split(" ")){
    assert.ok(countryNames[country],country);
    assert.ok(marketForCountry(country,settings.LAUNCH_COUNTRIES),country);
  }
  const {request,env,db}=setup("jp");
  Object.assign(env,settings);
  const spy=t.mock.method(globalThis,"fetch",()=>{throw Error("unexpected payment")});
  assert.equal((await (await request("/api/offers")).json()).offers.length,0);
  assert.equal((await request("/api/checkout",{market:"INTL",months:1,id:randomUUID()})).status,409);
  assert.equal((await (await request("/api/plan")).json()).checkoutAvailable,false);
  db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) VALUES(?,?,?,?,?,?,?,?)")
    .run(randomUUID(),createHash("sha256").update("u").digest("hex"),"INTL",1,1999,"EUR",Date.now(),Date.now());
  assert.equal((await (await request("/api/plan")).json()).plan,"pro");
  assert.doesNotMatch(await (await request("/home")).text(),/plans\?extend=1/);
  assert.equal((await (await request("/api/profile/billing")).json()).action,undefined);
  assert.equal(spy.mock.callCount(),0);
  db.close();
});

test("release configs restrict checkout and extensions by billing country independently of free signup",async t=>{
  const {purchaseMarket,paymentsPaused,checkout}=await import("../prepaid.mjs");
  const {renderPricing}=await import("../tool-overview.mjs");
  const spy=t.mock.method(globalThis,"fetch",async()=>Response.json({id:"cs_test_"+randomUUID(),livemode:false,url:"https://checkout.stripe.com/example"}));
  for(const name of ["testing","production"]){
    const vars=JSON.parse(readFileSync(new URL("../wrangler."+name+".jsonc",import.meta.url),"utf8").replace(/^\s*\/\/.*$/gm,"")).vars;
    const {LAUNCH_COUNTRIES:scope,PAID_COUNTRIES:paidScope}=vars;
    assert.equal(vars.INDIA_PAYMENTS_PAUSED,"1");
    assert.deepEqual(paidScope.split(" ").sort(),scope.split(" ").filter(c=>!["gb","au","india"].includes(c)).sort());
    for(const c of scope.split(" ")){
      const permitted=!["gb","au","india"].includes(c);
      const market=purchaseMarket(c,vars);
      assert.equal(Boolean(market&&!paymentsPaused(vars,market)),permitted,c);
      assert.equal(renderPricing(c,{scope,paidScope,indiaPaused:true}).includes("/plans?market="),permitted,c);
    }
    for(const [country,market] of [["gb","GB"],["india","IN"],["au","AU"],["jp","INTL"],["us","US"],["germany","DE"],["fr","INTL"]]){
      const {env,db,request}=setup(country);
      Object.assign(env,{LAUNCH_COUNTRIES:scope,PAID_COUNTRIES:paidScope,INDIA_PAYMENTS_PAUSED:"1",STRIPE_AUTOMATIC_TAX:"1"});
      const allowed=["us","germany","fr"].includes(country);
      const before=spy.mock.callCount();
      const offers=await (await request("/api/offers?market=DE&extend=1")).json();
      assert.equal(offers.offers.length>0,allowed);
      assert.equal((await (await request("/api/plan")).json()).checkoutAvailable,allowed);
      const result=await request("/api/checkout",{market,months:1,id:randomUUID()});
      assert.equal(result.status,allowed?200:409,country);
      if(!allowed){
        assert.ok(offers.pauseMessage);
        assert.equal((await request("/api/checkout",{market:"US",months:1,id:randomUUID()})).status,409);
        assert.equal((await (await request("/api/profile/billing")).json()).action,undefined);
        assert.doesNotMatch(await (await request("/cover-letter")).text(),/plans\?market=/);
        assert.equal(spy.mock.callCount(),before);
        assert.equal(db.prepare("SELECT COUNT(*) AS n FROM prepaid_orders").get().n,0);
        db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) VALUES(?,?,?,?,?,?,?,?)")
          .run(randomUUID(),createHash("sha256").update("u").digest("hex"),market,1,1999,"EUR",Date.now(),Date.now());
        assert.equal((await (await request("/api/plan")).json()).plan,"pro");
        assert.doesNotMatch(await (await request("/home")).text(),/plans\?extend=1/);
        assert.equal((await (await request("/api/profile/billing")).json()).action,undefined);
      }
      db.close();
    }
  }
  assert.equal(purchaseMarket("fr",{LAUNCH_COUNTRIES:"fr us",PAID_COUNTRIES:"us"}),null);
  await assert.rejects(checkout({PAID_COUNTRIES:"us"},"key",{market:"INTL"},randomUUID(),"https://local.example",null,null,null,null,"fr"),/unavailable/);
});

test("India hold prevents new orders, checkout retries and extensions while keeping pass access",async t=>{
  const {request,db,env}=setup("india");
  Object.assign(env,{INDIA_PAYMENTS_PAUSED:"1",INDIA_PAYMENT_PROVIDER:"razorpay",STRIPE_INDIA_UPI_CONFIGURATION:"pmc_IndiaFixture"});
  const spy=t.mock.method(globalThis,"fetch",()=>{throw Error("unexpected outbound payment");});
  const get=async path=>(await request(path)).json();
  for(const path of ["/api/offers","/api/offers?extend=1&market=DE"]){
    const data=await get(path);
    assert.deepEqual(data.offers,[]);
    assert.match(data.pauseMessage,/paused in India/);
    assert.equal(data.indiaCheckout,null);
    assert.equal(data.upiAvailable,false);
  }
  assert.equal((await get("/api/plan")).checkoutAvailable,false);
  assert.equal((await get("/api/profile/billing")).action,undefined);
  const tool=await (await request("/cover-letter")).text();
  assert.match(tool,/paused in India/);
  assert.doesNotMatch(tool,/plans\?market=IN/);
  for(const paymentMethod of [undefined,"card","upi","razorpay"]){
    const result=await request("/api/checkout",{market:"IN",months:1,id:randomUUID(),paymentMethod});
    assert.equal(result.status,409);
    assert.equal((await result.json()).code,"payments_paused");
  }
  assert.equal((await request("/api/checkout",{market:"DE",months:1,id:randomUUID()})).status,409);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM prepaid_orders").get().n,0);
  db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) VALUES(?,?,?,?,?,?,?,?)")
    .run(randomUUID(),createHash("sha256").update("u").digest("hex"),"IN",1,45900,"INR",Date.now(),Date.now());
  assert.equal((await get("/api/plan")).plan,"pro");
  const billing=await get("/api/profile/billing");
  assert.match(billing.message,/Pro paid upfront through/);
  assert.equal(billing.action,undefined);
  assert.doesNotMatch(await (await request("/home")).text(),/plans\?extend=1/);
  assert.equal((await request("/api/checkout",{market:"IN",months:1,id:randomUUID(),extend:true})).status,409);
  assert.equal(spy.mock.callCount(),0);
  db.close();
});

test("India hold leaves every supported international checkout currency, term and tax mode available",async t=>{
  const {countryNames}=await import("../countries.mjs");
  const {marketForCountry}=await import("../prepaid.mjs");
  for(const country of Object.keys(countryNames)){
    const market=marketForCountry(country);
    if(!market)continue;
    assert.equal(enabled({STRIPE_SECRET_KEY:"sk_test_fixture",INDIA_PAYMENTS_PAUSED:"1"},market,"https://local.example"),country!=="india",country);
  }
  const spy=t.mock.method(globalThis,"fetch",async()=>Response.json({id:"cs_test_"+randomUUID(),livemode:false,url:"https://checkout.stripe.com/example"}));
  for(const [country,market,currency,totals] of [
    ["germany","DE","eur",[399,1999,5097,8994]],["fr","INTL","eur",[399,1999,5097,8994]],
    ["us","US","usd",[1999]],["gb","GB","gbp",[1699]],["au","AU","aud",[2999]]
  ]){
    const {request,db,env}=setup(country);
    Object.assign(env,{INDIA_PAYMENTS_PAUSED:"1",STRIPE_AUTOMATIC_TAX:"1",STRIPE_INVOICE_PDFS:"1"});
    const {offers}=await (await request("/api/offers")).json();
    assert.deepEqual(offers.map(p=>p.amount),totals);
    for(const plan of offers){
      assert.ok(plan.available);
      assert.equal((await request("/api/checkout",{market,months:plan.months,days:plan.days,expectedAmount:plan.amount,id:randomUUID()})).status,200);
      const body=spy.mock.calls.at(-1).arguments[1].body;
      assert.equal(body.get("line_items[0][price_data][currency]"),currency);
      assert.equal(body.get("line_items[0][price_data][unit_amount]"),String(plan.amount));
      assert.equal(body.get("line_items[0][price_data][tax_behavior]"),market==="US"?"exclusive":"inclusive");
      assert.equal(body.get("automatic_tax[enabled]"),"true");
      assert.equal(body.get("allow_promotion_codes"),currency==="eur"?"true":null);
    }
    db.close();
  }
  assert.equal(spy.mock.callCount(),11);
});

test("registered country stays fixed for offers and checkout across profile and visitor requests",async t=>{
  const provider=t.mock.method(globalThis,"fetch",()=>{throw Error("Unexpected payment request");});
  for(const [country,code,currency,terms,foreign] of [
    ["germany","DE","EUR",[0,1,3,6],"IN"],
    ["india","IN","INR",[0,1,3,6],"DE"],
    ["us","US","USD",[1],"DE"],
    ["gb","GB","GBP",[1],"DE"],
    ["au","AU","AUD",[1],"DE"],
    ["gh","INTL","EUR",[0,1,3,6],"IN"],
    ["jp","INTL","EUR",[0,1,3,6],"DE"],
    ["cu",null,null,[],"INTL"],
  ]){
    const {request,db}=setup(country);
    const other=country==="india"?"germany":"india";
    assert.equal((await request("/api/profile/details",{account:{country:other}},{},"PUT")).status,409);
    const formHeaders={"content-type":"application/x-www-form-urlencoded"};
    assert.equal((await request("/profile","display_name=Example&country="+other,formHeaders)).status,409);
    assert.equal((await request("/","country="+other,formHeaders)).status,409);
    const {market,offers}=await (await request("/api/offers?market="+foreign)).json();
    assert.equal(market,code);
    assert.deepEqual(offers.map(o=>o.months),terms);
    assert.ok(offers.every(o=>o.market===code && o.currency===currency));
    if(currency==="EUR"){
      assert.deepEqual(offers.map(o=>o.amount),[399,1999,5097,8994]);
      for(const months of [4,12])assert.equal((await request("/api/checkout",{market:code,months,id:randomUUID()})).status,400);
    }
    assert.equal((await (await request("/api/plan")).json()).checkoutAvailable,Boolean(code));
    assert.equal((await request("/api/checkout",{market:foreign,months:1,id:randomUUID()})).status,409);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM prepaid_orders").get().n,0);
  }
  assert.equal(provider.mock.callCount(),0);
});
test("an active Stripe subscription opens the tools and keeps the billing portal in Profile",async t=>{
  const {request,env}=setup("germany");
  env.STRIPE_PRICE_ID="price_fixture";
  t.mock.method(globalThis,"fetch",async url=>{
    if(url.includes("/subscriptions/search?"))return Response.json({data:[{status:"active",customer:"cus_fixture",items:{data:[{price:{id:env.STRIPE_PRICE_ID}}]}}]});
    assert.ok(url.includes("/customers/cus_fixture"));
    return Response.json({invoice_settings:{}});
  });
  assert.equal((await request("/plans")).headers.get("location"),"https://local.example/home");
  assert.deepEqual((await (await request("/api/offers")).json()).offers,[]);
  assert.equal((await (await request("/api/profile/billing")).json()).action,"portal");
  assert.equal((await (await request("/api/plan")).json()).checkoutAvailable,false);
  const letter=await (await request("/cover-letter")).text();
  assert.match(letter,/<main class="studio">/);
  assert.doesNotMatch(letter,/guide-prices|guide-member/);
});
test("live checkout requires its configured origin, live credentials and a hosted environment",()=>{
  const origin="https://app.oneplatformcareers.com";
  const env={STRIPE_MODE:"live",STRIPE_SECRET_KEY:"rk_live_fixture",STRIPE_WEBHOOK_SECRET:"whsec_fixture",STRIPE_LIVE_ORIGIN:origin};
  assert.ok(enabled(env,"DE",origin));
  for(const other of ["http://localhost:8766","https://one-platform-testing.workers.dev",undefined])assert.equal(enabled(env,"DE",other),false);
  for(const changes of [{STRIPE_MODE:"staging"},{STRIPE_SECRET_KEY:"sk_test_fixture"},{STRIPE_WEBHOOK_SECRET:""},{LOCAL_CV_PREVIEW:true},{localAuth:{}}])assert.equal(enabled({...env,...changes},"DE",origin),false);
  assert.ok(enabled(env,"IN",origin));
  assert.equal(enabled(env,"IN","http://localhost:8766"),false);
  assert.equal(enabled(env,"ZZ",origin),false);
});

test("the German one-month preview offer and Stripe checkout both use EUR 19.99",async t=>{
  const {request,env}=setup("germany");
  Object.assign(env,{LOCAL_CV_PREVIEW:true,PREVIEW_FREE_PLAN:true});
  const {offers}=await (await request("/api/offers")).json();
  assert.equal(offers.find(p=>p.market==="DE" && p.months===1).amount,1999);
  const stripe=t.mock.method(globalThis,"fetch",async(url,options)=>{
    assert.equal(url,"https://api.stripe.com/v1/checkout/sessions");
    assert.equal(options.body.get("line_items[0][price_data][unit_amount]"),"1999");
    assert.equal(options.body.get("line_items[0][price_data][currency]"),"eur");
    return Response.json({id:"cs_test_fixture",livemode:false,url:"https://checkout.stripe.com/example"});
  });
  assert.equal((await request("/api/checkout",{market:"DE",months:1,id:randomUUID(),amount:100})).status,200);
  assert.equal(stripe.mock.callCount(),1);
});

for(const market of ["DE","IN"])for(const refundFirst of [true,false])test(market+" live checkout isolates test orders and handles a full refund "+(refundFirst?"before":"after")+" fulfillment",async t=>{
  const {request,db,env}=setup(market==="DE"?"germany":"india"), id=randomUUID(),key=createHash("sha256").update("u").digest("hex");
  const {amount,currency}=offer(market,1);
  env.STRIPE_INDIA_UPI_CONFIGURATION="pmc_IndiaFixture";
  Object.assign(env,{STRIPE_MODE:"live",STRIPE_SECRET_KEY:"rk_live_fixture",STRIPE_WEBHOOK_SECRET:"whsec_fixture",STRIPE_LIVE_ORIGIN:"https://local.example",RESEND_API_KEY:"fixture"});
  assert.equal((await request("/")).status,503);
  assert.equal((await request("/api/checkout",{id,market,months:1})).status,503);
  env.PUBLIC_LAUNCH="open";
  db.prepare("INSERT INTO account_contacts(user_id,email) VALUES('u','buyer@example.com')").run();
  db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) VALUES('legacy',?,'DE',1,100,'EUR',?,?)").run(key,Date.now(),Date.now());
  const info=async()=>(await request("/api/offers?order="+id)).json();
  const paymentMethod=market==="IN" && !refundFirst?"upi":undefined;
  const obj={id:"cs_live_fixture",payment_method_types:paymentMethod?["upi"]:["card"],client_reference_id:id,mode:"payment",livemode:true,payment_status:"unpaid",amount_total:amount,currency:currency.toLowerCase(),url:"https://checkout.stripe.com/example",payment_intent:"pi_fixture"};
  let emails=0;
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    if(url.endsWith("/payment_method_configurations/pmc_IndiaFixture"))
      return Response.json({id:"pmc_IndiaFixture",livemode:true,active:true,card:{available:true},upi:{available:true}});
    if(url.includes("api.resend.com")){
      const mail=JSON.parse(opts.body);
      assert.match(mail.text,market==="DE"?/19,99/:/₹459\.00/);assert.doesNotMatch(mail.text,/Testzahlung|test payment/i);
      assert.doesNotMatch(mail.text+mail.html,/\/withdraw|<form/i);
      emails++;return Response.json({id:"message"});
    }
    if(url.endsWith("/checkout/sessions") && opts.method==="POST"){
      assert.equal(opts.body.get("payment_method_configuration"),market==="IN"?"pmc_IndiaFixture":null);
      assert.equal(opts.body.get("allow_promotion_codes"),market==="DE"?"true":null);
      assert.equal(opts.body.get("excluded_payment_method_types[0]"),paymentMethod?"card":null);
      assert.equal(opts.body.get("allowed_payment_method_types[0]"),null);
      assert.equal(opts.body.get("line_items[0][price_data][unit_amount]"),market==="IN"?"45900":"1999");
      assert.equal(opts.body.get("line_items[0][price_data][currency]"),currency.toLowerCase());
    }
    return Response.json(obj);
  });
  const event=async(type,object,live=true)=>{
    const body=JSON.stringify({type,livemode:live,data:{object}}),time=Math.floor(Date.now()/1000);
    const signature=createHmac("sha256",env.STRIPE_WEBHOOK_SECRET).update(time+"."+body).digest("hex");
    return request("/api/webhooks/stripe",body,{"stripe-signature":"t="+time+",v1="+signature});
  };
  assert.equal((await (await request("/api/offers")).json()).upiAvailable,market==="IN");
  assert.equal((await info()).active,false);
  assert.equal((await request("/api/checkout",{id,market,months:1,paymentMethod})).status,200);
  env.INDIA_PAYMENTS_PAUSED="1"; // previously issued sessions still settle and refund
  assert.equal((await event("checkout.session.completed",obj,false)).status,400);
  assert.equal((await event("checkout.session.completed",obj)).status,200);
  assert.equal((await info()).paymentStatus,"pending");
  assert.equal((await event("checkout.session.async_payment_failed",obj)).status,200);
  assert.equal((await info()).paymentStatus,"unpaid");
  obj.payment_status="paid";obj.amount_total=100;
  assert.equal((await info()).active,false);
  obj.amount_total=amount;
  obj.currency=market==="DE"?"inr":"eur";
  assert.equal((await info()).active,false);
  obj.currency=currency.toLowerCase();
  const charge={payment_intent:obj.payment_intent,amount,amount_refunded:amount,currency:obj.currency,refunded:true,metadata:{oneplatform_order_id:id}};
  if(!refundFirst){
    for(let i=0;i<2;i++)assert.equal((await event("checkout.session.async_payment_succeeded",obj)).status,200);
    assert.equal((await info()).receipt.sandbox,false);
    assert.equal((await event("charge.refunded",{...charge,amount_refunded:100,refunded:false})).status,200);
    assert.equal((await info()).active,true);
  }
  for(let i=0;i<2;i++)assert.equal((await event("charge.refunded",charge)).status,200);
  assert.equal((await event("checkout.session.completed",obj)).status,200);
  const result=await info();
  assert.equal(result.active,false);assert.equal(result.paymentStatus,"refunded");assert.equal(result.receipt,null);
  assert.equal(emails,refundFirst?0:1);
});

test("Free accounts have unlimited checks, including concurrent requests after the old limit",async()=>{
  const {request,db}=setup(),key=createHash("sha256").update("u").digest("hex");
  for(let i=0;i<3;i++)db.prepare("INSERT INTO ats_free_checks(account_key,request_id,score) VALUES(?,?,?)").run(key,randomUUID(),70);
  assert.deepEqual(await (await request("/api/ats-score")).json(),{unlimited:true,previewUsed:false});
  for(const [path,name] of [["/resume-builder","Write a résumé from scratch"],["/enhance-cv","Enhance CV"],["/cover-letter","Cover Letter"],["/jobs","Job Search"],["/india","Job Search"]]){
    const response=await request(path);assert.equal(response.status,200);
    const content=await response.text();assert.ok(content.includes('<p class="guide-name">'+name+'</p>'));
    assert.match(content,/One pass for all Pro tools/);assert.doesNotMatch(content,/id="job-search"|id="cv-text"/);
  }
  assert.equal((await request("/api/jobs")).status,402);
  const input={id:randomUUID(),resume:"Experience: Created monthly sales reports and validated financial records for the finance team.",job:""};
  assert.equal((await request("/api/ats-score",{...input,resume:""})).status,400);
  const first=await (await request("/api/ats-score",input)).json();
  assert.equal(first.platforms.length,10);
  assert.ok(first.platforms.some(p=>p.name==="SmartRecruiters" && Number.isInteger(p.score)));
  assert.equal(first.unlimited,true);assert.equal(typeof first.score,"number");
  assert.deepEqual(await (await request("/api/ats-score",input)).json(),first);
  const tries=await Promise.all(Array.from({length:3},()=>request("/api/ats-score",{...input,id:randomUUID()})));
  assert.deepEqual(tries.map(r=>r.status),[200,200,200]);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ats_free_checks").get().n,3);
});
for(const [market,legacy] of [["DE",false],["IN",false],["IN",true],["INTL",false]])test(market+(legacy?" legacy Razorpay":" Stripe")+" one-time checkout and verified access",async t=>{
  const india=market==="IN", {db,request,env}=setup(india?"india":market==="INTL"?"gh":"germany"),id=randomUUID();
  assert.equal((await (await request("/api/offers")).json()).upiAvailable,false);
  if(market!=="IN")env.STRIPE_INDIA_UPI_CONFIGURATION="pmc_IndiaFixture";
  assert.equal((await (await request("/api/offers")).json()).upiAvailable,false);
  const months=legacy?4:3, {amount,currency}=legacy?{amount:139600,currency:"INR"}:offer(market,months);
  if(legacy){
    db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,payment_provider,provider_id) VALUES(?,?,'IN',4,?,'INR',?,'razorpay','plink_1')")
      .run(id,createHash("sha256").update("u").digest("hex"),amount,Date.now());
  }
  db.prepare("INSERT INTO account_contacts(user_id,email) VALUES(?,?)").run("u","buyer@example.com");
  Object.assign(env,{BILLING_FROM_EMAIL:"billing@example.com",RESEND_API_KEY:"fixture"});
  let payment=false,emails=0;
  const obj=()=>legacy?{id:"plink_1",reference_id:id,amount,payments:payment?[{payment_id:"pay_legacy",status:"captured"}]:[],short_url:"https://example.com/pay",status:payment?"paid":"created",amount_paid:payment?amount:0,currency:"INR"}:{id:"cs_1",client_reference_id:id,url:"https://example.com/pay",livemode:false,mode:"payment",payment_status:payment?"paid":"unpaid",payment_intent:"pi_fixture",amount_total:amount,currency:currency.toLowerCase()};
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    if(url==="https://api.resend.com/emails"){
      const mail=JSON.parse(opts.body);
      assert.deepEqual(mail.to,["buyer@example.com"]);
      assert.equal(opts.headers["Idempotency-Key"],"pro-confirmation-"+id);
      assert.ok(mail.text.includes(months+(market==="DE"?" Monate":" months")));
      if(india)assert.match(mail.text,legacy?/₹1,396/:/₹1,137/);
      if(market==="INTL")assert.match(mail.text,/€50\.97/);
      assert.equal(mail.from,"One Platform <notifications@mail.oneplatformcareers.com>");
      assert.equal(mail.reply_to,"support@oneplatformcareers.com");
      assert.ok(mail.html.includes(market==="DE"?"kein Geld abgebucht":"No money was charged"));emails++;
      return Response.json({id:"message"});
    }
    assert.equal(new URL(url).hostname,legacy?"api.razorpay.com":"api.stripe.com");
    if(url.endsWith("/payments/pay_legacy"))return Response.json({id:"pay_legacy",amount,currency:"INR",status:"captured",captured:true,amount_refunded:0});
    if(url.includes("?reference_id"))return Response.json({payment_links:[]});
    if(opts.method==="POST"){
      if(legacy){const p=JSON.parse(opts.body);assert.equal(p.amount,amount);assert.equal(p.accept_partial,false);assert.equal(p.options.checkout.method.emi,false);}
      else{
        assert.equal(opts.body.get("payment_method_configuration"),null);
        assert.equal(opts.body.get("allowed_payment_method_types[0]"),india?"card":null);
        assert.equal(opts.body.get("allowed_payment_method_types[1]"),null);
        assert.equal(opts.body.get("mode"),"payment");assert.equal(opts.body.get("line_items[0][price_data][unit_amount]"),String(amount));assert.equal(opts.body.get("line_items[0][price_data][currency]"),currency.toLowerCase());assert.equal(opts.body.get("customer_email"),"buyer@example.com");
      }
    }
    return Response.json(obj());
  });
  assert.equal((await request("/api/checkout",{market,months,id,amount:1})).status,legacy?400:200);
  assert.equal((await (await request("/api/offers?order="+id)).json()).active,false);
  assert.equal(emails,0);
  payment=true;
  const event=JSON.stringify(legacy?{event:"payment_link.paid",payload:{payment_link:{entity:obj()}}}:{type:"checkout.session.completed",livemode:false,data:{object:obj()}});
  const time=Math.floor(Date.now()/1000);
  const signature=createHmac("sha256",legacy?env.RAZORPAY_WEBHOOK_SECRET:env.STRIPE_WEBHOOK_SECRET).update(legacy?event:time+"."+event).digest("hex");
  const hook="/api/webhooks/"+(legacy?"razorpay":"stripe");
  assert.equal((await request(hook,event)).status,400);
  const signed=legacy?{"x-razorpay-signature":signature}:{"stripe-signature":"t="+time+",v1="+signature};
  assert.equal((await request(hook,event,signed)).status,200);
  const before=await (await request("/api/offers?order="+id)).json();
  assert.equal(before.active,true);
  assert.deepEqual(before.offers,[]);
  assert.equal((await request("/plans?market="+market+"&months="+months)).headers.get("location"),"https://local.example/home");
  assert.equal((await request("/api/checkout",{market,months:3,id:randomUUID()})).status,409);
  assert.equal(before.receipt.emailStatus,"sent");assert.equal(before.receipt.amount,amount);
  assert.equal((await request(hook,event,signed)).status,200);
  assert.equal((await (await request("/api/offers")).json()).until,before.until);
  assert.equal((await request("/resume-builder")).status,200);
  assert.equal(emails,1);
  db.prepare("UPDATE prepaid_orders SET paid=1").run();
  assert.equal((await request("/api/jobs")).status,402);
  assert.equal((await (await request("/api/offers")).json()).offers.length,4);
});
test("OpenAI cover drafting checks quotes and separately reviews the candidate claims before releasing a letter",async t=>{
  const {request,db,env}=setup();
  Object.assign(env,{DRAFT_PROVIDER:"openai",MODEL_API_KEY:"fixture",MODEL_API_MODEL:"fixture"});
  db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) VALUES(?,?,?,?,?,?,?,?)")
    .run("test",createHash("sha256").update("u").digest("hex"),"DE",1,2299,"EUR",Date.now(),Date.now());
  const profile="Earlier work on reporting. ".repeat(500)+"I reconciled SQL ledger totals and reviewed discrepancies with Finance. I documented the checks and traced duplicate transactions to their source.";
  const job="Reporting Analyst at Example Co. Investigate reporting discrepancies and maintain financial controls.";
  const blocks=[
    {text:"I am applying for the Reporting Analyst role at Example Co.",resumeQuote:"",jobQuote:"Reporting Analyst at Example Co"},
    {text:"I reconciled SQL ledger totals and would bring the same discipline to investigating reporting discrepancies.",resumeQuote:"I reconciled SQL ledger totals",jobQuote:"Investigate reporting discrepancies"},
    {text:"I would welcome the opportunity to discuss how I approach financial controls.",resumeQuote:"",jobQuote:"maintain financial controls"}
  ];
  let veto=false,calls=0, drafts=0,outputLanguage="en",wrongOnce=false,offline=false;
  const germanText=[
    "Ich bewerbe mich bei Example Co auf die Position als Reporting Analyst.",
    "Ich habe die Summen im SQL-Hauptbuch abgeglichen und würde diesen Ansatz bei der Prüfung von Abweichungen einsetzen.",
    "Gerne erläutere ich Ihnen im Gespräch, wie ich bei der Prüfung von Finanzdaten vorgehe."
  ];
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    const payload=JSON.parse(options.body), schema=payload.response_format.json_schema;
    const source=JSON.parse(payload.messages[1].content);
    assert.equal(source.profile,profile);assert.equal(source.job,job);
    assert.equal(source.language,outputLanguage);
    if(offline)return new Response(null,{status:503});
    let doc;
    if(schema.name==="cover_review"){
      calls++;
      const letter=source.paragraphs.map(row=>row.sentences.join(" ")).join("\n\n");
      if(source.paragraphs.length===3)assert.ok(letter.includes("SQL"));
      assert.doesNotMatch(letter,/\u2014/);
      doc=Object.fromEntries(schema.schema.required.map(k=>[k,k==="paragraphs"?[]:true]));
      doc.candidateClaimsSupported=!veto;
    }else{
      drafts++;
      assert.deepEqual(schema.schema.properties.language.enum,[outputLanguage]);
      assert.ok(source.sections.length);assert.equal(source.targetCompany,"Example Co");
      doc={language:outputLanguage,paragraphs:blocks.map((b,i)=>({...b,text:outputLanguage==="de" && !wrongOnce?germanText[i]:b.text.replace(" and would"," — and would")}))};
      if(outputLanguage==="fr")doc={...doc,...(schema.schema.properties.subject?frame:{}),paragraphs:blocks.map((b,i)=>({...b,text:frenchText[i]}))};
      if(wrongOnce)wrongOnce=false;
    }
    return Response.json({choices:[{message:{content:JSON.stringify(doc)}}]});
  });
  const generate=async()=>{const r=await request("/api/draft",{kind:"cover_letter",profile,job,role:"Reporting Analyst",company:"Example Co",language:outputLanguage});assert.equal(r.status,200);return r.json();};
  const approved=await generate();
  assert.equal(approved.validated,true);assert.equal(approved.cover_letter,blocks.map(p=>p.text.replace(" and would",", and would")).join("\n\n"));
  outputLanguage="de";wrongOnce=true;
  const german=await generate();assert.equal(german.validated,true);assert.equal(german.cover_letter,germanText.join("\n\n"));
  assert.equal(drafts,3);assert.equal(calls,2);
  outputLanguage="en";
  veto=true;
  const rejected=await generate();assert.equal(rejected.source,"retry");assert.equal(rejected.validated,false);
  assert.equal(drafts,4);assert.equal(calls,4);assert.equal(rejected.cover_letter,undefined);
  assert.ok(rejected.failedChecks.includes("candidateClaimsSupported"));
  veto=false;
  blocks[1].text="I reconciled SQL ledger totals for 500 accounts.";
  assert.equal((await generate()).cover_letter,undefined);
  blocks[1].text="I reconciled SQL ledger totals.";blocks[1].resumeQuote="Investigate reporting discrepancies";
  assert.equal((await generate()).source,"retry");
  assert.equal(calls,6);
  outputLanguage="de";offline=true;
  const unavailable=await generate();assert.equal(unavailable.language,"de");assert.equal(unavailable.source,"retry");
  assert.equal(unavailable.cover_letter,undefined);
  offline=false; outputLanguage="fr";
  const frenchText=["Je vous propose ma candidature au poste de Reporting Analyst chez Example Co.",
    "Je rapproche les soldes du grand livre avec SQL et je vérifie les écarts.",
    "Je serais heureuse de discuter de vos contrôles financiers en entretien."];
  const frame={subject:"Candidature au poste de Reporting Analyst",greeting:"Madame, Monsieur,",closing:"Cordialement,"};
  blocks[1].resumeQuote="reconciled SQL ledger totals";
  const french=await generate();
  assert.equal(french.language,"fr");assert.equal(french.validated,true);
  assert.equal(french.closing,"Veuillez agréer, Madame, Monsieur, mes salutations distinguées.");assert.equal(french.cover_letter,frenchText.join("\n\n"));
  delete env.MODEL_API_KEY;
  const next={kind:"cover_letter",language:"original",role:"Former Assistant",company:"Former Employer",
    profile:"Berufserfahrung\nIch habe mit SQL die Daten für das monatliche Berichtswesen ausgewertet und die Ergebnisse im Team besprochen.\nKenntnisse\nSQL, Python",
    job:"Data Analyst\nCompany: Next Company\nPrepare financial reports using SQL and Python."};
  const localized=await (await request("/api/draft",next)).json();
  assert.equal(localized.language,"de");assert.equal(localized.role,"Data Analyst");assert.equal(localized.company,"Next Company");
  assert.equal(localized.source,"retry");assert.equal(localized.cover_letter,undefined);
  assert.equal((await (await request("/api/draft",{...next,language:"fr"})).json()).source,"retry");
  assert.equal((await request("/api/draft",{...next,language:"invalid language"})).status,400);
});
test("draft API applies the punctuation rule to summaries, translations, bullets and interview prose",async t=>{
  const {request,db,env}=setup();
  Object.assign(env,{DRAFT_PROVIDER:"openai",MODEL_API_KEY:"fixture",MODEL_API_MODEL:"fixture"});
  db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) VALUES(?,?,?,?,?,?,?,?)")
    .run("test",createHash("sha256").update("u").digest("hex"),"DE",1,2299,"EUR",Date.now(),Date.now());
  const profile="I developed SQL reports — and reconciled monthly ledger totals.";
  const job="Maintain SQL reports — and document the monthly checks.";
  let reply;
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    assert.match(JSON.parse(options.body).messages[0].content,/without em dashes/);
    return Response.json({choices:[{message:{content:JSON.stringify(reply)}}]});
  });
  const draft=async fields=>{
    const r=await request("/api/draft",{profile,job,...fields});assert.equal(r.status,200);return r.json();
  };
  reply={summary:"Developed SQL reports — and reconciled monthly ledger totals."};
  assert.equal((await draft({kind:"summary",language:"en"})).summary,"Developed SQL reports, and reconciled monthly ledger totals.");
  reply={lines:["Ich prüfe Berichte — jeden Monat."]};
  assert.deepEqual((await draft({kind:"translate",language:"de",lines:[profile]})).lines,["Ich prüfe Berichte, jeden Monat."]);
  reply={bullet:"Developed SQL reports — reconciled monthly ledger totals."};
  assert.doesNotMatch((await draft({kind:"bullets",bullets:[profile]})).bullets[0],/\u2014/);
  reply={questions:Array.from({length:9},(_,i)=>({question:"How do you check totals — in scenario "+i+"?",
    answer:"I would review the ledger — and compare the totals in scenario "+i+".",resumeEvidence:profile,jobEvidence:job}))};
  for(const q of (await draft({kind:"interview"})).questions){
    assert.doesNotMatch(q.question+q.answer,/\u2014/);assert.equal(q.resumeEvidence,profile);assert.equal(q.jobEvidence,job);
  }
});
test("a source-only summary rewrite bypasses model drafting and verification",async t=>{
  const {request,db,env}=setup();
  Object.assign(env,{AI_EDIT_EVIDENCE:"1",DRAFT_PROVIDER:"openai",MODEL_API_KEY:"fixture",MODEL_API_MODEL:"fixture"});
  db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) VALUES(?,?,?,?,?,?,?,?)")
    .run("test",createHash("sha256").update("u").digest("hex"),"DE",1,2299,"EUR",Date.now(),Date.now());
  const source="I prepare monthly SQL reports, and I like to optimize spend.",
    text="Prepares monthly SQL reports, with an interest in optimizing spend.";
  const upstream=t.mock.method(globalThis,"fetch",async()=>assert.fail("The deterministic edit needs no model calls"));
  const result=await request("/api/draft",{kind:"section",type:"summary",heading:"Summary",alignment:"Main",job:"Finance reporting",
    language:"en-US",focus:"relevance",fast:true,units:[{id:0,field:"summary",source,context:""}]});
  assert.equal(result.status,200);
  const {edits,benefits}=await result.json();
  assert.deepEqual(edits,[{id:0,text,quote:source}]);
  assert.equal(benefits[0].kind,"first_person");
  assert.equal(upstream.mock.callCount(),0);
});

test("the evidence reviewer retries only missing or duplicate verdicts",async t=>{
  const {request,db,env}=setup();
  Object.assign(env,{AI_EDIT_EVIDENCE:"1",DRAFT_PROVIDER:"openai",MODEL_API_KEY:"fixture",MODEL_API_MODEL:"fixture"});
  db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) VALUES(?,?,?,?,?,?,?,?)")
    .run("test",createHash("sha256").update("u").digest("hex"),"DE",1,2299,"EUR",Date.now(),Date.now());
  const source=["Used SQL reports for the reconciliation of ledger totals.","Kept a written record of ledger adjustments for 4 teams."];
  const edits=[{id:0,text:"Reconciled ledger totals using SQL reports."},
    {id:1,text:"Documented ledger adjustments for 4 teams."}];
  const verdict=id=>({id,quote:source[id],claimsSupported:true,actionPreserved:true,noNewFirstPerson:true,
    benefit:"clearer_outcome",evidence:id===0?"reconciliation of ledger totals":"Kept a written record of ledger adjustments"});
  const reviewIds=[];
  t.mock.method(globalThis,"fetch",async(_url,options)=>{
    const body=JSON.parse(options.body),name=body.response_format.json_schema.name;
    let response={edits};
    if(name==="resume_edit_evidence"){
      const {units}=JSON.parse(body.messages[1].content);
      reviewIds.push(units.map(unit=>unit.id));
      response={edits:reviewIds.length===1?[verdict(0),verdict(1),verdict(1)]:[verdict(1)]};
    }
    return Response.json({choices:[{message:{content:JSON.stringify(response)}}]});
  });
  const result=await request("/api/draft",{kind:"section",type:"experience",heading:"Experience",alignment:"Main",job:"Finance reporting",
    language:"en-US",focus:"relevance",fast:true,units:source.map((line,id)=>({id,field:"bullets",source:line,context:""}))});
  assert.equal(result.status,200);
  assert.deepEqual(reviewIds,[[0,1],[1]]);
  const data=await result.json();
  assert.deepEqual(data.edits,edits.map(edit=>({...edit,quote:source[edit.id]})));
  assert.deepEqual(data.localIds,[]);
});

test("section request plans then writes a validated edit under the selected block rules",async t=>{
  const {request,db,env}=setup();
  Object.assign(env,{AI_EDIT_EVIDENCE:"1",DRAFT_PROVIDER:"openai",MODEL_API_KEY:"fixture",MODEL_API_MODEL:"fixture"});
  db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) VALUES(?,?,?,?,?,?,?,?)")
    .run("test",createHash("sha256").update("u").digest("hex"),"DE",1,2299,"EUR",Date.now(),Date.now());
  const calls=[];
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    const payload=JSON.parse(options.body),name=payload.response_format.json_schema.name;
    calls.push(name);
    const block=JSON.parse(payload.messages[1].content);
    if(name!=="resume_edit_evidence")assert.equal(block.alignment,"Ledger · main column");
    if(name==="section_edits")assert.match(payload.messages[0].content,/Maximum 26 words/);
    const result=name==="section_plan"?{focus:"concision"}:
      name==="resume_edit_evidence"?{edits:[{id:0,quote:"Used SQL reports for the reconciliation of ledger totals.",claimsSupported:true,actionPreserved:true,noNewFirstPerson:true,
        benefit:"clearer_outcome",evidence:"reconciliation of ledger totals"}]}:{edits:[{id:0,text:"Reconciled ledger totals using SQL reports."}]};
    return Response.json({choices:[{message:{content:JSON.stringify(result)}}]});
  });
  const result=await request("/api/draft",{kind:"section",type:"experience",heading:"Recent roles",alignment:"Ledger · main column",job:"SQL analyst",units:[{id:0,field:"bullets",source:"Used SQL reports for the reconciliation of ledger totals.",context:"Finance analyst"}]});
  assert.equal(result.status,200);
  const resultBody=await result.json();
  assert.equal(resultBody.edits[0].text,"Reconciled ledger totals using SQL reports.");
  assert.equal(resultBody.benefits[0].kind,"clearer_outcome");
  assert.deepEqual(calls,["section_plan","section_edits","resume_edit_evidence"]);
});

test("the 60-line import and six-edit review receive their full task budgets",async t=>{
  const {request,db,env}=setup();
  Object.assign(env,{AI_EDIT_EVIDENCE:"1",DRAFT_PROVIDER:"openai",MODEL_API_KEY:"fixture",
    MODEL_API_MODEL:"budget-fixture",AI_MODEL_STANDARD:"middle-fixture",AI_REVIEW_MODEL:"fast-fixture"});
  db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) VALUES(?,?,?,?,?,?,?,?)")
    .run("test",createHash("sha256").update("u").digest("hex"),"DE",1,2299,"EUR",Date.now(),Date.now());
  const calls=[];
  t.mock.method(globalThis,"fetch",async(_url,options)=>{
    const body=JSON.parse(options.body),name=body.response_format.json_schema.name;
    const data=JSON.parse(body.messages[1].content);
    calls.push([name,body.model,body.max_completion_tokens]);
    let response;
    if(name==="resume_import"){
      assert.equal(data.lines.length,60);
      const empty={line:-1,text:""};
      response={name:empty,headline:empty,summary:empty,skills:[],additional:[],entries:[],blocks:[]};
    }else if(name==="resume_edit_evidence"){
      assert.equal(data.edits.length,6);
      assert.match(body.response_format.json_schema.schema.properties.edits.items.properties.evidence.description,/contiguous substring/);
      response={edits:data.units.map(({id,source})=>({id,quote:source,claimsSupported:true,actionPreserved:true,noNewFirstPerson:true,
        benefit:"clearer_outcome",evidence:"reconciliation of ledger totals"}))};
    }else{
      assert.equal(name,"section_edits");
      response={edits:data.units.map(({id})=>({id,text:"Reconciled ledger totals using SQL reports."}))};
    }
    return Response.json({choices:[{message:{content:JSON.stringify(response)}}]});
  });
  const imported=await request("/api/draft",{kind:"resume_import",template:"centred",
    lines:Array.from({length:60},(_,i)=>"Résumé source line "+(i+1))});
  assert.equal(imported.status,200);
  const edited=await request("/api/draft",{kind:"section",fast:true,focus:"relevance",type:"experience",
    heading:"Experience",alignment:"Single column",job:"Maintain finance reports.",language:"en",
    units:Array.from({length:6},(_,id)=>({id,field:"bullets",source:"Used SQL reports for the reconciliation of ledger totals.",context:"Analyst"}))});
  assert.equal(edited.status,200);
  assert.equal((await edited.json()).edits.length,6);
  assert.deepEqual(calls,[["resume_import","middle-fixture",5400],["section_edits","budget-fixture",1670],
    ["resume_edit_evidence","fast-fixture",1370]]);
});

test("fast sections accept an 11-second evidence review and use the review model only for evidence",{timeout:20000},async t=>{
  const {request,db,env}=setup();
  Object.assign(env,{AI_EDIT_EVIDENCE:"1",DRAFT_PROVIDER:"openai",MODEL_API_KEY:"fixture",MODEL_API_MODEL:"draft-model",
    AI_MODEL_SECTION_EDITS:"draft-model",AI_MODEL_STANDARD:"review-model",AI_REVIEW_MODEL:"fast-review-model"});
  db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) VALUES(?,?,?,?,?,?,?,?)")
    .run("test",createHash("sha256").update("u").digest("hex"),"DE",1,2299,"EUR",Date.now(),Date.now());
  const calls=[];
  let timeOut=false;
  const source="Used SQL reports for the reconciliation of ledger totals.";
  const draft={id:0,text:"Reconciled ledger totals using SQL reports."};
  t.mock.method(globalThis,"fetch",async (_url,options)=>{
    const body=JSON.parse(options.body),name=body.response_format.json_schema.name;
    calls.push(name);
    if(name==="section_edits"){
      assert.equal(body.model,"draft-model");
      assert.deepEqual(body.response_format.json_schema.schema.properties.edits.items.required,["id","text"]);
      return Response.json({choices:[{message:{content:JSON.stringify({edits:[draft]})}}]});
    }
    assert.equal(body.model,"review-model");
    if(timeOut)throw new DOMException("Provider timeout","TimeoutError");
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(resolve,11000);
      options.signal.addEventListener("abort",()=>{clearTimeout(timer);reject(options.signal.reason);},{once:true});
    });
    const verdict={id:0,quote:source,claimsSupported:true,actionPreserved:true,noNewFirstPerson:true,
      benefit:"clearer_outcome",evidence:"reconciliation of ledger totals"};
    return Response.json({choices:[{message:{content:JSON.stringify({edits:[verdict]})}}]});
  });
  const block={kind:"section",fast:true,focus:"relevance",type:"experience",heading:"Experience",alignment:"Main column",
    language:"sv",job:"Maintain finance reports.",units:[{id:0,field:"bullets",source,context:"Finance Analyst"}]};
  const accepted=await (await request("/api/draft",block)).json();
  assert.deepEqual(accepted.edits,[{...draft,quote:source}]);
  assert.equal(accepted.unavailable,false);
  timeOut=true;
  const failed=await (await request("/api/draft",block)).json();
  assert.equal(failed.reason,"Review timed out");
  assert.equal(failed.unavailable,true);
  assert.deepEqual(failed.reviewDraft,[draft]);
  assert.deepEqual(failed.rejected,undefined);
  const pending=await (await request("/api/draft",{...block,reviewDraft:failed.reviewDraft})).json();
  assert.equal(pending.reason,"Review timed out");
  assert.deepEqual(calls,["section_edits","resume_edit_evidence","section_edits","resume_edit_evidence","resume_edit_evidence","resume_edit_evidence","resume_edit_evidence"]);
});

test("section drafting returns verified siblings and retains source after an unsuccessful repair",async t=>{
  const {request,db,env}=setup();
  Object.assign(env,{DRAFT_PROVIDER:"openai",MODEL_API_KEY:"fixture",MODEL_API_MODEL:"fixture"});
  db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) VALUES(?,?,?,?,?,?,?,?)")
    .run("test",createHash("sha256").update("u").digest("hex"),"DE",1,2299,"EUR",Date.now(),Date.now());
  const good={id:0,text:"Reconciled ledger totals using SQL reports.",quote:"reconciliation of ledger totals"};
  const bad={id:1,text:"Reduced costs by 90% using SAP.",quote:"ledger checks"};
  const input={kind:"section",type:"experience",focus:"concision",heading:"Experience",alignment:"Main column",job:"Maintain finance reports.",units:[
    {id:0,field:"bullets",source:"Used SQL reports for the reconciliation of ledger totals.",context:"Analyst"},
    {id:1,field:"bullets",source:"Documented the monthly ledger checks.",context:"Analyst"}]};
  const replies=[];
  t.mock.method(globalThis,"fetch",async(_url,options)=>{
    const payload=JSON.parse(options.body), block=JSON.parse(payload.messages[1].content);
    assert.ok(block.units.every(unit=>unit.maxWords===26));
    assert.ok(replies.length,"unexpected extra model call");
    const reply=replies.shift();
    if(reply===null)return new Response(null,{status:429});
    if(payload.response_format.json_schema.name==="section_alternative"){
      assert.equal(block.units.length,1);
      const [unit]=block.units;
      const proposal=JSON.parse(reply).edits[0];
      return Response.json({choices:[{message:{content:JSON.stringify(proposal?
        {text:proposal.text,quote:proposal.quote}:{text:unit.source,quote:unit.source})}}]});
    }
    const content=reply.startsWith("{")?JSON.stringify({edits:JSON.parse(reply).edits.map(({id,text})=>({id,text}))}):reply;
    return Response.json({choices:[{message:{content}}]});
  });
  async function check(proposals, expected){
    replies.push(...proposals.map(proposal=>proposal===null || typeof proposal==="string"?proposal:JSON.stringify({edits:proposal})));
    const response=await request("/api/draft",input);
    assert.equal(response.status,200);
    const data=await response.json();
    assert.deepEqual({edits:data.edits,keptOriginal:data.keptOriginal},expected);
    assert.equal(data.outcome,expected.edits.length?"edited":proposals.includes(null)?"unavailable":expected.keptOriginal?"unverified":"unchanged");
    assert.equal(replies.length,0);
  }
  const firstDraft={...good,quote:input.units[0].source};
  await check([[good,bad]],{edits:[firstDraft],keptOriginal:true});
  await check([[bad],[good]],{edits:[good],keptOriginal:false});
  await check([[bad],[bad]],{edits:[],keptOriginal:true});
  await check([[bad],null],{edits:[],keptOriginal:true});
  await check(["truncated JSON",[]],{edits:[],keptOriginal:true});
  await check([[],[]],{edits:[],keptOriginal:false});
  await check([[],[good]],{edits:[good],keptOriginal:false});
  await check([[{...good,text:input.units[0].source}],[good]],{edits:[good],keptOriginal:false});
  const multilingual={...input,job:"履歴書".repeat(7950)};
  const bytes=Buffer.byteLength(JSON.stringify(multilingual));
  assert.ok(bytes>70000);
  replies.push(JSON.stringify({edits:[good]}));
  const reply=await request("/api/draft",multilingual,{"Content-Length":String(bytes)});
  assert.equal(reply.status,200);assert.deepEqual((await reply.json()).edits,[firstDraft]);
});

test("application workspaces reopen by posting and keep letters and practice notes separate",async()=>{
  const {request,db}=setup();
  const job={title:"Analyst",company:"Example",url:"https://example.com/jobs/1",description:"Analyze financial reporting data with SQL."};
  assert.equal((await request("/api/application",job)).status,402);
  db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) VALUES(?,?,?,?,?,?,?,?)")
    .run("active",createHash("sha256").update("u").digest("hex"),"DE",1,2299,"EUR",Date.now(),Date.now());
  const open=async posting=>{
    const response=await request("/api/application",posting);
    assert.equal(response.status,200);return (await response.json()).url;
  };
  const path=await open(job), other=await open({...job,url:"https://example.com/jobs/2"});
  assert.notEqual(path,other);
  const hub=await (await request(path)).text();
  for(const tool of ["enhance-cv","cover-letter","jobs/prep"])assert.ok(hub.includes('/'+tool+'?project='));
  const api="/api"+path+"&kind=";
  const artifacts={cover:{sender:{},paragraphs:["My saved letter."]},prep:{data:{role:"Analyst"},notes:{0:"Use reconciliation example."}}};
  for(const [kind,document] of Object.entries(artifacts)){
    assert.equal((await request(api+kind,{document},{},"PUT")).status,200);
    assert.equal((await (await request("/api"+other+"&kind="+kind)).json()).document,null);
  }
  assert.equal(await open(job),path);
  for(const [kind,document] of Object.entries(artifacts))
    assert.deepEqual((await (await request(api+kind)).json()).document,document);
  const submissions=async()=>(await (await request("/api/application?submitted=1")).json()).applications;
  assert.deepEqual(await submissions(),[]);
  const project=new URL("https://example.com"+path).searchParams.get("project");
  const projectApi="/api/resume-projects?"+new URLSearchParams({name:project});
  const draft=await (await request(projectApi)).json();
  draft.document.builtFor=job.description;
  draft.document.personal.name="Candidate Example";
  assert.equal((await request(projectApi,draft,{},"PUT")).status,200);
  const record=await (await request("/api/application",{...job,recordSubmitted:true})).json();
  const retried=await (await request("/api/application",{...job,title:"Updated title",recordSubmitted:true})).json();
  assert.equal(retried.project,project);
  assert.equal(retried.submitted,record.submitted);
  assert.deepEqual((await submissions()).map(x=>[x.project,x.description]),[[project,job.description]]);
  await request(api+"cover",{document:{sender:{},paragraphs:["Edited after submission."]}},{},"PUT");
  const receipt=await (await request(path)).text();
  assert.ok(receipt.includes("Candidate Example") && receipt.includes("My saved letter.") && !receipt.includes("Edited after submission."));
  assert.equal((await (await request(projectApi)).json()).status,"applied");
  assert.equal((await (await request("/api/profile/details")).json()).stats.applied,1);
  const second=await (await request("/api/application",{...job,url:"https://example.com/jobs/2",recordSubmitted:true,submittedAt:"2025-01-03T08:30:00Z"})).json();
  assert.equal(second.submitted,"2025-01-03T08:30:00.000Z");
  await request("/api"+other+"&kind=cover",{document:artifacts.cover},{},"PUT");
  const after=await (await request(other)).text();
  assert.ok(after.includes("Open saved cover letter") && !after.includes("Cover letter saved at submission"));
  assert.equal((await request("/api/application?submitted=1",undefined,{"X-Workspace-Account":"another-account"})).status,409);
});

test("embedded career-site JSON selects the linked vacancy, decodes escaped fields and leaves failed imports free",async t=>{
  const {request}=setup("germany");
  const url="https://careers.example.org/jobs/Careers/12345678901234567/Analyst?source=career";
  const jobs=[
    {id:"111",Posting_Title:"Unrelated role",Job_Description:"Wrong employer description.".repeat(3)},
    {id:"12345678901234567",Posting_Title:"Data-Analyst / BI",Remote_Job:true,Publish:true,
      Job_Description:"<p>Maintain the team's SQL dashboards &amp; automate daily reporting.</p>",
      Requirements:"<ul><li>Advanced SQL</li></ul>"}
  ];
  t.mock.method(globalThis,"fetch",async()=>{
    const data=JSON.stringify(jobs).replaceAll("\\","\\\\").replaceAll('"',"\\x22").replaceAll("'","\\x27")
      .replaceAll("-","\\-").replaceAll("/","\\/");
    return new Response("<title>Example GmbH - Data-Analyst / BI - Remote Job</title><script>var jobs = JSON.parse('"+data+"');</script>",
      {headers:{"Content-Type":"text/html"}});
  });
  const response=await request("/api/ats-job-text",{url});
  assert.equal(response.status,200);
  const posting=await response.json();
  assert.equal(posting.title,"Data-Analyst / BI");
  assert.equal(posting.company,"Example GmbH");
  assert.equal(posting.location,"Remote");
  assert.match(posting.text,/team's SQL dashboards & automate/);
  assert.match(posting.text,/Advanced SQL/);
  assert.doesNotMatch(posting.text,/Wrong employer|Unrelated role/);
  const missing=url.replace(jobs[1].id,"999");
  assert.equal((await request("/api/ats-job-text",{url:missing})).status,422);
  jobs[1].Publish=false;
  assert.equal((await request("/api/ats-job-text",{url})).status,422);
  assert.equal((await (await request("/api/resume-preview")).json()).preview,null);
});

test("only the first free build wins, concurrent requests receive an explicit limit and the saved preview",async()=>{
  const {request}=setup("germany");
  const build=name=>request("/api/resume-preview",{cvText:name+"\nSummary\nExperienced data engineer specialising in scalable infrastructure and SQL pipelines.\nSkills\nSQL, Python",
    jobText:"Data Engineer\nDevelop and maintain reliable data pipelines in SQL and Python."});
  const replies=await Promise.all([build("Jane Smith"),build("Alex Doe")]);
  assert.deepEqual(replies.map(r=>r.status).sort(),[200,409]);
  const created=await replies.find(r=>r.ok).json(), denied=await replies.find(r=>!r.ok).json();
  assert.equal(denied.code,"free_preview_used");
  assert.deepEqual(await (await request("/api/ats-score")).json(),{unlimited:true,previewUsed:true});
  assert.equal((await request("/api/studio/resume-preview")).status,402);
  assert.deepEqual(denied.preview,created.preview);
  assert.equal((await build("New Name")).status,409);
  assert.deepEqual(await (await request("/api/resume-preview")).json(),created);
  assert.equal((await request("/api/resume-preview?layout=1",{template:"modern"})).status,200);
});

test("a free member can review a public posting without consuming a preview or ATS check",async t=>{
  const {request}=setup("germany");
  const url="https://careers.example.org/jobs/123";
  const description="Develop and maintain reporting dashboards using SQL for weekly performance reviews.";
  t.mock.method(globalThis,"fetch",async()=>new Response('<script type="application/ld+json">'+JSON.stringify({
    "@type":"JobPosting",title:"Data Analyst",description,hiringOrganization:{"@type":"Organization",name:"Example"}
  })+'</script>',{headers:{"Content-Type":"text/html"}}));
  const response=await request("/api/ats-job-text",{url});
  assert.equal(response.status,200);
  const data=await response.json();
  assert.ok(data.text.includes(description));
  assert.equal(data.company,"Example");
  assert.equal((await (await request("/api/resume-preview")).json()).preview,null);
  assert.equal((await (await request("/api/ats-score")).json()).unlimited,true);
  assert.equal((await request("/api/job-text",{url})).status,402);
});

test("a link-only listing retains the imported requirements and employer for every editor",async t=>{
  const {request,db}=setup(),key=createHash("sha256").update("u").digest("hex");
  db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) VALUES(?,?,?,?,?,?,?,?)")
    .run("active",key,"DE",1,2299,"EUR",Date.now(),Date.now());
  const url="https://careers.example.org/jobs/123",title="Product Analyst";
  const full="Review weekly product metrics 📊. ".repeat(480)+"Investigate the last requirement with SQL.";
  t.mock.method(globalThis,"fetch",async()=>new Response('<script type="application/ld+json">'+JSON.stringify({
    "@type":"JobPosting",title,description:full,hiringOrganization:{"@type":"Organization",name:"Example"}
  })+'</script>',{headers:{"Content-Type":"text/html"}}));
  const {project}=await (await request("/api/application",{title,url})).json();
  const projectUrl="/api/resume-projects?"+new URLSearchParams({name:project});
  const imported=await (await request("/api/job-text",{url,project})).json();
  assert.ok(imported.text.length>12000 && imported.text.endsWith("with SQL."));
  const {posting}=await (await request(projectUrl)).json();
  assert.equal(posting.description,imported.text);
  assert.equal(posting.company,"Example");
  const summary=await (await request("/api/application?view=activity&summary=1")).json();
  assert.deepEqual(summary.applications.map(r=>[r.project,r.resumeReady,r.letterReady,r.description,r.descriptionLength]),
    [[project,false,false,undefined,imported.text.length]]);
  const pasted="Review the company’s monthly figures for Köln.";
  await request("/api/application",{title,description:pasted});
  const updated=await (await request("/api/application?view=activity&summary=1")).json();
  const unlinked=updated.applications.find(row=>!row.url);
  assert.equal(unlinked.description,pasted);
  assert.equal(unlinked.descriptionLength,pasted.length);
  await request("/api/application",{title,url,description:"Different role and description."});
  assert.deepEqual((await (await request(projectUrl)).json()).posting,posting);
});

test("a section rejected by evidence is redrafted once, and model costs are grouped by task",async t=>{
  const {request,db,env}=setup();
  Object.assign(env,{AI_EDIT_EVIDENCE:"1",OPS_MONITORING:"1",DRAFT_PROVIDER:"openai",MODEL_API_KEY:"fixture",
    MODEL_API_MODEL:"gpt-6.1-terra",AI_MODEL_STANDARD:"gpt-6-luna",AI_MODEL_PREMIUM:"gpt-6.1-terra",
    AI_REVIEW_MODEL:"gpt-5.4-nano",AI_TIER_SECTION_EDITS:"STANDARD",
    AI_PRICE_GPT_6_LUNA_IN:"0.1",AI_PRICE_GPT_6_LUNA_OUT:"0.5",
    AI_PRICE_GPT_6_1_TERRA_IN:"1",AI_PRICE_GPT_6_1_TERRA_OUT:"5"});
  db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) VALUES(?,?,?,?,?,?,?,?)")
    .run("test",createHash("sha256").update("u").digest("hex"),"DE",1,2299,"EUR",Date.now(),Date.now());
  const source="Used SQL reports for the reconciliation of ledger totals.";
  const accepted="Reconciled ledger totals using SQL reports.";
  const calls=[];
  t.mock.method(globalThis,"fetch",async(_url,options)=>{
    const payload=JSON.parse(options.body),name=payload.response_format.json_schema.name;
    const input=JSON.parse(payload.messages[1].content);
    calls.push([name,payload.model]);
    const data=name==="section_edits"?{edits:[{id:0,text:payload.model==="gpt-6-luna"?"Led the reconciliation of ledger totals.":accepted}]}:
      {edits:[{id:0,quote:source,claimsSupported:input.edits[0].text===accepted,actionPreserved:input.edits[0].text===accepted,
        noNewFirstPerson:true,benefit:"clearer_outcome",evidence:"reconciliation of ledger totals"}]};
    return Response.json({choices:[{message:{content:JSON.stringify(data)}}],usage:{prompt_tokens:100,completion_tokens:10}});
  });
  const result=await request("/api/draft",{kind:"section",fast:true,focus:"relevance",type:"experience",heading:"Experience",
    alignment:"Main column",language:"en",job:"Maintain finance reports.",units:[{id:0,field:"bullets",source,context:"Finance Analyst"}]});
  assert.equal(result.status,200);
  assert.deepEqual((await result.json()).edits.map(edit=>edit.text),[accepted]);
  assert.deepEqual(calls,[["section_edits","gpt-6-luna"],["resume_edit_evidence","gpt-5.4-nano"],
    ["section_edits","gpt-6.1-terra"],["resume_edit_evidence","gpt-5.4-nano"]]);
  const query=readFileSync(new URL("../scripts/ai-model-cost.sql",import.meta.url),"utf8");
  const premium=db.prepare(query).all().find(row=>row.tier==="PREMIUM");
  assert.deepEqual([premium.task,premium.calls,premium.estimated_cost_usd,premium.escalated_pct,premium.fallback_pct],
    ["section_edits",1,.00015,100,0]);
});

test("manual wording sends a first-person summary to the model before local cleanup", async t=>{
  const {request,db,env}=setup();
  Object.assign(env,{AI_EDIT_EVIDENCE:"1",DRAFT_PROVIDER:"openai",MODEL_API_KEY:"fixture",MODEL_API_MODEL:"fixture"});
  db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) VALUES(?,?,?,?,?,?,?,?)")
    .run("test",createHash("sha256").update("u").digest("hex"),"DE",1,2299,"EUR",Date.now(),Date.now());
  const source="I am a data analyst with experience in the preparation of daily sales reports.";
  const text="Data analyst experienced in preparing daily sales reports.";
  const calls=[];
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    const payload=JSON.parse(options.body),name=payload.response_format.json_schema.name;
    const block=JSON.parse(payload.messages[1].content);
    calls.push(name);
    assert.equal(block.units[0].source,source);
    if(name==="section_edits")assert.equal(block.focus,"concision");
    const result=name==="section_edits"?{edits:[{id:0,text}]}:
      {edits:[{id:0,quote:source,claimsSupported:true,actionPreserved:true,noNewFirstPerson:true,noNewSpecifics:true,benefit:"concision"}]};
    return Response.json({choices:[{message:{content:JSON.stringify(result)}}]});
  });
  const result=await request("/api/draft",{kind:"section",purpose:"wording",type:"summary",heading:"Summary",
    focus:"concision",language:"en",alignment:"Main",job:"",units:[{id:0,source,field:"summary",context:""}]});
  const body=await result.json();
  assert.equal(result.status,200);
  assert.deepEqual(calls,["section_edits","resume_edit_evidence"]);
  assert.deepEqual(body.localIds,[]);
  assert.equal(body.edits[0].text,text);
});

test("explicit wording retries only the rejected lines and never uses a job requirement as evidence",async t=>{
  const {request,db,env}=setup();
  Object.assign(env,{AI_EDIT_EVIDENCE:"1",DRAFT_PROVIDER:"openai",MODEL_API_KEY:"fixture",MODEL_API_MODEL:"fixture"});
  db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) VALUES(?,?,?,?,?,?,?,?)")
    .run("test",createHash("sha256").update("u").digest("hex"),"DE",1,2299,"EUR",Date.now(),Date.now());
  const notes=["I was responsible for preparing the reports in SQL.","Worked with developers to identify and resolve issues."];
  const shorter=["Prepared reports in SQL.","Worked with developers to find and fix issues."];
  const longer="Collaborated with developers to identify and resolve issues.";
  const job="QA testing. Perform manual testing and report defects to the team.";
  const drafts=[],reviews=[];
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    const payload=JSON.parse(options.body),name=payload.response_format.json_schema.name;
    const block=JSON.parse(payload.messages[1].content);
    let edits;
    if(name==="section_edits"){
      drafts.push(block);
      edits=block.units.map(({id,revision})=>({id,text:block.focus==="concision"?
        (id===1 && !revision?longer:shorter[id]):
        revision?"Identified defects and reported them to the team.":"Identified defects through manual testing and reported them to the team."}));
    }else{
      reviews.push(block);
      edits=block.edits.map(({id,text})=>({id,quote:block.units.find(unit=>unit.id===id).source,
        claimsSupported:true,actionPreserved:true,noNewFirstPerson:true,noNewSpecifics:!text.includes("manual testing"),
        benefit:block.focus==="concision"?"concision":"relevance"}));
    }
    return Response.json({choices:[{message:{content:JSON.stringify({edits})}}]});
  });
  const run=async(focus,lines,job="")=>{
    const response=await request("/api/draft",{kind:"section",purpose:"wording",type:"experience",heading:"Experience",
      focus,language:"en",alignment:"Main",job,units:lines.map((source,id)=>({id,source,field:"bullets",context:"QA Engineer"}))});
    assert.equal(response.status,200);
    return response.json();
  };
  const brief=await run("concision",notes);
  assert.deepEqual(brief.edits.map(edit=>edit.text),shorter);
  assert.deepEqual(drafts[0].units.map(unit=>unit.maxCharacters),notes.map(line=>line.length-1));
  assert.deepEqual(drafts[1].units.map(unit=>unit.id),[1]);
  assert.deepEqual(drafts[1].units[0].revision,{reason:"not_shorter",previous:longer});
  const fit=await run("relevance",["Found bugs and told the team about them."],job);
  assert.equal(fit.edits[0].text,"Identified defects and reported them to the team.");
  assert.equal(drafts.length,4);
  assert.equal(drafts[2].job,job);
  assert.equal(drafts[3].units[0].revision.reason,"noNewSpecifics");
  assert.equal(reviews.length,4);
  assert.ok(reviews.every(review=>!Object.hasOwn(review,"job") && review.units.every(line=>!line.context)));
});

test("Christmas prices and the 27 December changeover use Berlin time for EUR sales only",async t=>{
  const now=t.mock.method(Date,"now",()=>Date.parse("2026-12-15T22:59:59Z"));
  const stripe=t.mock.method(globalThis,"fetch",async()=>Response.json({id:"cs_"+randomUUID(),url:"https://checkout.stripe.com/example",livemode:false}));
  for(const country of ["germany","fr"]){
    const {db,request,env}=setup(country);
    env.EUR_CHRISTMAS_2026="1";
    env.STRIPE_AUTOMATIC_TAX="1";
    const plans=async()=> (await (await request("/api/offers")).json()).offers;
    const pay=(plan,id=randomUUID())=>request("/api/checkout",{market:plan.market,months:plan.months,days:plan.days,expectedAmount:plan.amount,id});
    const clock=time=>now.mock.mockImplementation(()=>Date.parse(time));
    clock("2026-12-15T22:59:59Z");
    const old=await plans();
    assert.deepEqual(old.map(p=>p.amount),[399,1999,5097,8994]);
    clock("2026-12-15T23:00:00Z");
    assert.equal((await pay(old[1])).status,409);
    const sale=await plans();
    assert.deepEqual(sale.map(p=>p.amount),[399,1499,3597,5994]);
    for(const [i,amount] of [1699,4497,7800].entries()){
      assert.equal((await pay({...sale[i+1],amount})).status,409,"Reject stale Christmas prices");
    }
    assert.deepEqual(sale.slice(1).map(p=>p.standardAmount),[2499,6597,11400]);
    assert.ok(!sale[0].christmas && sale.slice(1).every(p=>p.christmas));
    clock("2026-12-26T22:59:59.999Z");
    assert.deepEqual(await plans(),sale);
    const attempt=randomUUID();
    async function check(plan,id){
      assert.equal((await pay(plan,id)).status,200);
      const body=stripe.mock.calls.at(-1).arguments[1].body;
      assert.equal(body.get("line_items[0][price_data][unit_amount]"),String(plan.amount));
      assert.equal(body.get("line_items[0][price_data][currency]"),"eur");
      assert.equal(body.get("allow_promotion_codes"),"true");
      assert.equal(body.get("line_items[0][price_data][tax_behavior]"),"inclusive");
    }
    for(const plan of sale)await check(plan,plan.months===1?attempt:undefined);
    clock("2026-12-26T23:00:00Z");
    const standard=await plans();
    assert.deepEqual(standard.map(p=>p.amount),[399,2499,6597,11400]);
    assert.ok(standard.every(p=>!p.christmas && !p.standardAmount));
    const calls=stripe.mock.callCount();
    for(const plan of sale.slice(1)){
      const stale=await pay(plan);
      assert.equal(stale.status,409);
      assert.match((await stale.json()).error,/price changed/);
    }
    assert.equal((await pay(standard[1],attempt)).status,409);
    assert.equal(stripe.mock.callCount(),calls);
    assert.equal(db.prepare("SELECT amount FROM prepaid_orders WHERE id=?").get(attempt).amount,1499);
    for(const plan of standard)await check(plan);
    db.close();
  }
  for(const country of ["us","india","gb","au"]){
    const {db,env,request}=setup(country);
    const regular=(await (await request("/api/offers")).json()).offers;
    env.EUR_CHRISTMAS_2026="1";
    for(const date of ["2026-12-20","2026-12-27"]){
      now.mock.mockImplementation(()=>Date.parse(date));
      assert.deepEqual((await (await request("/api/offers")).json()).offers,regular);
    }
    db.close();
  }
});
