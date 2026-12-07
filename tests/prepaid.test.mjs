import {freeDisplayScore} from "../ats-rules.mjs";
import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {createHash,createHmac,randomUUID} from "node:crypto";
import worker from "../dist/server/index.js";
import {offer,accessEnd} from "../prepaid.mjs";

test("free display deducts ten points with a floor of zero",()=>{
  assert.deepEqual([0,5,10,11,85,100].map(freeDisplayScore),[0,0,0,1,75,90]);
});

test("upfront catalog and calendar terms",()=>{
  assert.deepEqual([1,4,8,12].map(m=>offer("IN",m).amount),[39900,139600,255200,358800]);
  assert.deepEqual([1,4,6,12].map(m=>offer("DE",m).amount),[2299,7196,8994,15588]);
  assert.equal(offer("IN",6),null);
  assert.equal(new Date(accessEnd([{paid:Date.UTC(2028,0,31),months:1}])).toISOString(),"2028-02-29T00:00:00.000Z");
});
function setup(){
  const db=new DatabaseSync(":memory:"), token="f".repeat(64);
  for(const name of ["0000_accounts","0002_email_sessions","0011_prepaid_orders","0012_ats_platform_scores"])
    db.exec(readFileSync(new URL("../drizzle/"+name+".sql",import.meta.url),"utf8"));
  db.prepare("INSERT INTO accounts(user_id,display_name,country) VALUES(?,?,?)").run("u","Example","india");
  db.prepare("INSERT INTO email_sessions(token_hash,user_id,expires_at) VALUES(?,?,?)").run(createHash("sha256").update(token).digest("hex"),"u",2e9);
  const env={DB:{prepare:q=>({bind:(...args)=>({first:()=>db.prepare(q).get(...args),all:()=>({results:db.prepare(q).all(...args)}),run:()=>db.prepare(q).run(...args)})})},
    STRIPE_SECRET_KEY:"sk_test_fixture",STRIPE_WEBHOOK_SECRET:"stripe_fixture",RAZORPAY_KEY_ID:"rzp_test_fixture",RAZORPAY_KEY_SECRET:"fixture",RAZORPAY_WEBHOOK_SECRET:"rz_fixture"};
  const request=(path,body,headers={})=>worker.fetch(new Request("https://local.example"+path,{method:body?"POST":"GET",headers:{cookie:"__Host-role-desk-session="+token,origin:"https://local.example",...headers},body:typeof body==="string"?body:JSON.stringify(body)}),env);
  return {request,db,env};
}
test("Free only scores three times, including simultaneous requests",async()=>{
  const {request}=setup();
  assert.equal((await request("/resume-builder")).headers.get("location"),"https://local.example/plans");
  assert.equal((await request("/api/jobs")).status,402);
  const input={id:randomUUID(),resume:"Experience: Created monthly sales reports and validated financial records for the finance team.",job:""};
  assert.equal((await request("/api/ats-score",{...input,resume:""})).status,400);
  const first=await (await request("/api/ats-score",input)).json();
  assert.equal(first.platforms.length,10);
  assert.ok(first.platforms.some(p=>p.name==="SmartRecruiters" && Number.isInteger(p.score)));
  assert.equal(first.remaining,2);assert.equal(typeof first.score,"number");
  assert.deepEqual(await (await request("/api/ats-score",input)).json(),first);
  const tries=await Promise.all(Array.from({length:3},()=>request("/api/ats-score",{...input,id:randomUUID()})));
  assert.deepEqual(tries.map(r=>r.status).sort(),[200,200,402]);
});
for(const market of ["DE","IN"])test(market+" one-time checkout and verified access",async t=>{
  const {db,request,env}=setup(),id=randomUUID(),india=market==="IN",amount=india?139600:7196;
  let payment=false;
  const obj=()=>india?{id:"plink_1",reference_id:id,short_url:"https://example.com/pay",status:payment?"paid":"created",amount_paid:payment?amount:0,currency:"INR"}:{id:"cs_1",client_reference_id:id,url:"https://example.com/pay",mode:"payment",payment_status:payment?"paid":"unpaid",amount_total:amount,currency:"eur"};
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    if(url.includes("?reference_id"))return Response.json({payment_links:[]});
    if(opts.method==="POST"){
      if(india){const p=JSON.parse(opts.body);assert.equal(p.amount,amount);assert.equal(p.accept_partial,false);assert.equal(p.options.checkout.method.emi,false);}
      else{assert.equal(opts.body.get("mode"),"payment");assert.equal(opts.body.get("line_items[0][price_data][unit_amount]"),String(amount));}
    }
    return Response.json(obj());
  });
  assert.equal((await request("/api/checkout",{market,months:4,id,amount:1})).status,200);
  assert.equal((await (await request("/api/offers?order="+id)).json()).active,false);
  payment=true;
  const event=JSON.stringify(india?{event:"payment_link.paid",payload:{payment_link:{entity:obj()}}}:{type:"checkout.session.completed",data:{object:obj()}});
  const time=Math.floor(Date.now()/1000);
  const signature=createHmac("sha256",india?env.RAZORPAY_WEBHOOK_SECRET:env.STRIPE_WEBHOOK_SECRET).update(india?event:time+"."+event).digest("hex");
  const hook="/api/webhooks/"+(india?"razorpay":"stripe");
  assert.equal((await request(hook,event)).status,400);
  const signed=india?{"x-razorpay-signature":signature}:{"stripe-signature":"t="+time+",v1="+signature};
  assert.equal((await request(hook,event,signed)).status,200);
  const before=await (await request("/api/offers?order="+id)).json();
  assert.equal(before.active,true);
  assert.equal((await request(hook,event,signed)).status,200);
  assert.equal((await (await request("/api/offers")).json()).until,before.until);
  assert.equal((await request("/resume-builder")).status,200);
  db.prepare("UPDATE prepaid_orders SET paid=1").run();
  assert.equal((await request("/api/jobs")).status,402);
});
test("OpenAI cover drafting checks quotes and separately reviews the candidate claims before releasing a letter",async t=>{
  const {request,db,env}=setup();
  Object.assign(env,{DRAFT_PROVIDER:"openai",MODEL_API_KEY:"fixture",MODEL_API_MODEL:"fixture"});
  db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) VALUES(?,?,?,?,?,?,?,?)")
    .run("test",createHash("sha256").update("u").digest("hex"),"DE",1,2299,"EUR",Date.now(),Date.now());
  const profile="I reconciled SQL ledger totals and reviewed discrepancies with Finance. I documented the checks and traced duplicate transactions to their source.";
  const job="Reporting Analyst at Example Co. Investigate reporting discrepancies and maintain financial controls.";
  const blocks=[
    {text:"I am applying for the Reporting Analyst role at Example Co.",resumeQuote:"",jobQuote:"Reporting Analyst at Example Co"},
    {text:"I reconciled SQL ledger totals and would bring the same discipline to investigating reporting discrepancies.",resumeQuote:"I reconciled SQL ledger totals",jobQuote:"Investigate reporting discrepancies"},
    {text:"I would welcome the opportunity to discuss how I approach financial controls.",resumeQuote:"",jobQuote:"maintain financial controls"}
  ];
  let veto=false,calls=0;
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    const payload=JSON.parse(options.body), schema=payload.response_format.json_schema;
    const source=JSON.parse(payload.messages[1].content);
    assert.equal(source.profile,profile);assert.equal(source.job,job);
    let doc={paragraphs:blocks};
    if(schema.name==="cover_review"){
      calls++;
      assert.ok(source.letter.includes("SQL ledger"));
      doc=Object.fromEntries(schema.schema.required.map(k=>[k,true]));
      doc.candidateClaimsSupported=!veto;
    }
    return Response.json({choices:[{message:{content:JSON.stringify(doc)}}]});
  });
  const generate=()=>request("/api/draft",{kind:"cover_letter",profile,job,role:"Reporting Analyst",company:"Example Co",language:"en"});
  const approved=await (await generate()).json();
  assert.equal(approved.validated,true);assert.equal(approved.cover_letter,blocks.map(p=>p.text).join("\n\n"));
  veto=true;
  const rejected=await generate();assert.equal(rejected.status,422);assert.equal((await rejected.json()).cover_letter,undefined);
  veto=false;
  blocks[1].text="I reconciled SQL ledger totals for 500 accounts.";
  assert.equal((await generate()).status,422);
  blocks[1].text="I reconciled SQL ledger totals.";blocks[1].resumeQuote="Investigate reporting discrepancies";
  assert.equal((await generate()).status,422);
  assert.equal(calls,2);
});
test("section request plans then writes a validated edit under the selected block rules",async t=>{
  const {request,db,env}=setup();
  Object.assign(env,{DRAFT_PROVIDER:"openai",MODEL_API_KEY:"fixture",MODEL_API_MODEL:"fixture"});
  db.prepare("INSERT INTO prepaid_orders(id,account_key,market,months,amount,currency,created,paid) VALUES(?,?,?,?,?,?,?,?)")
    .run("test",createHash("sha256").update("u").digest("hex"),"DE",1,2299,"EUR",Date.now(),Date.now());
  const calls=[];
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    const payload=JSON.parse(options.body),name=payload.response_format.json_schema.name;
    calls.push(name);
    const block=JSON.parse(payload.messages[1].content);
    assert.equal(block.alignment,"Ledger · main column");
    if(name==="section_edits")assert.match(payload.messages[0].content,/Maximum 26 words/);
    const result=name==="section_plan"?{focus:"concision"}:{edits:[{id:0,text:"Built billing reports in SQL.",quote:"billing reports"}]};
    return Response.json({choices:[{message:{content:JSON.stringify(result)}}]});
  });
  const result=await request("/api/draft",{kind:"section",type:"experience",heading:"Recent roles",alignment:"Ledger · main column",job:"SQL analyst",units:[{id:0,field:"bullets",source:"Built monthly billing reports in SQL.",context:"Finance analyst"}]});
  assert.equal(result.status,200);assert.equal((await result.json()).edits[0].text,"Built billing reports in SQL.");
  assert.deepEqual(calls,["section_plan","section_edits"]);
});
