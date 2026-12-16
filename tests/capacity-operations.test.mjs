import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync,readdirSync} from "node:fs";
import {reserveSpend,thresholdAlert,submitDraft,runDraft,readDraft,maintainCapacity,retryD1Read} from "../capacity.mjs";
import {drainMail} from "../privacy-mail.mjs";
import {draftFetch,workspaceFetch} from "../draft-client.mjs";
import {reconcilePayments} from "../prepaid.mjs";
import {localDraftQueue} from "../local-draft-queue.mjs";

test("short database saturation retries a read with bounded backoff, permanent errors propagate",async()=>{
  const waits=[],wait=ms=>waits.push(ms);
  const overloaded=new Error("D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window");
  let calls=0;
  assert.equal(await retryD1Read(async()=>{if(++calls<3)throw overloaded;return 42;},wait),42);
  assert.equal(calls,3);
  assert.ok(waits[0]>=250 && waits[0]<=600 && waits[1]>=500 && waits[1]<=1200);
  waits.length=0;
  await assert.rejects(retryD1Read(()=>{throw overloaded;},wait),/overloaded/);
  assert.equal(waits.length,3);
  await assert.rejects(retryD1Read(()=>{throw Error("D1_ERROR: quota exceeded");},wait),/quota/);
  assert.equal(waits.length,3);
});

function setup(t){
  const db=new DatabaseSync(":memory:");
  t.after(()=>db.close());
  for(const name of readdirSync("drizzle").filter(f=>f.endsWith(".sql")).sort())db.exec(readFileSync("drizzle/"+name,"utf8"));
  const messages=[];
  const env={OPS_MONITORING:"1",DRAFT_QUEUE:{send:async m=>messages.push(m),sendBatch:async list=>messages.push(...list.map(x=>x.body))},
    DB:{prepare(sql){
      const s=db.prepare(sql);
      return {bind:(...args)=>({first:()=>s.get(...args),all:()=>({results:s.all(...args)}),run:()=>s.run(...args)})};
    },batch(ops){return ops.map(o=>o.run());}}};
  return {env,messages,db};
}
test("workspace recovery retries one disconnected read but never repeats writes, paid requests or access denials",async()=>{
  const offline=new TypeError("fetch failed");
  let calls=0;
  const headers={"X-Workspace-Account":"example"};
  const response=await workspaceFetch("/api/resume-projects?name=A",{headers},async(_,init)=>{
    assert.equal(init.headers,headers);
    if(!calls++)throw offline;
    return Response.json({ok:true});
  });
  assert.equal(response.status,200);
  assert.equal(calls,2);
  for(const [path,method] of [["/api/resume-projects","PUT"],["/api/draft","POST"],["/api/jobs","GET"]]){
    calls=0;
    await assert.rejects(workspaceFetch(path,{method},async()=>{calls++;throw offline;}),/fetch failed/);
    assert.equal(calls,1);
  }
  for(const status of [401,403,429,503]){
    calls=0;
    await workspaceFetch("/api/account",{},async()=>{calls++;return new Response(null,{status,headers:{"Retry-After":"5"}});});
    assert.equal(calls,1);
  }
  calls=0;
  await assert.rejects(workspaceFetch("/api/account",{},async()=>{calls++;throw offline;}),/fetch failed/);
  assert.equal(calls,2);
});

test("operator snapshot reports queue pressure and model p95 without account or draft values",t=>{
  const {db}=setup(t);
  db.exec("INSERT INTO draft_jobs(id,owner,payload,created,expires) VALUES('id','hidden-owner','sensitive',unixepoch()-70,unixepoch()+20)");
  for(let i=1;i<=20;i++)db.prepare("INSERT INTO ai_model_attempts(at,tier,model,escalated,fallback,elapsed_ms,failed) VALUES(unixepoch(),'FAST','fixture',0,0,?,?)").run(i*100,i===10?1:0);
  const queries=readFileSync("scripts/capacity-status.sql","utf8").split(";").filter(q=>q.trim());
  const rows=queries.map(q=>db.prepare(q).all());
  assert.equal(rows[0][0].over_one_minute,1);
  assert.equal(rows[2][0].p95_ms,1900);
  assert.equal(rows[2][0].error_percent,5);
  assert.equal(rows[2][0].unpriced,20);
  assert.doesNotMatch(JSON.stringify(rows),/hidden-owner|sensitive/);
});

test("a draft is isolated by its owner, delivery is leased and cancellation erases content",async t=>{
  const {env,db,messages}=setup(t);
  const receipt=await submitDraft(env,"a",JSON.stringify({profile:"private"}));
  const {id}=await receipt.json();
  assert.equal(receipt.status,202);
  assert.deepEqual(messages,[{id}]);
  assert.equal((await readDraft(env,"b",id)).status,404);
  await readDraft(env,"b",id,"cancel");
  assert.equal((await readDraft(env,"a",id)).status,202);
  let attempts=0;
  const generate=async(input,req,context)=>{
    attempts++;assert.equal(context.aiAccount,"a");return Response.json(input);
  };
  await Promise.all([runDraft(env,id,generate),runDraft(env,id,generate)]);
  await runDraft(env,id,generate);
  assert.equal(attempts,1);
  assert.equal(db.prepare("SELECT payload FROM draft_jobs").get().payload,null);
  assert.deepEqual(await (await readDraft(env,"a",id)).json(),{profile:"private"});
  await readDraft(env,"a",id,"cancel");
  assert.equal(db.prepare("SELECT * FROM draft_jobs").get(),undefined);
});

test("local delivery is bounded to four batches of five while retaining every receipt",async()=>{
  const seen=new Set();
  let active=0,peak=0,done;
  const drained=new Promise(resolve=>{done=resolve;});
  const queue=localDraftQueue(async({messages})=>{
    active+=messages.length;peak=Math.max(peak,active);
    await new Promise(resolve=>setTimeout(resolve,10));
    for(const message of messages){seen.add(message.body.id);message.ack();}
    active-=messages.length;
    if(seen.size===100)done();
  });
  await Promise.all(Array.from({length:100},(_,id)=>queue.send({id})));
  await drained;
  assert.equal(peak,20);
});
test("queue bounds, stale recovery, expiry and broker failure",async t=>{
  const {env,messages,db}=setup(t);
  for(let i=0;i<12;i++)assert.equal((await submitDraft(env,"a","{}")).status,202);
  assert.equal((await submitDraft(env,"a","{}")).status,503);
  db.exec("UPDATE draft_jobs SET created=unixepoch()-70");
  await maintainCapacity(env);
  assert.equal(messages.length,24);
  db.exec("UPDATE draft_jobs SET expires=unixepoch()-1");
  await maintainCapacity(env);
  env.DRAFT_QUEUE.send=()=>{throw Error("offline");};
  assert.equal((await submitDraft(env,"a","{}")).status,503);
  assert.equal(db.prepare("SELECT count(*) n FROM draft_jobs").get().n,0);
});
test("estimated spend enforces both periods atomically, releases unused amounts and fails closed on unknown prices",async t=>{
  const {db,env}=setup(t);
  Object.assign(env,{AI_SPEND_DAY_USD:"0.001",AI_SPEND_MONTH_USD:"0.002",AI_PRICE_TEST_IN:"1",AI_PRICE_TEST_OUT:"1"});
  const call=()=>reserveSpend(env,"test",{max_tokens:300});
  const held=await call();
  await assert.rejects(call,/limit/);
  const usage=()=>db.prepare("SELECT micros FROM spend_windows WHERE instr(period,':')=0 ORDER BY length(period)").all().map(row=>row.micros);
  assert.equal(usage()[0],usage()[1]);
  await held(.0001);
  assert.deepEqual(usage(),[100,100]);
  const second=await call();
  await second(null);
  assert.ok(usage()[0]>900);
  await assert.rejects(()=>reserveSpend(env,"unknown",{max_tokens:1}),/limit/);
  env.AI_SPEND_DAY_USD="1";
  env.AI_SPEND_MONTH_USD="0.001";
  const before=usage();
  await assert.rejects(call,/limit/);
  assert.deepEqual(usage(),before);
});
test("spending alerts issue once per threshold and period, with no account data",async t=>{
  const {env,db}=setup(t);
  for(const n of [60,70,72,65,70,85,91,95,99,100])await thresholdAlert(env,"jobs_month",n,100,"2026-12");
  assert.deepEqual(db.prepare("SELECT event,occurrences FROM service_alerts ORDER BY rowid").all().map(x=>[x.event,x.occurrences]),
    [70,85,95,100].map(n=>["jobs_month_"+n+"_percent",1]));
});
test("mail bursts remain queued beyond a bounded batch and stored addresses clear on success",async t=>{
  const {env,db}=setup(t);
  Object.assign(env,{LOCAL_CV_PREVIEW:true,PREVIEW_MAIL_SINK:true});
  for(let i=0;i<30;i++)db.prepare("INSERT INTO privacy_mail(id,event,language,recipient) VALUES(?,'welcome','en','test@example.invalid')").run(String(i));
  const queued=()=>db.prepare("SELECT count(*) n FROM privacy_mail WHERE state='queued' OR recipient IS NOT NULL").get().n;
  await drainMail(env);
  assert.equal(queued(),6);
  await drainMail(env);
  assert.equal(queued(),0);
});
test("draft client polls without resubmitting the CV and erases the collected result",async t=>{
  const requests=[];
  t.mock.method(globalThis,"fetch",async(path,options)=>{
    requests.push(JSON.parse(options.body));
    return requests.length===1?Response.json({id:crypto.randomUUID()},{status:202}):Response.json({summary:"ok"});
  });
  const result=await draftFetch("/api/draft",{method:"POST",body:'{"kind":"summary","profile":"private"}'});
  assert.equal((await result.json()).summary,"ok");
  assert.deepEqual(requests.map(x=>x.kind),["summary","queue_status","queue_cancel"]);
  assert.ok(requests.slice(1).every(x=>!x.profile));
});

test("a saturated model can requeue once, then returns a bounded retry state",async t=>{
  const {env,messages}=setup(t);
  const {id}=await (await submitDraft(env,"a","{}")).json();
  const busy=async()=>{throw Object.assign(Error("busy"),{code:"AI_QUEUE_BUSY"});};
  await runDraft(env,id,busy);
  assert.equal((await readDraft(env,"a",id)).status,202);
  await runDraft(env,id,busy);
  assert.equal((await readDraft(env,"a",id)).status,503);
  assert.equal(messages.length,2);
});

test("Stripe recovery can drain a burst without re-crediting orders on concurrent retries",async t=>{
  const {db,env}=setup(t);
  Object.assign(env,{STRIPE_SECRET_KEY:"sk_test_fixture",STRIPE_WEBHOOK_SECRET:"whsec_fixture",STRIPE_MODE:"test"});
  const insert=db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,currency,amount,created,payment_mode,provider_id) VALUES(?,?,'DE',1,'EUR',1799,?,'test',?)");
  for(let i=0;i<18;i++)insert.run(String(i),"a"+i,Date.now()-3600000,"cs_"+i);
  let calls=0;
  t.mock.method(globalThis,"fetch",async raw=>{
    calls++;
    const id=new URL(raw).pathname.split("/").pop();
    return Response.json({id,livemode:false,mode:"payment",payment_status:"paid",client_reference_id:id.slice(3),amount_total:1799,currency:"eur"});
  });
  await Promise.all([reconcilePayments(env),reconcilePayments(env)]);
  await reconcilePayments(env);
  assert.equal(calls,18);
  assert.equal(db.prepare("SELECT count(*) n FROM prepaid_orders WHERE paid IS NOT NULL AND charged_amount=1799").get().n,18);
});
