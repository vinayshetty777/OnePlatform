import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {createHash} from "node:crypto";
import {readFileSync,readdirSync} from "node:fs";
import worker from "../dist/server/index.js";
import {cleanArchive,retentionEnd,queueInvoice,archiveInvoices,archiveOrder} from "../billing-archive.mjs";
import {checkout,confirmation,offer,maintainBilling,webhook} from "../prepaid.mjs";
import {createHmac} from "node:crypto";
import {submitDraft,runDraft} from "../capacity.mjs";

const digest=s=>createHash("sha256").update(s).digest("hex");
function productionFixture(){
  const f=setup(),finance=new DatabaseSync(":memory:");
  for(const file of readdirSync(new URL("../finance-migrations/",import.meta.url)).filter(s=>s.endsWith(".sql")).sort())
    finance.exec(readFileSync(new URL("../finance-migrations/"+file,import.meta.url),"utf8"));
  const archive={prepare:q=>({bind:(...args)=>{
    args=args.map(value=>value instanceof ArrayBuffer?new Uint8Array(value):value);
    return {first:()=>finance.prepare(q).get(...args),all:()=>({results:finance.prepare(q).all(...args)}),run:()=>finance.prepare(q).run(...args)};
  }}),batch:ops=>ops.map(op=>op.run())};
  Object.assign(f.env,{PUBLIC_LAUNCH:"open",STRIPE_MODE:"live",STRIPE_SECRET_KEY:"rk_live_fixture",STRIPE_LIVE_ORIGIN:"https://example.com",STRIPE_WEBHOOK_SECRET:"whsec_fixture",FINANCE_DB:archive});
  const order=(id,paid=null,refund=null,created=Date.now()-86400000)=>f.db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,currency,amount,created,paid,refunded,payment_mode,provider_id,stripe_intent,invoice_expected) VALUES(?,?,'DE',1,'EUR',1799,?,?,?,'live',?,?,1)")
    .run(id,f.key,created,paid,refund,"cs_"+id,paid||refund?"pi_"+id:null);
  const emit=(type,obj,id=type)=>{
    const time=Math.floor(Date.now()/1000),body=JSON.stringify({id,created:time,type,livemode:true,data:{object:obj}});
    const sig=createHmac("sha256","whsec_fixture").update(time+"."+body).digest("hex");
    return webhook(new Request("https://example.com/api/webhooks/stripe",{method:"POST",headers:{"stripe-signature":"t="+time+",v1="+sig},body}),f.env,false);
  };
  return {...f,finance,order,emit,erase:()=>f.request("/api/profile/delete","POST",{confirm:"DELETE"})};
}

test("weekly receipts and financial evidence keep the duration and price after checkout",async t=>{
  const {db,finance,order,env}=productionFixture();
  env.RESEND_API_KEY="fixture";
  order("week",Date.now());
  db.exec("UPDATE prepaid_orders SET months=0,days=7,amount=799 WHERE id='week'");
  db.exec("INSERT INTO payment_confirmations(order_id,email) VALUES('week','buyer@example.invalid')");
  const row=db.prepare("SELECT * FROM prepaid_orders WHERE id='week'").get();
  await archiveOrder(env,row);
  const saved=finance.prepare("SELECT months,days,gross FROM billing_evidence WHERE order_id='week'").get();
  assert.deepEqual([saved.months,saved.days,saved.gross],[0,7,799]);
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    assert.equal(url,"https://api.resend.com/emails");
    const text=JSON.parse(options.body).text;
    assert.match(text,/1 Woche/);
    assert.match(text,/7,99/);
    return Response.json({id:"mail"});
  });
  assert.equal(await confirmation(env,row),"sent");
});

test("live checkout requests invoice email for its buyer and links the same order in the confirmation",async t=>{
  const {db,key,env}=productionFixture();
  Object.assign(env,{STRIPE_INVOICE_PDFS:"1",DE_KLEINUNTERNEHMER:"1",RESEND_API_KEY:"fixture",BILLING_FROM_EMAIL:"billing@example.invalid"});
  const id=crypto.randomUUID(),email="buyer@example.invalid";
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    if(url==="https://api.stripe.com/v1/checkout/sessions"){
      assert.equal(options.body.get("payment_intent_data[receipt_email]"),email);
      assert.equal(options.body.get("customer_email"),email);
      assert.equal(options.body.get("invoice_creation[enabled]"),"true");
      assert.match(options.body.get("invoice_creation[invoice_data][footer]"),/in Deutschland nach § 19 UStG/);
      assert.equal(options.body.get("invoice_creation[invoice_data][metadata][oneplatform_order_id]"),id);
      return Response.json({id:"cs_fixture",url:"https://checkout.stripe.com/fixture",livemode:true});
    }
    assert.equal(url,"https://api.resend.com/emails");
    const message=JSON.parse(options.body);
    assert.deepEqual(message.to,[email]);
    assert.ok(message.text.includes(env.STRIPE_LIVE_ORIGIN+"/plans?order="+id));
    assert.doesNotMatch(message.html+message.text,/\/withdraw|<form/i);
    return Response.json({id:"mail"});
  });
  await checkout(env,key,offer("DE",1),id,env.STRIPE_LIVE_ORIGIN,email);
  db.prepare("UPDATE prepaid_orders SET paid=? WHERE id=?").run(Date.now(),id);
  assert.equal(await confirmation(env,db.prepare("SELECT * FROM prepaid_orders WHERE id=?").get(id)),"sent");
});

for(const scenario of ["active","expired","refunded","unpaid"])test("erasure preserves only billing evidence for "+scenario,async t=>{
  const {db,key,finance,order,erase,request}=productionFixture();
  const now=Date.now(),paid=scenario==="unpaid"?null:now-(scenario==="expired"?70:1)*86400000;
  order("one",paid,scenario==="refunded"?now:null);
  db.prepare("INSERT INTO resume_projects VALUES(?,'cv','{}',1)").run(key);
  db.prepare("INSERT INTO payment_confirmations(order_id,email) VALUES('one','qa@example.invalid')").run();
  const actions=[];
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    if(url.includes("identity.example")){actions.push("erase");return Response.json({});}
    actions.push(options.method);
    return Response.json({id:"cs_one",client_reference_id:"one",livemode:true,payment_status:"unpaid",status:url.endsWith("/expire")?"expired":"open"});
  });
  assert.equal((await (await request("/api/plan")).json()).plan,scenario==="active"?"pro":"free");
  assert.equal((await erase()).status,200);
  assert.deepEqual(actions,scenario==="unpaid"?["GET","POST","erase"]:["erase"]);
  for(const name of ["accounts","resume_projects","email_sessions","payment_confirmations","prepaid_orders"])assert.equal(db.prepare("SELECT COUNT(*) n FROM "+name).get().n,0);
  const saved=finance.prepare("SELECT * FROM billing_evidence").get();
  assert.equal(Boolean(saved),scenario!=="unpaid");
  if(saved){assert.equal(saved.gross,1799);assert.equal(saved.retain_until,retentionEnd(paid));assert.doesNotMatch(JSON.stringify(saved),/qa@example|account_key|display_name/);}
  assert.equal((await request("/api/profile/export")).status,401);
});

test("queued drafts stop at the deletion lock, including stale submissions and delayed queue delivery",async t=>{
  const {env,order,erase,db,key,user}=productionFixture();
  order("blocked");
  const queued=[];
  env.DRAFT_QUEUE={send:async item=>queued.push(item)};
  t.mock.method(globalThis,"fetch",async()=>{throw Error("offline");});
  assert.equal((await submitDraft(env,key,"{}",user)).status,202);
  db.prepare("INSERT INTO draft_jobs(id,owner,payload,expires) VALUES('keep','other','{}',unixepoch()+300)").run();
  assert.equal((await erase()).status,202);
  assert.equal((await submitDraft(env,key,"{}",user)).status,423);
  assert.equal(queued.length,1);
  let generated=false;
  await runDraft(env,queued[0].id,()=>{generated=true;});
  assert.equal(generated,false);
  assert.deepEqual(db.prepare("SELECT owner FROM draft_jobs").all().map(row=>row.owner),["other"]);
});

test("identity errors stay pending until Supabase confirms deletion, including an already deleted identity",async t=>{
  const {env,db,request}=setup();
  const attempts=[()=>{throw Error("test-provider-private");},()=>Response.json({error_code:"other"},{status:404}),
    ()=>Response.json({code:404,error_code:"user_not_found"},{status:404})];
  const logs=[];
  t.mock.method(console,"warn",line=>logs.push(line));
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    assert.equal(options.method,"DELETE");
    return attempts.shift()();
  });
  assert.equal((await request("/api/profile/delete","POST",{confirm:"DELETE"})).status,202);
  assert.equal((await request("/api/profile/export")).status,423);
  await worker.scheduled({},env);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM accounts").get().n,1);
  db.exec("UPDATE account_lifecycle SET next_review=0");
  await worker.scheduled({},env);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM accounts").get().n,0);
  assert.equal(attempts.length,0);
  assert.ok(logs.some(line=>line.includes("erasure_identity_retry")));
  assert.ok(!logs.join("").includes("test-provider-private"));
});

test("a missing admin key does not lock an inactive account and expired drafts clear with the queue disabled",async t=>{
  const {env,db}=setup();
  delete env.SUPABASE_ADMIN_KEY;
  db.exec("UPDATE account_lifecycle SET last_seen=unixepoch('now','-25 months'),warned=unixepoch('now','-31 days'); INSERT INTO draft_jobs(id,owner,payload,expires) VALUES('old','owner','private',1)");
  const logs=t.mock.method(console,"warn",()=>{});
  await worker.scheduled({},env);
  assert.equal(db.prepare("SELECT erasing FROM account_lifecycle").get().erasing,null);
  assert.equal(db.prepare("SELECT count(*) n FROM draft_jobs").get().n,0);
  assert.ok(logs.mock.calls.some(c=>c.arguments[0].includes("erasure_identity_unconfigured")));
});

test("pending erasure locks access and retries after a Stripe outage",async t=>{
  const {env,order,erase,db,request}=productionFixture(); order("waiting");
  let outage=true;
  t.mock.method(globalThis,"fetch",async(url)=>{
    if(outage)throw Error("unavailable");
    return Response.json(url.includes("identity.example")?{}:{id:"cs_waiting",client_reference_id:"waiting",livemode:true,status:"expired",payment_status:"unpaid"});
  });
  assert.equal((await erase()).status,202);
  assert.equal((await request("/api/profile/export")).status,423);
  outage=false;
  await worker.scheduled({},env);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM accounts").get().n,0);
});

test("checkout paid concurrently with deletion is archived before the workspace disappears",async t=>{
  const {order,erase,db,finance}=productionFixture();order("racing");
  t.mock.method(globalThis,"fetch",async url=>url.includes("identity.example")?Response.json({}):Response.json({
    id:"cs_racing",mode:"payment",livemode:true,status:"complete",payment_status:"paid",client_reference_id:"racing",
    amount_total:1799,currency:"eur",payment_intent:"pi_racing",automatic_tax:{enabled:true,status:"complete"}}));
  assert.equal((await erase()).status,200);
  assert.equal(finance.prepare("SELECT intent FROM billing_evidence").get().intent,"pi_racing");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM accounts").get().n,0);
});

test("an older workspace backup cannot resurrect an erased account or duplicate the independent invoice",async t=>{
  const {backup}=await import("node:sqlite");
  const {mkdtempSync,existsSync,unlinkSync,rmdirSync}=await import("node:fs");
  const {tmpdir}=await import("node:os");
  const {join}=await import("node:path");
  const {db,key,finance,env,order,erase,request}=productionFixture();
  const dir=mkdtempSync(join(tmpdir(),"one-platform-restore-"));
  const file=join(dir,"workspace.sqlite");
  let copy;
  try{
    t.mock.method(globalThis,"fetch",async()=>Response.json({}));
    order("restore-test",Date.now());
    db.prepare("INSERT INTO resume_projects VALUES(?,'cv','{}',1)").run(key);
    await backup(db,file);
    assert.equal((await erase()).status,200);
    assert.equal(finance.prepare("SELECT count(*) n FROM erased_identities WHERE account_key=?").get(key).n,1);
    const invoice=()=>finance.prepare("SELECT count(*) n FROM billing_evidence WHERE order_id='restore-test'").get().n;
    assert.equal(invoice(),1);
    copy=new DatabaseSync(file);
    assert.equal(copy.prepare("PRAGMA integrity_check").get().integrity_check,"ok");
    assert.equal(copy.prepare("SELECT count(*) n FROM resume_projects").get().n,1);
    // Restore only the workspace. Keep the current archive and erasure markers.
    env.DB={prepare:q=>({bind:(...args)=>({
      all:()=>({results:copy.prepare(q).all(...args)}),first:()=>copy.prepare(q).get(...args),run:()=>copy.prepare(q).run(...args)
    })}),batch(writes){copy.exec("BEGIN");try{for(const w of writes)w.run();copy.exec("COMMIT");}catch(e){copy.exec("ROLLBACK");throw e;}}};
    assert.equal((await request("/api/profile/export")).status,423);
    await worker.scheduled({},env);
    for(const table of ["accounts","resume_projects","email_sessions","prepaid_orders"])
      assert.equal(copy.prepare("SELECT count(*) n FROM "+table).get().n,0,table);
    assert.equal(invoice(),1);
    assert.equal((await request("/api/profile/export")).status,401);
  }finally{
    copy?.close();db.close();finance.close();
    if(existsSync(file))unlinkSync(file);
    rmdirSync(dir);
  }
});

test("a restored session is locked and a returning customer resets the inactivity notice",async t=>{
  const {env,db,key,user,request}=productionFixture();
  db.exec("UPDATE account_lifecycle SET last_seen=1,warned=5");
  db.prepare("INSERT INTO email_sessions VALUES('newsession',?,unixepoch()+3600)").run(user);
  assert.equal(db.prepare("SELECT warned FROM account_lifecycle").get().warned,null);
  await env.FINANCE_DB.prepare("INSERT INTO erased_identities VALUES(?,unixepoch())").bind(key).run();
  assert.equal((await request("/api/profile/export")).status,423);
  t.mock.method(globalThis,"fetch",async()=>Response.json({}));
  await worker.scheduled({},env);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM accounts").get().n,0);
});

test("original invoice survives erasure; signed adjustments survive retries and legal holds",async t=>{
  const {env,order,emit,erase,finance,db,request}=productionFixture();
  order("billed",Date.now());
  const pdf=new TextEncoder().encode("%PDF-1.7 fixture");
  t.mock.method(globalThis,"fetch",async url=>url.startsWith("https://pay.stripe.com/")?new Response(pdf):Response.json({}));
  const dispute={amount:1799,currency:"eur",payment_intent:"pi_billed",status:"under_review"};
  await emit("charge.dispute.created",dispute);
  assert.equal((await (await request("/api/plan")).json()).plan,"free");
  await emit("charge.dispute.closed",{...dispute,status:"won"});
  await emit("charge.dispute.created",dispute);
  assert.equal((await (await request("/api/plan")).json()).plan,"pro");
  assert.equal((await erase()).status,200);
  const invoice={livemode:true,status:"paid",metadata:{oneplatform_order_id:"billed"},created:Math.floor(Date.now()/1000),invoice_pdf:"https://pay.stripe.com/fixture",id:"in_fixture",number:"2026-001",amount_paid:1799,currency:"eur",total_taxes:[{amount:200}]};
  await assert.rejects(queueInvoice(env,{...invoice,invoice_pdf:"https://example.invalid/x"}));
  await emit("invoice.paid",invoice);
  await archiveInvoices(env,()=>assert.fail("Unexpected archive failure"));
  assert.deepEqual([...finance.prepare("SELECT invoice_pdf FROM billing_evidence").get().invoice_pdf],[...pdf]);
  const partial={...dispute,amount_refunded:499,refunded:false};
  await emit("charge.refunded",partial);await emit("charge.refunded",partial);
  assert.equal(finance.prepare("SELECT COUNT(*) n FROM billing_adjustments").get().n,3);
  finance.exec("UPDATE billing_evidence SET retain_until=1,hold=1; UPDATE billing_adjustments SET retain_until=1");
  await cleanArchive(env.FINANCE_DB);
  assert.equal(finance.prepare("SELECT count(*) n FROM billing_evidence").get().n,1);
  finance.exec("UPDATE billing_evidence SET hold=0");
  await cleanArchive(env.FINANCE_DB);
  assert.equal(finance.prepare("SELECT count(*) n FROM billing_evidence").get().n,0);
  assert.equal(db.prepare("SELECT count(*) n FROM accounts").get().n,0);
});

test("a discounted EUR invoice can arrive first but must match the verified checkout before archiving",async t=>{
  const {env,emit,finance,order,db}=productionFixture();
  order("promo");
  const invoice={livemode:true,status:"paid",metadata:{oneplatform_order_id:"promo"},created:1700000000,
    invoice_pdf:"https://pay.stripe.com/fixture",id:"in_promo",currency:"eur",subtotal:1799,
    total_discount_amounts:[{amount:300}],total:1499,amount_paid:1499};
  await assert.rejects(queueInvoice(env,{...invoice,total_discount_amounts:[{amount:301}]}));
  await emit("invoice.paid",invoice);
  assert.equal(db.prepare("SELECT paid FROM prepaid_orders").get().paid,null);
  assert.equal(finance.prepare("SELECT gross FROM invoice_archive_jobs").get().gross,1499);
  const session={id:"cs_promo",client_reference_id:"promo",mode:"payment",status:"complete",payment_status:"paid",
    livemode:true,currency:"eur",amount_subtotal:1799,total_details:{amount_discount:300},allow_promotion_codes:true,
    amount_total:1499,payment_intent:"pi_promo"};
  let downloads=0;
  t.mock.method(globalThis,"fetch",async url=>{
    if(url===invoice.invoice_pdf){downloads++;return new Response("%PDF-1.7 discounted invoice");}
    return Response.json(session);
  });
  await archiveInvoices(env,()=>assert.fail("unexpected download"));
  assert.equal(downloads,0);
  await emit("checkout.session.completed",session);
  await archiveInvoices(env,()=>assert.fail("unexpected archive failure"));
  assert.equal(downloads,1);
  assert.equal(finance.prepare("SELECT gross FROM billing_evidence WHERE invoice_id='in_promo'").get().gross,1499);
});

test("an early paid invoice is available only to its buyer and survives a delayed PDF redirect",async t=>{
  const {env,emit,finance,order,db,request}=productionFixture();
  order("ordered");order("other",Date.now());
  db.prepare("UPDATE prepaid_orders SET account_key='another' WHERE id='other'").run();
  const pdf=new TextEncoder().encode("%PDF-1.7 invoice"),source="https://pay.stripe.com/fixture",document="https://stripe-upload-api.s3.us-west-1.amazonaws.com/fixture";
  const invoice={livemode:true,status:"paid",metadata:{oneplatform_order_id:"ordered"},created:1700000000,invoice_pdf:source,id:"in_1",number:"1",amount_paid:1799,currency:"eur"};
  let downloadFails=true,failures=0;
  t.mock.method(globalThis,"fetch",async url=>{
    if(url===source)return new Response(null,{status:302,headers:{Location:document}});
    assert.equal(url,document);
    return downloadFails?new Response(null,{status:503}):new Response(pdf);
  });
  assert.equal((await emit("invoice.paid",invoice)).status,200);
  assert.deepEqual((await (await request("/api/profile/invoices")).json()).invoices,[]);
  await archiveInvoices(env,()=>failures++);assert.equal(failures,0);
  const paid=Date.now();db.prepare("UPDATE prepaid_orders SET paid=? WHERE id='ordered'").run(paid);
  await archiveOrder(env,db.prepare("SELECT * FROM prepaid_orders WHERE id='ordered'").get());
  assert.equal((await request("/api/profile/invoices","GET",undefined,false)).status,401);
  const history=(await (await request("/api/profile/invoices")).json()).invoices;
  assert.deepEqual(history.map(x=>[x.id,x.invoice_url]),[["ordered",source]]);
  await archiveInvoices(env,()=>failures++);assert.equal(failures,1);
  downloadFails=false;finance.exec("UPDATE invoice_archive_jobs SET retry_after=0");
  await archiveInvoices(env,()=>failures++);
  assert.equal(finance.prepare("SELECT length(invoice_pdf) n FROM billing_evidence").get().n,pdf.length);
  assert.equal((await emit("invoice.paid",invoice)).status,200);
  assert.equal(finance.prepare("SELECT count(*) n FROM invoice_archive_jobs").get().n,0);
});

test("retention removes old abandoned checkout and warns inactive customers before erasure",async t=>{
  const {env,order,db}=productionFixture();
  let warnings=0;env.RESEND_API_KEY="fixture";
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    if(url.includes("api.stripe.com"))return Response.json({id:"cs_old",client_reference_id:"old",livemode:true,status:"expired",payment_status:"unpaid"});
    if(url.includes("api.resend.com") && options.headers["Idempotency-Key"].startsWith("inactive-"))warnings++;
    return Response.json({});
  });
  order("fresh");order("old",null,null,Date.now()-31*86400000);
  await maintainBilling(env);
  assert.deepEqual(db.prepare("SELECT id FROM prepaid_orders").all().map(r=>r.id),["fresh"]);
  db.exec("DELETE FROM prepaid_orders; UPDATE account_lifecycle SET last_seen=unixepoch('now','-25 months')");
  await worker.scheduled({},env);await worker.scheduled({},env);
  assert.equal(warnings,1);assert.equal(db.prepare("SELECT COUNT(*) n FROM accounts").get().n,1);
  db.exec("UPDATE account_lifecycle SET warned=unixepoch('now','-31 days'),next_review=0");
  await worker.scheduled({},env);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM accounts").get().n,0);
});
function setup(country="germany"){
  const db=new DatabaseSync(":memory:");
  for(const file of readdirSync(new URL("../drizzle/",import.meta.url)).filter(s=>s.endsWith(".sql")).sort())
    db.exec(readFileSync(new URL("../drizzle/"+file,import.meta.url),"utf8"));
  const user="email:00000000-0000-4000-8000-000000000001",key=digest(user),token="d".repeat(64);
  db.prepare("INSERT INTO accounts(user_id,display_name,country) VALUES(?, 'Alex',?)").run(user,country);
  db.prepare("INSERT INTO email_sessions VALUES(?,?,unixepoch()+3600)").run(digest(token),user);
  db.prepare("INSERT INTO account_contacts(user_id,email) VALUES(?,?)").run(user,"alex@example.com");
  const env={DB:{prepare:q=>({bind:(...args)=>({all:()=>({results:db.prepare(q).all(...args)}),first:()=>db.prepare(q).get(...args),run:()=>db.prepare(q).run(...args)})}),
    batch(writes){db.exec("BEGIN");try{const results=writes.map(w=>({meta:w.run()}));db.exec("COMMIT");return results;}catch(e){db.exec("ROLLBACK");throw e;}}},
    SUPABASE_URL:"https://identity.example",SUPABASE_PUBLISHABLE_KEY:"sb_publishable_fixture",SUPABASE_ADMIN_KEY:"sb_secret_fixture"};
  const request=(path,method="GET",body,auth=true,extra={})=>worker.fetch(new Request("https://example.com"+path,{method,headers:{cookie:auth?"__Host-role-desk-session="+token:"",origin:"https://example.com","Content-Type":"application/json","X-Data-Role-Desk":"session",...extra},body:JSON.stringify(body)}),env);
  return {db,key,request,env,user,token};
}
test("both privacy notices work signed out and registration links to them",async()=>{
  const {request}=setup();
  for(const [path,heading] of [["/privacy","Datenschutzerklärung"],["/privacy?lang=en","Privacy notice"],["/register","/privacy"]]){
    const r=await request(path,"GET",undefined,false);assert.equal(r.status,200);assert.ok((await r.text()).includes(heading));
  }
  assert.equal((await request("/api/profile/export","GET",undefined,false)).status,401);
});

test("regional privacy routes and rights remain accessible for a new international free account",async()=>{
  const {request}=setup("gh");
  const update=await request("/api/profile/details","PUT",{profile:{prefs:{countries:["GH","FR"]},auth:{gh:"citizen",fr:"permit"}}});
  assert.equal(update.status,200);
  const exported=await (await request("/api/profile/export","GET")).json();
  assert.deepEqual(exported.profile.prefs.countries,["gh","fr"]);
  assert.equal(exported.profile.auth.gh,"citizen");
  assert.equal((await request("/api/profile/export","GET",undefined,false)).status,401);
  for(const lang of ["en","de"]){
    const notice=await (await request("/privacy?lang="+lang,"GET",undefined,false)).text();
    assert.match(notice,/id="regional-rights"/);
    for(const text of ["/support?topic=privacy","edpb.europa.eu","ico.org.uk","meity.gov.in","priv.gc.ca","globalprivacyassembly.com"])assert.ok(notice.includes(text));
  }
});
test("voluntary answers require the explicit notice and withdrawal clears the saved answers",async()=>{
  const {request}=setup();
  const save=async eeo=>assert.equal((await request("/api/profile/details","PUT",{profile:{eeo}})).status,200);
  const read=async()=>await (await request("/api/profile/export")).json();
  await save({share:true,ethnicity:"private"});assert.equal((await read()).profile.eeo.ethnicity,"");
  await save({share:true,notice:"voluntary-2026-12",ethnicity:"private"});assert.equal((await read()).voluntaryConsent.length,1);
  await save({share:false,ethnicity:"private"});const data=await read();assert.equal(data.profile.eeo.ethnicity,"");assert.ok(data.voluntaryConsent[0].withdrawn_at);
});
test("hosted repeat registration offers recovery and a verified reset closes existing app sessions",async t=>{
  const {env,db,user}=setup(),origin="https://example.com",cookieJar=new Map();
  const email="alex@example.com",code="provider-recovery-code-123",newPassword="Replacement password";
  let duplicate="error",challenge,updated=false;
  t.mock.method(globalThis,"fetch",async(target,opts)=>{
    const url=new URL(target),body=JSON.parse(opts.body);
    if(url.pathname.endsWith("/signup"))return duplicate==="error"
      ? Response.json({code:"user_already_exists"},{status:422})
      : Response.json(duplicate==="empty"?{identities:[]}:{});
    if(url.pathname.endsWith("/recover")){
      assert.equal(url.searchParams.get("redirect_to"),origin+"/reset-password");
      assert.equal(body.email,email);challenge=body.code_challenge;return Response.json({});
    }
    if(url.pathname.endsWith("/token")){
      assert.equal(url.searchParams.get("grant_type"),"pkce");assert.equal(body.auth_code,code);
      assert.equal(createHash("sha256").update(body.code_verifier).digest("base64url"),challenge);
      return Response.json({access_token:"verified-recovery-grant",user:{id:user.slice(6)}});
    }
    assert.equal(url.pathname,"/auth/v1/user");assert.equal(opts.method,"PUT");
    assert.equal(opts.headers.Authorization,"Bearer verified-recovery-grant");assert.equal(body.password,newPassword);
    updated=true;return Response.json({id:user.slice(6)});
  });
  async function visit(path,fields){
    const headers={origin,cookie:[...cookieJar].map(([k,v])=>k+"="+v).join("; ")};
    const body=fields && new URLSearchParams({...fields,auth_form:cookieJar.get("__Host-role-desk-form")});
    const res=await worker.fetch(new Request(origin+path,{method:fields?"POST":"GET",headers,body}),env);
    for(const value of res.headers.getSetCookie()){
      const [k,v]=value.split(";")[0].split("=");cookieJar.set(k,v);
    }
    return res;
  }
  await visit("/register");
  for(duplicate of ["error","empty","opaque"]){
    const res=await visit("/register",{email:email.toUpperCase(),password:"Registration attempt",display_name:"Example",country:"india"});
    assert.equal(res.status,409);assert.match(await res.text(),/account with this email already exists/);
  }
  assert.equal((await visit("/forgot-password",{email})).status,200);
  assert.equal((await visit("/reset-password?code="+code)).status,302);
  assert.equal((await visit("/reset-password")).status,200);
  assert.equal((await visit("/reset-password",{password:"short"})).status,400);
  assert.equal(updated,false);
  assert.match(await (await visit("/reset-password",{password:newPassword})).text(),/Your password has been reset/);
  assert.equal(updated,true);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM email_sessions WHERE user_id=?").get(user).n,0);
});

test("signup email previews cannot redeem a link before the recipient submits the confirmation form",async()=>{
  const {env}=setup();
  const origin="https://example.com",url=origin+"/confirm-email",proof="example-proof-".repeat(3);
  const calls=[];
  env.localAuth={request:async(path,body)=>{
    calls.push({path,body});
    if(calls.length===1)return {ok:true,status:200,data:{}};
    if(calls.length===2)return {ok:true,status:200,data:{user:{
      id:"dcc31b6b-2395-442c-816a-4f132e9bcf35",email:"confirmation@example.invalid",email_confirmed_at:"2026-01-01",
    }}};
    return {ok:false,status:403};
  }};
  const page=await worker.fetch(new Request(url),env);
  assert.equal(page.status,200);
  assert.equal(page.headers.get("Cache-Control"),"no-store");
  assert.equal(page.headers.get("Referrer-Policy"),"same-origin");
  const html=await page.text(),cookie=page.headers.get("Set-Cookie").split(";")[0];
  const token=html.match(/name="auth_form" value="([a-f0-9]{64})"/)[1];
  const submit=(site,csrf)=>worker.fetch(new Request(url,{method:"POST",
    headers:{origin:site,cookie,"Content-Type":"application/x-www-form-urlencoded"},
    body:new URLSearchParams({auth_form:csrf,token_hash:proof})}),env);
  assert.equal((await submit("https://elsewhere.example",token)).status,403);
  assert.equal((await submit(origin,"invalid")).status,403);
  assert.equal(calls.length,0);
  assert.equal((await submit(origin,token)).status,503);
  const confirmed=await submit(origin,token);
  assert.equal(confirmed.status,200);
  assert.match(await confirmed.text(),/Email confirmed/);
  assert.equal(confirmed.headers.get("Set-Cookie"),null);
  assert.deepEqual(calls,Array.from({length:2},()=>({path:"verify",body:{type:"signup",token_hash:proof}})));
  assert.equal((await submit(origin,token)).status,410);
});

test("export isolates users and erasure revokes identity and sessions",async t=>{
  const {db,key,request,env,token}=setup();
  for(const k of [key,"other"]){
    db.prepare("INSERT INTO resume_projects VALUES(?,?,?,?)").run(k,"sample","{}",1);
    db.prepare("INSERT INTO application_documents VALUES(?,?,?,?,?)").run(k,"sample","prep",JSON.stringify({note:k===key?"practice":"private other account"}),1);
  }
  const exportResponse=await request("/api/profile/export");assert.equal(exportResponse.status,200);
  const copy=await exportResponse.text();assert.ok(copy.includes("practice"));assert.ok(!copy.includes("private other account"));assert.ok(!copy.includes(digest(token)));
  const erase=()=>request("/api/profile/delete","POST",{confirm:"DELETE"});
  delete env.SUPABASE_ADMIN_KEY;assert.equal((await erase()).status,503);
  env.SUPABASE_ADMIN_KEY="sb_secret_fixture";
  t.mock.method(globalThis,"fetch",async(url,options)=>{assert.match(url,/^https:\/\/identity\.example\/auth\/v1\/admin\/users\//);assert.equal(options.method,"DELETE");return Response.json({});});
  assert.equal((await erase()).status,200);assert.equal((await request("/api/profile/export")).status,401);
  assert.deepEqual(db.prepare("SELECT account_key FROM application_documents").all().map(r=>r.account_key),["other"]);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM accounts").get().n,0);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM privacy_activity WHERE account_key=?").get(key).n,0);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM privacy_mail WHERE account_key=?").get(key).n,0);
  assert.equal(db.prepare("SELECT event FROM privacy_mail WHERE account_key IS NULL").get().event,"deleted");
});

test("signup waits for confirmation, then sends one welcome and a notice for each subsequent successful sign-in",async t=>{
  const {env,db}=setup(),origin="https://example.com",mails=[];
  env.RESEND_API_KEY="fixture";
  const identity={id:"bbbbbbbb-bbbb-4444-8888-bbbbbbbbbbbb",email:"verified@example.org"};
  let confirmed=false;
  env.localAuth={request:async(path,body)=>{
    if(path.startsWith("signup?")){
      identity.user_metadata=body.data;
      return {ok:true,status:200,data:{user:identity}};
    }
    if(!confirmed || body.password!=="correct-password-12")return {ok:false,status:401};
    return {ok:true,status:200,data:{user:{...identity,email_confirmed_at:"2026-01-01"}}};
  }};
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    assert.equal(url,"https://api.resend.com/emails");
    mails.push(JSON.parse(opts.body));return Response.json({id:"simulated"});
  });
  async function submit(mode,password="correct-password-12"){
    const form=await worker.fetch(new Request(origin+"/"+mode),env);
    const cookie=form.headers.get("set-cookie").split(";")[0];
    return worker.fetch(new Request(origin+"/"+mode,{method:"POST",headers:{origin,cookie},
      body:new URLSearchParams({email:identity.email,password,display_name:"Test account",country:"india",auth_form:cookie.split("=")[1]})}),env);
  }
  assert.match(await (await submit("register")).text(),/Check your email/);
  assert.equal((await submit("login")).status,401);
  assert.equal(mails.length,0);
  confirmed=true;
  assert.equal((await submit("login")).status,303);
  assert.equal(db.prepare("SELECT channel FROM signup_channels WHERE user_id=?").get("email:"+identity.id).channel,"unknown");
  assert.equal((await submit("login","wrong-password")).status,401);
  assert.equal((await submit("login")).status,303);
  assert.deepEqual(mails.map(m=>m.subject),["Welcome to One Platform","New sign-in to One Platform"]);
  for(const mail of mails){
    assert.equal(mail.from,"One Platform <notifications@mail.oneplatformcareers.com>");
    assert.equal(mail.reply_to,"support@oneplatformcareers.com");
    assert.deepEqual(mail.to,[identity.email]);
    assert.ok(mail.html && mail.text);
  }
  assert.ok(mails[1].text.includes("UTC"));
  assert.equal(db.prepare("SELECT COUNT(*) n FROM privacy_mail WHERE state='accepted'").get().n,2);
});

test("hosted confirmation binds one label and the first signed-in ATS completion to the new account",async t=>{
  const {db,env}=setup();
  const id="55555555-5555-4444-8888-222222222222",email="source@example.invalid",origin="https://app.oneplatformcareers.com";
  env.GA4_ID="G-TEST123456";
  const user="email:"+id,key=digest(user);
  let metadata;
  env.localAuth={request:async(path,body)=>{
    if(path.startsWith("signup?")){
      metadata=body.data;
      return {ok:true,status:200,data:{user:{id,email,identities:[{}]}}};
    }
    assert.equal(path,"verify");
    return {ok:true,status:200,data:{user:{id,email,email_confirmed_at:"2026-01-01",user_metadata:metadata}}};
  }};
  t.mock.method(globalThis,"fetch",async()=>Response.json({id:"simulated"}));
  async function submit(path,fields){
    const form=await worker.fetch(new Request(origin+path),env);
    const cookie=form.headers.get("set-cookie").split(";")[0];
    const markup=await form.text();
    if(path==="/register"){
      const policy=form.headers.get("content-security-policy");
      const nonce=policy.match(/script-src 'nonce-([a-f0-9]{64})'/)[1];
      assert.ok(markup.includes('nonce="'+nonce+'" src="/cv-assets/audience.js"'));
      assert.ok(!policy.includes("script-src 'self'"));
    }else if(path==="/confirm-email")assert.doesNotMatch(markup,/audience\.js/);
    return worker.fetch(new Request(origin+path,{method:"POST",headers:{origin,cookie:cookie+"; __Secure-op_metrics=yes"},
      body:new URLSearchParams({...fields,auth_form:cookie.split("=")[1]})}),env);
  }
  const register=await submit("/register",{email,password:"correct-password-12",display_name:"Sample",country:"india",signup_channel:"linkedin"});
  assert.doesNotMatch(register.headers.get("set-cookie")||"",/op_new_signup/);
  assert.match(await register.text(),/Check your email/);
  assert.equal(metadata.signup_channel,"linkedin");
  const row=()=>db.prepare("SELECT * FROM signup_channels WHERE account_key=?").get(key);
  assert.equal(row(),undefined);
  const verify=()=>submit("/confirm-email",{token_hash:"example-proof-".repeat(3)});
  const first=await verify();
  assert.equal(first.status,200);
  assert.match(first.headers.get("set-cookie"),/__Host-op_new_signup=1/);
  assert.match(await first.text(),/audience\.js/);
  assert.equal(row().channel,"linkedin");
  metadata.signup_channel="reddit";
  const second=await verify();
  assert.equal(second.status,200);
  assert.doesNotMatch(second.headers.get("set-cookie")||"",/op_new_signup/);
  assert.equal(row().channel,"linkedin");
  const token="e".repeat(64),cookie="__Host-role-desk-session="+token;
  db.prepare("INSERT INTO email_sessions VALUES(?,?,unixepoch()+3600)").run(digest(token),user);
  const post=(headers={})=>worker.fetch(new Request(origin+"/api/ats-first-completion",{method:"POST",
    headers:{origin,cookie,"X-Workspace-Account":key,...headers}}),env);
  assert.equal((await post({cookie:""})).status,401);
  assert.equal((await post({origin:"https://other.invalid"})).status,403);
  assert.equal((await post({"X-Workspace-Account":"other"})).status,409);
  assert.equal(row().first_check,null);
  assert.equal((await post()).status,204);
  assert.ok(row().first_check>0);
  db.exec("UPDATE signup_channels SET first_check=11");
  assert.equal((await post()).status,204);
  assert.equal(row().first_check,11);
});

test("support confirms a verified account request once and accepts guest requests without emailing the submitted address",async t=>{
  const {env,request}=setup(),mails=[];
  Object.assign(env,{RESEND_API_KEY:"fixture",SUPPORT_INBOX:"staff@example.com"});
  t.mock.method(globalThis,"fetch",async(_,opts)=>{
    mails.push({body:JSON.parse(opts.body),id:opts.headers["Idempotency-Key"]});return Response.json({id:"simulated"});
  });
  const input={id:crypto.randomUUID(),email:"alex@example.com",topic:"Account access",message:"Question with <b>markup</b>."};
  const first=await (await request("/api/support","POST",input)).json();
  assert.ok(first.sent && first.reference);
  assert.deepEqual(mails[0].body.to,["staff@example.com"]);assert.equal(mails[0].body.reply_to,input.email);
  assert.match(mails[0].body.html,/&lt;b&gt;markup/);
  assert.deepEqual(mails[1].body.to,[input.email]);assert.match(mails[1].body.text,new RegExp(first.reference));
  assert.ok(!mails[1].body.text.includes("markup"));
  await request("/api/support","POST",input);
  assert.equal(mails[2].id,mails[0].id);
  assert.equal(mails.length,3);
  await request("/api/support","POST",{...input,email:"guest@example.com"},false);
  assert.deepEqual(mails.map(m=>m.body.to[0]),["staff@example.com",input.email,"staff@example.com","staff@example.com"]);
});

test("summary uses the account recipient, excludes document content and deduplicates requests",async t=>{
  const {request,db,env,key}=setup();
  Object.assign(env,{RESEND_API_KEY:"fixture",PRIVACY_FROM_EMAIL:"privacy@example.com"});
  db.prepare("INSERT INTO studio_documents VALUES(?,?,?,?)").run(key,"resume",'{"secret":"private resume text"}',1);
  let accepted=0;
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    assert.equal(url,"https://api.resend.com/emails");
    const mail=JSON.parse(options.body);assert.deepEqual(mail.to,["alex@example.com"]);
    assert.match(mail.subject,/DSGVO/);assert.match(mail.text,/Dokumente: 1/);assert.ok(!mail.text.includes("private resume text"));
    accepted++;return Response.json({id:"simulated"});
  });
  for(let n=0;n<2;n++){
    const response=await request("/api/profile/privacy-summary","POST",{email:"elsewhere@example.com"});
    assert.equal((await response.json()).state,"accepted");
  }
  assert.equal(accepted,1);
  assert.equal(db.prepare("SELECT recipient FROM privacy_mail").get().recipient,null);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM privacy_activity WHERE event='privacy summary requested'").get().n,1);
});
test("failed privacy email retries with the same id and expired personal data is purged",async t=>{
  const {request,db,env,key}=setup();
  Object.assign(env,{RESEND_API_KEY:"fixture",PRIVACY_FROM_EMAIL:"privacy@example.com"});
  const ids=[];t.mock.method(globalThis,"fetch",async(url,opts)=>{
    ids.push(opts.headers["Idempotency-Key"]);return new Response(null,{status:ids.length===1?503:200});
  });
  assert.equal((await (await request("/api/profile/privacy-summary","POST",{})).json()).state,"queued");
  db.exec("UPDATE privacy_mail SET next_attempt=0");
  await worker.scheduled({},env);
  assert.equal(ids.length,2);assert.equal(ids[0],ids[1]);assert.equal(db.prepare("SELECT state FROM privacy_mail").get().state,"accepted");
  db.prepare("INSERT INTO privacy_activity(account_key,event,occurred) VALUES(?,'old',0)").run(key);
  db.exec("UPDATE privacy_mail SET created=0");
  await worker.scheduled({},env);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM privacy_mail").get().n,0);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM privacy_activity WHERE event='old'").get().n,0);
});

test("privacy choices clear only my suggestions and block stale pastes",async()=>{
  const {request,db,key}=setup();
  const path="/api/profile/privacy-settings",headers={"X-Workspace-Account":key};
  const choices={automaticSearch:false,rememberPostings:false};
  const paste=()=>request("/api/posting-history","POST",{description:"sample"},true,headers);
  assert.equal((await request(path,"GET",undefined,false)).status,401);
  assert.equal((await request(path,"POST",choices,true,{...headers,origin:"https://other.invalid"})).status,403);
  assert.equal((await request(path,"POST",choices,true,{"X-Workspace-Account":"other"})).status,409);
  assert.equal((await request(path,"POST",{},true,headers)).status,400);
  db.exec("INSERT INTO posting_history(account_key,description) VALUES('other','other')");
  assert.deepEqual((await (await paste()).json()).descriptions,["sample"]);
  assert.equal((await request(path,"POST",choices,true,headers)).status,200);
  assert.deepEqual((await (await paste()).json()).descriptions,[]);
  assert.equal(db.prepare("SELECT count(*) n FROM posting_history").get().n,1);
  const data=await (await request("/api/profile/export")).json();
  assert.equal(data.privacyPreferences.automaticSearch,false);
  assert.deepEqual(data.recentJobDescriptions,[]);
  assert.equal((await request(path,"POST",{rememberPostings:true,automaticSearch:true},true,headers)).status,200);
  assert.deepEqual((await (await paste()).json()).descriptions,["sample"]);
});

test("erasure removes counters and preferences without touching another account",async t=>{
  const {db,key,request}=setup();
  db.prepare("INSERT INTO signup_channels(user_id,account_key,channel,first_check) SELECT user_id,?,'linkedin',111 FROM accounts LIMIT 1").run(key);
  for(const id of [key,"other"]){
    db.prepare("INSERT INTO privacy_preferences VALUES(?,0,1,1)").run(id);
    db.prepare("INSERT INTO job_provider_budget VALUES(?,'2026-01-01',4)").run("account:"+id);
    for(const prefix of ["ai:","ai_resume_build_slow:"])db.prepare("INSERT INTO service_usage VALUES('2026-01-01',?,4)").run(prefix+id);
  }
  db.prepare("INSERT INTO confirmation_resends VALUES(?,1)").run(digest("alex@example.com"));
  const data=await (await request("/api/profile/export")).json();
  assert.equal(data.searchUsage.length,1);assert.equal(data.aiUsage.length,1);
  assert.deepEqual(data.signupSource,[{channel:"linkedin",first_check:111}]);
  t.mock.method(globalThis,"fetch",async()=>Response.json({}));
  assert.equal((await request("/api/profile/delete","POST",{confirm:"DELETE"})).status,200);
  for(const [table,column,count] of [["privacy_preferences","account_key",1],["service_usage","service",2],["job_provider_budget","provider",1]]){
    const rows=db.prepare("SELECT "+column+" AS id FROM "+table).all();
    assert.equal(rows.length,count);assert.ok(rows.every(r=>r.id.endsWith("other")));
  }
  assert.equal(db.prepare("SELECT count(*) n FROM confirmation_resends").get().n,0);
  assert.equal(db.prepare("SELECT count(*) n FROM signup_channels").get().n,0);
});

test("a stale profile cannot restore withdrawn sensitive answers",async()=>{
  const {request}=setup();
  const save=share=>request("/api/profile/details","PUT",{profile:{eeo:{share,notice:"voluntary-2026-12",ethnicity:"private"}}});
  assert.equal((await save(true)).status,200);
  assert.equal((await save(false)).status,200);
  assert.equal((await save(true)).status,409);
  assert.equal((await (await request("/api/profile/export")).json()).profile.eeo.ethnicity,"");
});

test("referral exports hide friends and deleting either side unlinks invitations without revoking an earned month",async t=>{
  const {db,key,env,request}=setup();
  const {code}=await (await request("/api/referrals")).json();
  db.exec("INSERT INTO accounts(user_id,display_name,country) VALUES('inviter','Another person','germany')");
  db.exec("INSERT INTO referral_codes VALUES('other-account','inviter','XYZ2345678',123456)");
  const insert=db.prepare("INSERT INTO referral_signups VALUES(?,?,?,100,200)");
  insert.run(key,"other-account","first-digest");
  insert.run("private-friend",key,"second-digest");
  db.prepare("INSERT INTO referral_signups VALUES('expired-invite',?,'other-digest',1,NULL)").run(key);
  await worker.scheduled({},env);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM referral_signups").get().n,2);
  const result=await (await request("/api/profile/export")).json();
  assert.equal(result.referrals.code,code);
  assert.equal(result.referrals.verified,1);
  assert.deepEqual(result.referralRegistration,[{created_at:100,verified_at:200}]);
  assert.doesNotMatch(JSON.stringify(result),/other-account|private-friend|XYZ2345678|first-digest|second-digest/);
  t.mock.method(globalThis,"fetch",async()=>Response.json({}));
  assert.equal((await request("/api/profile/delete","POST",{confirm:"DELETE"})).status,200);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM referral_signups").get().n,0);
  assert.deepEqual(db.prepare("SELECT earned_at FROM referral_codes").all().map(row=>row.earned_at),[123456]);
});

test("new user-linked tables require an export and retention review",()=>{
  const {db}=setup();
  const linked=db.prepare("SELECT DISTINCT m.name FROM sqlite_master m,pragma_table_info(m.name) p WHERE m.type='table' AND p.name IN ('user_id','account_key') ORDER BY m.name").all();
  assert.deepEqual(linked.map(row=>row.name),[
    "account_contacts","account_lifecycle","accounts","application_documents","application_sends",
    "ats_free_checks","auto_apply_settings","copilot_tokens","cv_job_search_pages","email_sessions","free_job_searches","job_profiles",
    "posting_history","prepaid_orders","privacy_activity","privacy_consents","privacy_mail",
    "privacy_preferences","referral_codes","referral_signups","registration_tokens","resume_previews","resume_projects","resume_versions","signup_channels","studio_documents"
  ]);
});

test("production search CV survives ordinary profile changes and clears with its cursors on request",async()=>{
  const {db,key,request}=setup();
  const search={cvText:"Private CV",filters:{role:"Developer"}};
  db.prepare("INSERT INTO job_profiles(account_key,body,updated_at) VALUES(?,?,1)").run(key,JSON.stringify({search}));
  db.prepare("INSERT INTO cv_job_search_pages VALUES('secret-token',?,unixepoch()+60,'{}'),('other','other',unixepoch()+60,'{}')").run(key);
  const read=async()=>await (await request("/api/profile/export")).json();
  assert.equal((await request("/api/profile/details","PUT",{profile:{headline:"Developer"}})).status,200);
  const before=await read();
  assert.deepEqual(before.profile.search,search);
  assert.equal(before.privacyPreferences.hasSavedSearch,true);
  assert.equal(before.searchPageExpiry.length,1);
  assert.ok(!JSON.stringify(before).includes("secret-token"));
  assert.equal((await request("/api/profile/privacy-settings","POST",{clearSavedSearch:true},true,{"X-Workspace-Account":key})).status,200);
  const after=await read();
  assert.equal(after.profile.search,undefined);
  assert.equal(after.profile.headline,"Developer");
  assert.equal(after.privacyPreferences.hasSavedSearch,false);
  assert.equal(db.prepare("SELECT token FROM cv_job_search_pages").get().token,"other");
});

test("scheduled retention expires usage and alerts even with monitoring off",async()=>{
  const {db,key,env}=setup();
  env.OPS_MONITORING="0";
  db.prepare("INSERT INTO service_usage VALUES(date('now','-8 days'),?,3),(date('now'),?,5)").run("ai:"+key,"ai:"+key);
  db.exec("INSERT INTO service_alerts(hour,event) VALUES(unixepoch()/3600-169,'expired'),(unixepoch()/3600,'recent')");
  await worker.scheduled({},env);
  assert.deepEqual(db.prepare("SELECT calls FROM service_usage").all().map(row=>row.calls),[5]);
  assert.deepEqual(db.prepare("SELECT event FROM service_alerts").all().map(row=>row.event),["recent"]);
});

test("production pagination tokens expire independently and disappear on account erasure",async t=>{
  const {db,key,request,env}=setup();
  db.prepare("INSERT INTO cv_job_search_pages VALUES('old',?,0,'{}'),('live',?,unixepoch()+900,'{}')").run(key,key);
  await worker.scheduled({},env);
  assert.equal(db.prepare("SELECT token FROM cv_job_search_pages").get().token,"live");
  t.mock.method(globalThis,"fetch",async()=>Response.json({}));
  assert.equal((await request("/api/profile/delete","POST",{confirm:"DELETE"})).status,200);
  assert.equal(db.prepare("SELECT count(*) n FROM cv_job_search_pages").get().n,0);
});

test("an isolated maintenance failure does not delay search or session expiry or expose error contents",async t=>{
  const {db,key,env}=setup();
  db.prepare("INSERT INTO cv_job_search_pages VALUES('remove',?,0,'{}'),('keep',?,unixepoch()+60,'{}')").run(key,key);
  db.exec("UPDATE email_sessions SET expires_at=0");
  const logs=[];
  t.mock.method(console,"error",(...args)=>logs.push(args.join(" ")));
  const prepare=env.DB.prepare;
  env.DB.prepare=query=>{
    if(query.startsWith("DELETE FROM confirmation_resends"))throw Error("synthetic private data");
    return prepare(query);
  };
  await worker.scheduled({},env);
  assert.deepEqual(db.prepare("SELECT token FROM cv_job_search_pages").all().map(row=>row.token),["keep"]);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM email_sessions").get().n,0);
  assert.ok(logs.some(line=>line.includes("resend_cleanup_failed")));
  assert.doesNotMatch(logs.join(" " ),/synthetic private data/);
});

test("workspace pages deny unnecessary browser capabilities and account data is never cached",async()=>{
  const {request}=setup();
  const response=await request("/profile");
  assert.equal(response.status,200);
  assert.match(response.headers.get("Content-Security-Policy"),/object-src 'none'/);
  for(const name of ["camera","microphone","geolocation"])
    assert.ok(response.headers.get("Permissions-Policy").includes(name+"=()"));
  const account=await request("/api/account");
  assert.equal(account.status,200);
  assert.equal(account.headers.get("Cache-Control"),"no-store");
  assert.equal(account.headers.get("X-Content-Type-Options"),"nosniff");
  const redirect=await request("/Enhance-CV/?project=example");
  assert.equal(redirect.headers.get("location"),"https://example.com/enhance-cv?project=example");
});
